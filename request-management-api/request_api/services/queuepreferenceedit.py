"""Apply explicit v1 queue changes to the locked document, preserving unknown fields."""

from math import isfinite


class PreferenceConflict(Exception):
    """Another edit superseded a failed save before it could be retried."""


_IAO = {"intake", "processing", "flex", "oi"}
_EVENT = {"iaoEvent", "ministryEvent"}
_QUEUES = _IAO | _EVENT | {"ministry"}
_LAYOUTS = _QUEUES | {
    "iaoAdvancedIntake", "iaoAdvancedProcessing", "iaoAdvancedFlex", "iaoAdvancedOi",
    "iaoHistorical", "ministryAdvanced", "iaoKeyword",
}
_SIZES = (10, 20, 50, 100)


def _require(valid):
    if not valid:
        raise ValueError("Invalid queue preference edit")


def _tab(queue, tab):
    return queue in _QUEUES and (tab in ("myRequests", "All", "watchingRequests")
                                 or (tab == "unassignedRequests" and queue in _IAO))


def _name(value):
    return isinstance(value, str) and bool(value.strip()) and "\0" not in value


def _filters(value):
    _require(isinstance(value, dict) and value)
    for key, item in value.items():
        if key in ("states", "types"):
            if item is None:
                continue
            _require(isinstance(item, list) and len(item) <= 64 and
                     all(_name(v) and len(v) <= 100 for v in item))
            if key == "types":
                _require(all(v in ("General", "Personal", "Proactive Disclosure") for v in item))
        else:
            _require(key in ("queueOipc", "queuePhased", "queueRestricted") and
                     (item is None or isinstance(item, bool)))


def _validate(change):
    _require(isinstance(change, dict) and len(change) == 1)
    kind, value = next(iter(change.items()))
    if kind == "pageSize":
        _require(type(value) is int and value > 0)
        return
    _require(isinstance(value, dict) and len(value) == 1)
    key, fields = next(iter(value.items()))
    if kind == "lastTabs":
        _require(_tab(key, fields))
        return
    parent, separator, tab = key.partition(":")
    _require(kind == "columnLayouts" and (_tab(parent, tab) if separator else key in _LAYOUTS))
    _require(isinstance(fields, dict) and fields)
    for field, setting in fields.items():
        if field in ("visibility", "widths"):
            _require(isinstance(setting, dict) and setting)
            for column, item in setting.items():
                _require(_name(column))
                if item is not None:
                    _require(isinstance(item, bool) if field == "visibility" else
                             type(item) in (int, float) and 0 < item <= 4096 and isfinite(item))
        elif field == "order":
            _require(setting is None or (isinstance(setting, list) and setting and all(map(_name, setting))))
        elif field == "sortModel":
            if setting is not None:
                _require(isinstance(setting, list) and len(setting) == 1 and isinstance(setting[0], dict))
                sort = setting[0]
                _require(set(sort) == {"field", "sort"} and _name(sort["field"]) and sort["sort"] in ("asc", "desc"))
        elif field == "wrapText":
            _require(setting is None or setting is True)
        elif field == "pageSize":
            _require(separator and type(setting) is int and setting in _SIZES)
        elif field == "numericAlignment":
            _require(separator and setting in ("left", "right"))
        elif field == "columnFilters":
            _require(separator and parent in ("intake", "processing", "flex", "ministry"))
            _filters(setting)
        else:
            raise ValueError("Unsupported queue setting")


def _record(value):
    return dict(value) if isinstance(value, dict) else {}


def _page_size(value, fallback=100, scoped=False):
    # The editor reads legacy numeric strings and displays 100 for a missing
    # or invalid shared size. Compare that effective value on a guarded retry.
    if isinstance(value, (int, float, str)) and not isinstance(value, bool):
        try:
            number = float(value)
            if number.is_integer() and number > 0 and (not scoped or number in _SIZES):
                return int(number)
        except (OverflowError, ValueError):
            pass
    return fallback


def _materialize(queue, key):
    # Mirror legacy inheritance on the server, where the latest parent is known.
    # An existing empty or malformed child never re-inherits from its parent.
    layouts = _record(queue.get("columnLayouts"))
    queue["columnLayouts"] = layouts
    parent, separator, _ = key.partition(":")
    if not separator:
        return
    layout = _record(layouts.get(key, layouts.get(parent)))
    fallback = 100 if parent in _EVENT else queue.get("pageSize")
    layout["pageSize"] = _page_size(layout.get("pageSize"), _page_size(fallback, scoped=True), scoped=True)
    layouts[key] = layout


def _merge(current, change, expected):
    """Null removes a leaf. Arrays (including order and sort) are indivisible."""
    result = _record(current)
    if expected is not None:
        _require(isinstance(expected, dict) and expected.keys() == change.keys())
    for key, value in change.items():
        old = result.get(key)
        if isinstance(value, dict):
            prior = None if expected is None else expected[key]
            _require(expected is None or isinstance(prior, dict))
            value = _merge(old, value, prior) or None
            if key == "columnFilters" and value and all(
                    k in ("states", "types") and v == [] for k, v in value.items()):
                value = None
        elif expected is not None and old != expected[key] and old != value:
            raise PreferenceConflict()
        if value is None:
            result.pop(key, None)
        else:
            result[key] = value
    return result


def queue_edit(change, expected=None):
    _validate(change)

    def apply(preferences):
        queue = _record(preferences.get("requestQueue"))
        if "pageSize" in change and expected is not None:
            queue["pageSize"] = _page_size(queue.get("pageSize"))
        if "columnLayouts" in change:
            _materialize(queue, next(iter(change["columnLayouts"])))
        return {**preferences, "requestQueue": _merge(queue, change, expected)}

    return apply
