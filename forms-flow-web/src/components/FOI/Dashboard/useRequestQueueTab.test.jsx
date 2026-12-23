import React, { useEffect, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider, useDispatch, useSelector } from "react-redux";
import { createStore, applyMiddleware } from "redux";
import { httpPUTRequest } from "../../../apiManager/httpRequestHandler";
import { initialRequestTab, useRequestQueueTab } from "./useRequestQueueTab";

jest.mock("../../../apiManager/httpRequestHandler", () => ({ httpPUTRequest: jest.fn() }));
jest.mock("../../../apiManager/endpoints", () => ({ FOI_USER_PREFERENCES: "/prefs" }));
jest.mock("../../../actions/FOI/foiRequestActions", () => ({}));
jest.mock("../../../actions/FOI/userPreferenceActions", () => ({
  ...jest.requireActual("../../../actions/FOI/userPreferenceActions"),
  setUserPreferences: document => ({ type: "saved", document })
}));

test("every request queue starts on My Requests without a valid preference", () => {
  for (const key of ["intake", "processing", "flex", "oi", "ministry"]) {
    expect(initialRequestTab(key)).toBe("myRequests");
    expect(initialRequestTab(key, "unknown")).toBe("myRequests");
    expect(initialRequestTab(key, "All")).toBe("All");
  }
  expect(initialRequestTab("ministry", "unassignedRequests")).toBe("myRequests");
  expect(initialRequestTab("intake", "unassignedRequests")).toBe("unassignedRequests");
});

const makeStore = (document, loaded = true) => {
  const thunk = ({ dispatch, getState }) => next => action =>
    typeof action === "function" ? action(dispatch, getState) : next(action);
  const initial = { user: { userDetail: { sub: "fixture" } }, userPreferences: { ...document, isLoaded: loaded } };
  return createStore((state = initial, action) => action.type === "saved"
    ? { ...state, userPreferences: { ...action.document, isLoaded: true } } : state, applyMiddleware(thunk));
};

function Probe({ fetchPage }) {
  const [current, change] = useState("myRequests");
  const user = useSelector(state => state.user.userDetail);
  const dispatch = useDispatch();
  const { ready, select } = useRequestQueueTab("intake", user, current, change, dispatch);
  useEffect(() => { if (ready) fetchPage(current); }, [ready, current, fetchPage]);
  return <button onClick={() => select("watchingRequests")}>{current}</button>;
}

test("wait for hydration, save only a change, restore from the returned document in a fresh store", async () => {
  const doc = { preferences: { requestQueue: { lastTabs: { intake: "All", ministry: "myRequests" }, pageSize: 50 }, unrelated: true } };
  const store = makeStore({}, false);
  const fetchPage = jest.fn();
  const first = render(<Provider store={store}><Probe fetchPage={fetchPage} /></Provider>);
  expect(fetchPage).not.toHaveBeenCalled();
  act(() => { store.dispatch({ type: "saved", document: doc }); });
  expect(fetchPage.mock.calls).toEqual([["All"]]);
  expect(httpPUTRequest).not.toHaveBeenCalled();
  httpPUTRequest.mockImplementation(async (_, data) => ({ data }));
  await act(async () => { fireEvent.click(screen.getByRole("button")); });
  fireEvent.click(screen.getByRole("button"));
  expect(httpPUTRequest).toHaveBeenCalledTimes(1);
  const saved = store.getState().userPreferences;
  expect(saved.preferences).toEqual({ unrelated: true, requestQueue: {
    lastTabs: { intake: "watchingRequests", ministry: "myRequests" }, pageSize: 50
  } });
  first.unmount();
  fetchPage.mockClear();
  render(<Provider store={makeStore(saved)}><Probe fetchPage={fetchPage} /></Provider>);
  expect(fetchPage.mock.calls).toEqual([["watchingRequests"]]);
  expect(httpPUTRequest).toHaveBeenCalledTimes(1);
});
