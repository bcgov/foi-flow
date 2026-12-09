import importlib
from unittest.mock import patch

from request_api.models.factRequestDetails import factRequestDetails

fact_request_details_module = importlib.import_module(
    "request_api.models.factRequestDetails"
)


def _params(**overrides):
    params = {
        "search": "applicantname",
        "keywords": ["O'Brien"],
        "requesttype": [],
        "requestflags": [],
        "daterangetype": None,
        "sortingitem": "receivedDate",
        "sortingorder": "DESC",
        "size": 100,
        "page": 2,
    }
    params.update(overrides)
    return params


def test_historical_sort_field_compatibility():
    for field, column in (
        ("receivedDate", "receiveddate"),
        ("receiveddate", "receiveddate"),
        ("RECEIVEDDATE", "receiveddate"),
        ("applicantName", "applicantname"),
        ("requestType", "requesttypename"),
        ("requesttype", "requesttypename"),
        ("axisRequestId", "visualrequestfilenumber"),
        ("oipcNo", "oipcno"),
        ("assignee", "assignee"),
    ):
        with patch.object(fact_request_details_module, "db") as mock_db:
            mock_db.session.execute.return_value = []
            params = _params(sortingitem=field)
            result = factRequestDetails.getadvancedsearchresults(False, params)
            assert result == {"results": [], "count": 0}
            mock_db.session.execute.assert_called_once()
            statement, bindings = mock_db.session.execute.call_args.args
            query = str(statement)
            assert f" ORDER BY {column} DESC" in query, field
            assert "O'Brien" not in query
            assert bindings["search_0"] == "%O'Brien%"
            assert bindings["limit_value"] == 100
            assert bindings["offset_value"] == 100
            assert "requesttypename NOT LIKE '%Restricted%'" in query
            assert params["sortingitem"] == field
            mock_db.session.close.assert_called_once()


def test_historical_invalid_sort_field_still_rejected():
    with patch.object(fact_request_details_module, "db") as mock_db:
        try:
            factRequestDetails.getadvancedsearchresults(
                False, _params(sortingitem="not_a_supported_field")
            )
        except ValueError as exc:
            assert str(exc) == "Unsupported historical search sort field"
        else:
            raise AssertionError("Unsupported sort field was accepted")
        mock_db.session.execute.assert_not_called()


def test_historical_invalid_sort_direction_still_rejected():
    with patch.object(fact_request_details_module, "db") as mock_db:
        try:
            factRequestDetails.getadvancedsearchresults(
                False, _params(sortingorder="unsupported")
            )
        except ValueError as exc:
            assert str(exc) == "Unsupported historical search sort order"
        else:
            raise AssertionError("Unsupported sort direction was accepted")
        mock_db.session.execute.assert_not_called()


def test_historical_from_date_only_remains_bound():
    with patch.object(fact_request_details_module, "db") as mock_db:
        mock_db.session.execute.return_value = []
        result = factRequestDetails.getadvancedsearchresults(
            False, _params(search=None, keywords=[],
                           daterangetype="receivedDate", fromdate="2026-01-01")
        )
        assert result == {"results": [], "count": 0}
        statement, bindings = mock_db.session.execute.call_args.args
        assert "receiveddate >= :fromdate" in str(statement)
        assert bindings["fromdate"] == "2026-01-01"
        assert "todate" not in bindings
