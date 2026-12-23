"""Ordering for the scalar projections used by the dashboard and Advanced Search."""
from sqlalchemy import literal_column


def order_queue(query, sorting):
    """Preserve existing sort keys, including created_at, then order all distinct rows."""
    # Ministries can share a parent, and applicant joins can yield several
    # distinct rows per ministry. Use PostgreSQL output positions for the
    # remaining fields so we reuse the exact projection, including UNION
    # coercions, without adding columns that could change deduplication.
    remaining = [
        literal_column(str(position))
        for position, field in enumerate(query.column_descriptions, start=1)
        if field["name"] not in ("id", "ministryrequestid", "created_at")
    ]
    return query.order_by(*sorting, "id", "ministryrequestid", *remaining)
