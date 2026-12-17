"""Optional exact-match filters on the authorized request queue projections."""
from sqlalchemy import String, cast, func


def parse_queue_filters(args):
    """Accept repeated keys from the existing HTTP client or a plain query string."""
    result = {}
    for key, field in (("queueStates", "currentState"), ("queueTypes", "requestType")):
        values = args.getlist(key + "[]") + args.getlist(key)
        if not values:
            continue
        if len(values) > 64 or any(
            not isinstance(value, str) or len(value) > 100 or not value.strip() or "\x00" in value
            for value in values
        ):
            raise ValueError("Invalid request queue filters")
        normalized = {value.strip().lower() for value in values}
        if field == "requestType":
            pd_names = {"pd", "proactive disclosure", "proactivedisclosure"}
            if normalized.intersection(pd_names):
                normalized.update(pd_names)
            if normalized.difference(pd_names, {"general", "personal"}):
                raise ValueError("Invalid request type")
        result[field] = sorted(normalized)
    return result


def filter_queue_columns(query, column_filters):
    """Intersect selections with existing restrictions before union and pagination."""
    if not column_filters:
        return query
    # The raw and ministry queries project the same names from different expressions.
    # Reuse those exact expressions, including the CASE for a raw request's type.
    projected = {item["name"]: item["expr"] for item in query.column_descriptions}
    for field in ("currentState", "requestType"):
        values = column_filters.get(field)
        if values:
            expression = func.lower(func.trim(cast(projected[field], String)))
            query = query.filter(expression.in_(values))
    return query
