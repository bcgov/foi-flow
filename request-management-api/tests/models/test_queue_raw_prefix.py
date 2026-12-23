"""Raw queue IDs use a display prefix and a numeric substring search."""
from datetime import datetime, timedelta

import pytest
from sqlalchemy.dialects import postgresql

from request_api.models.FOIAssignees import FOIAssignee
from request_api.models.FOIRawRequests import FOIRawRequest


FIELDS = [
    "firstName", "lastName", "requestType", "idNumber", "axisRequestId",
    "currentState", "assignedToLastName", "assignedToFirstName", "proactiveDisclosureCategory",
]
USER = "upgrade-intake"
VISIBLE = {1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 13, 112, 54321}


def predicate(fields, term):
    condition = FOIRawRequest.getfilterforrequestssubquery(fields, term)
    dialect = postgresql.dialect(paramstyle="named")
    return str(condition.compile(dialect=dialect, compile_kwargs={"literal_binds": True}))


@pytest.mark.parametrize("position", range(len(FIELDS)))
def test_only_the_numeric_id_predicate_strips_a_prefix(position):
    fields = [field for field in FIELDS if field != "idNumber"]
    fields.insert(position, "idNumber")
    prefix = predicate(fields, "U-00")
    assert "ILIKE '%%'" not in prefix
    assert "ILIKE '%%'" not in predicate(["idNumber"], "u-00")
    complete = predicate(fields, "U-0054321")
    assert complete.count("ILIKE '%54321%'") == 1
    assert complete.count("ILIKE '%u-0054321%'") == 12
    assert "ILIKE '%trace-u-00-x%'" in predicate(["idNumber"], "Trace-U-00-X")
    assert "ILIKE '%12%'" not in predicate(["idNumber"], "U-00U-0012")


@pytest.fixture
def raw_queue(session, monkeypatch):
    monkeypatch.setenv("FOI_UNOPENED_REQUEST_DATE_RESTRICTION", "2024-01-01")
    for username in (USER, "another-analyst"):
        session.add(FOIAssignee(username=username, firstname="Sample", lastname="Analyst"))
    session.flush()
    start = datetime(2024, 4, 1)
    axes = {2: "REF-54321", 3: "REF-99999", 4: "REF-12", 5: "TRACE-U-00-X",
            6: "TRACE--X", 7: "U-00U-0012", 9: "REF-U-0054321"}
    for number in sorted(VISIBLE | {81, 82, 83, 84, 85, 86}):
        for version in (1, 2):
            status = "Unopened"
            if version == 2 and number in (84, 85):
                status = "Archived" if number == 84 else "Closed"
            session.add(FOIRawRequest(
                requestid=number, version=version, status=status, requeststatuslabel=status.lower(),
                assignedgroup="Other Team" if number == 82 else "Intake Team",
                assignedto=None if number == 86 else "another-analyst" if number == 83 else USER,
                isiaorestricted=number in (13, 83),
                created_at=datetime(2023, 12, 1) if number == 81 else start + timedelta(minutes=number),
                axisrequestid="HISTORIC" if version == 1 else axes.get(number),
                requestrawdata={
                    "contactInfo": {"firstName": "Demo", "lastName": "Aster" if number in (2, 12, 54321) else "Row"},
                    "requestType": {"requestType": "proactive disclosure" if number == 8 else "general"},
                },
            ))
    session.flush()

    def search(term, fields=FIELDS):
        rows = FOIRawRequest.getrequestssubquery(fields, term, "All", USER, False, ["Intake Team"]).all()
        assert all(row.version == 2 for row in rows)
        return {row.id for row in rows}

    return search


@pytest.mark.parametrize("term,expected", [
    (None, VISIBLE), ("", VISIBLE), ("  ", VISIBLE), ("U", VISIBLE),
    ("U-", {5, 7, 9}), ("U-0", {5, 7, 9}), ("U-00", {5, 7, 9}), ("u-00", {5, 7, 9}),
    ("U-0054321", {54321, 9}), ("u-0054321", {54321, 9}), ("U-0099999", set()),
    ("54321", {2, 9, 54321}), ("U-001", {1, 7, 12, 13, 112, 54321}),
    ("  U-0012  ", {7, 12, 112}), ("12", {4, 7, 12, 112}),
    ("TrAcE-U-00-X", {5}), ("U-00U-0012", {7}), ("Aster", {2, 12, 54321}),
    ("U-0012 AsTeR", {12}), ("AsTeR,u-0012", {12}), ("u-0054321 AsTeR", {54321}),
    ("restricted", {13}), ("PD", {8}), ("HISTORIC", set()), ("U-0083", set()),
])
def test_queue_search_identities(raw_queue, term, expected):
    assert raw_queue(term) == expected


def test_field_order_and_id_only_prefix(raw_queue):
    assert raw_queue("U-00", ["idNumber"]) == set()
    assert raw_queue("U-00 Aster", ["idNumber", "lastName"]) == set()
    for position in range(len(FIELDS)):
        fields = [field for field in FIELDS if field != "idNumber"]
        fields.insert(position, "idNumber")
        assert raw_queue("U-00", fields) == {5, 7, 9}
        assert raw_queue("U-0054321", fields) == {54321, 9}
        assert raw_queue("TRACE-U-00-X", fields) == {5}
        assert raw_queue("U-0012 Aster", fields) == {12}


def test_oi_raw_disclosure_search_uses_the_same_id_rules(raw_queue):
    def disclosures(term):
        query = FOIRawRequest.getpdrawrequestssubquery(FIELDS, term, "All", USER, False, ["OI Team"])
        return {row.id for row in query.all()}

    assert disclosures("U-00") == set()
    assert disclosures("U-008") == {8}


def test_dashboard_prefix_filters_masking_and_pagination(raw_queue, client, identity, session, monkeypatch):
    # Use Flask-SQLAlchemy pagination with the rollback fixture's plain SQLAlchemy session.
    monkeypatch.setattr(session(), "_query_cls", FOIRawRequest.query_class)

    def get(term, page=1, size=100, kind="general"):
        response = client.get("/api/dashboardpagination", query_string={
            "keyword": term, "filters[]": FIELDS, "additionalfilter": "All", "userid": USER,
            "queueStates[]": "Unopened", "queueTypes[]": kind,
            "page": page, "size": size, "sortingitems[]": "intakeSorting", "sortingorders[]": "asc",
        }, headers={"Authorization": "Bearer " + identity.token()})
        assert response.status_code == 200
        return response.get_json()

    assert client.get("/api/dashboardpagination?keyword=U-00").status_code == 401
    for index, expected in enumerate([5, 7, 9], 1):
        result = get("U-00", page=index, size=1)
        assert result["meta"]["total"] == 3
        assert [r["id"] for r in result["data"]] == [expected]
    assert get("U-00", kind="pd")["data"] == []
    assert [r["id"] for r in get("PD", kind="pd")["data"]] == [8]
    assert get("U-0083")["data"] == []
    restricted, = get("restricted")["data"]
    assert restricted["id"] == 13
    assert (restricted["firstName"], restricted["lastName"]) == ("Request", "Restricted")
    assert get("U-0054321")["data"][-1]["idNumber"] == "U-0054321"
