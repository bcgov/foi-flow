import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { useQueueColumnPreferences } from "./useQueueColumnPreferences";
import { reloadUserPreferences, saveRequestQueueColumnLayout, saveRequestQueuePageSize } from "../../../apiManager/services/FOI/foiUserPreferenceServices";

jest.mock("../../../apiManager/services/FOI/foiUserPreferenceServices", () => ({
  ...jest.requireActual("../../../apiManager/services/FOI/foiUserPreferenceServices"),
  saveRequestQueueColumnLayout: jest.fn((queueKey, layout) => ({ queueKey, layout })),
  reloadUserPreferences: jest.fn(),
  saveRequestQueuePageSize: jest.fn()
}));
jest.mock("../../../apiManager/httpRequestHandler", () => ({}));
jest.mock("../../../apiManager/endpoints", () => ({}));
jest.mock("../../../actions/FOI/foiRequestActions", () => ({}));

const columns = [
  { field: "axisRequestId", hideable: false },
  { field: "currentState" },
  { field: "cfrduedate", hideByDefault: true }
];
const ready = {
  isLoaded: true, loadError: false, preferences: { requestQueue: { pageSize: 20 } }
};
const defaults = { axisRequestId: true, currentState: true, cfrduedate: false };
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

let current;
const Harness = (props) => { current = useQueueColumnPreferences(props); return null; };

const mount = (overrides = {}) => {
  const dispatch = jest.fn(() => Promise.resolve(null));
  let props = {
    columns, queueKey: "intake", userDetail: { preferred_username: "analyst1" },
    preferenceState: ready, dispatch, ...overrides
  };
  let renderer;
  act(() => { renderer = TestRenderer.create(<Harness {...props} />); });
  return {
    dispatch: props.dispatch,
    update: (next) => {
      props = { ...props, ...next };
      act(() => renderer.update(<Harness {...props} />));
    },
    close: () => act(() => renderer.unmount())
  };
};

beforeEach(() => jest.clearAllMocks());

test("restores server layouts and switches teams without leaking the previous layout", () => {
  const preferenceState = { ...ready, preferences: { requestQueue: { pageSize: 20, columnLayouts: {
    intake: { visibility: { axisRequestId: false, currentState: false } },
    processing: { visibility: { cfrduedate: true } }
  } } } };
  const fixture = mount({ preferenceState });
  expect(current.columnVisibilityModel).toEqual({ ...defaults, currentState: false });
  fixture.update({ queueKey: "processing" });
  expect(current.columnVisibilityModel).toEqual({ ...defaults, cfrduedate: true });
  fixture.update({ queueKey: undefined });
  expect(current.supported).toBe(false);
  expect(current.canPersist).toBe(false);
  expect(fixture.dispatch).not.toHaveBeenCalled();
  fixture.close();
});

test("keeps the newest optimistic model while older saves finish and after failure", async () => {
  const first = deferred();
  const second = deferred();
  const dispatch = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const fixture = mount({ dispatch });
  act(() => current.handleColumnVisibilityChange({ ...defaults, currentState: false }));
  act(() => current.handleColumnVisibilityChange({ ...defaults, currentState: false, cfrduedate: true }));
  expect(current.saving).toBe(true);
  expect(current.columnVisibilityModel).toEqual({ ...defaults, currentState: false, cfrduedate: true });
  expect(saveRequestQueueColumnLayout).toHaveBeenLastCalledWith("intake", { visibility: { currentState: false, cfrduedate: true } }, { project: expect.any(Function), retry: false });
  fixture.update({ preferenceState: { ...ready, preferences: { requestQueue: { pageSize: 20, columnLayouts: {
    intake: { visibility: { currentState: false } }
  } } } } });
  await act(async () => { first.resolve({ preferences: {} }); await first.promise; });
  expect(current.columnVisibilityModel.cfrduedate).toBe(true);
  await act(async () => { second.resolve(null); await second.promise; });
  expect(current.columnVisibilityModel).toEqual({ ...defaults, currentState: false, cfrduedate: true });
  expect(current.saveError).toBe(true);
  expect(current.saving).toBe(false);
  fixture.close();
});

test("restores only the active queue and does not write when preferences are unavailable", async () => {
  const wait = deferred();
  const dispatch = jest.fn(() => wait.promise);
  const fixture = mount({ dispatch, preferenceState: { ...ready, isLoaded: false } });
  act(() => current.handleColumnVisibilityChange({ ...defaults, currentState: false }));
  act(() => current.restoreDefaultColumns());
  expect(dispatch).not.toHaveBeenCalled();
  fixture.update({ preferenceState: ready });
  act(() => current.restoreDefaultColumns());
  expect(saveRequestQueueColumnLayout).toHaveBeenLastCalledWith("intake", null, { project: expect.any(Function), retry: false });
  await act(async () => { wait.resolve({ preferences: {} }); await wait.promise; });
  expect(current.columnVisibilityModel).toEqual(defaults);
  expect(current.saveError).toBe(false);
  fixture.close();
});


test("retries a failed initial load once, then allows manual reload", async () => {
  const first = deferred();
  const second = deferred();
  const dispatch = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const fixture = mount({ dispatch, preferenceState: { ...ready, loadError: true } });
  expect(reloadUserPreferences).toHaveBeenCalledTimes(1);
  expect(current.loading).toBe(true);
  expect(current.canPersist).toBe(false);
  act(() => current.retryLoad());
  expect(reloadUserPreferences).toHaveBeenCalledTimes(1);
  await act(async () => { first.resolve(null); await first.promise; });
  expect(current.loading).toBe(false);
  expect(current.loadError).toBe(true);
  expect(reloadUserPreferences).toHaveBeenCalledTimes(1);
  act(() => current.retryLoad());
  expect(reloadUserPreferences).toHaveBeenCalledTimes(2);
  fixture.update({ preferenceState: { ...ready, preferences: { requestQueue: { pageSize: 20, columnLayouts: {
    intake: { visibility: { currentState: false } }
  } } } } });
  await act(async () => { second.resolve({ preferences: {} }); await second.promise; });
  expect(current.canPersist).toBe(true);
  expect(current.columnVisibilityModel.currentState).toBe(false);
  fixture.close();
});

test("retries the failed column edit and supports undoing a successful reset", async () => {
  const dispatch = jest.fn().mockResolvedValueOnce(null).mockResolvedValue({ preferences: {} });
  const fixture = mount({ dispatch });
  await act(async () => { current.handleColumnVisibilityChange({ ...defaults, currentState: false }); });
  expect(current.saveError).toBe(true);
  expect(current.columnVisibilityModel).toEqual({ ...defaults, currentState: false });
  await act(async () => { current.retrySave(); });
  expect(saveRequestQueueColumnLayout).toHaveBeenLastCalledWith("intake", { visibility: { currentState: false } }, { project: expect.any(Function), retry: true });
  expect(current.saveError).toBe(false);
  fixture.update({ preferenceState: { ...ready, preferences: { requestQueue: { pageSize: 20, columnLayouts: {
    intake: { visibility: { currentState: false } }
  } } } } });
  await act(async () => { current.restoreDefaultColumns(); });
  expect(saveRequestQueueColumnLayout).toHaveBeenLastCalledWith("intake", null, { project: expect.any(Function), retry: false });
  expect(current.canUndoReset).toBe(true);
  fixture.update({ preferenceState: ready });
  await act(async () => { current.undoReset(); });
  expect(saveRequestQueueColumnLayout).toHaveBeenLastCalledWith("intake", { visibility: { currentState: false } }, { project: expect.any(Function), retry: false });
  expect(current.canUndoReset).toBe(false);
  fixture.close();
});

test("retries the latest page size without changing columns", async () => {
  const dispatch = jest.fn().mockResolvedValueOnce(null).mockResolvedValue({ preferences: {} });
  const fixture = mount({ dispatch });
  await act(async () => { current.persistPageSize(50); });
  expect(current.pageSizeSaveError).toBe(true);
  await act(async () => { current.retryPageSize(); });
  expect(saveRequestQueuePageSize).toHaveBeenLastCalledWith(50, { retry: true });
  expect(current.pageSizeSaveError).toBe(false);
  expect(saveRequestQueueColumnLayout).not.toHaveBeenCalled();
  fixture.close();
});


test("combines rapid width, order and visibility edits into the latest complete snapshot", async () => {
  const wait = deferred();
  const dispatch = jest.fn(() => wait.promise);
  const fixture = mount({ dispatch });
  act(() => current.handleColumnVisibilityChange({ ...defaults, cfrduedate: true }));
  act(() => current.resizeColumn("currentState", 250));
  act(() => current.moveColumn("cfrduedate", "currentState", "before"));
  expect(current.columnLayout).toEqual({ visibility: { ...defaults, cfrduedate: true },
    widths: { currentState: 250 }, order: ["axisRequestId", "cfrduedate", "currentState"] });
  expect(saveRequestQueueColumnLayout).toHaveBeenLastCalledWith("intake", {
    visibility: { cfrduedate: true }, widths: { currentState: 250 }, order: ["axisRequestId", "cfrduedate", "currentState"]
  }, { project: expect.any(Function), retry: false });
  expect(dispatch).toHaveBeenCalledTimes(3);
  await act(async () => { wait.resolve(null); await wait.promise; });
  expect(current.columnLayout.widths).toEqual({ currentState: 250 });
  expect(current.saveError).toBe(true);
  fixture.close();
});

test("reset and undo include width, order and visibility, without touching page size", async () => {
  const previous = { visibility: { cfrduedate: true }, widths: { currentState: 250 }, order: ["axisRequestId", "cfrduedate", "currentState"] };
  const stored = { ...ready, preferences: { requestQueue: { pageSize: 20, columnLayouts: { intake: previous } } } };
  const fixture = mount({ preferenceState: stored, dispatch: jest.fn().mockResolvedValue({ preferences: {} }) });
  expect(current.columnLayout.widths).toEqual(previous.widths);
  expect(current.isDefault).toBe(false);
  await act(async () => { current.restoreDefaultColumns(); });
  expect(saveRequestQueueColumnLayout).toHaveBeenLastCalledWith("intake", null, { project: expect.any(Function), retry: false });
  fixture.update({ preferenceState: ready });
  expect(current.columnLayout.widths).toEqual({});
  expect(current.canUndoReset).toBe(true);
  await act(async () => { current.undoReset(); });
  expect(saveRequestQueueColumnLayout).toHaveBeenLastCalledWith("intake", previous, { project: expect.any(Function), retry: false });
  expect(saveRequestQueuePageSize).not.toHaveBeenCalled();
  fixture.close();
});

test("does not apply stale interaction callbacks after queue switch", () => {
  const fixture = mount();
  const oldResize = current.resizeColumn;
  fixture.update({ queueKey: "processing" });
  act(() => oldResize("currentState", 300));
  expect(fixture.dispatch).not.toHaveBeenCalled();
  fixture.close();
});


test("saves both sides of a shared divider in one PUT and preserves the other layout settings", async () => {
  const stored = { ...ready, preferences: { requestQueue: { pageSize: 20, columnLayouts: { intake: {
    visibility: { cfrduedate: true }, order: ["axisRequestId", "cfrduedate", "currentState"], widths: { cfrduedate: 150 }
  } } } } };
  const wait = deferred();
  const dispatch = jest.fn(() => wait.promise);
  const fixture = mount({ preferenceState: stored, dispatch });
  act(() => current.resizeColumns({ axisRequestId: 120, currentState: 80 }));
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(saveRequestQueueColumnLayout).toHaveBeenLastCalledWith("intake", {
    visibility: { cfrduedate: true }, order: ["axisRequestId", "cfrduedate", "currentState"],
    widths: { axisRequestId: 120, currentState: 80, cfrduedate: 150 }
  }, { project: expect.any(Function), retry: false });
  await act(async () => { wait.resolve(null); await wait.promise; });
  expect(current.columnLayout.widths).toEqual({ axisRequestId: 120, currentState: 80, cfrduedate: 150 });
  expect(current.saveError).toBe(true);
  fixture.close();
});


test("retains identical layout and visibility references across unrelated whole-document saves", () => {
  const fixture = mount();
  const before = current.columnLayout;
  const visibility = current.columnVisibilityModel;
  fixture.update({ preferenceState: { ...ready, preferences: { requestQueue: {
    pageSize: 50, columnLayouts: { intake: { sortModel: [{ field: "currentState", sort: "asc" }], wrapText: true } }
  } } } });
  expect(current.columnLayout).toBe(before);
  expect(current.columnVisibilityModel).toBe(visibility);
  fixture.update({ preferenceState: { ...ready, preferences: { requestQueue: {
    pageSize: 50, columnLayouts: { intake: { widths: { currentState: 220 } } }
  } } } });
  expect(current.columnLayout).not.toBe(before);
  expect(current.columnVisibilityModel).toBe(visibility);
  fixture.close();
});

test("keeps the optimistic layout reference when the server acknowledges exactly that layout", async () => {
  const wait = deferred();
  const fixture = mount({ dispatch: jest.fn(() => wait.promise) });
  act(() => { current.handleColumnVisibilityChange({ ...defaults, currentState: false }); });
  const optimistic = current.columnLayout;
  const visibility = current.columnVisibilityModel;
  fixture.update({ preferenceState: { ...ready, preferences: { requestQueue: {
    pageSize: 20, columnLayouts: { intake: { visibility: { currentState: false } } }
  } } } });
  expect(current.columnLayout).toBe(optimistic);
  await act(async () => { wait.resolve({ preferences: {} }); await wait.promise; });
  expect(current.columnLayout).toBe(optimistic);
  expect(current.columnVisibilityModel).toBe(visibility);
  expect(current.saving).toBe(false);
  fixture.close();
});

test("synchronous page-size dispatch failure exposes retry and preserves column settings", async () => {
  const dispatch = jest.fn().mockImplementationOnce(() => {
    throw new Error("dispatch failed");
  }).mockResolvedValue({ preferences: {} });
  const fixture = mount({ dispatch });
  try {
    act(() => current.persistPageSize(50));
    expect(current.pageSizeSaving).toBe(false);
    expect(current.pageSizeSaveError).toBe(true);
    await act(async () => { current.retryPageSize(); });
    expect(saveRequestQueuePageSize).toHaveBeenLastCalledWith(50, { retry: true });
    expect(current.pageSizeSaveError).toBe(false);
    expect(saveRequestQueueColumnLayout).not.toHaveBeenCalled();
  } finally { fixture.close(); }
});

test("failed width survives a later visibility edit and stale retries cannot replace either setting", async () => {
  const fixture = mount();
  await act(async () => { current.resizeColumn("currentState", 244); current.persistPageSize(50); });
  const old = current;
  await act(async () => {
    current.handleColumnVisibilityChange({ ...defaults, cfrduedate: true });
    current.persistPageSize(20);
    old.retrySave();
    old.retryPageSize();
  });
  expect(fixture.dispatch).toHaveBeenCalledTimes(4);
  expect(current.saveError && current.pageSizeSaveError).toBe(true);
  expect(saveRequestQueueColumnLayout).toHaveBeenLastCalledWith("intake", {
    widths: { currentState: 244 }, visibility: { cfrduedate: true }
  }, { project: expect.any(Function), retry: false });
  expect(saveRequestQueuePageSize).toHaveBeenLastCalledWith(20, { retry: false });
  fixture.close();
});
