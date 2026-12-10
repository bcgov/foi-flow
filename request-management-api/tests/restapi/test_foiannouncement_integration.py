"""Announcement integration with the existing guarded full-app pytest fixtures.

The fixtures apply Alembic migrations to a dedicated test PostgreSQL database.
Synthetic identities use the existing JWT test-mode fixture; this suite is not
an independent cryptographic token-verification test.
"""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4
from unittest.mock import patch
from request_api.services.announcementservice import AnnouncementService

from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect

ACTIVE = "/api/announcements/active"
ADMIN = "/api/foiadmin/announcements"


def _headers(identity, username, groups):
    return {
        "Authorization": "Bearer " + identity.token(
            username=username,
            groups=groups,
            identity_provider="idir",
        ),
    }


def _body(response, status):
    assert response.status_code == status, response.get_data(as_text=True)
    return response.get_json()


def _payload():
    now = datetime.now(timezone.utc)
    return {
        "title": f"Integration notice {uuid4().hex}",
        "message": "Synthetic announcement for isolated integration QA.",
        "severity": "warning",
        "startsAt": (now - timedelta(minutes=1)).isoformat(),
        "expiresAt": (now + timedelta(minutes=10)).isoformat(),
    }


def test_announcement_schema_at_migration_head(app, db):
    migrations = Path(__file__).resolve().parents[2] / "migrations"
    graph = ScriptDirectory(str(migrations))
    assert graph.get_revision("59ba87a35ce7") is not None
    with app.app_context():
        assert db.engine.dialect.name == "postgresql"
        with db.engine.connect() as connection:
            current = MigrationContext.configure(connection).get_current_heads()
            assert set(current) == set(graph.get_heads())
            schema = inspect(connection)
            assert {"FOIAnnouncements", "FOIAnnouncementHistory"} <= set(
                schema.get_table_names()
            )
            assert {"link_text", "link_url"} <= {
                column["name"] for column in schema.get_columns("FOIAnnouncements")
            }
            assert "ck_foiannouncement_link_pair" in {
                constraint["name"] for constraint in schema.get_check_constraints("FOIAnnouncements")
            }
            assert "ix_foiannouncement_active" in {
                index["name"] for index in schema.get_indexes("FOIAnnouncements")
            }
        assert {"FOIAnnouncements", "FOIAnnouncementHistory"} <= set(db.metadata.tables)


def test_announcement_full_application_lifecycle(client, identity):
    admin = _headers(identity, "announcement-integration-admin", ["/FOI Admin"])
    reader = _headers(identity, "upgrade-intake", ["/Intake Team"])
    payload = _payload()
    draft = _body(client.post(ADMIN, headers=admin, json=payload), 201)
    assert draft["status"] == "draft"
    assert draft["createdBy"] == "announcement-integration-admin@idir"
    notice_id = draft["id"]
    url = f"{ADMIN}/{notice_id}"

    def active_rows():
        response = client.get(ACTIVE, headers=reader)
        data = _body(response, 200)
        assert "no-store" in response.headers.get("Cache-Control", "").lower()
        return {row["id"]: row for row in data["announcements"]}

    assert notice_id not in active_rows()
    published = _body(client.post(url + "/publish", headers=admin,
                                  json={"version": draft["version"]}), 200)
    assert active_rows()[notice_id]["title"] == payload["title"]
    assert set(active_rows()[notice_id]) == {
        "id", "version", "title", "message", "severity", "startsAt", "expiresAt", "updatedAt"
    }
    updated_payload = {**payload, "message": "Updated integration notice.",
                       "version": published["version"]}
    edited = _body(client.put(url, headers=admin, json=updated_payload), 200)
    assert active_rows()[notice_id]["message"] == updated_payload["message"]
    _body(client.put(url, headers=admin, json=updated_payload), 409)
    withdrawn = _body(client.post(url + "/withdraw", headers=admin,
                                  json={"version": edited["version"]}), 200)
    assert withdrawn["status"] == "withdrawn"
    assert notice_id not in active_rows()
    history = _body(client.get(url + "/history", headers=admin), 200)["history"]
    assert [item["action"] for item in history] == ["withdraw", "edit", "publish", "create"]
    assert all(item["actor"] == "announcement-integration-admin@idir" for item in history)


def test_announcement_full_application_access(client, identity):
    # These pass through the registered RESTX namespace and app error handlers.
    for path in (ACTIVE, ADMIN):
        response = client.get(path)
        _body(response, 401)
        _body(client.get(path, headers={"Authorization": "Bearer not-a-token"}), 401)
    reader = _headers(identity, "upgrade-intake", ["/Intake Team"])
    ministry = _headers(identity, "upgrade-ministry", ["/AGR Ministry Team"])
    outsider = _headers(identity, "announcement-outsider", ["/Unrelated Group"])
    empty = _headers(identity, "announcement-no-group", [])
    for headers in (reader, ministry):
        _body(client.get(ACTIVE, headers=headers), 200)
        _body(client.get(ADMIN, headers=headers), 403)
        _body(client.post(ADMIN, headers=headers, json=_payload()), 403)
    for headers in (outsider, empty):
        _body(client.get(ACTIVE, headers=headers), 403)
        _body(client.get(ADMIN, headers=headers), 403)

def test_link_and_expired_withdrawal_full_application(client, identity):
    admin = _headers(identity, "announcement-integration-admin", ["/FOI Admin"])
    reader = _headers(identity, "upgrade-intake", ["/Intake Team"])
    payload = _payload()
    link = {"linkText": "Incident details", "linkUrl": "https://www.example.com/status"}
    row = _body(client.post(ADMIN, headers=admin, json={**payload, **link}), 201)
    url = f'{ADMIN}/{row["id"]}'
    published = _body(client.post(url + "/publish", headers=admin, json={"version": row["version"]}), 200)
    active = _body(client.get(ACTIVE, headers=reader), 200)["announcements"]
    item = next(item for item in active if item["id"] == row["id"])
    assert item["linkText"] == link["linkText"]
    assert item["linkUrl"] == link["linkUrl"]
    edited = _body(client.put(url, headers=admin, json={**payload, "version": published["version"]}), 200)
    assert "linkUrl" not in edited
    with patch.object(AnnouncementService, "_now", return_value=datetime.now(timezone.utc) + timedelta(hours=1)):
        _body(client.post(url + "/withdraw", headers=admin, json={"version": edited["version"]}), 409)
        active = _body(client.get(ACTIVE, headers=reader), 200)["announcements"]
        assert row["id"] not in {item["id"] for item in active}
    history = _body(client.get(url + "/history", headers=admin), 200)["history"]
    assert [item["action"] for item in history] == ["edit", "publish", "create"]
    assert history[1]["snapshot"]["linkUrl"] == link["linkUrl"]
    assert "linkUrl" not in history[0]["snapshot"]
    # Restore an ordinary test clock and clean up via the API for subsequent tests.
    _body(client.post(url + "/withdraw", headers=admin, json={"version": edited["version"]}), 200)


def test_announcement_direct_publication_and_filtered_listing(client, identity):
    admin = _headers(identity, "announcement-integration-admin", ["/FOI Admin"])
    reader = _headers(identity, "upgrade-intake", ["/Intake Team"])
    payload = _payload()
    row = _body(client.post(ADMIN, headers=admin, json={**payload, "publication": {"mode": "immediate", "durationMinutes": 60}}), 201)
    try:
        assert row["status"] == "published"
        assert row["version"] == 2
        assert datetime.fromisoformat(row["expiresAt"]) - datetime.fromisoformat(row["startsAt"]) == timedelta(hours=1)
        page = _body(client.get(ADMIN, headers=admin, query_string={"status": "active", "search": payload["title"], "sort": "title"}), 200)
        assert page["total"] == 1
        assert page["announcements"][0]["id"] == row["id"]
        assert any(item["id"] == row["id"] for item in _body(client.get(ACTIVE, headers=reader), 200)["announcements"])
    finally:
        _body(client.post(f'{ADMIN}/{row["id"]}/withdraw', headers=admin, json={"version": row["version"]}), 200)
