"""Isolated persistence tests; no live databases or application factory required."""
import unittest
from datetime import datetime, timezone, timedelta
from pathlib import Path
from runpy import run_path
from unittest.mock import patch

from alembic.migration import MigrationContext
from alembic.operations import Operations
from flask import Flask
from marshmallow import ValidationError
from sqlalchemy import create_engine, inspect

from request_api.models.db import db
from request_api.models.FOIAnnouncements import FOIAnnouncement, FOIAnnouncementHistory
from request_api.services.announcementservice import AnnouncementService, AnnouncementConflict, AnnouncementNotFound


class AnnouncementPersistenceTest(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config.update(SQLALCHEMY_DATABASE_URI="sqlite://", SQLALCHEMY_TRACK_MODIFICATIONS=False)
        db.init_app(self.app)
        self.context = self.app.app_context()
        self.context.push()
        self.addCleanup(self.context.pop)
        self.addCleanup(db.session.remove)
        FOIAnnouncement.__table__.create(db.engine)
        FOIAnnouncementHistory.__table__.create(db.engine)
        self.now = datetime(2026, 12, 9, 20, tzinfo=timezone.utc)
        self.service = AnnouncementService(clock=lambda: self.now)
        self.actor = "test-admin@idir"
        self.payload = {
            "title": "Scheduled maintenance",
            "message": "Please save your work.",
            "severity": "warning",
            "startsAt": "2026-12-09T19:00:00Z",
            "expiresAt": "2026-12-09T21:00:00Z",
        }

    def draft(self, **overrides):
        return self.service.create_draft({**self.payload, **overrides}, self.actor)

    def published(self, **overrides):
        draft = self.draft(**overrides)
        return self.service.publish(draft["id"], draft["version"], self.actor)

    def test_draft_is_not_public(self):
        row = self.draft()
        self.assertEqual(row["status"], "draft")
        self.assertEqual(row["version"], 1)
        self.assertEqual(self.service.list_active(), [])
        self.assertEqual(self.service.list_admin()[0], row)

    def test_publish_and_public_field_allowlist(self):
        row = self.published()
        active = self.service.list_active()
        self.assertEqual(len(active), 1)
        self.assertEqual(active[0]["id"], row["id"])
        self.assertEqual(set(active[0]), {"id", "version", "title", "message", "severity", "startsAt", "expiresAt", "updatedAt"})

    def test_scheduled_start_and_expiry(self):
        self.published(startsAt="2026-12-09T20:30:00Z", expiresAt="2026-12-09T21:00:00Z")
        self.assertEqual(self.service.list_active(), [])
        self.now += timedelta(minutes=30)
        self.assertEqual(len(self.service.list_active()), 1)
        self.now += timedelta(minutes=30)
        self.assertEqual(self.service.list_active(), [])

    def test_multiple_active_announcements(self):
        self.published()
        self.published(severity="critical")
        self.assertEqual(len(self.service.list_active()), 2)

    def test_timezone_normalization(self):
        row = self.draft(startsAt="2026-12-09T11:00:00-08:00")
        self.assertEqual(row["startsAt"], "2026-12-09T19:00:00Z")

    def test_invalid_content(self):
        for bad in ({"title": "  "}, {"message": ""}, {"message": "x" * 1001},
                    {"severity": "unknown"}, {"startsAt": "2026-12-09T19:00:00"},
                    {"expiresAt": "2026-12-09T18:00:00Z"}, {"createdBy": "spoof"}):
            with self.subTest(bad=list(bad)):
                with self.assertRaises(ValidationError):
                    self.draft(**bad)
        self.assertEqual(self.service.list_admin(), [])

    def test_actor_required(self):
        with self.assertRaises(ValueError):
            self.service.create_draft(self.payload, None)

    def test_edit_records_previous_revision(self):
        row = self.published()
        updated = self.service.edit(row["id"], row["version"], {**self.payload, "title": "Updated"}, "second-admin@idir")
        self.assertEqual(updated["version"], 3)
        history = self.service.history(row["id"])
        self.assertEqual([item["action"] for item in history], ["edit", "publish", "create"])
        self.assertEqual(history[0]["actor"], "second-admin@idir")
        self.assertEqual(history[1]["snapshot"]["title"], self.payload["title"])
        self.assertEqual(self.service.list_active()[0]["title"], "Updated")

    def test_stale_version_rejected(self):
        row = self.published()
        with self.assertRaises(AnnouncementConflict):
            self.service.withdraw(row["id"], 1, self.actor)
        self.assertEqual(len(self.service.history(row["id"])), 2)
        self.assertEqual(len(self.service.list_active()), 1)

    def test_withdraw_and_prevent_republish(self):
        row = self.published()
        removed = self.service.withdraw(row["id"], row["version"], self.actor)
        self.assertEqual(removed["status"], "withdrawn")
        self.assertEqual(self.service.list_active(), [])
        with self.assertRaises(AnnouncementConflict):
            self.service.publish(row["id"], removed["version"], self.actor)

    def test_expired_draft_cannot_publish(self):
        row = self.draft()
        self.now += timedelta(hours=2)
        with self.assertRaises(AnnouncementConflict):
            self.service.publish(row["id"], row["version"], self.actor)

    def test_expired_publication_cannot_be_resurrected_by_edit(self):
        row = self.published()
        self.now += timedelta(hours=2)
        with self.assertRaises(AnnouncementConflict):
            self.service.edit(row["id"], row["version"], {**self.payload, "expiresAt": "2026-12-10T00:00:00Z"}, self.actor)
        self.assertEqual(self.service.list_active(), [])

    def test_expired_publication_cannot_be_withdrawn(self):
        row = self.published()
        self.now += timedelta(hours=1)
        with self.assertRaises(AnnouncementConflict):
            self.service.withdraw(row["id"], row["version"], self.actor)
        self.assertEqual(self.service.list_admin()[0]["status"], "published")
        self.assertEqual(len(self.service.history(row["id"])), 2)
        self.assertEqual(self.service.list_active(), [])

    def test_scheduled_publication_can_be_withdrawn(self):
        row = self.published(startsAt="2026-12-09T20:30:00Z", expiresAt="2026-12-09T21:00:00Z")
        self.assertEqual(self.service.withdraw(row["id"], row["version"], self.actor)["status"], "withdrawn")

    def test_optional_link_persists_in_active_feed_and_history_and_can_clear(self):
        link = {"linkText": "Details", "linkUrl": "https://www.example.com/status"}
        row = self.published(**link)
        self.assertEqual(self.service.list_active()[0]["linkUrl"], link["linkUrl"])
        self.assertEqual(self.service.list_active()[0]["linkText"], link["linkText"])
        edited = self.service.edit(row["id"], row["version"], self.payload, self.actor)
        self.assertNotIn("linkUrl", edited)
        history = self.service.history(row["id"])
        self.assertNotIn("linkUrl", history[0]["snapshot"])
        self.assertEqual(history[1]["snapshot"]["linkUrl"], link["linkUrl"])

    def test_invalid_link_pairs_and_urls(self):
        good = {"linkText": "Details", "linkUrl": "https://www.example.com/status"}
        for invalid in ({"linkText": "Details"}, {"linkUrl": good["linkUrl"]},
                        {**good, "linkText": " "}, {**good, "linkText": "x" * 121},
                        {**good, "linkUrl": "http://example.com"},
                        {**good, "linkUrl": "javascript:alert(1)"},
                        {**good, "linkUrl": "data:text/html,hi"},
                        {**good, "linkUrl": "https://user@example.com"},
                        {**good, "linkUrl": "https://127.0.0.1"},
                        {**good, "linkUrl": "https://example.com:65536"},
                        {**good, "linkUrl": "https://example.com:0"},
                        {**good, "linkUrl": "https://example.com:１２３"},
                        {**good, "linkUrl": "https://example.com/%zz"},
                        {**good, "linkUrl": "https://example.com/a b"},
                        {**good, "linkUrl": "https://example.com/" + "x" * 2048}):
            with self.subTest(invalid=invalid):
                with self.assertRaises(ValidationError):
                    self.draft(**invalid)
        self.assertEqual(self.service.list_admin(), [])
        self.assertNotIn("linkUrl", self.draft(linkText=None, linkUrl=None))
        self.assertEqual(self.draft(**good)["linkUrl"], good["linkUrl"])

    def test_missing_announcement(self):
        with self.assertRaises(AnnouncementNotFound):
            self.service.publish(9999, 1, self.actor)

    def test_transaction_rolls_back_if_commit_fails(self):
        with patch.object(db.session, "commit", side_effect=RuntimeError("simulated failure")):
            with self.assertRaises(RuntimeError):
                self.draft()
        self.assertEqual(self.service.list_admin(), [])
        self.assertEqual(db.session.query(FOIAnnouncementHistory).count(), 0)


    def test_direct_publication_uses_server_clock_and_two_audit_revisions(self):
        row = self.service.create_published(self.payload, {"mode": "immediate", "durationMinutes": 60}, self.actor)
        self.assertEqual(row["status"], "published")
        self.assertEqual(row["version"], 2)
        self.assertEqual(row["startsAt"], self.now.isoformat().replace("+00:00", "Z"))
        self.assertEqual(row["expiresAt"], (self.now + timedelta(hours=1)).isoformat().replace("+00:00", "Z"))
        self.assertEqual([entry["action"] for entry in self.service.history(row["id"])], ["publish", "create"])

    def test_direct_publication_rolls_back_content_and_both_history_entries(self):
        with patch.object(db.session, "commit", side_effect=RuntimeError("simulated failure")):
            with self.assertRaises(RuntimeError):
                self.service.create_published(self.payload, {"mode": "immediate", "durationMinutes": 60}, self.actor)
        self.assertEqual(self.service.list_admin(), [])
        self.assertEqual(db.session.query(FOIAnnouncementHistory).count(), 0)

    def test_publishing_edited_draft_is_version_checked_and_atomic(self):
        row = self.draft()
        self.now += timedelta(hours=4)
        publication = {"mode": "immediate", "durationMinutes": 30}
        updated = self.service.publish_edited_draft(row["id"], row["version"], {**self.payload, "title": "Updated"}, publication, self.actor)
        self.assertEqual(updated["status"], "published")
        self.assertEqual(updated["title"], "Updated")
        self.assertEqual([entry["action"] for entry in self.service.history(row["id"])], ["publish", "edit", "create"])
        with self.assertRaises(AnnouncementConflict):
            self.service.publish_edited_draft(row["id"], row["version"], self.payload, publication, self.actor)

    def test_server_side_filters_counts_and_pagination(self):
        self.draft(title="Unrelated")
        active = self.published(title="Upload % delay")
        self.published(title="Upload other delay", startsAt="2026-12-10T00:00:00Z", expiresAt="2026-12-10T01:00:00Z")
        old = self.published(title="Upload expired")
        self.service.withdraw(old["id"], old["version"], self.actor)
        page = self.service.list_admin_page(limit=1, status="current", search="upload", sort="title")
        self.assertEqual(page["total"], 2)
        self.assertEqual(page["counts"], {"draft": 0, "active": 1, "scheduled": 1, "expired": 0, "withdrawn": 1})
        self.assertEqual(page["nextOffset"], 1)
        self.assertEqual(page["announcements"][0]["id"], active["id"])
        self.assertEqual(self.service.list_admin_page(search="%", status="all")["total"], 1)
        self.assertEqual(self.service.list_admin_page(status="history")["total"], 1)
        self.assertEqual(self.service.list_admin_page(severity="critical")["total"], 0)

    def test_direct_publication_rejects_invalid_duration_and_past_schedule(self):
        for value in (True, 0, -1, 525601, "60"):
            with self.assertRaises(ValueError):
                self.service.create_published(self.payload, {"mode": "immediate", "durationMinutes": value}, self.actor)
        with self.assertRaises(AnnouncementConflict):
            self.service.create_published(self.payload, {"mode": "scheduled"}, self.actor)
        self.assertEqual(self.service.list_admin(), [])


class AnnouncementMigrationTest(unittest.TestCase):
    def test_upgrade_and_downgrade_isolated_database(self):
        migrations = Path(__file__).resolve().parents[2] / "migrations" / "versions"
        paths = list(migrations.glob("*_foi_announcements.py"))
        self.assertEqual(len(paths), 1)
        migration = run_path(str(paths[0]))
        engine = create_engine("sqlite://")
        try:
            with engine.begin() as connection:
                with Operations.context(MigrationContext.configure(connection)):
                    migration["upgrade"]()
                    self.assertEqual(set(inspect(connection).get_table_names()), {"FOIAnnouncements", "FOIAnnouncementHistory"})
                    migration["downgrade"]()
                    self.assertEqual(inspect(connection).get_table_names(), [])
        finally:
            engine.dispose()
