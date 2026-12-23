"""Compare the live queue aggregate with its correlated predecessor on PostgreSQL."""
from sqlalchemy import text
from sqlalchemy.orm import aliased
from sqlalchemy.sql import visitors
from sqlalchemy.sql.elements import TextClause

from request_api.models.FOIAssignees import FOIAssignee
from request_api.models.FOIMinistryRequests import FOIMinistryRequest


def test_latest_oipc_outcomes_match_correlated_query(session):
    queue = FOIMinistryRequest.getrequestssubquery(
        ["Intake Team"], [], None, "All", "upgrade-intake", aliased(FOIAssignee), aliased(FOIAssignee)
    )
    # Use the actual SQL joined by the queue. The CTE supplies only the three inputs it reads.
    # The join and its filter reference the same subquery.
    aggregate, = {
        node.text for node in visitors.iterate(queue.statement)
        if isinstance(node, TextClause) and '"FOIRequestOIPC"' in node.text
    }
    reviews = """
        WITH "FOIRequestOIPC"(foiministryrequest_id, foiministryrequestversion_id, outcomeid) AS (
            VALUES (1, 1, NULL), (1, 2, 3), (1, 2, 7), (1, 2, 7),
                   (2, 1, 5), (2, 2, NULL), (2, 2, 8), (3, 1, NULL), (3, 1, NULL)
        )
    """
    previous = """
        SELECT DISTINCT ON (foiministryrequest_id) foiministryrequest_id, foiministryrequestversion_id,
            CASE WHEN EXISTS (
                SELECT 1 FROM "FOIRequestOIPC"
                WHERE fo.foiministryrequest_id = foiministryrequest_id
                  AND fo.foiministryrequestversion_id = foiministryrequestversion_id
                  AND outcomeid IS NULL
            ) THEN NULL ELSE MAX(outcomeid) END AS outcomeid
        FROM "FOIRequestOIPC" fo
        GROUP BY foiministryrequest_id, foiministryrequestversion_id
        ORDER BY foiministryrequest_id, foiministryrequestversion_id DESC
    """
    expected = [(1, 2, 7), (2, 2, None), (3, 1, None)]
    assert session.execute(text(reviews + previous)).all() == expected
    assert session.execute(text(reviews + aggregate)).all() == expected
