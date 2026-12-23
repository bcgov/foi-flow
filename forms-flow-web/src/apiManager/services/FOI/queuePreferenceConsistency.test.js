import { httpGETRequest, httpPUTRequest } from "../../httpRequestHandler";
import { USER_PREFERENCES_SET } from "../../../actions/FOI/userPreferenceActions";
import {
  fetchUserPreferences, saveRequestQueueColumnLayout, saveQueueViewPreference,
  saveRequestQueueSortModel, saveRequestQueueTab, saveFilteredQueuePageSize
} from "./foiUserPreferenceServices";

jest.mock("../../httpRequestHandler", () => ({ httpGETRequest: jest.fn(), httpPUTRequest: jest.fn() }));
jest.mock("../../endpoints", () => ({ FOI_USER_PREFERENCES: "/preferences" }));
jest.mock("../../../actions/FOI/foiRequestActions", () => ({ setQueueParams: params => ({ type: "params", params }) }));

const scope = "intake:myRequests";
const layout = fields => ({ columnLayouts: { [scope]: fields } });
const document = requestQueue => ({ schemaVersion: 1, preferences: { requestQueue } });
const store = (queue = {}) => {
  let state = {
    user: { userDetail: { sub: "synthetic" } }, foiRequests: { queueSession: 1 },
    userPreferences: { isLoaded: true, ...document(queue) }
  };
  const dispatch = jest.fn(action => {
    if (action.type === USER_PREFERENCES_SET) state.userPreferences = { ...action.payload, isLoaded: true };
  });
  return {
    save: action => action(dispatch, () => state),
    renew: () => { state = { ...state, foiRequests: { queueSession: 2 } }; },
    queue: () => state.userPreferences.preferences.requestQueue,
    dispatch
  };
};

beforeEach(() => {
  httpPUTRequest.mockReset().mockImplementation(async (url, data) => ({ data }));
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test("LEAD-02: another tab's selection survives the stale tab's independent first edit without navigating it", async () => {
  const a = store(), b = store();
  const tab = { lastTabs: { intake: "watchingRequests" } };
  await a.save(saveRequestQueueTab("intake", "watchingRequests"));
  httpPUTRequest.mockResolvedValueOnce({ data: document({ ...tab, ...layout({ pageSize: 50 }) }) });
  await b.save(saveFilteredQueuePageSize(scope, 50));
  expect(httpPUTRequest.mock.calls.map(([path, data]) => [path, data])).toEqual([
    ["/preferences/queue", document(tab)], ["/preferences/queue", document(layout({ pageSize: 50 }))]
  ]);
  expect(a.queue().lastTabs).toEqual(tab.lastTabs);
  expect(b.queue().lastTabs).toBeUndefined();
  expect(b.queue().columnLayouts[scope].pageSize).toBe(50);
});

test("inherited widths and independent filter dimensions are omitted, clearing a leaf sends null", async () => {
  const before = { widths: { x: 160, y: 180 }, visibility: { z: false },
    columnFilters: { states: ["Open"], types: [], queueRestricted: false } };
  const tab = store({ pageSize: 50, columnLayouts: { intake: before } });
  await tab.save(saveRequestQueueColumnLayout(scope, { widths: { x: 160, y: 170 }, visibility: { z: false } }));
  await tab.save(saveQueueViewPreference(scope, "columnFilters", { states: ["Open"], types: ["Personal"], queueRestricted: false }));
  await tab.save(saveQueueViewPreference(scope, "columnFilters", { states: [], types: ["Personal"] }));
  await tab.save(saveRequestQueueColumnLayout(scope, { widths: { x: 160 }, visibility: { z: false } }));
  expect(httpPUTRequest.mock.calls.map(([, data]) => data.preferences.requestQueue)).toEqual([
    layout({ widths: { y: 170 } }), layout({ columnFilters: { types: ["Personal"] } }),
    layout({ columnFilters: { states: null, queueRestricted: null } }), layout({ widths: { y: null } })
  ]);
});

test("a failed edit and subsequent successful write preserve both intended changes on retry", async () => {
  const tab = store(layout({ widths: { a: 130 } }));
  httpPUTRequest.mockRejectedValueOnce(new Error("offline"));
  expect(await tab.save(saveRequestQueueColumnLayout(scope, { widths: { a: 150 } }))).toBeNull();
  await tab.save(saveFilteredQueuePageSize(scope, 10));
  await tab.save(saveRequestQueueColumnLayout(scope, { widths: { a: 150 } }, { retry: true }));
  expect(httpPUTRequest.mock.calls[2][1]).toEqual({
    ...document(layout({ widths: { a: 150 } })), expected: layout({ widths: { a: 130 } })
  });
  expect(tab.queue().columnLayouts[scope]).toMatchObject({ pageSize: 10, widths: { a: 150 } });
});

test("a delayed GET cannot overwrite an acknowledged local edit", async () => {
  const tab = store();
  let release;
  httpGETRequest.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  const load = tab.save(fetchUserPreferences());
  await tab.save(saveRequestQueueTab("intake", "All"));
  release({ data: document({ lastTabs: { intake: "myRequests" } }) });
  expect(await load).toBeNull();
  expect(tab.queue().lastTabs.intake).toBe("All");
  expect(tab.dispatch).toHaveBeenCalledTimes(1);
});

test("reauthentication of the same account retires a delayed response and queued work without delaying new edits", async () => {
  const tab = store();
  let release;
  httpPUTRequest.mockImplementationOnce((_, data) => new Promise(resolve => { release = () => resolve({ data }); }));
  const first = tab.save(saveRequestQueueTab("intake", "All"));
  const queued = tab.save(saveRequestQueueTab("intake", "watchingRequests"));
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  tab.renew();
  const next = tab.save(saveRequestQueueTab("intake", "myRequests"));
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  const count = httpPUTRequest.mock.calls.length;
  release();
  await Promise.all([first, queued, next]);
  expect(count).toBe(2);
  expect(tab.dispatch).toHaveBeenCalledTimes(1);
  expect(tab.queue().lastTabs.intake).toBe("myRequests");
});

test("sort acknowledgment ignores JSON object key order but rejects malformed resets", async () => {
  const tab = store();
  httpPUTRequest.mockResolvedValueOnce({ data: document(layout({ sortModel: [{ sort: "asc", field: "currentState" }] })) });
  expect(await tab.save(saveRequestQueueSortModel(scope, [{ field: "currentState", sort: "asc" }]))).not.toBeNull();
  httpPUTRequest.mockResolvedValueOnce({ data: document({ columnLayouts: "invalid" }) });
  expect(await tab.save(saveRequestQueueSortModel(scope, null))).toBeNull();
  expect(tab.queue().columnLayouts[scope].sortModel[0].field).toBe("currentState");
});

test.each([{}, null, [], "invalid", { schemaVersion: 1, preferences: [] }, document({})])(
  "a missing, invalid or unrelated acknowledgement cannot mark the preference saved (%p)", async data => {
    const tab = store();
    httpPUTRequest.mockResolvedValueOnce({ data });
    expect(await tab.save(saveRequestQueueTab("intake", "All"))).toBeNull();
    expect(tab.dispatch).not.toHaveBeenCalled();
  }
);

test("undoing an unacknowledged layout or filter commit sends the reversal, once and only for edited leaves", async () => {
  const tab = store();
  const filters = types => saveQueueViewPreference(scope, "columnFilters", { states: [], types });
  httpPUTRequest.mockRejectedValueOnce({ code: "ECONNABORTED" }).mockResolvedValueOnce({ data: "unavailable" });
  expect(await tab.save(saveRequestQueueColumnLayout(scope, { widths: { a: 170 } }))).toBeNull();
  expect(await tab.save(filters(["Personal"]))).toBeNull();
  await tab.save(saveRequestQueueTab("intake", "All"));
  await tab.save(filters([]));
  await tab.save(saveRequestQueueColumnLayout(scope, null));
  await tab.save(saveRequestQueueColumnLayout(scope, { visibility: { b: false } }));
  expect(httpPUTRequest.mock.calls.slice(3).map(([, data]) => data.preferences.requestQueue)).toEqual([
    layout({ columnFilters: { types: null } }), layout({ widths: { a: null } }),
    layout({ visibility: { b: false } })
  ]);
});

test("unacknowledged settings cannot cause a write in a later login", async () => {
  const tab = store();
  httpPUTRequest.mockRejectedValueOnce({ code: "ECONNABORTED" });
  await tab.save(saveRequestQueueColumnLayout(scope, { widths: { a: 170 } }));
  tab.renew();
  await tab.save(saveRequestQueueColumnLayout(scope, { widths: { b: 120 } }));
  expect(httpPUTRequest.mock.calls[1][1]).toEqual(document(layout({ widths: { b: 120 } })));
});
