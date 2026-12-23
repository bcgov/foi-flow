import { useCallback, useEffect, useMemo } from "react";
import SHA256 from "crypto-js/sha256";
import { batch } from "react-redux";
import { push } from "connected-react-router";
import { setQueueFilter, setQueueParams } from "../../../actions/FOI/foiRequestActions";
import { saveRequestQueuePageSize } from "../../../apiManager/services/FOI/foiUserPreferenceServices";

// The API projects applicants and representatives without their internal IDs.
// Scope the digest to the request and keep their names out of DOM data-id.
export const requestRowId = row => SHA256(JSON.stringify([
  row.id, row.ministryrequestid, row.foiopeninforequestid, row.version, row.requestType,
  row.firstName, row.lastName, row.onBehalfFirstName, row.onBehalfLastName,
  row.isiaorestricted, row.isministryrestricted, row.proactivedisclosurecategory, row.reportperiod,
  row.oiReceivedDate, row.publicationDate, row.oiAssignedTo
])).toString();

export const useRequestRowId = rows => useMemo(() => {
  // Masking and omitted fields can leave identical projections. Number only
  // these occurrences on the page, retaining the original API row objects.
  const counts = new Map();
  const ids = new Map();
  for (const row of rows || []) {
    const key = requestRowId(row);
    const count = counts.get(key) || 0;
    counts.set(key, count + 1);
    ids.set(row, count ? `${key}-${count}` : key);
  }
  return row => ids.get(row);
}, [rows]);

export const iaoRequestUrl = row => row.ministryrequestid
  ? `/foi/foirequests/${row.id}/ministryrequest/${row.ministryrequestid}`
  : `/foi/reviewrequest/${row.id}`;
export const ministryRequestUrl = row => row.ministryrequestid
  ? `/foi/ministryreview/${row.id}/ministryrequest/${row.ministryrequestid}` : null;

export const useRequestQueueNavigation = ({ rows, dispatch, getRequestUrl }) => {
  const getRowId = useRequestRowId(rows);
  const openRequestInNewTab = useCallback(row => {
    const url = getRequestUrl(row);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }, [getRequestUrl]);
  const getRowFromMouseEvent = useCallback(event => {
    const rowId = event.target?.closest?.(".MuiDataGrid-row")?.dataset.id;
    if (!rowId) return null;
    return rows.find(row => getRowId(row) === rowId) || null;
  }, [rows, getRowId]);
  const renderReviewRequest = useCallback((e, event) => {
    const url = getRequestUrl(e.row);
    if (!url) return;
    if (event?.ctrlKey || event?.metaKey) { openRequestInNewTab(e.row); return; }
    dispatch(push(url));
  }, [dispatch, getRequestUrl, openRequestInNewTab]);
  const handleRowMouseDown = useCallback(event => {
    if (event.button === 1 && getRowFromMouseEvent(event)) event.preventDefault();
  }, [getRowFromMouseEvent]);
  const handleRowAuxClick = useCallback(event => {
    if (event.button !== 1) return;
    const row = getRowFromMouseEvent(event);
    if (!row) return;
    event.preventDefault();
    openRequestInNewTab(row);
  }, [getRowFromMouseEvent, openRequestInNewTab]);
  return { getRowId, renderReviewRequest, handleRowMouseDown, handleRowAuxClick };
};

export const useRequestQueuePaging = ({ workspace, queueParams, rowsState, requestFilter, dispatch }) => {
  const { columnPreferences, supported, persistPageSize, sortPreferences, sortModel } = workspace;
  const pageSize = Number(columnPreferences.pageSize ?? rowsState?.pageSize) || 100;
  const page = rowsState?.page || 0;
  const pageSizeReady = !columnPreferences.canPersist || Number(rowsState?.pageSize) === pageSize;
  useEffect(() => {
    if (!pageSizeReady) dispatch(setQueueParams({ ...queueParams, rowsState: { ...rowsState, page: 0, pageSize } }));
  }, [pageSizeReady, dispatch, queueParams, rowsState, pageSize]);
  const requestFilterChange = useCallback(filter => {
    if (filter === requestFilter) return;
    batch(() => {
      dispatch(setQueueParams({ ...queueParams, rowsState: { ...rowsState, page: 0 } }));
      dispatch(setQueueFilter(filter));
    });
  }, [requestFilter, dispatch, queueParams, rowsState]);
  const changeSort = sortPreferences.changeSort;
  const handleSortChange = useCallback(model => {
    if (!model) return;
    if (supported) { changeSort(model); return; }
    if (!model.length) return;
    dispatch(setQueueParams({ ...queueParams, sortModel: model }));
  }, [supported, changeSort, dispatch, queueParams]);
  const handlePageChange = useCallback(newPage => {
    dispatch(setQueueParams({ ...queueParams, rowsState: { ...rowsState, page: newPage } }));
  }, [dispatch, queueParams, rowsState]);
  const handlePageSizeChange = useCallback(newPageSize => {
    const size = Number(newPageSize);
    if (size === pageSize || ![10, 20, 50, 100].includes(size)) return;
    if (supported) persistPageSize(newPageSize);
    else dispatch(saveRequestQueuePageSize(newPageSize));
    dispatch(setQueueParams({ ...queueParams, rowsState: { ...rowsState, page: 0, pageSize: size } }));
  }, [dispatch, queueParams, rowsState, supported, persistPageSize, pageSize]);
  const gridSortModel = useMemo(() => supported ? sortModel : [sortModel[0]], [supported, sortModel]);
  return { pageSize, page, pageSizeReady, requestFilterChange, handleSortChange, handlePageChange, handlePageSizeChange, gridSortModel };
};
