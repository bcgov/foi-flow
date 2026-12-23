import { applyMiddleware, combineReducers, createStore } from "redux";
import thunk from "redux-thunk";

jest.mock("../constants/constants", () => ({ Keycloak_Client: "queue" }));
jest.mock("../config", () => ({}));
jest.mock("../apiManager/endpoints/config", () => ({}));
jest.mock("../apiManager/endpoints", () => ({}));
jest.mock("../apiManager/httpRequestHandler", () => ({ httpGETRequest: jest.fn(), httpPUTRequest: jest.fn() }));
jest.mock("../apiManager/services/FOI/foiAttachmentServices", () => ({}));
jest.mock("../helper/FOI/helper", () => ({ isIntakeTeam: () => true, encrypt: () => "legacy" }));
jest.mock("../constants/tenantConstant", () => ({ _kc: {
  authenticated: true, init: jest.fn(async () => true), logout: jest.fn(),
  loadUserInfo: jest.fn(), updateToken: jest.fn(async () => true),
  tokenParsed: { sid: "same-sign-in", sub: "session-actor", identity_provider: "idir",
    preferred_username: "analyst", foi_preferred_username: "analyst",
    groups: ["/Intake Team", "/Other"], role: ["reader", "IAORestrictedFilesManager"] },
  resourceAccess: { queue: { roles: ["reader", "manager"] } }
} }));

const profile = { sub: "session-actor", preferred_username: "analyst", groups: ["/Intake Team"] };
const next = { ...profile, sub: "replacement", preferred_username: "next" };
const preference = pageSize => ({ preferences: { requestQueue: { pageSize } } });
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
function hold(mock) {
  let complete;
  mock.mockImplementationOnce(() => new Promise(resolve => { complete = data => resolve({ data }); }));
  return data => complete(data);
}

let store, service, kc, http, prefs;
const state = () => store.getState();
const set = (type, payload) => store.dispatch({ type, payload });

beforeEach(async () => {
  jest.resetModules();
  jest.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  kc = require("../constants/tenantConstant")._kc;
  kc.loadUserInfo.mockResolvedValue(profile);
  service = require("./UserService").default;
  http = require("../apiManager/httpRequestHandler");
  prefs = require("../apiManager/services/FOI/foiUserPreferenceServices");
  store = createStore(combineReducers({
    user: require("../modules/userDetailReducer").default,
    foiRequests: require("../modules/FOI/foiRequestsReducer").default,
    notifications: require("../modules/FOI/foiNotificationsReducer").default,
    userPreferences: require("../modules/FOI/userPreferencesReducer").default
  }), applyMiddleware(thunk));
  await service.initKeycloak(store, () => set("SET_USER_AUTHENTICATION", true));
  await flush();
  expect(state().user.isAuthenticated).toBe(true);
});

afterEach(() => {
  service.userLogout(store.dispatch);
  jest.useRealTimers();
});

test.each(["storage", "pageshow", "focus", "visibilitychange"])("a missed logout is checked on %s", event => {
  const generation = state().foiRequests.queueSession;
  sessionStorage.setItem("assignmentOwner", "old");
  localStorage.clear();
  (event === "visibilitychange" ? window.document : window).dispatchEvent(new Event(event));
  expect(state().user.isAuthenticated).toBe(false);
  expect(state().foiRequests.queueSession).toBeGreaterThan(generation);
  expect(sessionStorage.length).toBe(0);
  expect(kc.logout).not.toHaveBeenCalled();
});

test("the browser login hint contains no credential, account, session identifier or role", () => {
  expect(localStorage.getItem("authToken")).toBeNull();
  expect(localStorage.length).toBe(1);
  expect(Object.values(localStorage).join("")).not.toMatch(/analyst|session-actor|same-sign-in|manager/);
});

test("authority loss clears search, cached data and transient pending state", () => {
  set("QUEUE_PARAMS", { keyword: "prior search" });
  set("FOI_ADVANCED_SEARCH_PARAMS", { keywords: ["prior"] });
  set("IS_ASSIGNEDTOLIST_LOADING", true);
  set("USER_PREFERENCES_SET", preference(50));
  expect(state().foiRequests.queueParams.keyword).toBe("prior search");
  set("SET_USER_DETAILS", next);
  expect(state().foiRequests).toMatchObject({ queueParams: { keyword: null }, foiAdvancedSearchParams: {},
    isAssignedToListLoading: false, isQueueLoading: false });
  expect(state().userPreferences.isLoaded).toBe(false);
});

test("a pending initial preference GET cannot repopulate a signed-out store", async () => {
  const answer = hold(http.httpGETRequest);
  const pending = store.dispatch(prefs.fetchUserPreferences());
  service.userLogout(store.dispatch);
  answer(preference(10));
  await pending;
  expect(state().userPreferences.isLoaded).toBe(false);
  expect(state().foiRequests.queueParams.rowsState.pageSize).toBe(100);
});

test("a pending preference PUT cannot overwrite a new login to the same account", async () => {
  set("USER_PREFERENCES_SET", preference(50));
  const answer = hold(http.httpPUTRequest);
  const pending = store.dispatch(prefs.saveRequestQueuePageSize(10));
  await flush();
  set("SET_USER_DETAILS", next);
  set("SET_USER_DETAILS", profile);
  set("USER_PREFERENCES_SET", preference(20));
  answer(preference(10));
  await pending;
  expect(state().userPreferences.preferences.requestQueue.pageSize).toBe(20);
});

test("a delayed notification and search callback cannot publish after silent ownership loss", async () => {
  const { fetchFOINotifications } = require("../apiManager/services/FOI/foiNotificationServices");
  const { fetchAdvancedSearchData } = require("../apiManager/services/FOI/foiAdvancedSearchServices");
  const notify = hold(http.httpGETRequest);
  const respond = hold(http.httpGETRequest);
  const callback = jest.fn();
  store.dispatch(fetchFOINotifications());
  fetchAdvancedSearchData({ callback, dispatch: store.dispatch });
  localStorage.clear();
  notify([{ notificationid: 1 }]);
  respond({ data: [{ id: 101 }] });
  await flush();
  expect(state().notifications.foiNotifications).toEqual([]);
  expect(callback).not.toHaveBeenCalled();
  expect(state().user.isAuthenticated).toBe(false);
});

test("a real 401 denial while fetching preferences retires the session", async () => {
  http.httpGETRequest.mockRejectedValueOnce({ response: { status: 401 } });
  await store.dispatch(prefs.fetchUserPreferences());
  expect(state().user.isAuthenticated).toBe(false);
  expect(state().userPreferences.isLoaded).toBe(false);
});

test("a valid refresh preserves work, a change in permissions invalidates it", async () => {
  const prior = state().foiRequests;
  kc.resourceAccess.queue.roles = ["manager", "reader"];
  kc.tokenParsed.role.reverse();
  kc.tokenParsed.groups.reverse();
  kc.tokenParsed.iat = 123;
  jest.advanceTimersByTime(180000);
  await flush();
  expect(state().user.isAuthenticated).toBe(true);
  expect(state().foiRequests).toBe(prior);
  kc.resourceAccess.queue.roles = ["reader"];
  jest.advanceTimersByTime(180000);
  await flush();
  expect(state().user.isAuthenticated).toBe(false);
  expect(kc.logout).not.toHaveBeenCalled();
});

test("adapter logout invalidates the browser without calling the provider again", () => {
  kc.onAuthLogout?.();
  expect(state().user.isAuthenticated).toBe(false);
  expect(kc.logout).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(0);
});

test.each([
  ["role", ["reader"]], ["groups", ["/Other"]], ["sub", "other"],
  ["preferred_username", "other"], ["foi_preferred_username", "other"], ["identity_provider", "other"]
])("a token-only %s change revokes access before an outstanding UserInfo read", async (claim, value) => {
  kc.loadUserInfo.mockClear().mockImplementationOnce(() => new Promise(() => {}));
  kc.updateToken.mockImplementationOnce(async () => {
    kc.tokenParsed = { ...kc.tokenParsed, [claim]: value };
    return true;
  });
  jest.advanceTimersByTime(180000);
  await flush();
  expect(state().user.isAuthenticated).toBe(false);
  expect(kc.loadUserInfo).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(0);
});

test("the refresh continuation rechecks bearer permissions after delayed UserInfo", async () => {
  let finish;
  kc.loadUserInfo.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  jest.advanceTimersByTime(180000);
  await flush();
  expect(state().user.isAuthenticated).toBe(true);
  kc.tokenParsed.role = ["reader"];
  finish(profile);
  await flush();
  expect(state().user.isAuthenticated).toBe(false);
});

test("explicit sign-out reaches the provider when browser storage becomes unreadable", () => {
  const blocked = jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("Blocked", "SecurityError");
  });
  try {
    service.userLogout(store.dispatch);
    expect(kc.logout).toHaveBeenCalledTimes(1);
    expect(state().user.isAuthenticated).toBe(false);
  } finally {
    blocked.mockRestore();
  }
});

test("an obsolete tab cannot log out an accessible replacement", () => {
  localStorage.setItem("foi.session", "new-generation");
  service.userLogout(store.dispatch);
  expect(state().user.isAuthenticated).toBe(false);
  expect(kc.logout).not.toHaveBeenCalled();
  expect(localStorage.getItem("foi.session")).toBe("new-generation");
});
