import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import FOIBaseRouting from "../FOIBaseRouting";

let mockRouteFails = false;
let mockBannerFails = false;

jest.mock("../../../constants/FOI/announcementConfig", () => ({ announcementFeatureEnabled: true }));
jest.mock("react-toastify", () => ({ ToastContainer: () => null }));
jest.mock("react-toastify/dist/ReactToastify.css", () => ({}));
jest.mock("./AnnouncementDelivery", () => {
  const React = require("react");
  return function MockDelivery() {
    if (mockBannerFails) throw new Error("Synthetic announcement render failure");
    return React.createElement("div", { role: "region", "aria-label": "Service announcements" }, "Emergency advisory");
  };
});
jest.mock("../FOIAuthenticateRouting", () => {
  const React = require("react");
  const { Link } = require("react-router-dom");
  return function MockAuthRoute() {
    if (mockRouteFails) throw new Error("Synthetic authenticated route failure");
    return React.createElement("div", null,
      React.createElement("input", { "aria-label": "Unsaved request field" }),
      React.createElement(Link, { to: "/foi/reviewrequest/123" }, "Open request")
    );
  };
});
jest.mock("../FOIUnAuthenticateRouting", () => function MockHomeRoute() {
  if (mockRouteFails) throw new Error("Synthetic home route failure");
  return null;
});
jest.mock("../FOIDocumentViewRouting", () => function MockDocumentRoute() {
  if (mockRouteFails) throw new Error("Synthetic document route failure");
  return null;
});

const tree = (path = "/foi/dashboard") => (
  <MemoryRouter initialEntries={[path]}>
    <FOIBaseRouting store={{}} />
  </MemoryRouter>
);
const banner = () => screen.getByRole("region", { name: "Service announcements" });
const input = () => screen.getByRole("textbox", { name: "Unsaved request field" });

beforeEach(() => {
  mockRouteFails = false;
  mockBannerFails = false;
  // React reports expected synthetic render exceptions during these tests.
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

test.each(["/foi/dashboard", "/", "/foidocument"])(
  "a route render failure on %s leaves the emergency banner available", path => {
    mockRouteFails = true;
    render(tree(path));
    expect(banner()).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Unable to display the FOI application");
    expect(screen.getByRole("button", { name: "Reload page" })).toBeInTheDocument();
    expect(screen.queryByText(/Synthetic .*failure/)).not.toBeInTheDocument();
  }
);

test("an announcement render failure does not block an authenticated route", () => {
  mockBannerFails = true;
  render(tree());
  expect(input()).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Service announcements" })).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a later banner failure preserves the mounted workspace and unsaved input", () => {
  const view = render(tree());
  const field = input();
  fireEvent.change(field, { target: { value: "Unsaved text" } });
  mockBannerFails = true;
  view.rerender(tree());
  expect(input()).toBe(field);
  expect(field.value).toBe("Unsaved text");
  expect(screen.queryByRole("region", { name: "Service announcements" })).not.toBeInTheDocument();
});

test("a later route failure does not remount the announcement region", () => {
  const view = render(tree());
  const region = banner();
  mockRouteFails = true;
  view.rerender(tree());
  expect(banner()).toBe(region);
  expect(screen.getByRole("alert")).toBeInTheDocument();
});

test("ordinary in-app navigation does not remount either healthy subtree", () => {
  render(tree());
  const field = input();
  const region = banner();
  fireEvent.change(field, { target: { value: "Unsaved text" } });
  fireEvent.click(screen.getByRole("link", { name: "Open request" }));
  expect(input()).toBe(field);
  expect(field.value).toBe("Unsaved text");
  expect(banner()).toBe(region);
});
