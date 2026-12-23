import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { useQueueColumnPreferences } from "./useQueueColumnPreferences";
import { useQueueSortPreferences } from "./useQueueSortPreferences";
import { useQueueReadability } from "./useQueueReadability";
import {
  getQueueFilterLayoutKey, isRequestQueueColumnLayoutKey, getSavedRequestQueueColumnLayout,
  getSavedFilteredQueuePageSize, buildFilteredQueuePageSizePreferenceDocument,
  buildQueueColumnLayoutPreferenceDocument, buildQueueColumnVisibilityPreferenceDocument,
  buildQueueSortPreferenceDocument, buildQueueWrapTextPreferenceDocument,
  saveRequestQueueColumnLayout, saveRequestQueueSortModel, saveRequestQueueWrapText, saveFilteredQueuePageSize
} from "../../../apiManager/services/FOI/foiUserPreferenceServices";
import { httpPUTRequest } from "../../../apiManager/httpRequestHandler";
import { USER_PREFERENCES_SET } from "../../../actions/FOI/userPreferenceActions";

jest.mock("../../../apiManager/httpRequestHandler", () => ({ httpGETRequest: jest.fn(), httpPUTRequest: jest.fn() }));
jest.mock("../../../apiManager/endpoints", () => ({}));
const mine = "processing:myRequests", team = "processing:All", watching = "processing:watchingRequests";
const parent = { visibility: { currentState: false }, widths: { axisRequestId: 190 }, order: ["axisRequestId"],
  sortModel: [{ field: "currentState", sort: "desc" }], wrapText: true, future: "keep" };
const initial = () => ({ schemaVersion: 1, isLoaded: true, loadError: false,
  preferences: { requestQueue: { pageSize: 50, columnLayouts: { processing: parent, iaoEvent: { wrapText: true } } } } });
const columns = [{ field: "axisRequestId", hideable: false }, { field: "currentState" }, { field: "receivedDate" }];
const defaultSortModel = [{ field: "defaultSorting", sort: "asc" }];
const userDetail = { sub: "analyst" };
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

test("only real filter combinations are supported (25 filter scopes + 7 search scopes)", () => {
  const keys = [];
  for (const queue of ["intake", "processing", "flex", "oi", "ministry", "iaoEvent", "ministryEvent"]) {
    for (const filter of ["myRequests", "All", "watchingRequests", "unassignedRequests"]) {
      const key = getQueueFilterLayoutKey(queue, filter);
      if (filter === "unassignedRequests" && ["ministry", "iaoEvent", "ministryEvent"].includes(queue)) expect(key).toBeUndefined();
      else { expect(key).toBe(`${queue}:${filter}`); expect(isRequestQueueColumnLayoutKey(key)).toBe(true); keys.push(key); }
    }
  }
  expect(new Set(keys).size).toBe(25);
  expect(getQueueFilterLayoutKey("iaoKeyword", "All")).toBeUndefined();
  expect(isRequestQueueColumnLayoutKey("processing:__proto__")).toBe(false);
});
test("untouched filters inherit the legacy layout and page size without materializing writes", () => {
  const doc = initial();
  expect(getSavedRequestQueueColumnLayout(doc, mine)).toEqual(parent);
  expect(getSavedRequestQueueColumnLayout(doc, team)).toEqual(parent);
  expect(getSavedFilteredQueuePageSize(doc, mine)).toBe(50);
  expect(getSavedFilteredQueuePageSize(doc, "iaoEvent:myRequests")).toBe(100);
  expect(doc.preferences.requestQueue.columnLayouts[mine]).toBeUndefined();
});
test("first edit snapshots inherited settings; resets do not revert to parent", () => {
  let doc = buildQueueColumnLayoutPreferenceDocument(initial(), mine, null);
  expect(getSavedRequestQueueColumnLayout(doc, mine)).toEqual({ sortModel: parent.sortModel, wrapText: true, future: "keep", pageSize: 50 });
  doc = buildQueueSortPreferenceDocument(doc, mine, null);
  doc = buildQueueWrapTextPreferenceDocument(doc, mine, false);
  expect(getSavedRequestQueueColumnLayout(doc, mine)).toEqual({ pageSize: 50, future: "keep" });
  expect(getSavedRequestQueueColumnLayout(doc, team)).toEqual(parent);
  expect(getSavedRequestQueueColumnLayout(doc, "processing")).toEqual(parent);
  expect(getSavedRequestQueueColumnLayout(buildQueueColumnVisibilityPreferenceDocument(initial(), mine, null), mine).visibility).toBeUndefined();
});
test("page sizes are numeric, isolated and preserve inherited layout", () => {
  const doc = buildFilteredQueuePageSizePreferenceDocument(initial(), mine, "20");
  expect(getSavedFilteredQueuePageSize(doc, mine)).toBe(20);
  expect(getSavedFilteredQueuePageSize(doc, team)).toBe(50);
  expect(getSavedRequestQueueColumnLayout(doc, mine)).toEqual({ ...parent, pageSize: 20 });
  expect(doc.preferences.requestQueue.pageSize).toBe(50);
  expect(() => buildFilteredQueuePageSizePreferenceDocument(doc, mine, 1000)).toThrow();
  expect(() => buildFilteredQueuePageSizePreferenceDocument(doc, "processing", 20)).toThrow();
});
test("interleaved writes for different filters preserve each filter and legacy settings", async () => {
  let state = { userPreferences: initial(), user: { userDetail } };
  const dispatch = jest.fn(action => { if (action.type === USER_PREFERENCES_SET) state = { ...state, userPreferences: { ...state.userPreferences, ...action.payload } }; });
  const getState = () => state;
  const first = deferred();
  httpPUTRequest.mockReset();
  httpPUTRequest.mockImplementationOnce(() => first.promise).mockImplementation((_url, data) => Promise.resolve({ data }));
  const a = saveRequestQueueColumnLayout(mine, { widths: { axisRequestId: 240 } })(dispatch, getState);
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  const b = saveFilteredQueuePageSize(team, 20)(dispatch, getState);
  const c = saveRequestQueueSortModel(mine, null)(dispatch, getState);
  const d = saveRequestQueueWrapText(watching, false)(dispatch, getState);
  expect(httpPUTRequest).toHaveBeenCalledTimes(1);
  first.resolve({ data: httpPUTRequest.mock.calls[0][1] });
  await Promise.all([a,b,c,d]);
  const doc = state.userPreferences;
  expect(getSavedRequestQueueColumnLayout(doc, mine)).toEqual({ widths: { axisRequestId: 240 }, wrapText: true, future: "keep", pageSize: 50 });
  expect(getSavedRequestQueueColumnLayout(doc, team)).toEqual({ ...parent, pageSize: 20 });
  expect(getSavedRequestQueueColumnLayout(doc, watching).wrapText).toBeUndefined();
  expect(getSavedRequestQueueColumnLayout(doc, "processing")).toEqual(parent);
});
let workspace;
const Harness = ({ queueKey, dispatch, preferenceState }) => {
  const props = { columns, queueKey, userDetail, preferenceState, dispatch };
  const layout = useQueueColumnPreferences(props);
  const sort = useQueueSortPreferences({ ...props, defaultSortModel, canPersist: layout.canPersist, loading: layout.loading });
  const wrap = useQueueReadability({ ...props, scope: JSON.stringify([userDetail.sub, queueKey]), canPersist: layout.canPersist });
  workspace = { layout, sort, wrap };
  return null;
};
test("rapid filter switching retains optimistic edits, rejects stale callbacks and isolates completion", async () => {
  const requests = [];
  const dispatch = jest.fn(() => { const wait = deferred(); requests.push(wait); return wait.promise; });
  const preferenceState = initial();
  let renderer;
  const render = key => <Harness queueKey={key} dispatch={dispatch} preferenceState={preferenceState} />;
  act(() => { renderer = TestRenderer.create(render(mine)); });
  act(() => { workspace.layout.resizeColumn("axisRequestId", 240); workspace.sort.changeSort([{ field: "receivedDate", sort: "asc" }]); workspace.wrap.changeWrapText(false); workspace.layout.persistPageSize(20); });
  const staleResize = workspace.layout.resizeColumn;
  act(() => renderer.update(render(team)));
  expect(workspace.layout.columnLayout.widths.axisRequestId).toBe(190);
  expect(workspace.layout.pageSize).toBe(50);
  expect(workspace.wrap.wrapText).toBe(true);
  act(() => staleResize("axisRequestId", 300));
  expect(requests).toHaveLength(4);
  act(() => { workspace.layout.resizeColumn("axisRequestId", 300); workspace.layout.persistPageSize(100); });
  act(() => renderer.update(render(mine)));
  expect(workspace.layout.columnLayout.widths.axisRequestId).toBe(240);
  expect(workspace.layout.pageSize).toBe(20);
  expect(workspace.sort.sortModel).toEqual([{ field: "receivedDate", sort: "asc" }]);
  expect(workspace.wrap.wrapText).toBe(false);
  act(() => workspace.layout.resizeColumn("receivedDate", 180));
  expect(workspace.layout.columnLayout.widths).toEqual({ axisRequestId: 240, receivedDate: 180 });
  await act(async () => { requests[0].resolve(null); await requests[0].promise; });
  expect(workspace.layout.columnLayout.widths.axisRequestId).toBe(240);
  act(() => renderer.update(render(team)));
  expect(workspace.layout.columnLayout.widths.axisRequestId).toBe(300);
  expect(workspace.layout.pageSize).toBe(100);
  await act(async () => { requests.forEach(wait => wait.resolve(null)); await Promise.all(requests.map(wait => wait.promise)); });
  expect(workspace.layout.saveError).toBe(true);
  expect(workspace.layout.columnLayout.widths).toEqual({ axisRequestId: 300 });
  act(() => renderer.update(render(mine)));
  expect(workspace.layout.saveError).toBe(true);
  expect(workspace.layout.columnLayout.widths).toEqual({ axisRequestId: 240, receivedDate: 180 });
  act(() => renderer.unmount());
});
