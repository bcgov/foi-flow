import React from "react";
import { render, screen } from "@testing-library/react";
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

  test("makes additional announcements accessible", () => {
    render(
      <AnnouncementBanner
        announcements={[
          createAnnouncement(),
          createAnnouncement({
            id: "notice-2",
            title: "Additional service notice",
          }),
        ]}
      />
    );

    expect(
      screen.getByText("1 additional service announcement")
    ).not.toBeNull();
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


test("signposts additional critical announcements without changing source priority", () => {
  render(<AnnouncementBanner announcements={[createAnnouncement({source: "emergency", severity: "info"}), createAnnouncement({id: "critical", source: "admin", severity: "critical"})]}/>);
  expect(screen.getByText(/1 additional service announcement.*1 critical/)).toBeInTheDocument();
});


test("displays an actual administrative update timestamp, not the browser polling time", () => {
  const updatedAt = "2026-12-09T20:00:00Z";
  const {container} = render(<AnnouncementBanner announcements={[createAnnouncement({source: "admin", updatedAt})]}/>);
  expect(container.querySelector("time")).toHaveAttribute("datetime", updatedAt);
});
