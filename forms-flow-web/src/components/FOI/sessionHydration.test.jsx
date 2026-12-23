import React, { useLayoutEffect } from "react";
import { act, render } from "@testing-library/react";
import { Provider, useDispatch, useSelector } from "react-redux";
import { applyMiddleware, combineReducers, createStore } from "redux";
import { MemoryRouter } from "react-router-dom";
import thunk from "redux-thunk";
import user from "../../modules/userDetailReducer";
import userPreferences from "../../modules/FOI/userPreferencesReducer";
import foiRequests from "../../modules/FOI/foiRequestsReducer";
import { httpGETRequest } from "../../apiManager/httpRequestHandler";
import { useRequestQueuePaging } from "./Dashboard/useRequestQueueControls";
import FOIAuthenticateRouting from "./FOIAuthenticateRouting";

jest.mock("semantic-ui-css/semantic.min.css", () => ({}));
jest.mock("../../apiManager/httpRequestHandler", () => ({ httpGETRequest: jest.fn() }));
jest.mock("../../apiManager/endpoints", () => ({ FOI_USER_PREFERENCES: "/preferences" }));
jest.mock("../../services/UserService", () => ({
  initKeycloak: (_store, done) => done(null, { authenticated: true })
}));
jest.mock("../../helper/FOI/helper", () => ({ isMinistryLogin: () => false }));
jest.mock("../../containers/Loading", () => () => null);
jest.mock("./Dashboard", () => ({ Dashboard: MockQueue }));
jest.mock("./Header", () => () => null);
jest.mock("./FOIRequest", () => () => null);
jest.mock("./FOIRequest/MinistryReview/MinistryReview", () => () => null);
jest.mock("./FOIRequest/ApplicantProfile/ApplicantProfileModal", () => () => null);
jest.mock("./UnAuthorized", () => () => null);
jest.mock("./Admin", () => () => null);
jest.mock("./Admin/Announcements/AnnouncementAdmin", () => () => null);
jest.mock("./Admin/Divisions", () => () => null);

const request = jest.fn();
function MockQueue() {
  const dispatch = useDispatch();
  const params = useSelector(state => state.foiRequests.queueParams);
  const layouts = useSelector(state => state.userPreferences.preferences.requestQueue.columnLayouts);
  const { pageSize, pageSizeReady } = useRequestQueuePaging({
    workspace: { supported: true, sortPreferences: {}, sortModel: [],
      columnPreferences: { canPersist: true, pageSize: layouts["intake:myRequests"].pageSize } },
    queueParams: params, rowsState: params.rowsState, requestFilter: "myRequests", dispatch
  });
  useLayoutEffect(() => { if (pageSizeReady) request(pageSize); }, [pageSizeReady, pageSize]);
  return null;
}

test("a saved tab size overrides the shared default before issuing one initial page request", async () => {
  const store = createStore(combineReducers({ user, userPreferences, foiRequests }), applyMiddleware(thunk));
  store.dispatch({ type: "SET_USER_DETAILS", payload: { sub: "test", groups: ["/Intake Team"] } });
  store.dispatch({ type: "SET_USER_AUTHORIZATION", payload: true });
  httpGETRequest.mockResolvedValue({ data: { schemaVersion: 1, preferences: { requestQueue: {
    pageSize: 10, lastTabs: { intake: "myRequests" }, columnLayouts: { "intake:myRequests": { pageSize: 20 } }
  } } } });
  await act(async () => {
    render(<Provider store={store}><MemoryRouter initialEntries={["/foi/dashboard"]}>
      <FOIAuthenticateRouting store={store} />
    </MemoryRouter></Provider>);
  });
  expect(httpGETRequest).toHaveBeenCalledTimes(1);
  expect(store.getState().userPreferences.loadError).toBe(false);
  expect(request.mock.calls).toEqual([[20]]);
});
