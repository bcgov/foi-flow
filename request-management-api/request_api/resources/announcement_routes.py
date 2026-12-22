"""HTTP contract for service announcements; authentication is supplied by FOI."""
from functools import wraps

from flask import current_app, g, request
from flask_restx import Namespace, Resource
from flask_cors import cross_origin
from marshmallow import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from request_api.models.db import db
from request_api.services.announcementservice import (
    AnnouncementConflict, AnnouncementNotFound, AnnouncementService,
)
from request_api.utils.enums import (
    IAOTeamWithKeycloackGroup, MinistryTeamWithKeycloackGroup,
    ProcessingTeamWithKeycloackGroup,
)


def _response(payload, status=200):
    return payload, status, {"Cache-Control": "no-store"}


def _error(message, status, **extra):
    return _response({"message": message, **extra}, status)


def _groups(claims):
    groups = claims.get("groups")
    if not isinstance(groups, list) or not all(isinstance(group, str) for group in groups):
        return set()
    return {group.removeprefix("/") for group in groups}


def _actor(claims):
    """Use the verified claims and the existing IDIR username convention."""
    username = claims.get("preferred_username")
    if claims.get("identity_provider") == "idir":
        username = claims.get("foi_preferred_username", username)
        if isinstance(username, str):
            username = username.strip().lower()
            if username and not username.endswith("@idir"):
                username += "@idir"
    if not isinstance(username, str) or not username.strip() or len(username.strip()) > 120:
        return None
    return username.strip()


def _access(admin=False, write=False):
    def decorate(handler):
        @wraps(handler)
        def authorized(*args, **kwargs):
            # auth.require sets this only after bearer-token validation.
            claims = getattr(g, "token_info", None)
            if not isinstance(claims, dict) or not claims:
                return _error("Authentication required.", 401)
            groups = _groups(claims)
            if admin:
                allowed = "FOI Admin" in groups
            else:
                eligible = set(IAOTeamWithKeycloackGroup.list())
                eligible.update(MinistryTeamWithKeycloackGroup.list())
                eligible.update(ProcessingTeamWithKeycloackGroup.list())
                eligible.add("FOI Admin")
                allowed = bool(groups.intersection(eligible))
            if not allowed:
                return _error("You are not authorized to access service announcements.", 403)
            if write and not _actor(claims):
                return _error("An authenticated administrator identity is required.", 403)
            return handler(*args, **kwargs)
        return authorized
    return decorate


def _handle_errors(handler):
    @wraps(handler)
    def handled(*args, **kwargs):
        try:
            return handler(*args, **kwargs)
        except ValidationError as error:
            return _error("Invalid announcement fields.", 400, errors=error.messages)
        except AnnouncementNotFound:
            return _error("Announcement not found.", 404)
        except AnnouncementConflict as error:
            return _error(str(error), 409)
        except ValueError:
            return _error("Invalid announcement request.", 400)
        except SQLAlchemyError:
            db.session.rollback()
            # Do not log announcement contents, credentials or bound SQL parameters.
            current_app.logger.error("Service announcement database operation failed")
            return _error("Service announcement storage is temporarily unavailable.", 503)
    return handled


def _json_object():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object.")
    return data


def _version(data):
    version = data.pop("version", None)
    if type(version) is not int or version < 1:
        raise ValueError("Expected a positive integer version.")
    return version


def create_announcement_namespace(require_auth, allowed_origins):
    """Create the routes using the application's existing auth.require decorator."""
    api = Namespace("FOIAnnouncements", description="Operational service announcements")

    class AnnouncementResource(Resource):
        # Keep the existing configured CORS origin policy on these routes.
        method_decorators = [cross_origin(origins=allowed_origins, automatic_options=False)]

        def options(self, **kwargs):
            return "", 204

    @api.route("/announcements/active")
    class ActiveAnnouncements(AnnouncementResource):
        @require_auth
        @_access()
        @_handle_errors
        def get(self):
            return _response({"announcements": AnnouncementService().list_active()})

    @api.route("/foiadmin/announcements")
    class ManageAnnouncements(AnnouncementResource):
        @require_auth
        @_access(admin=True)
        @_handle_errors
        def get(self):
            limit = int(request.args.get("limit", "100"))
            offset = int(request.args.get("offset", "0"))
            return _response(AnnouncementService().list_admin_page(
                limit=limit, offset=offset, status=request.args.get("status", "all"),
                severity=request.args.get("severity", "all"), search=request.args.get("search", ""),
                sort=request.args.get("sort", "updated"),
            ))

        @require_auth
        @_access(admin=True, write=True)
        @_handle_errors
        def post(self):
            data = _json_object()
            service = AnnouncementService()
            if "publication" in data:
                publication = data.pop("publication")
                row = service.create_published(data, publication, _actor(g.token_info))
            else:
                row = service.create_draft(data, _actor(g.token_info))
            return _response(row, 201)

    @api.route("/foiadmin/announcements/<int:announcementid>")
    class EditAnnouncement(AnnouncementResource):
        @require_auth
        @_access(admin=True)
        @_handle_errors
        def get(self, announcementid):
            return _response(AnnouncementService().get_admin(announcementid))

        @require_auth
        @_access(admin=True, write=True)
        @_handle_errors
        def put(self, announcementid):
            data = _json_object()
            version = _version(data)
            row = AnnouncementService().edit(announcementid, version, data, _actor(g.token_info))
            return _response(row)

    @api.route("/foiadmin/announcements/<int:announcementid>/publish")
    class PublishAnnouncement(AnnouncementResource):
        @require_auth
        @_access(admin=True, write=True)
        @_handle_errors
        def post(self, announcementid):
            data = _json_object()
            version = _version(data)
            service = AnnouncementService()
            if set(data) == {"payload", "publication"}:
                return _response(service.publish_edited_draft(
                    announcementid, version, data["payload"], data["publication"], _actor(g.token_info)))
            if data:
                raise ValueError("Unexpected fields.")
            return _response(service.publish(announcementid, version, _actor(g.token_info)))

    @api.route("/foiadmin/announcements/<int:announcementid>/withdraw")
    class WithdrawAnnouncement(AnnouncementResource):
        @require_auth
        @_access(admin=True, write=True)
        @_handle_errors
        def post(self, announcementid):
            data = _json_object()
            version = _version(data)
            if data:
                raise ValueError("Unexpected fields.")
            return _response(AnnouncementService().withdraw(announcementid, version, _actor(g.token_info)))

    @api.route("/foiadmin/announcements/<int:announcementid>/history")
    class AnnouncementHistory(AnnouncementResource):
        @require_auth
        @_access(admin=True)
        @_handle_errors
        def get(self, announcementid):
            return _response({"history": AnnouncementService().history(announcementid)})

    return api
