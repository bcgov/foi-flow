import { useCallback, useEffect, useMemo } from "react";
import { batch } from "react-redux";
import { push } from "connected-react-router";
import { setQueueFilter, setQueueParams } from "../../../actions/FOI/foiRequestActions";
import { saveRequestQueuePageSize } from "../../../apiManager/services/FOI/foiUserPreferenceServices";

export const requestRowId = row => `${row.idNumber}-${row.id}`;
export const iaoRequestUrl = row => row.ministryrequestid
  ? `/foi/foirequests/${row.id}/ministryrequest/${row.ministryrequestid}`
  : `/foi/reviewrequest/${row.id}`;
export const ministryRequestUrl = row => row.ministryrequestid
  ? `/foi/ministryreview/${row.id}/ministryrequest/${row.ministryrequestid}` : null;

export const useRequestQueueNavigation = ({ rows, dispatch, getRequestUrl }) => {
  const openRequestInNewTab = useCallback(row => {
    const url = getRequestUrl(row);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }, [getRequestUrl]);
  const getRowFromMouseEvent = useCallback(event => {
    const rowId = event.target?.closest?.(".MuiDataGrid-row")?.dataset.id;
    if (!rowId) return null;
    return rows.find(row => String(requestRowId(row)) === rowId) || null;
  }, [rows]);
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
  return { renderReviewRequest, handleRowMouseDown, handleRowAuxClick };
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
