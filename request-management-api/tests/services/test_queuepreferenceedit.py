"""LEAD-02 regression. Exercise the authenticated HTTP boundary and the stored JSONB."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import pytest
from sqlalchemy import text

from request_api.services.queuepreferenceedit import PreferenceConflict, queue_edit


URL = "/api/foiuser/preferences"
SCOPE = "intake:myRequests"


def layout(**fields):
    return {"columnLayouts": {SCOPE: fields}}


def document(change):
    return {"schemaVersion": 1, "preferences": {"requestQueue": change}}


def test_first_edit_inherits_current_parent_only_once_and_preserves_unknown_fields():
    previous = {
        "other": {"future": True},
        "requestQueue": {
            "pageSize": "50",
            "lastTabs": {"intake": "watchingRequests"},
            "columnLayouts": {
                "intake": {"future": True, "visibility": {"x": False}, "widths": {"a": 90}},
                "processing": {"wrapText": True}
            }
        }
    }
    edited = queue_edit(layout(visibility={"x": None}, widths={"b": 105}))(previous)
    later = queue_edit({"columnLayouts": {"intake": {"visibility": {"y": True}}}})(edited)
    later = queue_edit(layout(wrapText=True))(later)
    assert later["requestQueue"]["columnLayouts"][SCOPE] == {
        "future": True, "widths": {"a": 90, "b": 105}, "pageSize": 50, "wrapText": True
    }
    assert later["requestQueue"]["lastTabs"] == {"intake": "watchingRequests"}
    assert later["requestQueue"]["columnLayouts"]["processing"] == {"wrapText": True}
    assert later["other"] == {"future": True}
    assert SCOPE not in previous["requestQueue"]["columnLayouts"]


def test_filter_dimensions_merge_individually_and_clear_to_defaults():
    saved = queue_edit(layout(columnFilters={"types": ["Personal"]}))({})
    saved = queue_edit(layout(columnFilters={"queueRestricted": False}))(saved)
    saved = queue_edit(layout(columnFilters={"types": None}))(saved)
    assert saved["requestQueue"]["columnLayouts"][SCOPE]["columnFilters"] == {"queueRestricted": False}
    saved = queue_edit(layout(columnFilters={"queueRestricted": None}))(saved)
    assert saved["requestQueue"]["columnLayouts"][SCOPE] == {"pageSize": 100}


@pytest.mark.parametrize("invalid", [
    None, {}, {"lastTabs": {"intake": "not-a-tab"}}, {"pageSize": True},
    {"lastTabs": {"ministry": "unassignedRequests"}}, {"columnLayouts": {"undefined": {}}},
    layout(widths={"x": "900"}), layout(sortModel=[]), layout(visibility={"x": 1}),
    layout(columnFilters={"types": ["unknown"]}), layout(future=1), layout(pageSize=51)
])
def test_reject_invalid_edits_without_reinterpreting_them_as_resets(invalid):
    with pytest.raises(ValueError):
        queue_edit(invalid)


def test_retry_compares_only_modified_fields_and_is_idempotent():
    change = layout(widths={"a": 104, "b": 106})
    expected = layout(widths={"a": 100, "b": 110})
    retry = queue_edit(change, expected)
    before = {"requestQueue": layout(widths={"a": 100, "b": 110, "c": 150})}
    after = retry(before)
    assert retry(after) == after
    assert after["requestQueue"]["columnLayouts"][SCOPE]["widths"]["c"] == 150
    with pytest.raises(PreferenceConflict):
        retry(queue_edit(layout(widths={"b": 105}))(before))


def test_independent_concurrent_first_writes_and_stale_layout(app, db, identity):
    user = "synthetic-queue-" + uuid4().hex
    headers = {"Authorization": "Bearer " + identity.token(user)}
    start = Barrier(2)

    def send(change):
        with app.test_client() as client:
            start.wait(timeout=10)
            return client.put(URL + "/queue", headers=headers, json=document(change)).status_code

    def persisted():
        with app.app_context(), db.engine.connect() as connection:
            return connection.execute(text(
                'SELECT preferences FROM "FOIUserPreferences" WHERE userid = :uid'
            ), {"uid": user}).scalar()["requestQueue"]

    tab = {"lastTabs": {"intake": "watchingRequests"}}
    with ThreadPoolExecutor(2) as threads:
        assert list(threads.map(send, [tab, layout(widths={"x": 120})])) == [200, 200]
    assert persisted() == {**tab, **layout(pageSize=100, widths={"x": 120})}
    with app.test_client() as client:
        assert client.put(URL + "/queue", headers=headers, json=document(layout(visibility={"y": False}))).status_code == 200
        snapshot = persisted()
        assert snapshot == {**tab, **layout(pageSize=100, widths={"x": 120}, visibility={"y": False})}
        stale_retry = dict(document({"lastTabs": {"intake": "All"}}), expected={"lastTabs": {"intake": None}})
        assert client.put(URL + "/queue", headers=headers, json=stale_retry).status_code == 409
        assert persisted() == snapshot


@pytest.mark.parametrize("stored, expected", [(None, 100), ("invalid", 100), ("20", 20), (100, 100)])
def test_retry_shared_page_size_uses_the_hydrated_default(stored, expected):
    retry = queue_edit({"pageSize": 50}, {"pageSize": expected})
    original = {} if stored is None else {"requestQueue": {"pageSize": stored}}
    assert retry(original)["requestQueue"]["pageSize"] == 50
    with pytest.raises(PreferenceConflict):
        retry({"requestQueue": {"pageSize": 10}})
