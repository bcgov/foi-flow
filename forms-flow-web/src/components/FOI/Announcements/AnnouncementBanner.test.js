import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import AnnouncementBanner from "./AnnouncementBanner";
import { isSafeAnnouncementUrl, parseAnnouncementLink } from "./announcementLink";
import {
  isValidAnnouncement,
  isActiveAnnouncement,
  selectActiveAnnouncements,
} from "./announcementUtils";

const now = Date.parse("2026-12-09T20:00:00Z");

const createAnnouncement = (overrides = {}) => ({
  id: "notice-1",
  title: "Scheduled maintenance",
  message: "Please save your work before maintenance begins.",
  severity: "info",
  startsAt: "2026-12-09T19:00:00Z",
  expiresAt: "2026-12-10T00:00:00Z",
  ...overrides,
});

describe("Announcement selection", () => {
  test("accepts a valid announcement", () => {
    expect(isValidAnnouncement(createAnnouncement())).toBe(true);
  });

  test("rejects invalid severity", () => {
    expect(
      isValidAnnouncement(
        createAnnouncement({ severity: "invalid" })
      )
    ).toBe(false);
  });

  test("rejects timestamps without timezone", () => {
    expect(
      isValidAnnouncement(
        createAnnouncement({
          startsAt: "2026-12-09T19:00:00",
        })
      )
    ).toBe(false);
  });

  test("rejects an invalid publication window", () => {
    expect(
      isValidAnnouncement(
        createAnnouncement({
          expiresAt: "2026-12-09T18:00:00Z",
        })
      )
    ).toBe(false);
  });

  test("includes currently active announcements", () => {
    expect(
      isActiveAnnouncement(createAnnouncement(), now)
    ).toBe(true);
  });

  test("excludes future announcements", () => {
    expect(
      isActiveAnnouncement(
        createAnnouncement({
          startsAt: "2026-12-09T21:00:00Z",
        }),
        now
      )
    ).toBe(false);
  });

  test("excludes announcements at their exact expiry", () => {
    expect(
      isActiveAnnouncement(
        createAnnouncement({
          expiresAt: "2026-12-09T20:00:00Z",
        }),
        now
      )
    ).toBe(false);
  });

  test("emergency source takes priority", () => {
    const results = selectActiveAnnouncements(
      {
        admin: [
          createAnnouncement({ severity: "critical" }),
        ],
        emergency: [
          createAnnouncement({
            id: "emergency-1",
            severity: "warning",
          }),
        ],
      },
      now
    );

    expect(results[0].source).toBe("emergency");
    expect(results[1].source).toBe("admin");
  });

  test("prioritizes severity within the same source", () => {
    const results = selectActiveAnnouncements(
      {
        admin: [
          createAnnouncement({ id: "info" }),
          createAnnouncement({
            id: "critical",
            severity: "critical",
          }),
        ],
      },
      now
    );

    expect(results[0].id).toBe("critical");
  });

  test("ignores invalid announcements", () => {
    const results = selectActiveAnnouncements(
      {
        admin: [
          null,
          {},
          createAnnouncement(),
        ],
      },
      now
    );

    expect(results).toHaveLength(1);
  });
});

describe("Announcement banner", () => {
  const toggleNotice = async (title) => {
    const summary = screen.getByText(title).closest("summary");
    const details = summary.closest("details");
    // Native details dispatches toggle asynchronously after the click.
    await act(async () => {
      const toggled = new Promise(resolve =>
        details.addEventListener("toggle", resolve, { once: true })
      );
      fireEvent.click(summary);
      await toggled;
    });
  };

  test("renders nothing when no announcements are active", () => {
    const { container } = render(
      <AnnouncementBanner announcements={[]} />
    );

    expect(container.firstChild).toBeNull();
  });

  test("displays the title and message", () => {
    render(
      <AnnouncementBanner
        announcements={[createAnnouncement()]}
      />
    );

    expect(
      screen.getByText("Scheduled maintenance")
    ).not.toBeNull();

    expect(
      screen.getByText(
        "Please save your work before maintenance begins."
      )
    ).not.toBeNull();
  });

  test("a single notice keeps its title and hides the body, update time and link together", async () => {
    const notice = createAnnouncement({
      source: "admin", version: 2, updatedAt: "2026-12-09T20:00:00Z",
      linkText: "Maintenance schedule", linkUrl: "https://www.example.com/schedule",
    });
    render(<AnnouncementBanner announcements={[notice]} />);
    const message = screen.getByText(notice.message);
    const updated = screen.getByText(/Updated/);
    const link = screen.getByRole("link");
    expect(message).toBeVisible();
    await toggleNotice(notice.title);
    expect(screen.getByText(notice.title)).toBeVisible();
    expect(message).not.toBeVisible();
    expect(updated).not.toBeVisible();
    expect(link).not.toBeVisible();
    await toggleNotice(notice.title);
    expect(message).toBeVisible();
    expect(updated).toBeVisible();
    expect(link).toBeVisible();
  });

  test("shows every title and toggles same-ID notices from the two feeds independently", async () => {
    const first = createAnnouncement({ source: "emergency" });
    const other = createAnnouncement({
      source: "admin", version: 2, severity: "critical",
      title: "Package delays", message: "Avoid duplicate submissions.",
    });
    render(<AnnouncementBanner announcements={[first, other]} />);
    const firstBody = screen.getByText(first.message);
    const otherBody = screen.getByText(other.message);
    expect(screen.getByLabelText("Service disruption: Package delays")).toBeVisible();
    expect(firstBody).toBeVisible();
    expect(otherBody).not.toBeVisible();
    await toggleNotice(other.title);
    expect(firstBody).toBeVisible();
    expect(otherBody).toBeVisible();
    await toggleNotice(first.title);
    expect(firstBody).not.toBeVisible();
    expect(otherBody).toBeVisible();
    await toggleNotice(other.title);
    expect(otherBody).not.toBeVisible();
    expect(screen.getByText(first.title)).toBeVisible();
    expect(screen.getByText(other.title)).toBeVisible();
  });

  test("polling and a new priority notice preserve a reader's choice across reordering", async () => {
    const original = createAnnouncement({ source: "admin", version: 4 });
    const incoming = createAnnouncement({
      id: "urgent", source: "emergency", title: "Login outage", message: "Login is unavailable.",
    });
    const view = render(<AnnouncementBanner announcements={[original]} />);
    await toggleNotice(original.title);
    view.rerender(<AnnouncementBanner announcements={[{ ...original }]} />);
    expect(screen.getByText(original.message)).not.toBeVisible();
    view.rerender(<AnnouncementBanner announcements={[incoming, { ...original }]} />);
    expect(screen.getByText(incoming.message)).toBeVisible();
    expect(screen.getByText(original.message)).not.toBeVisible();
    view.rerender(<AnnouncementBanner announcements={[original]} />);
    expect(screen.getByText(original.message)).not.toBeVisible();
    view.rerender(<AnnouncementBanner announcements={[{ ...original, version: 5 }]} />);
    expect(screen.getByText(original.message)).toBeVisible();
  });

  test("only changes to the collapsed emergency notice reset its choice", async () => {
    const notice = createAnnouncement({ source: "emergency" });
    const other = createAnnouncement({ id: "another", source: "emergency", title: "Other", message: "Other text" });
    const view = render(<AnnouncementBanner announcements={[notice, other]} />);
    await toggleNotice(notice.title);
    view.rerender(<AnnouncementBanner announcements={[{ ...notice }, { ...other, message: "Updated" }]} />);
    expect(screen.getByText(notice.message)).not.toBeVisible();
    view.rerender(<AnnouncementBanner announcements={[{ ...notice, message: "New instructions" }, other]} />);
    expect(screen.getByText("New instructions")).toBeVisible();
    expect(screen.getByText(other.message)).not.toBeVisible();
  });

  test.each([
    ["admin", { version: 2 }, { version: 3 }],
    ["emergency", {}, { message: "New instructions" }],
  ])("an edited %s notice reopens with focus still on its title", async (source, initial, edit) => {
    const notice = createAnnouncement({ source, ...initial });
    const view = render(<AnnouncementBanner announcements={[notice]} />);
    const summary = screen.getByText(notice.title).closest("summary");
    await toggleNotice(notice.title);
    summary.focus();
    expect(summary.closest("details").open).toBe(false);
    view.rerender(<AnnouncementBanner announcements={[{ ...notice, ...edit }]} />);
    expect(summary).toHaveFocus();
    expect(summary.closest("details").open).toBe(true);
  });

  const linkedNotice = createAnnouncement({
    source: "admin", version: 1, linkText: "Service status", linkUrl: "https://www.example.com/status",
  });

  test("an edit keeps focus on a visible link and returns it to the title if removed", () => {
    const view = render(<AnnouncementBanner announcements={[linkedNotice]} />);
    const link = screen.getByRole("link");
    link.focus();
    view.rerender(<AnnouncementBanner announcements={[{ ...linkedNotice, version: 2 }]} />);
    expect(link).toHaveFocus();
    const withoutLink = createAnnouncement({ source: "admin", version: 3 });
    view.rerender(<AnnouncementBanner announcements={[withoutLink]} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(withoutLink.title).closest("summary")).toHaveFocus();
  });

  test("a revised secondary notice returns focus from its hidden link to its own title", async () => {
    const first = createAnnouncement({ source: "emergency", title: "Outage" });
    const view = render(<AnnouncementBanner announcements={[first, linkedNotice]} />);
    await toggleNotice(linkedNotice.title);
    const link = screen.getByRole("link");
    link.focus();
    view.rerender(<AnnouncementBanner announcements={[first, { ...linkedNotice, version: 2 }]} />);
    expect(link).not.toBeVisible();
    expect(screen.getByText(linkedNotice.title).closest("summary")).toHaveFocus();
  });

  test("a notice that used to have focus cannot take it back from another control", () => {
    const banner = notice => <><AnnouncementBanner announcements={[notice]} /><input /></>;
    const view = render(banner(linkedNotice));
    screen.getByRole("link").focus();
    const field = screen.getByRole("textbox");
    field.focus();
    view.rerender(banner(createAnnouncement({ source: "admin", version: 2 })));
    expect(field).toHaveFocus();
  });

  test("an untouched second notice opens when it becomes the only notice", () => {
    const next = createAnnouncement({ id: "next", title: "Next", message: "Next message" });
    const view = render(<AnnouncementBanner announcements={[createAnnouncement(), next]} />);
    expect(screen.getByText(next.message)).not.toBeVisible();
    view.rerender(<AnnouncementBanner announcements={[next]} />);
    expect(screen.getByText(next.message)).toBeVisible();
  });

  test("renders message content as text rather than HTML", () => {
    const { container } = render(
      <AnnouncementBanner
        announcements={[
          createAnnouncement({
            message: "<script>alert('test')</script>",
          }),
        ]}
      />
    );

    expect(container.querySelector("script")).toBeNull();
    expect(
      screen.getByText("<script>alert('test')</script>")
    ).not.toBeNull();
  });
});

test("renders an optional HTTPS link safely in a new tab", () => {
  render(<AnnouncementBanner announcements={[createAnnouncement({linkText: "<b>Details</b>", linkUrl: "https://www.example.com/status"})]}/>);
  const link = screen.getByRole("link", {name: /<b>Details<\/b>/});
  expect(link).toHaveAttribute("href", "https://www.example.com/status");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(link.querySelector("b")).toBeNull();
});

test("does not render an unsafe link even if the caller bypasses validation", () => {
  render(<AnnouncementBanner announcements={[createAnnouncement({linkText: "Unsafe", linkUrl: "javascript:alert(1)"})]}/>);
  expect(screen.getByText("Scheduled maintenance")).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

test("link contract accepts HTTPS DNS names and rejects unsafe or ambiguous addresses", () => {
  for (const url of ["https://www.example.com/status?x=1#details", "HTTPS://portal.example.test:443/a%20b", "https://a.gov.bc.ca", "https://example.com:1", "https://example.com:65535"]) expect(isSafeAnnouncementUrl(url)).toBe(true);
  for (const url of ["http://example.com", "//example.com", "javascript:alert(1)", "data:text/html,hi", "https://user@example.com", "https://example.com\\@other.test", "https://example.com:65536", "https://example.com:0", "https://example.com:１２３", "https://example.com:", "https://127.0.0.1", "https://example..com", "https://example.com/a b", "https://example.com/%zz", "https://example.com\n", "https://-bad.example.com"]) expect(isSafeAnnouncementUrl(url)).toBe(false);
  expect(parseAnnouncementLink({})).toEqual({});
  expect(parseAnnouncementLink({linkText: null, linkUrl: null})).toEqual({});
  expect(() => parseAnnouncementLink({linkText: "Details"})).toThrow();
  expect(() => parseAnnouncementLink({linkText: "x".repeat(121), linkUrl: "https://example.com"})).toThrow();
});


test("displays an actual administrative update timestamp, not the browser polling time", () => {
  const updatedAt = "2026-12-09T20:00:00Z";
  const {container} = render(<AnnouncementBanner announcements={[createAnnouncement({source: "admin", updatedAt})]}/>);
  expect(container.querySelector("time")).toHaveAttribute("datetime", updatedAt);
});
