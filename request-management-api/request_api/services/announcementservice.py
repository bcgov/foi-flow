"""Announcement operations; the API must authorize callers before invoking writes."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import case, func

from request_api.models.db import db
from request_api.models.FOIAnnouncements import FOIAnnouncement, FOIAnnouncementHistory
from request_api.schemas.foiannouncement import FOIAnnouncementSchema


ANNOUNCEMENT_NOT_FOUND = "Announcement not found."


class AnnouncementNotFound(Exception):
    pass


class AnnouncementConflict(Exception):
    pass


def _utc(value):
    # PostgreSQL returns aware datetimes. SQLite used by isolated tests does not.
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _iso(value):
    return _utc(value).isoformat().replace("+00:00", "Z")


def _public(row):
    return {
        "id": row.announcementid,
        "version": row.version,
        "title": row.title,
        "message": row.message,
        "severity": row.severity,
        "startsAt": _iso(row.starts_at),
        "expiresAt": _iso(row.expires_at),
        "updatedAt": _iso(row.updated_at),
        **({"linkText": row.link_text, "linkUrl": row.link_url} if row.link_text is not None and row.link_url is not None else {}),
    }


def _admin(row):
    return {
        **_public(row),
        "status": row.status,
        "createdAt": _iso(row.created_at),
        "createdBy": row.createdby,
        "updatedBy": row.updatedby,
    }


class AnnouncementService:
    def __init__(self, clock=None):
        self._clock = clock or (lambda: datetime.now(timezone.utc))

    def _now(self):
        return _utc(self._clock())

    @staticmethod
    def _actor(actor):
        if not isinstance(actor, str) or not actor.strip() or len(actor) > 120:
            raise ValueError("A valid authenticated actor is required.")
        return actor.strip()

    @staticmethod
    def _locked(announcementid, expected_version):
        if type(expected_version) is not int or expected_version < 1:
            raise ValueError("A positive integer version is required.")
        row = (db.session.query(FOIAnnouncement)
               .filter_by(announcementid=announcementid)
               .populate_existing().with_for_update().one_or_none())
        if row is None:
            raise AnnouncementNotFound(ANNOUNCEMENT_NOT_FOUND)
        if row.version != expected_version:
            raise AnnouncementConflict("Announcement has changed. Reload before editing.")
        return row

    @staticmethod
    def _save_revision(row, action, actor, now, *, commit=True):
        db.session.flush()
        result = _admin(row)
        db.session.add(FOIAnnouncementHistory(
            announcementid=row.announcementid,
            version=row.version,
            action=action,
            actor=actor,
            changed_at=now,
            snapshot=result,
        ))
        # Record and history are committed together or both rolled back.
        if commit:
            db.session.commit()
        return result

    def create_draft(self, payload, actor):
        try:
            actor = self._actor(actor)
            data = FOIAnnouncementSchema().load(payload)
            now = self._now()
            row = FOIAnnouncement(
                **data, status="draft", version=1,
                created_at=now, createdby=actor,
                updated_at=now, updatedby=actor,
            )
            db.session.add(row)
            return self._save_revision(row, "create", actor, now)
        except Exception:
            db.session.rollback()
            raise

    @staticmethod
    def _publication_data(payload, publication, now):
        """Resolve immediate publication against the server clock, not editor age."""
        if not isinstance(payload, dict) or not isinstance(publication, dict):
            raise ValueError("Expected publication settings and announcement content.")
        mode = publication.get("mode")
        data = dict(payload)
        if mode == "immediate":
            data["startsAt"] = _iso(now)
            if set(publication) == {"mode", "durationMinutes"}:
                minutes = publication["durationMinutes"]
                if type(minutes) is not int or not 1 <= minutes <= 525600:
                    raise ValueError("Invalid publication duration.")
                data["expiresAt"] = _iso(now + timedelta(minutes=minutes))
            elif set(publication) != {"mode"}:
                raise ValueError("Invalid immediate publication settings.")
        elif mode != "scheduled" or set(publication) != {"mode"}:
            raise ValueError("Invalid publication mode.")
        result = FOIAnnouncementSchema().load(data)
        if result["expires_at"] <= now:
            raise AnnouncementConflict("The publication window has expired. Choose a new window.")
        if mode == "scheduled" and result["starts_at"] <= now:
            raise AnnouncementConflict("The scheduled start has passed. Choose a new time or publish immediately.")
        return result

    def create_published(self, payload, publication, actor):
        """Create and publish in one transaction, preserving both history entries."""
        try:
            actor = self._actor(actor)
            now = self._now()
            data = self._publication_data(payload, publication, now)
            row = FOIAnnouncement(**data, status="draft", version=1,
                                  created_at=now, createdby=actor, updated_at=now, updatedby=actor)
            db.session.add(row)
            self._save_revision(row, "create", actor, now, commit=False)
            row.status = "published"
            row.version += 1
            return self._save_revision(row, "publish", actor, now)
        except Exception:
            db.session.rollback()
            raise

    def publish_edited_draft(self, announcementid, expected_version, payload, publication, actor):
        """Atomically save reviewed draft content and publish its final window."""
        try:
            actor = self._actor(actor)
            row = self._locked(announcementid, expected_version)
            if row.status != "draft":
                raise AnnouncementConflict("Only drafts can be published.")
            now = self._now()
            data = self._publication_data(payload, publication, now)
            for key, value in data.items():
                setattr(row, key, value)
            row.version += 1
            row.updated_at = now
            row.updatedby = actor
            self._save_revision(row, "edit", actor, now, commit=False)
            row.status = "published"
            row.version += 1
            return self._save_revision(row, "publish", actor, now)
        except Exception:
            db.session.rollback()
            raise

    def edit(self, announcementid, expected_version, payload, actor):
        try:
            actor = self._actor(actor)
            data = FOIAnnouncementSchema().load(payload)
            row = self._locked(announcementid, expected_version)
            now = self._now()
            if row.status == "withdrawn":
                raise AnnouncementConflict("Withdrawn announcements are read-only.")
            if row.status == "published" and (
                _utc(row.expires_at) <= now or data["expires_at"] <= now
            ):
                raise AnnouncementConflict("Expired announcements are read-only. Create a new draft instead.")
            for key, value in data.items():
                setattr(row, key, value)
            row.version += 1
            row.updated_at = now
            row.updatedby = actor
            return self._save_revision(row, "edit", actor, now)
        except Exception:
            db.session.rollback()
            raise

    def publish(self, announcementid, expected_version, actor):
        return self._transition(announcementid, expected_version, actor, "publish")

    def withdraw(self, announcementid, expected_version, actor):
        return self._transition(announcementid, expected_version, actor, "withdraw")

    def _transition(self, announcementid, expected_version, actor, action):
        try:
            actor = self._actor(actor)
            row = self._locked(announcementid, expected_version)
            now = self._now()
            if action == "publish":
                if row.status != "draft" or _utc(row.expires_at) <= now:
                    raise AnnouncementConflict("Only unexpired drafts can be published.")
                row.status = "published"
            elif action == "withdraw":
                if row.status != "published" or _utc(row.expires_at) <= now:
                    raise AnnouncementConflict("Only active or scheduled announcements can be withdrawn.")
                row.status = "withdrawn"
            else:
                raise ValueError("Invalid announcement action.")
            row.version += 1
            row.updated_at = now
            row.updatedby = actor
            return self._save_revision(row, action, actor, now)
        except Exception:
            db.session.rollback()
            raise

    def list_active(self):
        now = self._now()
        rows = (db.session.query(FOIAnnouncement)
                .filter(FOIAnnouncement.status == "published",
                        FOIAnnouncement.starts_at <= now,
                        FOIAnnouncement.expires_at > now)
                .order_by(FOIAnnouncement.starts_at.desc(), FOIAnnouncement.announcementid.desc())
                .all())
        return [_public(row) for row in rows]

    @staticmethod
    def list_admin(limit=100, offset=0):
        if type(limit) is not int or not 1 <= limit <= 100 or type(offset) is not int or offset < 0:
            raise ValueError("Invalid pagination.")
        rows = (db.session.query(FOIAnnouncement)
                .order_by(FOIAnnouncement.updated_at.desc(), FOIAnnouncement.announcementid.desc())
                .offset(offset).limit(limit).all())
        return [_admin(row) for row in rows]

    def list_admin_page(self, limit=20, offset=0, status="all", severity="all", search="", sort="updated"):
        if type(limit) is not int or not 1 <= limit <= 100 or type(offset) is not int or not 0 <= offset <= 2147483647:
            raise ValueError("Invalid pagination.")
        statuses = ("draft", "scheduled", "active", "expired", "withdrawn")
        if status not in ("all", "current", "history", *statuses):
            raise ValueError("Invalid status filter.")
        if severity not in ("all", "info", "warning", "critical", "success") or len(search) > 120:
            raise ValueError("Invalid announcement filter.")
        now = self._now()
        model = FOIAnnouncement
        lifecycle = case(
            (model.status == "draft", "draft"),
            (model.status == "withdrawn", "withdrawn"),
            (model.expires_at <= now, "expired"),
            (model.starts_at > now, "scheduled"),
            else_="active",
        )
        orderings = {
            "updated": model.updated_at.desc(), "title": func.lower(model.title).asc(),
            "start": model.starts_at.asc(), "expiry": model.expires_at.asc(),
        }
        if sort not in orderings:
            raise ValueError("Invalid sort.")
        query = db.session.query(model)
        if severity != "all":
            query = query.filter(model.severity == severity)
        if search.strip():
            term = search.strip().lower()
            query = query.filter(func.lower(model.title).contains(term, autoescape=True) |
                                 func.lower(model.message).contains(term, autoescape=True))
        counts = dict.fromkeys(statuses, 0)
        counts.update(dict(query.with_entities(lifecycle, func.count(model.announcementid)).group_by(lifecycle).all()))
        if status == "current":
            query = query.filter(lifecycle.in_(("draft", "scheduled", "active")))
        elif status == "history":
            query = query.filter(lifecycle.in_(("expired", "withdrawn")))
        elif status != "all":
            query = query.filter(lifecycle == status)
        total = query.count()
        rows = query.order_by(orderings[sort], model.announcementid.desc()).offset(offset).limit(limit).all()
        return {"announcements": [_admin(row) for row in rows], "total": total, "counts": counts,
                "nextOffset": offset + limit if offset + limit < total else None, "asOf": _iso(now)}

    @staticmethod
    def get_admin(announcementid):
        row = db.session.get(FOIAnnouncement, announcementid)
        if row is None:
            raise AnnouncementNotFound(ANNOUNCEMENT_NOT_FOUND)
        return _admin(row)

    @staticmethod
    def history(announcementid):
        if db.session.query(FOIAnnouncement.announcementid).filter_by(announcementid=announcementid).first() is None:
            raise AnnouncementNotFound(ANNOUNCEMENT_NOT_FOUND)
        rows = (db.session.query(FOIAnnouncementHistory)
                .filter_by(announcementid=announcementid)
                .order_by(FOIAnnouncementHistory.version.desc()).all())
        return [{
            "version": row.version,
            "action": row.action,
            "actor": row.actor,
            "changedAt": _iso(row.changed_at),
            "snapshot": row.snapshot,
        } for row in rows]
