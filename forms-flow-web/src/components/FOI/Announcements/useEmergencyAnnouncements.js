import { useEffect, useState } from "react";
import { acceptEmergencySnapshot, getVisibleEmergencyAnnouncements } from "./emergencyAnnouncementFeed";

const MAX_STALE_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5000;
const FOREGROUND_REFRESH_MS = 5000;
const EMPTY = [];
const defaultFetch = (...args) => window.fetch(...args);

// Reuse the existing validated revision/snapshot contract. The clock runs only
// at a start, expiry or stale boundary instead of ticking every second.
export const nextEmergencyBoundary = (confirmedAt, notices, now) => {
  if (!Number.isFinite(confirmedAt) || !notices.length || now >= confirmedAt + MAX_STALE_MS) return null;
  const future = [confirmedAt + MAX_STALE_MS];
  for (const notice of notices) {
    for (const value of [notice.startsAt, notice.expiresAt]) {
      const time = Date.parse(value);
      if (time > now) future.push(time);
    }
  }
  return Math.min(...future);
};

export default function useEmergencyAnnouncements({
  enabled = true,
  url = "/operational/announcements.json",
  pollMs = 60000,
  fetcher = defaultFetch,
} = {}) {
  const [view, setView] = useState(null);

  useEffect(() => {
    if (!enabled) {
      setView(null);
      return undefined;
    }
    let stopped = false;
    let inFlight = false;
    let lastAttempt = -Infinity;
    let failures = 0;
    let snapshot = null;
    let confirmedAt = null;
    let schedule = [];
    let pollTimer;
    let boundaryTimer;
    let deadlineTimer;
    let controller;
    let rejectDeadline;

    const display = () => {
      window.clearTimeout(boundaryTimer);
      if (stopped) return;
      const now = Date.now();
      const notices = confirmedAt !== null && now < confirmedAt + MAX_STALE_MS
        ? getVisibleEmergencyAnnouncements(snapshot, now) : EMPTY;
      const signature = JSON.stringify(notices);
      setView(previous => previous?.url === url && previous?.fetcher === fetcher &&
        previous?.pollMs === pollMs && previous?.signature === signature
        ? previous : { url, fetcher, pollMs, signature, notices });
      const boundary = nextEmergencyBoundary(confirmedAt, schedule, now);
      if (boundary !== null) {
        boundaryTimer = window.setTimeout(display, Math.max(1, boundary - now));
      }
    };

    const poll = async () => {
      if (stopped || inFlight) return;
      window.clearTimeout(pollTimer);
      inFlight = true;
      lastAttempt = Date.now();
      controller = new AbortController();
      const signal = controller.signal;
      try {
        const deadline = new Promise((resolve, reject) => {
          rejectDeadline = reject;
          deadlineTimer = window.setTimeout(() => {
            controller.abort();
            reject(new Error("Emergency feed request timed out."));
          }, REQUEST_TIMEOUT_MS);
        });
        const payload = await Promise.race([
          (async () => {
            const response = await fetcher(url, { cache: "no-store", credentials: "omit", signal });
            if (!response.ok) throw new Error("Emergency feed unavailable.");
            return response.json();
          })(),
          deadline,
        ]);
        if (stopped || signal.aborted) return;
        const now = Date.now();
        const accepted = acceptEmergencySnapshot(snapshot, payload, now);
        // The existing validator rejects stale/conflicting revisions. Do not
        // extend the last confirmation time when a snapshot was not accepted.
        if (!accepted || accepted === snapshot) throw new Error("Emergency snapshot not accepted.");
        snapshot = accepted;
        confirmedAt = now;
        schedule = payload.announcements.map(({ startsAt, expiresAt }) => ({ startsAt, expiresAt }));
        failures = 0;
      } catch (_) {
        // A failed/invalid response must not refresh the last valid snapshot.
        // Backoff and the stale deadline handle the outage without logging feed content.
        if (!stopped) failures += 1;
      } finally {
        window.clearTimeout(deadlineTimer);
        rejectDeadline = undefined;
        inFlight = false;
        if (!stopped) {
          display();
          const delay = Math.min(MAX_STALE_MS, pollMs * 2 ** Math.min(failures, 6));
          const jitter = failures ? 0.9 + Math.random() * 0.2 : 1;
          pollTimer = window.setTimeout(poll, Math.min(MAX_STALE_MS, delay * jitter));
        }
      }
    };

    const foreground = () => {
      if (stopped || document.visibilityState !== "visible") return;
      display();
      if (!inFlight && Date.now() - lastAttempt >= FOREGROUND_REFRESH_MS) void poll();
    };
    display();
    void poll();
    document.addEventListener("visibilitychange", foreground);
    window.addEventListener("pageshow", foreground);
    return () => {
      stopped = true;
      controller?.abort();
      rejectDeadline?.(new Error("Emergency polling stopped."));
      window.clearTimeout(deadlineTimer);
      window.clearTimeout(pollTimer);
      window.clearTimeout(boundaryTimer);
      document.removeEventListener("visibilitychange", foreground);
      window.removeEventListener("pageshow", foreground);
    };
  }, [enabled, url, pollMs, fetcher]);

  return enabled && view?.url === url && view?.fetcher === fetcher && view?.pollMs === pollMs
    ? view.notices : EMPTY;
}
