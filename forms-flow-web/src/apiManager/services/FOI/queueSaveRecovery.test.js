import { httpGETRequest, httpPUTRequest } from "../../httpRequestHandler";
import {
  fetchUserPreferences, saveRequestQueueTab, saveQueueViewPreference, saveRequestQueuePageSize,
  saveFilteredQueuePageSize, saveRequestQueueColumnLayout, saveRequestQueueSortModel, saveRequestQueueWrapText
} from "./foiUserPreferenceServices";
import userPreferences from "../../../modules/FOI/userPreferencesReducer";
import { setUserPreferences } from "../../../actions/FOI/userPreferenceActions";

jest.mock("../../httpRequestHandler", () => ({ httpGETRequest: jest.fn(), httpPUTRequest: jest.fn() }));
jest.mock("../../endpoints", () => ({ FOI_USER_PREFERENCES: "/prefs" }));
jest.mock("../../../actions/FOI/foiRequestActions", () => ({ setQueueParams: params => ({ type: "params", params }) }));

const key = "intake:All";
const seed = { schemaVersion: 1, preferences: { requestQueue: { pageSize: 100 } } };
const fields = [
  ["tab", () => saveRequestQueueTab("intake", "watchingRequests")],
  ["visibility", () => saveRequestQueueColumnLayout(key, { visibility: { firstName: false } })],
  ["widths", () => saveRequestQueueColumnLayout(key, { widths: { firstName: 145 } })],
  ["order", () => saveRequestQueueColumnLayout(key, { order: ["idNumber", "firstName"] })],
  ["sort", () => saveRequestQueueSortModel(key, [{ field: "idNumber", sort: "asc" }])],
  ["scoped page size", () => saveFilteredQueuePageSize(key, 20)],
  ["shared page size", () => saveRequestQueuePageSize(20)],
  ["wrapping", () => saveRequestQueueWrapText(key, true)],
  ["alignment", () => saveQueueViewPreference(key, "numericAlignment", "right")],
  ["types/states", () => saveQueueViewPreference(key, "columnFilters", { types: ["Personal"], states: ["Open"] })],
  ...["queueOipc", "queuePhased", "queueRestricted"].map(flag =>
    [flag, () => saveQueueViewPreference(key, "columnFilters", { types: [], states: [], [flag]: false })])
];
let state, warning;
const dispatch = action => { state = { ...state, userPreferences: userPreferences(state.userPreferences, action) }; };
const run = action => action(dispatch, () => state);
beforeEach(() => {
  state = { user: { userDetail: { sub: "fixture" } }, userPreferences: userPreferences(undefined, setUserPreferences(seed)) };
  warning = jest.spyOn(console, "warn").mockImplementation(() => {});
  httpGETRequest.mockReset();
  httpPUTRequest.mockReset().mockImplementation(async (_url, payload) => ({ data: payload }));
});
afterEach(() => warning.mockRestore());

test.each(fields)("%s refuses an invalid acknowledgement and releases the writer after a timeout", async (_name, edit) => {
  const prior = state.userPreferences;
  httpPUTRequest.mockResolvedValueOnce({ data: "<html>unavailable</html>" })
    .mockResolvedValueOnce({ data: seed })
    .mockRejectedValueOnce({ code: "ECONNABORTED" });
  for (let i = 0; i < 3; i++) {
    expect(await run(edit())).toBeNull();
    expect(state.userPreferences).toBe(prior);
  }
  expect(await run(edit())).toBeTruthy();
  expect(httpPUTRequest).toHaveBeenCalledTimes(4);
  expect(httpPUTRequest.mock.calls.every(args => args[4] === 15000)).toBe(true);
  expect(httpGETRequest).not.toHaveBeenCalled();
});

test.each([null, [], "login", {}, { schemaVersion: 1, preferences: [] },
  { schemaVersion: 1, preferences: { requestQueue: [] } }])("a malformed preference GET %p blocks writes", async data => {
  httpGETRequest.mockResolvedValueOnce({ data });
  await run(fetchUserPreferences());
  expect(state.userPreferences.loadError).toBe(true);
  expect(await run(saveRequestQueueTab("intake", "All"))).toBeNull();
  expect(httpPUTRequest).not.toHaveBeenCalled();
});
