import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, combineReducers, applyMiddleware } from "redux";
import thunk from "redux-thunk";
import { Provider } from "react-redux";
import { httpGETRequest, httpPUTRequest } from "../../../apiManager/httpRequestHandler";
import { setUserPreferences } from "../../../actions/FOI/userPreferenceActions";
import { saveFilteredQueuePageSize } from "../../../apiManager/services/FOI/foiUserPreferenceServices";
import foiRequests from "../../../modules/FOI/foiRequestsReducer";
import userPreferences from "../../../modules/FOI/userPreferencesReducer";
import Intake from "./IAO/Queue";
import Ministry from "./Ministry/Queue";

jest.mock("../../../apiManager/httpRequestHandler", () => ({ httpGETRequest: jest.fn(), httpPUTRequest: jest.fn() }));
jest.mock("../../../apiManager/endpoints", () => ({
  FOI_GET_REQUESTS_PAGE_API: "/iao", FOI_GET_MINISTRY_REQUESTS_PAGE_API: "/ministry", FOI_USER_PREFERENCES: "/prefs"
}));
jest.mock("../../../constants/tenantConstant", () => ({ _kc: {} }));
jest.mock("../../../apiManager/services/FOI/foiAttachmentServices", () => ({}));
jest.mock("../FOIRequest/utils", () => ({}));
jest.mock("./queueWorkbook", () => ({}));
jest.mock("./QueueColumnSettings", () => ({ filterControl, workspaceSummary }) => <>
  <h2>{workspaceSummary}</h2>{filterControl}
</>);
jest.mock("@mui/x-data-grid", () => ({
  GridOverlay: "div", DataGrid: ({ rows }) => <>{rows.map(row => <span key={row.id}>{row.idNumber}</span>)}</>
}));

const userDetail = { sub: "fixture", preferred_username: "fixture", groups: ["/Intake Team"] };
const tableInfo = {
  queueKey: "intake", columns: [{ field: "idNumber", headerName: "ID" }],
  sort: [{ field: "idNumber", sort: "asc" }]
};
const user = () => ({ isAuthenticated: true, isAuthorized: true, userDetail });
const documentFor = requestQueue => ({ schemaVersion: 1, preferences: { requestQueue } });
const view = (store, Queue) => render(<Provider store={store}><Queue userDetail={userDetail} tableInfo={tableInfo} /></Provider>);
const retry = () => screen.queryByRole("button", { name: "Retry saving tab" });
const click = async target => act(async () => { fireEvent.click(target); });
const pages = () => httpGETRequest.mock.calls.filter(([url]) => url !== "/prefs");
let store, warn;

beforeEach(() => {
  warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  store = createStore(combineReducers({ user, userPreferences, foiRequests }), applyMiddleware(thunk));
  store.dispatch(setUserPreferences(documentFor({ pageSize: 100 })));
  httpGETRequest.mockReset().mockImplementation(async (url, query) => url === "/prefs"
    ? { data: documentFor(store.getState().userPreferences.preferences.requestQueue) }
    : { status: 200, data: {
      data: [{ id: 1, idNumber: "SYN-" + query.additionalfilter, axisRequestId: "SYN-1",
        currentState: "Open", requestType: "general", ministryrequestid: 1 }],
      meta: { page: 1, pages: 1, total: 1, queueExportLimit: 5000, queueColumnFilters: true, queueFlagFilters: true }
    } });
  httpPUTRequest.mockReset().mockImplementation(async (_url, payload) => ({ data: payload }));
});

afterEach(() => warn.mockRestore());

test.each([["intake", Intake], ["ministry", Ministry]])("%s keeps a failed choice through navigation and retries without querying rows", async (key, Queue) => {
  httpPUTRequest.mockRejectedValueOnce({ response: { status: 500 } });
  const first = view(store, Queue);
  await screen.findByText("SYN-myRequests");
  await click(screen.getByText("WATCHING REQUESTS"));
  expect(screen.getByText("SYN-watchingRequests")).toBeVisible();
  expect(screen.getAllByText(/queue tab could not be saved/i)).toHaveLength(1);
  expect(screen.getByText(/queue tab could not be saved/i)).toHaveAttribute("role", "status");
  expect(store.getState().userPreferences.preferences.requestQueue.lastTabs).toBeUndefined();
  expect(pages()).toHaveLength(2);
  await act(async () => { await store.dispatch(saveFilteredQueuePageSize(key + ":All", 20)); });
  expect(retry()).toBeEnabled();
  first.unmount();
  view(store, Queue);
  await screen.findByText("SYN-watchingRequests");
  const prior = pages().length;
  retry().focus();
  await click(retry());
  expect(retry()).toBeNull();
  expect(document.activeElement.id).toBe("watchingRequests");
  expect(pages()).toHaveLength(prior);
  expect(httpPUTRequest).toHaveBeenCalledTimes(3);
  expect(store.getState().userPreferences.preferences.requestQueue).toMatchObject({
    lastTabs: { [key]: "watchingRequests" }, columnLayouts: { [key + ":All"]: { pageSize: 20 } }
  });
});

test("a delayed failure and a stale retry cannot replace a later selection", async () => {
  let fail;
  httpPUTRequest.mockRejectedValueOnce(new Error("offline"))
    .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
  view(store, Intake);
  await screen.findByText("SYN-myRequests");
  await click(screen.getByText("WATCHING REQUESTS"));
  await click(retry());
  expect(retry()).toBeNull();
  await click(screen.getByText("MY TEAM'S REQUESTS"));
  await click(screen.getByText("UNASSIGNED REQUESTS"));
  await act(async () => { fail(new Error("delayed")); });
  expect(screen.getByText("SYN-unassignedRequests")).toBeVisible();
  expect(retry()).toBeNull();
  expect(pages()).toHaveLength(4);
  expect(store.getState().userPreferences.preferences.requestQueue.lastTabs.intake).toBe("unassignedRequests");
});

test("a delayed tab save cannot publish a failure to a replacement login", async () => {
  let fail;
  httpPUTRequest.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
  const first = view(store, Intake);
  await screen.findByText("SYN-myRequests");
  await click(screen.getByText("WATCHING REQUESTS"));
  first.unmount();
  store.dispatch({ type: "SET_USER_AUTHENTICATION", payload: false });
  store.dispatch(setUserPreferences(documentFor({ pageSize: 100, lastTabs: { intake: "All" } })));
  await act(async () => { fail(new Error("delayed")); });
  view(store, Intake);
  await screen.findByText("SYN-All");
  expect(retry()).toBeNull();
  expect(httpPUTRequest).toHaveBeenCalledTimes(1);
});
