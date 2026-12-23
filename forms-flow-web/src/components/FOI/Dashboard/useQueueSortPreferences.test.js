import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { useQueueSortPreferences } from "./useQueueSortPreferences";
import { saveRequestQueueSortModel } from "../../../apiManager/services/FOI/foiUserPreferenceServices";

jest.mock("../../../apiManager/services/FOI/foiUserPreferenceServices", () => ({
  ...jest.requireActual("../../../apiManager/services/FOI/foiUserPreferenceServices"),
  saveRequestQueueSortModel: jest.fn()
}));
jest.mock("../../../apiManager/httpRequestHandler", () => ({}));
jest.mock("../../../apiManager/endpoints", () => ({}));
jest.mock("../../../actions/FOI/foiRequestActions", () => ({}));
const columns = [{ field: "axisRequestId" }, { field: "applicantName" }, { field: "receivedDate", hideByDefault: true }, { field: "disabled", sortable: false }];
const defaultSortModel = [{ field: "intakeSorting", sort: "asc" }];
const sort = [{ field: "applicantName", sort: "desc" }];
const secondSort = [{ field: "receivedDate", sort: "asc" }];
const state = (model) => ({ isLoaded: true, preferences: { requestQueue: { columnLayouts: {
  intake: { sortModel: model }, flex: { sortModel: secondSort }
} } } });
let current;
const Harness = (props) => { current = useQueueSortPreferences(props); return null; };
const mount = (overrides = {}) => {
  let props = { columns, defaultSortModel, queueKey: "intake", userDetail: { sub: "analyst" }, preferenceState: state(undefined), canPersist: true, loading: false, dispatch: jest.fn(() => Promise.resolve(null)), ...overrides };
  let renderer;
  act(() => { renderer = TestRenderer.create(<Harness {...props} />); });
  return { dispatch: props.dispatch, update: (changes) => { props = { ...props, ...changes }; act(() => renderer.update(<Harness {...props} />)); }, close: () => act(() => renderer.unmount()) };
};
beforeEach(() => { saveRequestQueueSortModel.mockReset(); saveRequestQueueSortModel.mockImplementation((queue, model) => ({ queue, model })); });

test("hydrates server sort without writing and preserves reference on unrelated saves", () => {
  const fixture = mount({ preferenceState: state(sort) });
  expect(current.sortModel).toEqual(sort);
  const reference = current.sortModel;
  fixture.update({ preferenceState: state([...sort]) });
  expect(current.sortModel).toBe(reference);
  act(() => { current.changeSort(sort); });
  expect(fixture.dispatch).not.toHaveBeenCalled();
  fixture.close();
});
test("restores independent team sort including hidden columns", () => {
  const fixture = mount({ preferenceState: state(sort) });
  fixture.update({ queueKey: "flex" });
  expect(current.sortModel).toEqual(secondSort);
  expect(fixture.dispatch).not.toHaveBeenCalled();
  fixture.close();
});
test.each([undefined, [], [{ field: "retired", sort: "asc" }], [{ field: "disabled", sort: "asc" }], [{ field: "applicantName", sort: "invalid" }]])("falls back for invalid saved sort %p without writing", (model) => {
  const fixture = mount({ preferenceState: state(model) });
  expect(current.sortModel).toEqual(defaultSortModel);
  expect(fixture.dispatch).not.toHaveBeenCalled();
  fixture.close();
});
test("ignores grid events during hydration and resumes saved sort afterward", () => {
  const fixture = mount({ loading: true, canPersist: false });
  act(() => { current.changeSort(sort); });
  expect(fixture.dispatch).not.toHaveBeenCalled();
  fixture.update({ loading: false, canPersist: true, preferenceState: state(secondSort) });
  expect(current.sortModel).toEqual(secondSort);
  expect(fixture.dispatch).not.toHaveBeenCalled();
  fixture.close();
});
test("allows temporary sorting during a load outage without overwriting server", () => {
  const fixture = mount({ canPersist: false });
  act(() => { current.changeSort(sort); });
  expect(current.sortModel).toEqual(sort);
  expect(fixture.dispatch).not.toHaveBeenCalled();
  fixture.update({ canPersist: true, preferenceState: state(secondSort) });
  expect(current.sortModel).toEqual(secondSort);
  fixture.close();
});
test("keeps sorting on failure, retries and resets independently", async () => {
  const dispatch = jest.fn().mockResolvedValueOnce(null).mockResolvedValue({ preferences: {} });
  const fixture = mount({ dispatch });
  await act(async () => { current.changeSort(sort); });
  expect(current.sortSaveError).toBe(true);
  expect(current.sortModel).toEqual(sort);
  await act(async () => { current.retrySortSave(); });
  expect(saveRequestQueueSortModel).toHaveBeenLastCalledWith("intake", sort, { retry: true });
  fixture.update({ preferenceState: state(sort) });
  await act(async () => { current.restoreDefaultSorting(); });
  expect(saveRequestQueueSortModel).toHaveBeenLastCalledWith("intake", null, { retry: false });
  fixture.update({ preferenceState: state(undefined) });
  expect(current.sortModel).toEqual(defaultSortModel);
  fixture.close();
});
test("an old sorting retry cannot overwrite a newer selection", async () => {
  const fixture = mount();
  await act(async () => { current.changeSort(sort); });
  const staleRetry = current.retrySortSave;
  await act(async () => { current.changeSort(secondSort); staleRetry(); });
  expect(fixture.dispatch).toHaveBeenCalledTimes(2);
  expect(current.sortModel).toEqual(secondSort);
  fixture.close();
});
test("keeps newest optimistic sort during rapid saves and ignores stale completion", async () => {
  let finishFirst, finishSecond;
  const first = new Promise(resolve => { finishFirst = resolve; });
  const second = new Promise(resolve => { finishSecond = resolve; });
  const dispatch = jest.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
  const fixture = mount({ dispatch });
  act(() => { current.changeSort(sort); });
  act(() => { current.changeSort(secondSort); });
  expect(current.sortModel).toEqual(secondSort);
  fixture.update({ preferenceState: state(sort) });
  await act(async () => { finishFirst({ preferences: {} }); await first; });
  expect(current.sortModel).toEqual(secondSort);
  expect(current.sortSaving).toBe(true);
  fixture.update({ preferenceState: state(secondSort) });
  const reference = current.sortModel;
  await act(async () => { finishSecond({ preferences: {} }); await second; });
  expect(current.sortModel).toBe(reference);
  expect(current.sortSaving).toBe(false);
  fixture.close();
});
test("does not save unsupported queues or empty/invalid grid events", () => {
  const fixture = mount();
  act(() => { current.changeSort([]); });
  act(() => { current.changeSort([{ field: "retired", sort: "asc" }]); });
  fixture.update({ queueKey: undefined });
  act(() => { current.changeSort(sort); });
  expect(fixture.dispatch).not.toHaveBeenCalled();
  fixture.close();
});
