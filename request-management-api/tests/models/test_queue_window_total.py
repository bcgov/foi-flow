"""Exact IAO page totals must count distinct projected rows after access filters."""
from datetime import datetime, timedelta

import pytest
from sqlalchemy import event
from werkzeug.exceptions import NotFound

from request_api.models.FOIAssignees import FOIAssignee
from request_api.models.FOIMinistryRequests import FOIMinistryRequest
from request_api.models.FOIRawRequests import FOIRawRequest
from request_api.models.FOIRequestApplicantMappings import FOIRequestApplicantMapping
from request_api.models.FOIRequestApplicants import FOIRequestApplicant
from request_api.models.FOIRequests import FOIRequest
from request_api.models.FOIRequestStatus import FOIRequestStatus
from request_api.models.ProgramAreas import ProgramArea


USER = "upgrade-intake"
FIELDS = ["firstName", "lastName", "idNumber", "axisRequestId"]


@pytest.fixture
def queue(session, monkeypatch):
    # The rollback fixture uses a plain SQLAlchemy Session. Use the real Flask paginator.
    monkeypatch.setattr(session(), "_query_cls", FOIRawRequest.query_class)
    start = datetime(2025, 1, 1)
    session.add_all([FOIAssignee(username=value, firstname="Sample", lastname="Analyst")
                     for value in (USER, "other")])
    session.add(ProgramArea(programareaid=90001, name="Sample", iaocode="AP", bcgovcode="AP", isactive=True))
    session.add(FOIRequest(foirequestid=1, version=1, requesttype="general",
                           receiveddate=start, created_at=start, isactive=True))
    session.flush()
    status = session.query(FOIRequestStatus).filter_by(isactive=True).first()
    session.add(FOIMinistryRequest(
        foiministryrequestid=1, version=1, isactive=True, isconsultflag=False, requeststatusid=status.requeststatusid,
        filenumber="FILE-1", description="Synthetic", duedate=start, assignedto=USER,
        assignedgroup="Intake Team", requeststatuslabel="open", programareaid=90001,
        foirequest_id=1, foirequestversion_id=1, axisrequestid="CASE-1",
    ))
    # Three physical joins, two distinct projected names, one ministry ID.
    for i, name in enumerate(["Alpha", "Alpha", "Beta"], 1):
        session.add(FOIRequestApplicant(foirequestapplicantid=i, firstname=name, lastname="Sample", is_active=True))
    session.flush()
    for i in range(1, 4):
        session.add(FOIRequestApplicantMapping(foirequest_id=1, foirequestversion_id=1,
                                                requestortypeid=1, foirequestapplicantid=i))
    for i in range(1, 6):
        for version in (1, 2):
            session.add(FOIRawRequest(
                requestid=i, version=version, status="Intake in Progress", requeststatuslabel="intakeinprogress",
                requestrawdata={"firstName": f"Raw{i}", "lastName": "Sample", "requestType": "personal"},
                assignedgroup="Other Team" if i == 5 else "Intake Team", assignedto="other" if i == 4 else USER,
                isiaorestricted=i in (3, 4), axisrequestid="Historic" if version == 1 else f"CASE-{i}",
                created_at=start + timedelta(minutes=i),
            ))
    session.flush()

    def fetch(page=1, size=2, keyword=None, filters=None, manager=False):
        return FOIRawRequest.getrequestspagination(
            ["Intake Team"], page, size, ["firstName"], ["asc"], FIELDS, keyword,
            "All", USER, manager, "iao", column_filters=filters,
        )

    return fetch


@pytest.mark.parametrize("page,expected", [(1, ["Alpha", "Beta"]), (2, ["Raw1", "Raw2"]), (3, ["Raw3"])])
def test_ordered_pages_and_exact_total(queue, session, page, expected):
    statements = []

    def count(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    event.listen(session.bind, "before_cursor_execute", count)
    try:
        result = queue(page=page)
    finally:
        event.remove(session.bind, "before_cursor_execute", count)
    assert [r.firstName for r in result.items] == expected
    assert (result.total, result.pages, result.page) == (5, 3, page)
    assert result.has_next == (page < 3)
    assert result.has_prev == (page > 1)
    assert len(statements) == 1


def test_matching_and_restricted_visibility(queue):
    assert queue(keyword="Historic").total == 0
    assert queue(keyword="Sample", filters={"requestType": ["general"]}).total == 2
    assert queue(keyword="CASE-1").total == 3
    assert queue(keyword="restricted").total == 1
    assert queue(keyword="restricted", manager=True).total == 2
    assert queue(keyword="Raw5").total == 0


@pytest.mark.parametrize("group,status,visible", [
    ("Intake Team", "open", True),
    ("Other Team", "open", False),
    ("Intake Team", "closed", False),
])
def test_type_filter_uses_latest_ministry_version_before_visibility(queue, session, group, status, visible):
    # Leave the older version active and matching every filter. It must never
    # resurface when the latest version changes type, leaves the team or closes.
    older = session.query(FOIMinistryRequest).one()
    session.add(FOIRequest(foirequestid=1, version=2, requesttype=" Personal ",
                           receiveddate=older.created_at, created_at=older.created_at, isactive=True))
    session.flush()
    session.add(FOIMinistryRequest(
        foiministryrequestid=1, version=7, isactive=True, isconsultflag=False,
        requeststatusid=older.requeststatusid, filenumber="FILE-7", description="Synthetic",
        duedate=older.duedate, assignedto=USER, assignedgroup=group, requeststatuslabel=status,
        programareaid=older.programareaid, foirequest_id=1, foirequestversion_id=2,
    ))
    session.flush()

    assert queue(filters={"requestType": ["general"]}).total == 0
    page = queue(size=10, filters={"requestType": ["personal"]})
    ministry = [(r.ministryrequestid, r.version, r.firstName) for r in page.items if r.ministryrequestid]
    # No mapping for parent version 2. Never use an applicant from version 1.
    assert ministry == ([(1, 7, None)] if visible else [])
    assert page.total == (4 if visible else 3)


def test_empty_and_out_of_range(queue):
    empty = queue(keyword="unmatched")
    assert (empty.items, empty.total, empty.pages, empty.has_next) == ([], 0, 0, False)
    for page, size in [(0, 2), (-1, 2), (4, 2), (1, 0), (1, -1)]:
        with pytest.raises(NotFound):
            queue(page=page, size=size)


def test_http_response_hides_internal_count(queue, client, identity):
    response = client.get("/api/dashboardpagination", query_string={
        "size": 2, "page": 2, "sortingitems[]": "firstName", "sortingorders[]": "asc",
        "additionalfilter": "All", "userid": USER, "filters[]": FIELDS,
    }, headers={"Authorization": "Bearer " + identity.token()})
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["meta"]["total"] == 5
    assert [r["firstName"] for r in payload["data"]] == ["Raw1", "Raw2"]
    assert all("queue_total" not in r for r in payload["data"])


@pytest.fixture
def tied_queue(queue, session):
    # Same timestamps, assignee and parent. One raw ID collides with both the
    # parent and a ministry ID. Two of the four mappings project identically.
    start = datetime(2025, 1, 1)
    session.query(FOIRawRequest).update({"created_at": start})
    ministry = session.query(FOIMinistryRequest).one()
    ministry.requeststatuslabel = "callforrecords"
    ministry.assignedministrygroup = "AEST Ministry Team"
    session.add(FOIMinistryRequest(
        foiministryrequestid=9, version=1, isactive=True, isconsultflag=False,
        requeststatusid=ministry.requeststatusid, filenumber="FILE-9", description="Synthetic",
        duedate=start, assignedto=USER, assignedgroup="Intake Team", requeststatuslabel="callforrecords",
        assignedministrygroup="AEST Ministry Team", programareaid=90001,
        foirequest_id=1, foirequestversion_id=1, axisrequestid="CASE-9",
    ))
    session.add(FOIRequestApplicant(foirequestapplicantid=4, firstname="Alpha", lastname=None, is_active=True))
    session.flush()
    session.add(FOIRequestApplicantMapping(foirequest_id=1, foirequestversion_id=1,
                                            requestortypeid=1, foirequestapplicantid=4))
    session.flush()


@pytest.mark.parametrize("size", [1, 2, 3, 10])
def test_tied_request_pages(tied_queue, size):
    # UNION retains distinct applicant projections, but collapses the identical Alphas.
    expected = [(1, ministry, first, last) for ministry in (1, 9)
                for first, last in [("Alpha", "Sample"), ("Alpha", None), ("Beta", "Sample")]]
    expected.extend((i, None, f"Raw{i}", "Sample") for i in (1, 2, 3))
    seen = []
    for page in range(1, (len(expected) + size - 1) // size + 1):
        result = FOIRawRequest.getrequestspagination(
            ["Intake Team"], page, size, ["assignedTo"], ["desc"], FIELDS, None, "All", USER, False, "iao",
        )
        assert result.total == len(expected)
        assert all(r.queue_total == result.total for r in result.items)
        seen.extend((r.id, r.ministryrequestid, r.firstName, r.lastName) for r in result.items)
    assert seen == expected


@pytest.mark.parametrize("order", ["asc", "desc"])
def test_explicit_sort_precedes_tie_breakers(tied_queue, order):
    result = FOIRawRequest.getrequestspagination(
        ["Intake Team"], 1, 20, ["assignedTo", "lastName"], ["desc", order], FIELDS, None, "All", USER,
        False, "iao", column_filters={"requestType": ["general"]},
    )
    nulls = [(1, None), (9, None)]
    named = [(mid, "Sample") for mid in (1, 1, 9, 9)]
    assert [(r.ministryrequestid, r.lastName) for r in result.items] == (
        nulls + named if order == "asc" else named + nulls
    )


def test_ministry_pages_preserve_identical_projections(tied_queue):
    # This path has no UNION. Each identical mapping must retain its place.
    seen = []
    for page in (1, 2, 3, 4):
        result = FOIMinistryRequest.getrequestspagination(
            ["AEST Ministry Team"], page, 2, ["ministrySorting"], ["asc"], FIELDS,
            None, "All", "upgrade-ministry", False, False,
        )
        assert (result.total, result.pages) == (8, 4)
        seen.extend((r.ministryrequestid, r.firstName, r.lastName) for r in result.items)
    assert seen == [(mid, first, last) for mid in (1, 9) for first, last in [
        ("Alpha", "Sample"), ("Alpha", "Sample"), ("Alpha", None), ("Beta", "Sample"),
    ]]


@pytest.mark.parametrize("matches,first", [
    ([("ZZZ", True), ("AAA", True)], 2),   # Last active iaocode in ascending order wins.
    ([("ZZZ", False), ("AAA", True)], 1),
    ([("ZZZ", False)], 1),                 # No active match, so use the raw code.
    ([("ZZZ", True), (None, True)], 1),    # NULL sorts last in the formatter lookup.
])
@pytest.mark.parametrize("order", ["asc", "desc"])
def test_ministry_sort_matches_dashboard_mapping(queue, session, matches, first, order):
    for area_id, (code, active) in enumerate(matches):
        session.add(ProgramArea(programareaid=90003 - area_id, name="Example", iaocode=code,
                                bcgovcode="DUPLICATE", isactive=active))
        session.flush()
    for i, code in ((1, "DUPLICATE"), (2, "MIDDLE")):
        raw = session.get(FOIRawRequest, (i, 2))
        raw.requestrawdata = {**raw.requestrawdata, "selectedMinistries": [{"code": code}]}
    session.flush()
    result = FOIRawRequest.getrequestspagination(
        ["Intake Team"], 1, 10, ["selectedMinistries"], [order], FIELDS, None, "All", USER,
        False, "iao", column_filters={"requestType": ["personal"]},
    )
    expected = [3, first, 3 - first]
    assert [row.id for row in result.items] == (expected if order == "asc" else expected[::-1])
