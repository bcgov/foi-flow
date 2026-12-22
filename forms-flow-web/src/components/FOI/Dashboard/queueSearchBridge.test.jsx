import React from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { createStore, applyMiddleware } from "redux";
import foiRequests from "../../../modules/FOI/foiRequestsReducer";
import { setQueueParams, setQueueFilter, setAdvancedSearchParams, setHistoricalSearchParams } from "../../../actions/FOI/foiRequestActions";
import { handleAdvancedSearchEnter, buildRequestIdSearchParams, openRequestIdSearch, applyQueueSearchText } from "./queueSearchBridge";
import QueueSearchInput from "./QueueSearchInput";

const user = { sub: "test-user", preferred_username: "analyst" };
const makeStore = () => {
  const thunk = ({ dispatch, getState }) => next => action =>
    typeof action === "function" ? action(dispatch, getState) : next(action);
  const store = createStore((state, action) => ({
    user: state?.user || { userDetail: user },
    foiRequests: foiRequests(state?.foiRequests, action),
    userPreferences: state?.userPreferences || { preferences: { requestQueue: { pageSize: 20 } } }
  }), applyMiddleware(thunk));
  return store;
};
const key = (overrides = {}) => ({ key: "Enter", preventDefault: jest.fn(), ...overrides });
const handlers = (overrides = {}) => ({ keywordsMode: false, draft: "EDU-2026-00001", disabled: false,
  addKeyword: jest.fn(), submit: jest.fn(), ...overrides });

test("plain Enter submits exactly once using the existing search handler", () => {
  const event = key(), options = handlers();
  handleAdvancedSearchEnter(event, options);
  expect(event.preventDefault).toHaveBeenCalledTimes(1);
  expect(options.submit).toHaveBeenCalledTimes(1);
  expect(options.addKeyword).not.toHaveBeenCalled();
});
test("disabled search, repeat, IME composition and non-Enter do not submit", () => {
  const options = handlers({ disabled: true });
  handleAdvancedSearchEnter(key(), options);
  const enabled = { ...options, disabled: false };
  for (const event of [key({ repeat: true }), key({ nativeEvent: { isComposing: true } }), key({ keyCode: 229 }), key({ key: "Escape" })]) {
    handleAdvancedSearchEnter(event, enabled);
  }
  expect(options.submit).not.toHaveBeenCalled();
});
test("description Enter adds a chip; Ctrl+Enter submits after the draft is empty", () => {
  const options = handlers({ keywordsMode: true, draft: "one phrase" });
  handleAdvancedSearchEnter(key(), options);
  handleAdvancedSearchEnter(key({ ctrlKey: true }), options);
  expect(options.addKeyword).toHaveBeenCalledTimes(2);
  expect(options.submit).not.toHaveBeenCalled();
  handleAdvancedSearchEnter(key(), { ...options, draft: "" });
  expect(options.submit).not.toHaveBeenCalled();
  handleAdvancedSearchEnter(key({ ctrlKey: true }), { ...options, draft: "" });
  expect(options.submit).toHaveBeenCalledTimes(1);
});
test("the ID lookup starts on page one without stale search criteria", () => {
  const params = buildRequestIdSearchParams(" EDU-2026-00001 ", "analyst", { size: 50, requestState: ["Closed"] }, { includeHistorical: true });
  expect(params).toMatchObject({ search: "idnumber", keywords: ["EDU-2026-00001"], page: 1, size: 50, requestState: [], requestType: [], requestFlags: [], requestStatus: [], publicBodies: [], fromDate: null, toDate: null, dateRangeType: null, userId: "analyst" });
  expect(params.sort).toEqual([{ field: "currentState", sort: "desc" }, { field: "receivedDateUF", sort: "desc" }]);
  expect(buildRequestIdSearchParams("  ", "analyst", {})).toBeNull();
});
test.each([true, false])("role-specific handoff preserves queue filter and preferences (IAO=%s)", includeHistorical => {
  const store = makeStore();
  store.dispatch(setQueueFilter("watchingRequests"));
  store.dispatch(setQueueParams({ keyword: "old", rowsState: { page: 2, pageSize: 20 }, sortModel: [{ field: "axisRequestId", sort: "asc" }] }));
  store.dispatch(setAdvancedSearchParams({ keywords: ["prior"], requestState: ["Closed"], publicBodies: ["EDU"], size: 50 }));
  store.dispatch(setHistoricalSearchParams({ keywords: ["prior historic"], size: 10 }));
  const before = store.getState();
  expect(openRequestIdSearch(store, user, "EDU-2026-00001", includeHistorical)).toBe(true);
  const after = store.getState();
  expect(after.foiRequests.queueFilter).toBe("watchingRequests");
  expect(after.foiRequests.queueParams).toEqual({ ...before.foiRequests.queueParams, keyword: "EDU-2026-00001", rowsState: { page: 0, pageSize: 20 } });
  expect(after.userPreferences).toBe(before.userPreferences);
  expect(after.foiRequests.showAdvancedSearch).toBe(true);
  expect(after.foiRequests.foiAdvancedSearchParams).toMatchObject({ keywords: ["EDU-2026-00001"], requestState: [], publicBodies: [], size: 50 });
  if (includeHistorical) expect(after.foiRequests.foiHistoricalSearchParams).toMatchObject({ keywords: ["EDU-2026-00001"], page: 1, size: 10, sort: [{ field: "receivedDate", sort: "desc" }] });
  else expect(after.foiRequests.foiHistoricalSearchParams).toBe(before.foiRequests.foiHistoricalSearchParams);
  expect(applyQueueSearchText(store, user, "stale queued text")).toBe(false);
});
test("blank and stale-account handoffs leave the store unchanged", () => {
  const store = makeStore();
  const before = store.getState();
  expect(openRequestIdSearch(store, user, " ", true)).toBe(false);
  expect(openRequestIdSearch(store, { ...user, sub: "different-account" }, "EDU-2026-00001", true)).toBe(false);
  expect(store.getState()).toBe(before);
});
test("the ID button explains the queue text handoff and requires non-blank text", () => {
  const store = makeStore();
  const ui = render(<Provider store={store}><QueueSearchInput userDetail={user} /></Provider>);
  const input = ui.getByRole("textbox", { name: "Search in Queue" });
  const button = ui.getByRole("button", { name: "Advanced Search by Request ID" });
  expect(button.disabled).toBe(true);
  const help = ui.getByText(/Advanced Search uses the text in this box/);
  expect(input.getAttribute("aria-describedby")).toBe(help.id);
  expect(button.getAttribute("aria-describedby")).toBe(help.id);
  expect(button.getAttribute("aria-keyshortcuts")).toBe("Control+Enter Meta+Enter");
  fireEvent.change(input, { target: { value: "   " } });
  expect(button.disabled).toBe(true);
  fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
  expect(store.getState().foiRequests.showAdvancedSearch).toBe(false);
  fireEvent.change(input, { target: { value: " 2024-CTZ-1126 " } });
  expect(button.disabled).toBe(false);
  fireEvent.change(input, { target: { value: "" } });
  expect(button.disabled).toBe(true);
  ui.unmount();
});
test("Command+Enter transfers a trimmed partial ID without requiring a specific ID format", () => {
  const store = makeStore();
  const ui = render(<Provider store={store}><QueueSearchInput userDetail={user} /></Provider>);
  const input = ui.getByRole("textbox", { name: "Search in Queue" });
  fireEvent.change(input, { target: { value: " 1126 " } });
  fireEvent.keyDown(input, { key: "Enter", metaKey: true });
  expect(store.getState().foiRequests.foiAdvancedSearchParams).toMatchObject({
    search: "idnumber", keywords: ["1126"]
  });
  expect(store.getState().foiRequests.showAdvancedSearch).toBe(true);
  ui.unmount();
});
test("a pending typed ID is transferred immediately and the old debounce is cancelled", () => {
  jest.useFakeTimers();
  try {
    const store = makeStore();
    const ui = render(<Provider store={store}><QueueSearchInput userDetail={user} includeHistorical /></Provider>);
    const input = ui.getByRole("textbox", { name: "Search in Queue" });
    fireEvent.change(input, { target: { value: "EDU-2026-00001" } });
    expect(store.getState().foiRequests.queueParams.keyword).toBeNull();
    fireEvent.click(ui.getByRole("button", { name: "Advanced Search by Request ID" }));
    expect(store.getState().foiRequests.foiAdvancedSearchParams.keywords).toEqual(["EDU-2026-00001"]);
    expect(store.getState().foiRequests.showAdvancedSearch).toBe(true);
    const snapshot = store.getState();
    act(() => jest.advanceTimersByTime(1000));
    expect(store.getState()).toBe(snapshot);
    ui.unmount();
  } finally { jest.useRealTimers(); }
});
test("ordinary queue Enter filters the queue, Ctrl+Enter opens ID search", () => {
  jest.useFakeTimers();
  try {
    const store = makeStore();
    const ui = render(<Provider store={store}><QueueSearchInput userDetail={user} /></Provider>);
    const input = ui.getByRole("textbox", { name: "Search in Queue" });
    fireEvent.change(input, { target: { value: "EDU-2026-00001" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(store.getState().foiRequests.queueParams.keyword).toBe("EDU-2026-00001");
    expect(store.getState().foiRequests.showAdvancedSearch).toBe(false);
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    expect(store.getState().foiRequests.showAdvancedSearch).toBe(true);
    ui.unmount();
  } finally { jest.useRealTimers(); }
});
test("debounced filtering reads latest paging and cancels on unmount", () => {
  jest.useFakeTimers();
  try {
    const store = makeStore();
    const ui = render(<Provider store={store}><QueueSearchInput userDetail={user} /></Provider>);
    const input = ui.getByRole("textbox", { name: "Search in Queue" });
    fireEvent.change(input, { target: { value: "EDU-2026-00001" } });
    act(() => store.dispatch(setQueueParams({ ...store.getState().foiRequests.queueParams, rowsState: { page: 3, pageSize: 50 } })));
    act(() => jest.advanceTimersByTime(500));
    expect(store.getState().foiRequests.queueParams.rowsState).toEqual({ page: 0, pageSize: 50 });
    fireEvent.change(input, { target: { value: "another" } });
    ui.unmount();
    act(() => jest.advanceTimersByTime(500));
    expect(store.getState().foiRequests.queueParams.keyword).toBe("EDU-2026-00001");
  } finally { jest.useRealTimers(); }
});
