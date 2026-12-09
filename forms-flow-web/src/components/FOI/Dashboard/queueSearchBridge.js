import {
  setQueueParams, setAdvancedSearchParams, setHistoricalSearchParams,
  setAdvancedSearchFilter, setShowAdvancedSearch, setShowEventQueue,
  setShowKeywordSearch, setResumeDefaultSorting
} from "../../../actions/FOI/foiRequestActions";

// Keep Enter and Apply Search on the same validation/submission path.
// The description input is a keyword-chip editor, not a plain search field.
export const handleAdvancedSearchEnter = (event, { keywordsMode, draft, disabled, addKeyword, submit }) => {
  if (event.key !== "Enter" || event.isComposing || event.nativeEvent?.isComposing ||
      event.keyCode === 229 || event.nativeEvent?.keyCode === 229 || event.altKey || event.shiftKey) return;
  event.preventDefault();
  if (event.repeat) return;
  if (keywordsMode && draft.trim()) {
    addKeyword();
    return;
  }
  if ((!keywordsMode || event.ctrlKey || event.metaKey) && !disabled) submit();
};

const isCurrentQueue = (state, userDetail) => {
  const current = state.user?.userDetail;
  const request = state.foiRequests;
  return Boolean(userDetail?.preferred_username && current?.preferred_username === userDetail.preferred_username &&
    (!userDetail.sub || !current.sub || current.sub === userDetail.sub) && request &&
    !request.showAdvancedSearch && !request.showEventQueue && !request.showKeywordSearch);
};

// Read the latest Redux state at dispatch time. A pending keystroke must
// not restore an older filter's pagination or undo a preference update.
export const applyQueueSearchText = (store, userDetail, text) => {
  const state = store.getState();
  if (!isCurrentQueue(state, userDetail)) return false;
  const queueParams = state.foiRequests.queueParams || {};
  const keyword = text.trim();
  if ((queueParams.keyword || "") !== keyword) {
    store.dispatch(setQueueParams({ ...queueParams, keyword,
      rowsState: { ...queueParams.rowsState, page: 0 } }));
  }
  return true;
};

export const buildRequestIdSearchParams = (text, userId, previous, { historical = false, includeHistorical = false } = {}) => {
  const keyword = text.trim();
  if (!keyword || !userId) return null;
  const pageSize = Number(previous?.size);
  // ID Number is the existing Advanced Search contract in both roles.
  // Explicitly clear old criteria so a previous date/state/public-body
  // restriction cannot silently exclude the request the caller reads out.
  return {
    search: "idnumber", keywords: [keyword], requestState: [], requestType: [],
    requestFlags: [], requestStatus: [], dateRangeType: null, fromDate: null,
    toDate: null, publicBodies: [], page: 1,
    size: [10, 20, 50, 100].includes(pageSize) ? pageSize : 100,
    sort: historical ? [{ field: "receivedDate", sort: "desc" }] : [
      { field: "currentState", sort: "desc" },
      ...(includeHistorical ? [{ field: "receivedDateUF", sort: "desc" }] : [])
    ],
    userId
  };
};

// Called only from an explicit user action (the button or Ctrl/Meta+Enter).
// Reuse the existing role-aware Advanced Search mount/restore behaviour;
// do not issue an extra queue fetch or bypass API authorization.
export const openRequestIdSearch = (store, userDetail, text, includeHistorical = false) => {
  const state = store.getState();
  if (!text.trim() || !isCurrentQueue(state, userDetail)) return false;
  const request = state.foiRequests;
  const current = buildRequestIdSearchParams(text, userDetail.preferred_username,
    request.foiAdvancedSearchParams, { includeHistorical });
  if (!applyQueueSearchText(store, userDetail, text)) return false;
  store.dispatch(setAdvancedSearchParams(current));
  if (includeHistorical) {
    store.dispatch(setHistoricalSearchParams(buildRequestIdSearchParams(text, userDetail.preferred_username,
      request.foiHistoricalSearchParams, { historical: true })));
    store.dispatch(setAdvancedSearchFilter("foimod"));
  }
  store.dispatch(setResumeDefaultSorting(false));
  store.dispatch(setShowKeywordSearch(false));
  store.dispatch(setShowEventQueue(false));
  store.dispatch(setShowAdvancedSearch(true));
  return true;
};
