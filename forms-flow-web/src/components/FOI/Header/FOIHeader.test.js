import React from "react";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { applyMiddleware, combineReducers, createStore } from "redux";
import thunk from "redux-thunk";
import io from "socket.io-client";
import user from "../../../modules/userDetailReducer";
import notifications from "../../../modules/FOI/foiNotificationsReducer";
import foiRequests from "../../../modules/FOI/foiRequestsReducer";
import { fetchFOINotifications } from "../../../apiManager/services/FOI/foiNotificationServices";
import FOIHeader from "./FOIHeader";

jest.mock("socket.io-client", () => ({ connect: jest.fn() }));
jest.mock("../../../services/UserService", () => ({ getToken: jest.fn() }));
jest.mock("./NotificationPopup/NotificationPopup", () => () => null);
jest.mock("../../../apiManager/services/FOI/foiMasterDataServices", () => ({
  fetchFOIFullAssignedToList: () => ({ type: "TEST_DIRECTORY" })
}));
jest.mock("../../../apiManager/services/FOI/foiNotificationServices", () => ({
  fetchFOINotifications: jest.fn()
}));

function fixture(unauthorized = false) {
  const store = createStore(combineReducers({ user, notifications, foiRequests }), applyMiddleware(thunk));
  const identify = name => store.dispatch({ type: "SET_USER_DETAILS",
    payload: { sub: name, preferred_username: name, groups: ["/Intake Team"] } });
  identify("analyst");
  store.dispatch({ type: "SET_USER_AUTHENTICATION", payload: true });
  store.dispatch({ type: "SET_USER_AUTHORIZATION", payload: !unauthorized });
  const ui = render(<Provider store={store}><FOIHeader unauthorized={unauthorized} /></Provider>);
  return { ui, identify, store };
}

describe("FOI Header component", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    fetchFOINotifications.mockReturnValue({ type: "TEST_NOTIFICATIONS" });
    io.connect.mockImplementation(() => ({ on: jest.fn(), off: jest.fn(), disconnect: jest.fn() }));
  });
  afterEach(() => jest.useRealTimers());

  it("shows the current analyst and a sign out button", () => {
    fixture();
    expect(screen.getByText("analyst")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign Out" })).toBeEnabled();
  });

  it("exposes sign out without subscribing for an unauthorized identity", () => {
    fixture(true);
    expect(screen.getByRole("button", { name: "Sign Out" })).toBeEnabled();
    expect(io.connect).not.toHaveBeenCalled();
    expect(fetchFOINotifications).not.toHaveBeenCalled();
  });

  it("retires the exact listener and poll on replacement, logout and repeated unmount", () => {
    const { identify, store, ui } = fixture();
    const socket = index => io.connect.mock.results[index].value;
    const retired = (index, name) => {
      const connection = socket(index);
      expect(connection.off).toHaveBeenCalledWith(name, connection.on.mock.calls[0][1]);
      expect(connection.disconnect).toHaveBeenCalledTimes(1);
    };
    act(() => { identify("replacement"); });
    retired(0, "analyst");
    expect(socket(1).on).toHaveBeenCalledWith("replacement", expect.any(Function));
    act(() => { jest.advanceTimersByTime(900000); });
    expect(fetchFOINotifications).toHaveBeenCalledTimes(3);
    act(() => { store.dispatch({ type: "SET_USER_AUTHENTICATION", payload: false }); });
    retired(1, "replacement");
    ui.unmount();
    fixture().ui.unmount();
    retired(2, "analyst");
    act(() => { jest.advanceTimersByTime(900000); });
    expect(fetchFOINotifications).toHaveBeenCalledTimes(4);
  });
});
