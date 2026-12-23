"""OI and ministry PD search file and AXIS strings, not numeric raw IDs."""
from datetime import datetime

import pytest
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import aliased

from request_api.models.FOIAssignees import FOIAssignee
from request_api.models.FOIMinistryRequests import FOIMinistryRequest
from request_api.models.FOIOpenInformationRequests import FOIOpenInformationRequests


@pytest.fixture(params=["oi", "ministry_pd"])
def condition(request):
    if request.param == "oi":
        return FOIOpenInformationRequests.getfilterforrequestssubquery
    return lambda fields, term: FOIMinistryRequest.getfilterforrequestssubquery(
        fields, term, aliased(FOIAssignee), aliased(FOIAssignee))


def test_explicit_id_never_produces_an_empty_pattern(condition):
    for fields in (["idNumber"], ["idNumber", "axisRequestId"], ["axisRequestId", "idNumber"]):
        sql = str(condition(fields, "U-00").compile(
            dialect=postgresql.dialect(paramstyle="named"), compile_kwargs={"literal_binds": True}))
        assert "ILIKE '%%'" not in sql
        assert sql.count("ILIKE '%u-00%'") == len(fields)


@pytest.mark.parametrize("term,expected", [
    ("U-00", {1, 3, 5, 7}), (" u-0012 ", {1, 3, 7}), ("U-0099", set()),
    ("12", {1, 2, 3, 4, 7}), ("TRace-U-00-X", {5}), ("U-00U-0012", {7}),
    ("U-0012,ref", {1, 3}), ("TRACE U-00", {5}), ("SYN-F-6", {6}),
])
def test_file_and_axis_identities_in_both_field_orders(session, condition, term, expected):
    records = [("U-0012", "REF-A"), ("12", "REF-B"), ("REF-C", "U-0012"),
               ("SYN-F-4", "REF-12"), ("SYN-F-5", "TRACE-U-00-X"),
               ("SYN-F-6", "TRACE--X"), ("U-00U-0012", None)]
    for number, (file, axis) in enumerate(records, 1):
        session.add(FOIMinistryRequest(
            foiministryrequestid=number, version=1, filenumber=file, axisrequestid=axis,
            requeststatuslabel="open", duedate=datetime(2024, 5, 1), description="Synthetic", isconsultflag=False,
        ))
    session.flush()
    for fields in (["idNumber", "axisRequestId"], ["axisRequestId", "idNumber"]):
        query = session.query(FOIMinistryRequest.foiministryrequestid).filter(condition(fields, term))
        assert {number for number, in query} == expected
