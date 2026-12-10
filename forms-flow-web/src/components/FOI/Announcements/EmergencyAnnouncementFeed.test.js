import React from "react";
import { act, render, screen } from "@testing-library/react";
import {
  acceptEmergencySnapshot,
  getVisibleEmergencyAnnouncements,
  MAX_STALE_MS,
} from "./emergencyAnnouncementFeed";
import useEmergencyAnnouncements from "./useEmergencyAnnouncements";

const now = Date.parse("2026-12-09T20:00:00Z");

const notice = {
  id: "emergency-1",
  title: "Service disruption",
  message: "We are investigating.",
  severity: "critical",
  startsAt: "2026-12-09T19:00:00Z",
  expiresAt: "2026-12-10T02:00:00Z",
};

const feed = (revision = 1, announcements = [notice]) => ({
  schemaVersion: 1,
  revision,
  announcements,
});

describe("Emergency announcement feed", () => {
  test("accepts a valid feed", () => {
    const snapshot = acceptEmergencySnapshot(
      null, feed(), now
    );

    expect(snapshot.revision).toBe(1);
    expect(snapshot.announcements).toHaveLength(1);
  });

  test("rejects an unsupported schema version", () => {
    expect(() =>
      acceptEmergencySnapshot(
        null,
        { ...feed(), schemaVersion: 2 },
        now
      )
    ).toThrow();
  });

  test("rejects an older replica revision", () => {
    const snapshot = acceptEmergencySnapshot(
      null, feed(3), now
    );

    expect(() =>
      acceptEmergencySnapshot(snapshot, feed(2), now)
    ).toThrow();
  });

  test("rejects changed content with the same revision", () => {
    const snapshot = acceptEmergencySnapshot(
      null, feed(), now
    );

    expect(() =>
      acceptEmergencySnapshot(
        snapshot,
        feed(1, [{ ...notice, title: "Changed" }]),
        now
      )
    ).toThrow();
  });

  test("accepts unchanged content and refreshes its age", () => {
    const snapshot = acceptEmergencySnapshot(
      null, feed(), now
    );

    const next = acceptEmergencySnapshot(
      snapshot, feed(), now + 60000
    );

    expect(next.confirmedAt).toBe(now + 60000);
  });

  test("rejects duplicate announcement IDs", () => {
    expect(() =>
      acceptEmergencySnapshot(
        null, feed(1, [notice, notice]), now
      )
    ).toThrow();
  });

  test("rejects malformed announcements", () => {
    expect(() =>
      acceptEmergencySnapshot(
        null, feed(1, [{}]), now
      )
    ).toThrow();
  });

  test("successful empty feed removes previous notices", () => {
    const snapshot = acceptEmergencySnapshot(
      null, feed(), now
    );

    const next = acceptEmergencySnapshot(
      snapshot, feed(2, []), now + 1000
    );

    expect(
      getVisibleEmergencyAnnouncements(next, now + 1000)
    ).toEqual([]);
  });

  test("removes stale notices after five minutes", () => {
    const snapshot = acceptEmergencySnapshot(
      null, feed(), now
    );

    expect(
      getVisibleEmergencyAnnouncements(
        snapshot, now + MAX_STALE_MS
      )
    ).toEqual([]);
  });

  test("never displays an expired announcement", () => {
    const expiring = {
      ...notice,
      expiresAt: "2026-12-09T20:00:01Z",
    };

    const snapshot = acceptEmergencySnapshot(
      null, feed(1, [expiring]), now
    );

    expect(
      getVisibleEmergencyAnnouncements(snapshot, now + 1000)
    ).toEqual([]);
  });
});

describe("Emergency announcement polling", () => {
  test("refreshes an existing session and stops on unmount", async () => {
    jest.useFakeTimers();

    let mounted;

    try {
      const currentTime = Date.now();

      const activeNotice = {
        ...notice,
        startsAt: new Date(currentTime - 60000).toISOString(),
        expiresAt: new Date(currentTime + 600000).toISOString(),
      };

      const fetcher = jest.fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => feed(1, [activeNotice]),
        })
        .mockResolvedValue({
          ok: true,
          json: async () => feed(2, []),
        });

      const Probe = () => {
        const announcements = useEmergencyAnnouncements({
          pollMs: 1000,
          fetcher,
        });

        return (
          <div>{announcements[0]?.title || "No notice"}</div>
        );
      };

      mounted = render(<Probe />);

      await act(async () => {});

      expect(screen.getByText("Service disruption")).toBeTruthy();

      await act(async () => {
        jest.advanceTimersByTime(1200);
      });

      expect(screen.getByText("No notice")).toBeTruthy();

      mounted.unmount();
      mounted = null;

      const count = fetcher.mock.calls.length;

      await act(async () => {
        jest.advanceTimersByTime(10000);
      });

      expect(fetcher.mock.calls.length).toBe(count);
    } finally {
      mounted?.unmount();
      jest.useRealTimers();
    }
  });
});

test("emergency snapshots preserve links and treat link-only changes as revisions", () => {
  const link = {linkText: "Status details", linkUrl: "https://www.example.com/status"};
  const snapshot = acceptEmergencySnapshot(null, feed(3, [{...notice, ...link}]), now);
  expect(getVisibleEmergencyAnnouncements(snapshot, now)[0]).toEqual(expect.objectContaining(link));
  const changed = {...notice, ...link, linkUrl: "https://www.example.com/new-status"};
  expect(() => acceptEmergencySnapshot(snapshot, feed(3, [changed]), now)).toThrow();
  expect(acceptEmergencySnapshot(snapshot, feed(4, [changed]), now).announcements[0].linkUrl).toBe(changed.linkUrl);
  expect(() => acceptEmergencySnapshot(snapshot, feed(4, [{...notice, ...link, linkUrl: "data:text/html,bad"}]), now)).toThrow();
});
