import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Link, MemoryRouter } from "react-router-dom";
import AnnouncementPreview from "./AnnouncementPreview";
import useEmergencyAnnouncements from "./useEmergencyAnnouncements";

jest.mock("./useEmergencyAnnouncements");

const notice = {
  id: "emergency-1",
  source: "emergency",
  severity: "warning",
  title: "Service advisory",
  message: "We are investigating the issue.",
  startsAt: "2000-01-01T00:00:00Z",
  expiresAt: "2099-01-01T00:00:00Z",
};

let root;

const TestApplication = () => (
  <div className="foi-announcement-shell">
    <nav className="navbar fixed-top">FOI navigation</nav>

    <AnnouncementPreview />

    <input aria-label="Unsaved request field" />

    <Link to="/unrelated">Navigate away</Link>
  </div>
);

const tree = (path) => (
  <MemoryRouter initialEntries={[path]}>
    <TestApplication />
  </MemoryRouter>
);

const renderAt = (path) =>
  render(tree(path), { container: root });

beforeEach(() => {
  root = document.createElement("div");
  root.id = "app";
  document.body.appendChild(root);

  useEmergencyAnnouncements.mockReturnValue([notice]);

  jest.spyOn(
    HTMLElement.prototype,
    "getBoundingClientRect"
  ).mockImplementation(function () {
    if (this.classList.contains("navbar")) {
      return { bottom: 70, height: 70 };
    }

    if (this.classList.contains("foi-announcement-poc")) {
      return { bottom: 130, height: 60 };
    }

    return { bottom: 0, height: 0 };
  });
});

afterEach(() => {
  cleanup();
  root.remove();
  jest.restoreAllMocks();
  useEmergencyAnnouncements.mockReset();
});

describe("Application-wide announcement routing", () => {
  test.each([
    "/",
    "/foi",
    "/foi/dashboard",
    "/foi/dashboard/",
    "/foi/reviewrequest/123",
    "/foi/addrequest",
    "/foi/foirequests/123/ministryrequest/456",
    "/foi/historicalrequest/123",
    "/foi/ministryreview/123/ministryrequest/456",
    "/foi/admin",
    "/foi/admin/divisions",
    "/foidocument",
  ])("displays announcements on %s", (path) => {
    renderAt(path);

    expect(
      screen.getByRole("region", {
        name: "Service announcements",
      })
    ).toBeInTheDocument();

    expect(root).toHaveClass(
      "foi-announcement-poc-active"
    );

    expect(
      root.style.getPropertyValue("--foi-poc-header-bottom")
    ).toBe("70px");

    expect(
      root.style.getPropertyValue("--foi-poc-banner-height")
    ).toBe("60px");
  });

  test.each([
    "/unrelated",
    "/foi-other",
    "/foidocumentary",
  ])("does not display announcements on %s", (path) => {
    renderAt(path);

    expect(
      screen.queryByRole("region", {
        name: "Service announcements",
      })
    ).not.toBeInTheDocument();

    expect(root).not.toHaveClass(
      "foi-announcement-poc-active"
    );
  });
});

describe("Announcement layout lifecycle", () => {
  test("clearing announcements preserves existing form elements", () => {
    const view = renderAt("/foi/reviewrequest/123");

    const field = screen.getByLabelText(
      "Unsaved request field"
    );

    fireEvent.change(field, {
      target: { value: "Unsaved test content" },
    });

    useEmergencyAnnouncements.mockReturnValue([]);

    view.rerender(tree("/foi/reviewrequest/123"));

    expect(root).not.toHaveClass(
      "foi-announcement-poc-active"
    );

    expect(
      root.style.getPropertyValue("--foi-poc-banner-height")
    ).toBe("");

    expect(
      root.style.getPropertyValue("--foi-poc-header-bottom")
    ).toBe("");

    expect(
      screen.getByLabelText("Unsaved request field")
    ).toBe(field);

    expect(field.value).toBe("Unsaved test content");
  });

  test("cleans up layout overrides after navigation", () => {
    renderAt("/foi/dashboard");

    expect(root).toHaveClass(
      "foi-announcement-poc-active"
    );

    fireEvent.click(
      screen.getByText("Navigate away")
    );

    expect(root).not.toHaveClass(
      "foi-announcement-poc-active"
    );

    expect(
      root.style.getPropertyValue("--foi-poc-banner-height")
    ).toBe("");

    expect(
      screen.queryByRole("region", {
        name: "Service announcements",
      })
    ).not.toBeInTheDocument();
  });
});


const adminNotice = {
  ...notice, id: notice.id, source: "admin", severity: "critical",
  title: "Administrative announcement", message: "Published by an administrator.",
};
const renderCombined = (adminAnnouncements) => render(
  <MemoryRouter initialEntries={["/foi/dashboard"]}>
    <AnnouncementPreview adminAnnouncements={adminAnnouncements}/>
  </MemoryRouter>, { container: root }
);

test("emergency source takes priority even over a more severe admin notice", () => {
  renderCombined([adminNotice]);
  const items = root.querySelectorAll(".foi-announcement");
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent(notice.title);
  expect(items[1]).toHaveTextContent(adminNotice.title);
});

test("admin notices display independently when emergency feed is empty", () => {
  useEmergencyAnnouncements.mockReturnValue([]);
  renderCombined([adminNotice]);
  expect(screen.getByText(adminNotice.title)).toBeInTheDocument();
  expect(root).toHaveClass("foi-announcement-poc-active");
});

test("the live status hides a collapsed message and announces a revised priority notice", async () => {
  const view = renderAt("/foi/dashboard");
  const status = screen.getByRole("status");
  expect(status).toHaveTextContent(notice.message);
  fireEvent.click(screen.getByText(notice.title));
  await waitFor(() => expect(status).toBeEmptyDOMElement());
  expect(screen.getByText(notice.title)).toBeVisible();
  useEmergencyAnnouncements.mockReturnValue([{ ...notice, message: "Service restored." }]);
  view.rerender(tree("/foi/dashboard"));
  expect(status).toHaveTextContent("Service restored.");
  expect(screen.getByText("Service restored.")).toBeVisible();
});
