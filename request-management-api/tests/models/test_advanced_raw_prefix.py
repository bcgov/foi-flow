"""The raw display prefix applies only to the decimal ID in Advanced Search."""
from datetime import datetime

import pytest
from sqlalchemy.dialects import postgresql

from request_api.models.FOIRawRequests import FOIRawRequest


@pytest.mark.parametrize("mode", ["idnumber", "axisrequest_number"])
def test_bare_prefix_cannot_match_all_raw_ids(mode):
    expr = FOIRawRequest.getfilterforsearch({"search": mode, "keywords": [" U-00 "]})
    sql = str(expr.compile(dialect=postgresql.dialect(paramstyle="named"),
                           compile_kwargs={"literal_binds": True}))
    assert "ILIKE '%%'" not in sql


@pytest.fixture
def advanced(session, monkeypatch, client, identity):
    # Keep Flask pagination when using the plain SQLAlchemy rollback fixture.
    monkeypatch.setattr(session(), "_query_cls", FOIRawRequest.query_class)
    axes = {2: "REF-54321", 3: "REF-99999", 4: "REF-12", 5: "TRACE-U-00-X",
            6: "TRACE--X", 7: "U-00U-0012", 9: "REF-U-0054321", 12: "TRACE"}
    for number in [2, 3, 4, 5, 6, 7, 9, 12, 112, 54321, 81, 82, 83]:
        for version in (1, 2):
            status = "Unopened" if number == 81 else "Intake in Progress"
            if number == 83 and version == 2:
                status = "Archived"
            session.add(FOIRawRequest(
                requestid=number, version=version, status=status, requeststatuslabel=status.lower(),
                created_at=datetime(2024, 1, 1), isiaorestricted=number == 82,
                axisrequestid="OLD-U-00" if version == 1 else axes.get(number),
                requestrawdata={"requestType": "general", "firstName": "Synthetic", "lastName": "Row"},
            ))
    session.flush()

    def search(terms, mode="idnumber", states=()):
        response = client.get("/api/advancedsearch", query_string={
            "search": mode, "keywords[]": terms, "requestState[]": list(states), "size": 100,
        }, headers={"Authorization": "Bearer " + identity.token()})
        assert response.status_code == 200
        data = response.get_json()
        assert data["meta"]["total"] == len(data["data"])
        assert all(item["version"] == 2 for item in data["data"])
        return {item["id"] for item in data["data"]}

    return search


@pytest.mark.parametrize("terms,expected", [
    (["U-00"], {5, 7, 9}), ([" U-0054321 "], {9, 54321}), (["U-0099999"], set()),
    (["54321"], {2, 9, 54321}), (["u-0012"], {7, 12, 112}), (["trACe-U-00-x"], {5}),
    (["U-00U-0012"], {7}), (["U-0012", "TRACE"], set()), (["U-00", "TRACE"], {5}),
    (["U-0012", "11"], {112}), (["U-0082"], set()), (["U-0083"], set()),
])
def test_advanced_number_identity_and_same_field_grouping(advanced, terms, expected):
    assert advanced(terms) == expected


def test_axis_alias_and_unopened_state_gate(advanced):
    assert advanced(["U-0081"], "axisrequest_number") == set()
    assert advanced(["U-0081"], "axisrequest_number", ["unopened"]) == {81}
    assert advanced(["U-00"], "axisrequest_number", ["unopened"]) == set()
    assert advanced(["U-0054321"], "axisrequest_number") == {9, 54321}
