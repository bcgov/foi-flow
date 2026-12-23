"""Bounded, read-only export of the already authorized and sorted dashboard query."""
from threading import BoundedSemaphore
from types import SimpleNamespace

MAX_EXPORT_ROWS = 5000
export_slot = BoundedSemaphore(1)  # Per API process, not a cluster-wide limit.


class ExportTooLarge(Exception):
    pass


def queue_page(query, page, size, export):
    if not export:
        return query.paginate(page=page, per_page=size)
    rows = query.limit(MAX_EXPORT_ROWS + 1).all()
    if len(rows) > MAX_EXPORT_ROWS:
        raise ExportTooLarge()
    return SimpleNamespace(items=rows, total=len(rows), page=1, pages=int(bool(rows)),
                           prev_num=None, next_num=None, has_next=False, has_prev=False)
