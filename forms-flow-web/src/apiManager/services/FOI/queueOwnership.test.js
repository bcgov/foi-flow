import { applyMiddleware, combineReducers, createStore } from "redux";
import thunk from "redux-thunk";
import axios from "axios";
import user from "../../../modules/userDetailReducer";
import foiRequests from "../../../modules/FOI/foiRequestsReducer";
import { _kc } from "../../../constants/tenantConstant";
import UserService from "../../../services/UserService";
import { getAssignToList } from "../../../helper/FOI/helper";
import { fetchFOIMinistryAssignedToList, fetchFOIFullAssignedToList } from "./foiMasterDataServices";
import { fetchFOIRequestListByPage, fetchFOIMinistryRequestListByPage } from "./foiRequestServices";

jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("../../endpoints", () => ({
  FOI_GET_REQUESTS_PAGE_API: "/iao", FOI_GET_MINISTRY_REQUESTS_PAGE_API: "/ministry",
  FOI_GET_ASSIGNEDTO_MINISTRYGROUP_LIST_API: "/assign/<govcode>",
  FOI_GET_ASSIGNEDTO_ALLGROUP_LIST_API: "/teams"
}));
jest.mock("../../endpoints/config", () => ({}));
jest.mock("../../../config", () => ({}));
jest.mock("../../../constants/constants", () => ({
  Keycloak_Client: "test", SESSION_SECURITY_KEY: Math.random().toString(), SESSION_LIFETIME: 600000
}));
jest.mock("../../../constants/tenantConstant", () => ({ _kc: {
  resourceAccess: { test: { roles: ["reader"] } }, init: jest.fn(), loadUserInfo: jest.fn(),
  logout: jest.fn(), updateToken: jest.fn()
} }));
jest.mock("date-holidays", () => class {});
jest.mock("../../../components/FOI/FOIRequest/utils", () => ({}));
jest.mock("./foiAttachmentServices", () => ({}));

const analyst = { sub: "first", preferred_username: "tester", groups: ["/Intake Team"] };
const nextAccount = { ...analyst, sub: "second" };
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
const queueRow = id => ({
  id, ministryrequestid: id, idNumber: "SYN-" + id, axisRequestId: "SYN-" + id,
  currentState: "Open", requestType: "general"
});
let calls;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  jest.clearAllMocks();
  calls = [];
  axios.get.mockImplementation((url, options) => new Promise((resolve, reject) => {
    calls.push({ url, options, reject, respond: (data, status = 200) => resolve({ status, data }),
      page: (id, bcgovcode) => resolve({ status: 200, data: {
        data: [{ ...queueRow(id), bcgovcode }], meta: { page: 1, pages: 1, total: 1 }
      } }) });
  }));
});

function dashboard() {
  const actions = [];
  const store = createStore(combineReducers({ user, foiRequests }),
    applyMiddleware(thunk, () => next => action => { actions.push(action); return next(action); }));
  const dispatch = store.dispatch;
  const set = (type, payload) => dispatch({ type, payload });
  set("SET_USER_DETAILS", analyst);
  set("SET_USER_ROLES", ["reader"]);
  set("SET_USER_AUTHORIZATION", true);
  set("SET_USER_AUTHENTICATION", true);
  const load = (ministry = false, name = "tester", refresh = false) =>
    dispatch((ministry ? fetchFOIMinistryRequestListByPage : fetchFOIRequestListByPage)(
      1, 100, undefined, ["idNumber"], "test", "All", name,
      { states: ["Open"], types: ["general"] }, { refresh }
    ));
  return { store, dispatch, set, load, state: () => store.getState().foiRequests,
    errors: () => actions.filter(action => action.type === "ERROR").map(a => a.payload),
    writes: () => actions.filter(action => ["CLEAR_REQUEST_DETAILS", "CLEAR_MINISTRYVIEWREQUEST_DETAILS"].includes(action.type)) };
}

test.each([false, true])("current page preserves all HTTP parameters and settles only its loader, Ministry %s", async ministry => {
  const x = dashboard();
  x.set("IS_LOADING", true);
  x.load(ministry);
  expect(calls[0]).toMatchObject({ url: ministry ? "/ministry" : "/iao", options: { timeout: 60000, params: {
    page: 1, size: 100, sortingitems: ["defaultSorting"], sortingorders: ["asc"],
    userid: "tester", filters: ["idNumber"], keyword: "test", additionalfilter: "All",
    queueStates: ["Open"], queueTypes: ["general"]
  } } });
  calls[0].page(1);
  await flush();
  expect(x.state()).toMatchObject({ isQueueLoading: false, isLoading: true });
});

test("a cold queue retires only the initial spinner even before the user opens Advanced Search", async () => {
  const x = dashboard();
  expect(x.state().isLoading).toBe(true);
  x.load();
  calls[0].page(2);
  await flush();
  expect(x.state().isLoading).toBe(false);
});

test.each(["ECONNABORTED", "ERR_NETWORK", "empty"])("one current %s error and successful manual retry", async code => {
  const x = dashboard();
  x.load();
  x.set("IS_LOADING", true);
  if (code === "empty") calls[0].respond(null);
  else calls[0].reject({ code });
  await flush();
  expect(x.errors()).toEqual(["Error Handling API"]);
  expect(x.state()).toMatchObject({ isQueueLoading: false, isLoading: true });
  x.load(false, "tester", true);
  calls[1].page(2);
  await flush();
  expect(x.state().foiRequestsList.data[0].id).toBe(2);
});

test.each(["logout", "revoked", "details", "roles"])("%s clears both lists and prevents a late write even after restoration", async change => {
  const x = dashboard();
  x.load();
  calls[0].page(1);
  await flush();
  x.load(true);
  calls[1].page(2, "SYN");
  await flush();
  calls[2].respond([{ id: "first" }]);
  await flush();
  x.load();
  const [type, value] = { logout: ["SET_USER_AUTHENTICATION", false], revoked: ["SET_USER_AUTHORIZATION", false],
    details: ["SET_USER_DETAILS", nextAccount], roles: ["SET_USER_ROLES", ["other"]] }[change];
  x.set(type, value);
  expect(x.state().foiRequestsList).toBeNull();
  expect(x.state().foiMinistryRequestsList).toEqual([]);
  expect(x.state().foiMinistryAssignedToList).toEqual([]);
  x.set(type, { logout: true, revoked: true, details: analyst, roles: ["reader"] }[change]);
  calls[3].page(99);
  await flush();
  expect(x.state().foiRequestsList).toBeNull();
  expect(x.writes()).toHaveLength(2);
});

test("cross-endpoint replacement and stale release cannot clear the new owner", async () => {
  const x = dashboard();
  const release = x.load(true);
  x.load();
  release?.();
  calls[0].page(5, "SYN");
  await flush();
  expect(calls).toHaveLength(2);
  expect(x.state().isQueueLoading).toBe(true);
  calls[1].page(9);
  await flush();
  expect(x.state().foiRequestsList.data[0].id).toBe(9);
});

test.each(["failure", "success"])("unmount suppresses a pending %s without a replacement", async result => {
  const x = dashboard();
  const release = x.load();
  release?.();
  result === "failure" ? calls[0].reject({ code: "ERR_NETWORK" }) : calls[0].page(8);
  await flush();
  expect(x.writes()).toHaveLength(0);
  expect(x.errors()).toEqual([]);
  expect(x.state().isQueueLoading).toBe(false);
});

test.each(["unmount", "account", "role", "replacement", "logout", "failure"])("a delayed Ministry lookup is inert after %s", async change => {
  const x = dashboard();
  const release = x.load(true);
  calls[0].page(1, "SYN");
  await flush();
  expect(calls[1].url).toBe("/assign/SYN");
  if (change === "account") x.set("SET_USER_DETAILS", nextAccount);
  else if (change === "role") x.set("SET_USER_ROLES", ["other"]);
  else if (change === "logout") x.set("SET_USER_AUTHENTICATION", false);
  else if (change === "replacement") x.load();
  else release?.();
  x.set("IS_LOADING", true);
  if (change === "failure") calls[1].reject({ code: "ERR_NETWORK" });
  else calls[1].respond([{ id: "old" }]);
  await flush();
  expect(x.state().foiMinistryAssignedToList).toEqual([]);
  expect(getAssignToList("SYN")).toEqual([]);
  expect(x.state().isLoading).toBe(true);
  expect(x.errors()).toEqual([]);
});

test.each(["role", "account"])("reuse only within a single Ministry owner, including a changed %s", async change => {
  const x = dashboard();
  x.load(true);
  calls[0].page(1, "SYN");
  await flush();
  calls[1].respond([{ id: "previous" }]);
  await flush();
  x.load(true);
  calls[2].page(1, "SYN");
  await flush();
  expect(calls).toHaveLength(3);
  expect(x.state().foiMinistryAssignedToList[0].id).toBe("previous");
  if (change === "role") x.set("SET_USER_ROLES", ["other"]);
  else x.set("SET_USER_DETAILS", nextAccount);
  x.load(true);
  calls[3].page(2, "SYN");
  await flush();
  expect(calls).toHaveLength(5);
  expect(getAssignToList("SYN")).toEqual([]);
  calls[4].respond([{ id: "current" }]);
  await flush();
  expect(x.state().foiMinistryAssignedToList[0].id).toBe("current");
});

test("the non-queue details lookup still calls back and ends its loader", async () => {
  const x = dashboard(), done = jest.fn();
  x.dispatch(fetchFOIMinistryAssignedToList("SYN", done));
  calls[0].respond([{ id: 7 }]);
  await flush();
  expect(done).toHaveBeenCalledWith(null, [{ id: 7 }]);
  expect(x.state().isLoading).toBe(false);
});

test("an obsolete full-team response cannot populate the current session cache", async () => {
  const x = dashboard();
  x.dispatch(fetchFOIFullAssignedToList());
  x.set("SET_USER_DETAILS", nextAccount);
  calls[0].respond([{ id: 7 }]);
  await flush();
  expect(getAssignToList("iao")).toEqual([]);
  expect(x.state().foiFullAssignedToList).toEqual([]);
});

test("independent stores, explicit refresh and stale login guards", async () => {
  const x = dashboard(), y = dashboard();
  x.load();
  y.load();
  x.load(false, "tester", true);
  x.load(false, "someone-else");
  expect(calls).toHaveLength(3);
  calls[2].page(3);
  calls[0].page(1);
  calls[1].page(2);
  await flush();
  expect(x.state().foiRequestsList.data[0].id).toBe(3);
  expect(y.state().foiRequestsList.data[0].id).toBe(2);
});

test("real sign-out revokes the queue before redirect", async () => {
  const x = dashboard();
  x.load();
  calls[0].page(1);
  await flush();
  let atExit;
  _kc.logout.mockImplementationOnce(() => { atExit = x.store.getState().user.isAuthenticated; });
  UserService.userLogout(x.dispatch);
  expect(atExit).toBe(false);
  expect(x.state().foiRequestsList).toBeNull();
});

test("real refresh failure revokes access, even with the redirect suspended", async () => {
  jest.useFakeTimers();
  const log = jest.spyOn(console, "log").mockImplementation(() => {});
  try {
    // This case intentionally ends a browser session. Isolate its one-shot
    // adapter and page service so other stores never inherit that logout.
    let service, adapter, fetchPage;
    jest.isolateModules(() => {
      service = require("../../../services/UserService").default;
      adapter = require("../../../constants/tenantConstant")._kc;
      fetchPage = require("./foiRequestServices").fetchFOIRequestListByPage;
      require("axios").get.mockImplementation(axios.get.getMockImplementation());
    });
    const x = dashboard();
    adapter.init.mockResolvedValue(true);
    adapter.loadUserInfo.mockResolvedValue(analyst);
    adapter.updateToken.mockRejectedValue(new Error("synthetic expiry"));
    await service.initKeycloak(x.store, () => {});
    await flush();
    x.dispatch(fetchPage(1, 100, undefined, ["idNumber"], "test", "All", "tester",
      { states: ["Open"], types: ["general"] }));
    calls[0].page(4);
    await flush();
    expect(x.state().foiRequestsList.data[0].id).toBe(4);
    jest.advanceTimersByTime(180000);
    await flush();
    expect(adapter.logout).toHaveBeenCalledTimes(1);
    expect(x.store.getState().user.isAuthenticated).toBe(false);
    expect(x.state().foiRequestsList).toBeNull();
  } finally {
    log.mockRestore();
    jest.useRealTimers();
  }
});

test.each([false, true])("loading and failure retire the previous result but keep controls, Ministry %s", async ministry => {
  const x = dashboard();
  const list = () => ministry ? x.state().foiMinistryRequestsList : x.state().foiRequestsList;
  const capabilities = { queueColumnFilters: true, queueFlagFilters: true, queueExportLimit: 5000 };
  x.load(ministry);
  calls[0].respond({ data: [queueRow(1)], meta: { ...capabilities, total: 1, page: 1, pages: 1 } });
  await flush();
  expect(list().data).toHaveLength(1);
  x.load(ministry);
  expect(list().data).toBeUndefined();
  expect(list()).toMatchObject({ status: "pending", meta: capabilities });
  calls[1].reject({ code: "ERR_NETWORK" });
  await flush();
  expect(list()).toMatchObject({ status: "failed", meta: capabilities });
  expect(list().data).toBeUndefined();
  expect(list().meta.total).toBeUndefined();
  expect(x.state().isQueueLoading).toBe(false);
  const release = x.load(ministry);
  calls[2].respond({ data: [], meta: { ...capabilities, total: 0, page: 1, pages: 0 } });
  await flush();
  expect(list()).toMatchObject({ status: "loaded", data: [], meta: { total: 0 } });
  release();
  expect(list().status).toBe("retired");
  expect(list().data).toBeUndefined();
});

test.each([
  { data: [] },
  { data: {}, meta: { page: 1, pages: 0, total: 0 } },
  { data: [], meta: { page: 1, pages: 1, total: 1 } },
  { data: [], meta: { page: 2, pages: 0, total: 0 } },
  { data: [null], meta: { page: 1, pages: 1, total: 1 } },
  { data: [{ id: 1 }], meta: { page: 1, pages: 1, total: 1 } }
])("rejects an invalid Ministry queue page %j", async data => {
  const x = dashboard();
  x.load(true);
  calls[0].respond(data);
  await flush();
  expect(x.errors()).toHaveLength(1);
  expect(x.writes()).toHaveLength(0);
  expect(x.state().isQueueLoading).toBe(false);
  expect(x.state().foiMinistryRequestsList.status).toBe("failed");
});

test.each([
  [true, { currentState: null }], [false, { currentState: "" }],
  [false, { requestType: null }], [true, { idNumber: "" }],
  [false, { axisRequestId: null }], [false, { ministryrequestid: -1 }],
  [true, { ministryrequestid: 0 }], [false, { ministryrequestid: "1" }],
  [false, { ministryrequestid: undefined }], [false, { ministryrequestid: null }],
  [false, { ministryrequestid: null, requestType: "G" }, 200, true],
  [false, { ministryrequestid: null, requestType: "PD", idNumber: "other" }, 200, true],
  [false, {}, 206]
].map(([ministry, fields, status = 200, oi = false]) => [ministry, fields, status, oi]))(
  "rejects non-actionable page before publishing, Ministry %s, row %j, HTTP %s, OI %s", async (ministry, invalid, status, oi) => {
  const x = dashboard();
  if (oi) x.set("SET_USER_DETAILS", { ...analyst, groups: ["/OI Team"] });
  x.load(ministry);
  const data = [queueRow(1), { ...queueRow(2), ...invalid }];
  calls[0].respond({ data, meta: { page: 1, pages: 1, total: 2 } }, status);
  await flush();
  expect(x.errors()).toHaveLength(1);
  expect(x.writes()).toHaveLength(0);
  expect(x.state().isQueueLoading).toBe(false);
  const page = ministry ? x.state().foiMinistryRequestsList : x.state().foiRequestsList;
  expect(page.status).toBe("failed");
  expect(page.data).toBeUndefined();
});

test.each([
  ["intake", { idNumber: "U-001", ministryrequestid: undefined }],
  ["intake", { idNumber: "U-001", ministryrequestid: undefined, axisRequestId: "" }],
  ["oi", { requestType: "PD", ministryrequestid: null, idNumber: "U-001", axisRequestId: null }],
  ["oi", { requestType: "PD", ministryrequestid: null }],
  ["intake", { requestType: "proactive disclosure", axisRequestId: "" }]
])("accepts legitimate %s identifier fallbacks %j", async (queueKey, fields) => {
  const x = dashboard();
  x.dispatch(fetchFOIRequestListByPage(1, 10, undefined, null, null, "All", "tester", null, { queueKey }));
  const data = [{ ...queueRow(1), ...fields }];
  calls[0].respond({ data, meta: { page: 1, pages: 1, total: 1 } });
  await flush();
  expect(x.state().foiRequestsList.data).toEqual(data);
  expect(x.errors()).toHaveLength(0);
});

test.each([true, false])("late success or failure cannot replace the latest page, latest success %s", async success => {
  const x = dashboard();
  x.load();
  calls[0].page(3);
  await flush();
  x.load();
  x.load();
  if (success) calls[2].page(2);
  else calls[2].reject({ code: "ECONNABORTED" });
  await flush();
  const latest = x.state().foiRequestsList;
  if (success) calls[1].reject({ code: "ERR_NETWORK" });
  else calls[1].page(1);
  await flush();
  expect(x.state().foiRequestsList).toBe(latest);
  expect(latest?.data?.[0]?.id).toBe(success ? 2 : undefined);
  expect(latest).toMatchObject({ status: success ? "loaded" : "failed" });
  expect(x.errors()).toHaveLength(success ? 0 : 1);
  expect(x.state().isQueueLoading).toBe(false);
});
