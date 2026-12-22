"""HTTP contract tests using real Flask RESTX and persistence, simulated verified claims.

The test-only decorator replaces token verification, not the role checks or DB service.
Real Keycloak token verification and application startup are integration test concerns.
"""
import unittest
from datetime import datetime, timedelta, timezone
from functools import wraps
from unittest.mock import patch

from flask import Flask, g, request
from flask_cors import CORS
from flask_restx import Api
from sqlalchemy.exc import OperationalError

from request_api.models.db import db
from request_api.models.FOIAnnouncements import FOIAnnouncement, FOIAnnouncementHistory
from request_api.resources.announcement_routes import create_announcement_namespace
from request_api.services.announcementservice import AnnouncementService

ADMIN = "/api/foiadmin/announcements"
ACTIVE = "/api/announcements/active"


class AnnouncementApiTest(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config.update(TESTING=True, SQLALCHEMY_DATABASE_URI="sqlite://", SQLALCHEMY_TRACK_MODIFICATIONS=False)
        db.init_app(self.app)
        self.claims = {"groups": ["/FOI Admin"], "preferred_username": "Test.Admin", "identity_provider": "idir"}

        def verified_claims(handler):
            @wraps(handler)
            def test_boundary(*args, **kwargs):
                if request.headers.get("Authorization") != "Bearer local-test-only":
                    return {"message": "Authentication required."}, 401
                # Restore the request-local claim even when the handler raises.
                with patch.object(g, "token_info", self.claims, create=True):
                    return handler(*args, **kwargs)
            return test_boundary

        api = Api(self.app, doc=False)
        api.add_namespace(create_announcement_namespace(verified_claims, ["http://localhost:3000"]), path="/api")
        CORS(self.app, supports_credentials=True)
        with self.app.app_context():
            FOIAnnouncement.__table__.create(db.engine)
            FOIAnnouncementHistory.__table__.create(db.engine)
        self.client = self.app.test_client()
        self.headers = {"Authorization": "Bearer local-test-only"}
        now = datetime.now(timezone.utc)
        self.payload = {
            "title": "Test maintenance",
            "message": "Please save your work.",
            "severity": "warning",
            "startsAt": (now - timedelta(minutes=5)).isoformat(),
            "expiresAt": (now + timedelta(hours=1)).isoformat(),
        }

    def call(self, method, url, **kwargs):
        return self.client.open(url, method=method, headers=self.headers, **kwargs)

    def draft(self):
        response = self.call("POST", ADMIN, json=self.payload)
        self.assertEqual(response.status_code, 201, response.get_json())
        return response.get_json()

    def published(self):
        row = self.draft()
        response = self.call("POST", f'{ADMIN}/{row["id"]}/publish', json={"version": row["version"]})
        self.assertEqual(response.status_code, 200, response.get_json())
        return response.get_json()

    def test_anonymous_read_and_write_rejected_at_test_boundary(self):
        self.assertEqual(self.client.get(ACTIVE).status_code, 401)
        self.assertEqual(self.client.post(ADMIN, json=self.payload).status_code, 401)

    def test_missing_verified_claims_rejected(self):
        self.claims = None
        self.assertEqual(self.call("GET", ACTIVE).status_code, 401)

    def test_unrelated_group_denied(self):
        self.claims["groups"] = ["/Unrelated Group"]
        self.assertEqual(self.call("GET", ACTIVE).status_code, 403)
        self.assertEqual(self.call("GET", ADMIN).status_code, 403)

    def test_malformed_groups_fail_closed(self):
        for groups in (None, "/FOI Admin", {"FOI Admin": True}, ["/FOI Admin", None]):
            with self.subTest(groups=groups):
                self.claims["groups"] = groups
                self.assertEqual(self.call("GET", ADMIN).status_code, 403)
                self.assertEqual(self.call("GET", ACTIVE).status_code, 403)

    def test_missing_groups_fail_closed(self):
        del self.claims["groups"]
        self.assertEqual(self.call("GET", ADMIN).status_code, 403)
        self.assertEqual(self.call("GET", ACTIVE).status_code, 403)

    def test_iao_and_ministry_read_active_only(self):
        self.draft()
        published = self.published()
        for group in ("/Intake Team", "/AGR Ministry Team"):
            with self.subTest(group=group):
                self.claims["groups"] = [group]
                response = self.call("GET", ACTIVE)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.headers["Cache-Control"], "no-store")
                notices = response.get_json()["announcements"]
                self.assertEqual([row["id"] for row in notices], [published["id"]])
                self.assertEqual(set(notices[0]), {"id", "version", "title", "message", "severity", "startsAt", "expiresAt", "updatedAt"})

    def test_ordinary_iao_user_denied_all_admin_methods(self):
        row = self.published()
        url = f'{ADMIN}/{row["id"]}'
        self.claims["groups"] = ["/Intake Team"]
        for method, path in (("GET", ADMIN), ("POST", ADMIN), ("PUT", url),
                             ("POST", url + "/publish"), ("POST", url + "/withdraw"),
                             ("GET", url + "/history")):
            with self.subTest(method=method, path=path):
                self.assertEqual(self.call(method, path, json={"version": row["version"]}).status_code, 403)

    def test_admin_identity_required_for_writes(self):
        del self.claims["preferred_username"]
        self.assertEqual(self.call("POST", ADMIN, json=self.payload).status_code, 403)

    def test_admin_create_records_verified_identity(self):
        self.claims["foi_preferred_username"] = "Mapped.Admin"
        row = self.draft()
        self.assertEqual(row["createdBy"], "mapped.admin@idir")
        self.assertEqual(row["status"], "draft")
        history = self.call("GET", f'{ADMIN}/{row["id"]}/history').get_json()["history"]
        self.assertEqual(history[0]["actor"], "mapped.admin@idir")

    def test_reject_spoofed_identity_or_status(self):
        for extra in ({"createdBy": "spoof"}, {"status": "published"}):
            self.assertEqual(self.call("POST", ADMIN, json={**self.payload, **extra}).status_code, 400)
        self.assertEqual(self.call("GET", ADMIN).get_json()["announcements"], [])

    def test_invalid_content_and_json(self):
        response = self.call("POST", ADMIN, json={**self.payload, "title": " "})
        self.assertEqual(response.status_code, 400)
        self.assertIn("title", response.get_json()["errors"])
        self.assertEqual(self.call("POST", ADMIN, json=[]).status_code, 400)
        self.assertEqual(self.call("POST", ADMIN, data="{", content_type="application/json").status_code, 400)

    def test_publish_rejects_invalid_version_and_extra_fields(self):
        row = self.draft()
        url = f'{ADMIN}/{row["id"]}/publish'
        for data in ({}, {"version": True}, {"version": "1"}, {"version": 0}, {"version": 1, "actor": "spoof"}):
            with self.subTest(data=data):
                self.assertEqual(self.call("POST", url, json=data).status_code, 400)

    def test_edit_and_stale_version_conflict(self):
        row = self.published()
        url = f'{ADMIN}/{row["id"]}'
        payload = {**self.payload, "title": "Updated", "version": row["version"]}
        response = self.call("PUT", url, json=payload)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["version"], row["version"] + 1)
        self.assertEqual(self.call("PUT", url, json=payload).status_code, 409)
        history = self.call("GET", url + "/history").get_json()["history"]
        self.assertEqual([item["action"] for item in history], ["edit", "publish", "create"])
        self.assertEqual(history[1]["snapshot"]["title"], self.payload["title"])

    def test_withdraw_removes_public_notice(self):
        row = self.published()
        url = f'{ADMIN}/{row["id"]}/withdraw'
        response = self.call("POST", url, json={"version": row["version"]})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["status"], "withdrawn")
        self.assertEqual(self.call("GET", ACTIVE).get_json()["announcements"], [])

    def test_expired_publication_withdraw_returns_conflict(self):
        row = self.published()
        with patch.object(AnnouncementService, "_now", return_value=datetime.now(timezone.utc) + timedelta(hours=2)):
            response = self.call("POST", f'{ADMIN}/{row["id"]}/withdraw', json={"version": row["version"]})
        self.assertEqual(response.status_code, 409)
        history = self.call("GET", f'{ADMIN}/{row["id"]}/history').get_json()["history"]
        self.assertEqual([revision["action"] for revision in history], ["publish", "create"])

    def test_link_round_trip_and_removal(self):
        link = {"linkText": "Details", "linkUrl": "https://www.example.com/status"}
        draft = self.call("POST", ADMIN, json={**self.payload, **link})
        self.assertEqual(draft.status_code, 201)
        row = draft.get_json()
        url = f'{ADMIN}/{row["id"]}'
        published = self.call("POST", url + "/publish", json={"version": row["version"]}).get_json()
        self.assertEqual(self.call("GET", ACTIVE).get_json()["announcements"][0]["linkUrl"], link["linkUrl"])
        response = self.call("PUT", url, json={**self.payload, "version": published["version"], "linkText": None, "linkUrl": None})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("linkUrl", response.get_json())
        self.assertNotIn("linkUrl", self.call("GET", ACTIVE).get_json()["announcements"][0])
        self.assertEqual(self.call("GET", url + "/history").get_json()["history"][1]["snapshot"]["linkUrl"], link["linkUrl"])

    def test_unsafe_link_returns_400(self):
        response = self.call("POST", ADMIN, json={**self.payload, "linkText": "Details", "linkUrl": "javascript:alert(1)"})
        self.assertEqual(response.status_code, 400)
        self.assertIn("linkUrl", response.get_json()["errors"])
        self.assertEqual(self.call("GET", ADMIN).get_json()["announcements"], [])

    def test_missing_announcement_returns_404(self):
        self.assertEqual(self.call("GET", ADMIN + "/9999/history").status_code, 404)
        self.assertEqual(self.call("POST", ADMIN + "/9999/publish", json={"version": 1}).status_code, 404)

    def test_admin_pagination_and_no_store(self):
        self.draft()
        self.draft()
        first = self.call("GET", ADMIN + "?limit=1&offset=0")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.headers["Cache-Control"], "no-store")
        self.assertEqual(first.get_json()["nextOffset"], 1)
        second = self.call("GET", ADMIN + "?limit=1&offset=1").get_json()
        self.assertNotEqual(first.get_json()["announcements"][0]["id"], second["announcements"][0]["id"])
        for query in ("limit=0", "limit=101", "offset=-1", "limit=no"):
            self.assertEqual(self.call("GET", ADMIN + "?" + query).status_code, 400)

    def test_database_failure_not_treated_as_empty_feed(self):
        with patch.object(AnnouncementService, "list_active", side_effect=OperationalError("SELECT secret", {}, Exception("secret"))):
            response = self.call("GET", ACTIVE)
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("secret", response.get_data(as_text=True))
        self.assertEqual(response.headers["Cache-Control"], "no-store")

    def test_preflight_does_not_require_authentication(self):
        response = self.client.options(ADMIN, headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type"})
        self.assertIn(response.status_code, (200, 204))
        self.assertEqual(response.headers.get("Access-Control-Allow-Origin"), "http://localhost:3000")

    def test_unapproved_cors_origin_not_allowed(self):
        response = self.client.options(ADMIN, headers={"Origin": "https://unapproved.invalid", "Access-Control-Request-Method": "POST"})
        self.assertNotIn("Access-Control-Allow-Origin", response.headers)

    def test_direct_publication_and_draft_revision_are_authenticated(self):
        publication = {"mode": "immediate", "durationMinutes": 60}
        row = self.call("POST", ADMIN, json={**self.payload, "publication": publication})
        self.assertEqual(row.status_code, 201)
        self.assertEqual(row.get_json()["status"], "published")
        draft = self.draft()
        url = f'{ADMIN}/{draft["id"]}'
        response = self.call("GET", url)
        self.assertEqual(response.get_json()["version"], draft["version"])
        body = {"version": draft["version"], "payload": self.payload, "publication": publication}
        self.assertEqual(self.call("POST", url + "/publish", json=body).status_code, 200)
        self.assertEqual(self.call("POST", url + "/publish", json=body).status_code, 409)
        self.claims["groups"] = ["/Intake Team"]
        self.assertEqual(self.call("GET", url).status_code, 403)
        self.assertEqual(self.call("POST", ADMIN, json={**self.payload, "publication": publication}).status_code, 403)

    def test_filtered_list_returns_total_and_counts(self):
        self.draft()
        self.published()
        response = self.call("GET", ADMIN + "?status=active&severity=warning&search=maintenance&sort=title")
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertEqual(body["total"], 1)
        self.assertEqual(body["counts"]["draft"], 1)
        self.assertIsNone(body["nextOffset"])
        for query in ("status=invalid", "severity=invalid", "sort=invalid"):
            self.assertEqual(self.call("GET", ADMIN + "?" + query).status_code, 400)
