import { useLayoutEffect, useMemo, useReducer } from "react";

const emptyRows = [];

// Use the same immutable request for dispatch and result ownership. The
// session and queue distinguish views that can send identical HTTP params.
// A remount gets a new owner even if the criteria have not changed.
export function useRequestQueuePage({ dispatch, fetchPage, requestQueue, ready, queueSession, queueKey,
  page, pageSize, mapSort, sortModel, filterFields, keyword, requestFilter, username, columnFilters }) {
  const [attempt, retry] = useReducer(count => count + 1, 0);
  const scope = useMemo(() => ({
    queueSession, queueKey,
    // The grid starts at zero, the API at one.
    args: [page + 1, pageSize, mapSort(sortModel), filterFields, keyword, requestFilter, username, columnFilters]
  }), [queueSession, queueKey, page, pageSize, mapSort, sortModel, filterFields, keyword, requestFilter, username, columnFilters]);

  useLayoutEffect(() => {
    if (ready) return dispatch(fetchPage(...scope.args, scope));
  }, [dispatch, fetchPage, ready, scope, attempt]);

  const status = ready && requestQueue?.scope === scope ? requestQueue.status : null;
  const loaded = status === "loaded";
  return {
    loaded,
    rows: loaded ? requestQueue.data : emptyRows,
    rowCount: loaded ? requestQueue.meta.total : 0,
    retry: status === "failed" ? retry : undefined
  };
}
