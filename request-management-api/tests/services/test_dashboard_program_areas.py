"""Dashboard ministry translation is lazy and scoped to one result page."""
import json
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from sqlalchemy import event

from request_api.auth import AuthHelper
from request_api.models.FOIMinistryRequests import FOIMinistryRequest
from request_api.models.FOIRawRequests import FOIRawRequest
from request_api.models.ProgramAreas import ProgramArea
from request_api.services.dashboardservice import dashboardservice


def row(selection=None, **changes):
    fields = dict.fromkeys("""
        assignedGroup assignedTo axisRequestId description recordsearchfromdate
        recordsearchtodate assignedToFirstName assignedToLastName duedate cfrduedate
        applicantcategory onBehalfFirstName onBehalfLastName onBehalfFormatted
        requestpagecount recordspagecount axispagecount axislanpagecount bcgovcode
        isoipcreview isphasedrelease reportperiod assignedToFormatted extensions
        ministryAssignedToFormatted isiaorestricted closereason assignedministrygroup
        assignedministryperson assignedministrypersonFirstName assignedministrypersonLastName
        isministryrestricted proactivedisclosurecategory receivedDate publicationdate
        closedate oiStatusName foiopeninforequestid publicationStatus oiReceivedDate
        publicationDate oiAssignedTo
    """.split())
    fields.update(id=1, idNumber="1", version=1, requestType="general", currentState="Open",
                  firstName="Synthetic", lastName="Row", receivedDateUF="2025-01-02 09:00:00",
                  ministryrequestid=2, selectedMinistries=selection)
    fields.update(changes)
    return SimpleNamespace(**fields)


def page(items):
    return SimpleNamespace(items=items, page=1, pages=int(bool(items)), total=len(items),
                           prev_num=None, next_num=None, has_next=False, has_prev=False)


@pytest.fixture
def queue(app, monkeypatch):
    lookup = Mock(return_value=[{"bcgovcode": "B", "iaocode": "I"}])
    monkeypatch.setattr(ProgramArea, "getprogramareas", lookup)
    monkeypatch.setattr(AuthHelper, "getusertype", lambda: "iao")
    monkeypatch.setattr(AuthHelper, "getuserid", lambda: "synthetic")
    monkeypatch.setattr(AuthHelper, "isiaorestrictedfilemanager", lambda: False)
    monkeypatch.setattr(AuthHelper, "isministryrestrictedfilemanager", lambda: False)
    with app.app_context():
        yield dashboardservice(), lookup


@pytest.mark.parametrize("count", [0, 1, 2, 10, 100])
def test_queue_lookup_count(queue, monkeypatch, count):
    service, lookup = queue
    rows = [row('[{"code":"B"}]', id=i) for i in range(count)]
    monkeypatch.setattr(FOIRawRequest, "getrequestspagination", Mock(return_value=page(rows)))
    result = service.getrequestqueuepagination(["Intake Team"]).get_json()
    assert lookup.call_count == int(count > 0)
    assert result["meta"]["total"] == count
    assert [r["id"] for r in result["data"]] == list(range(count))
    for item in result["data"]:
        assert json.loads(item["selectedMinistries"]) == [{"code": "B", "iaocode": "I"}]


def test_no_selection_retains_original_values(queue, monkeypatch):
    service, lookup = queue
    values = [None, "", "[]", "[  ]"]
    rows = [row(value) for value in values]
    monkeypatch.setattr(FOIRawRequest, "getrequestspagination", Mock(return_value=page(rows)))
    result = service.getrequestqueuepagination(["Intake Team"]).get_json()
    assert [r["selectedMinistries"] for r in result["data"]] == values
    lookup.assert_not_called()


def test_mixed_selections_keep_order_and_mask_restricted_rows(queue, monkeypatch):
    service, lookup = queue
    lookup.return_value = [{"bcgovcode": "B", "iaocode": "A"}, {"bcgovcode": "B", "iaocode": "Z"},
                           {"bcgovcode": None, "iaocode": None}]
    selection = json.dumps([{"code": "B", "name": "first"}, {"code": "unknown", "iaocode": "keep"},
                            {"code": "B", "name": "last"}, {"code": None}])
    rows = [row(), row(selection, ministryrequestid=None, isiaorestricted=True),
            row(""), row(selection, isiaorestricted=True)]
    monkeypatch.setattr(FOIRawRequest, "getrequestspagination", Mock(return_value=page(rows)))
    data = service.getrequestqueuepagination(["Intake Team"]).get_json()["data"]
    lookup.assert_called_once_with()
    for item in [data[1], data[3]]:
        assert (item["firstName"], item["lastName"]) == ("Request", "Restricted")
        assert json.loads(item["selectedMinistries"]) == [
            {"code": "B", "name": "first", "iaocode": "Z"},
            {"code": "unknown", "iaocode": "keep"},
            {"code": "B", "name": "last", "iaocode": "Z"}, {"code": None, "iaocode": None}]
    assert rows[1].selectedMinistries == selection


def test_empty_mapping_is_loaded_once_and_never_shared_between_calls(queue, monkeypatch):
    service, lookup = queue
    lookup.side_effect = [[], [{"bcgovcode": "B", "iaocode": "new"}]]
    rows = [row('[{"code":"B"}]') for _ in range(10)]
    monkeypatch.setattr(FOIRawRequest, "getrequestspagination", Mock(return_value=page(rows)))
    for expected in [{"code": "B"}, {"code": "B", "iaocode": "new"}]:
        data = service.getrequestqueuepagination(["Intake Team"]).get_json()["data"]
        assert all(json.loads(item["selectedMinistries"]) == [expected] for item in data)
    assert lookup.call_count == 2


@pytest.mark.parametrize("role,groups", [
    ("iao", ["Intake Team"]), ("iao", ["OI Team"]), ("ministry", ["AEST Ministry Team"])])
def test_advanced_search_shares_one_lookup(queue, monkeypatch, role, groups):
    service, lookup = queue
    model = FOIRawRequest if role == "iao" else FOIMinistryRequest
    rows = [row('[{"code":"B"}]', ministryrequestid=i) for i in [None, 2]]
    monkeypatch.setattr(model, "advancedsearch", Mock(return_value=page(rows)))
    data = service.advancedsearch({"usertype": role, "groups": groups}).get_json()["data"]
    assert len(data) == 2
    assert all(json.loads(r["selectedMinistries"]) == [{"code": "B", "iaocode": "I"}] for r in data)
    lookup.assert_called_once_with()


def test_specialized_queues_skip_translation(queue, monkeypatch):
    service, lookup = queue
    result = page([row('[{"code":"B"}]', isministryrestricted=True)])
    monkeypatch.setattr(FOIRawRequest, "getrequestspagination", Mock(return_value=result))
    monkeypatch.setattr(FOIMinistryRequest, "getrequestspagination", Mock(return_value=result))
    oi = service.getrequestqueuepagination(["OI Team"]).get_json()
    ministry = service.getministryrequestqueuepagination(["AEST Ministry Team"]).get_json()
    assert "selectedMinistries" not in oi["data"][0]
    assert "selectedMinistries" not in ministry["data"][0]
    assert ministry["data"][0]["isministryrestricted"] is True
    lookup.assert_not_called()


@pytest.mark.parametrize("selection,error", [("[{}]", KeyError), ("[", json.JSONDecodeError), ("null", TypeError)])
def test_invalid_selection_still_raises(queue, monkeypatch, selection, error):
    service, _ = queue
    monkeypatch.setattr(FOIRawRequest, "getrequestspagination", Mock(return_value=page([row(selection)])))
    with pytest.raises(error):
        service.getrequestqueuepagination(["Intake Team"])


def test_independent_http_requests_reload_active_areas(client, identity, session, monkeypatch):
    active = ProgramArea(programareaid=-101, name="Sample", bcgovcode="QACTIVE", iaocode="old", isactive=True)
    inactive = ProgramArea(programareaid=-102, name="Former", bcgovcode="QOFF", iaocode="unused", isactive=False)
    session.add_all([active, inactive])
    session.flush()
    rows = [row('[{"code":"QOFF"},{"code":"QACTIVE"}]') for _ in range(100)]
    monkeypatch.setattr(FOIRawRequest, "getrequestspagination", Mock(return_value=page(rows)))
    calls = []

    def count_areas(conn, cursor, statement, parameters, context, executemany):
        if 'FROM "ProgramAreas"' in statement:
            calls.append(1)

    connection = session.bind
    event.listen(connection, "before_cursor_execute", count_areas)
    try:
        for expected in ["old", "new"]:
            active.iaocode = expected
            session.flush()
            calls.clear()
            response = client.get("/api/dashboardpagination?size=100",
                                  headers={"Authorization": "Bearer " + identity.token()})
            assert response.status_code == 200
            assert len(calls) == 1
            items = response.get_json()["data"]
            assert len(items) == 100
            for item in items:
                assert json.loads(item["selectedMinistries"]) == [
                    {"code": "QOFF"}, {"code": "QACTIVE", "iaocode": expected}]
    finally:
        event.remove(connection, "before_cursor_execute", count_areas)
