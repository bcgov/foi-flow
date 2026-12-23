import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { useQueueReadability } from "./useQueueReadability";
import { saveRequestQueueWrapText } from "../../../apiManager/services/FOI/foiUserPreferenceServices";
jest.mock("../../../apiManager/services/FOI/foiUserPreferenceServices", () => ({
  getSavedRequestQueueWrapText: (state, key) => state?.[key] === true,
  saveRequestQueueWrapText: jest.fn((key, value) => ({ key, value }))
}));
let current;
const Harness = props => { current = useQueueReadability(props); return null; };
const mount = (overrides = {}) => {
  let props = { scope: "user:intake", queueKey: "intake", canPersist: true,
    preferenceState: {}, dispatch: jest.fn().mockResolvedValue(null), ...overrides };
  let renderer;
  act(() => { renderer = TestRenderer.create(<Harness {...props} />); });
  return { dispatch: props.dispatch, update: next => { props = { ...props, ...next }; act(() => renderer.update(<Harness {...props} />)); },
    close: () => act(() => renderer.unmount()) };
};
beforeEach(() => jest.clearAllMocks());
test("hydrates per queue without sending a save and uses compact during load failure", () => {
  const fixture = mount({ preferenceState: { intake: true } });
  expect(current.wrapText).toBe(true);
  fixture.update({ scope: "user:flex", queueKey: "flex" });
  expect(current.wrapText).toBe(false);
  fixture.update({ scope: "user:intake", queueKey: "intake", canPersist: false });
  expect(current.wrapText).toBe(false);
  act(() => { current.changeWrapText(true); });
  expect(fixture.dispatch).not.toHaveBeenCalled();
  fixture.close();
});
test("rolls back failed saves and retries the intended setting", async () => {
  const fixture = mount();
  await act(async () => { current.changeWrapText(true); });
  expect(current.wrapText).toBe(false);
  expect(current.wrapSaveError).toBe(true);
  await act(async () => { current.retryWrapSave(); });
  expect(saveRequestQueueWrapText).toHaveBeenCalledTimes(2);
  expect(saveRequestQueueWrapText).toHaveBeenLastCalledWith("intake", true, { retry: true });
  fixture.close();
});
test("optimistically changes wrapping and ignores stale completion after queue switch", async () => {
  let resolve;
  const wait = new Promise(done => { resolve = done; });
  const fixture = mount({ dispatch: jest.fn(() => wait) });
  act(() => { current.changeWrapText(true); });
  expect(current.wrapText).toBe(true);
  expect(current.wrapSaving).toBe(true);
  fixture.update({ scope: "user:flex", queueKey: "flex" });
  await act(async () => { resolve(null); await wait; });
  expect(current.wrapText).toBe(false);
  expect(current.wrapSaveError).toBe(false);
  fixture.close();
});
