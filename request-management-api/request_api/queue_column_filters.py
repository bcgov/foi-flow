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
    for key in ("queueOipc", "queuePhased", "queueRestricted"):
        values = args.getlist(key + "[]") + args.getlist(key)
        if values:
            if len(values) != 1 or values[0] not in ("true", "false"):
                raise ValueError("Invalid request flag")
            result[key] = values[0] == "true"
    return result


def filter_queue_columns(query, column_filters, *, ministry=False):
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
    # The dashboard shows missing flags as No. Access restrictions are
    # already part of the query. Only the endpoint selects the restriction scope.
    for key, field in (
        ("queueOipc", "isoipcreview"),
        ("queuePhased", "isphasedrelease"),
        ("queueRestricted", "isministryrestricted" if ministry else "isiaorestricted"),
    ):
        if key in column_filters:
            flag = projected[field]
            query = query.filter(flag.is_(True) if column_filters[key] else flag.is_not(True))
    return query
