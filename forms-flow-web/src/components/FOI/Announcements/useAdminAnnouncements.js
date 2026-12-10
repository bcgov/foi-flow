import { useEffect, useState } from "react";
import { announcementClient, ANNOUNCEMENTS_CHANGED_EVENT } from "../../../apiManager/services/FOI/foiAnnouncementServices";
import { ADMIN_MAX_STALE_MS, nextAdminBoundary, parseAdminFeed, visibleAdminAnnouncements } from "./adminAnnouncementFeed";

const EMPTY = [];

// This polling loop is intentionally independent from the emergency feed.
export default function useAdminAnnouncements(scope, {
  pollMs = 60000, load = announcementClient.active,
} = {}) {
  const [view, setView] = useState({ scope: null, notices: EMPTY });

  useEffect(() => {
    if (!scope) {
      setView(previous => previous.scope === null ? previous : { scope: null, notices: EMPTY });
      return undefined;
    }
    let stopped = false;
    let inFlight = false;
    let refreshPending = false;
    let failures = 0;
    let pollTimer;
    let boundaryTimer;
    let snapshot = null;
    let controller;

    const display = () => {
      window.clearTimeout(boundaryTimer);
      if (stopped) return;
      const now = Date.now();
      setView({ scope, notices: visibleAdminAnnouncements(snapshot, now) });
      const boundary = nextAdminBoundary(snapshot, now);
      if (boundary !== null) {
        boundaryTimer = window.setTimeout(display, Math.max(1, boundary - now));
      }
    };

    const poll = async () => {
      if (stopped || inFlight) return;
      window.clearTimeout(pollTimer);
      inFlight = true;
      refreshPending = false;
      controller = new AbortController();
      try {
        const payload = await load(controller.signal);
        if (stopped) return;
        const announcements = parseAdminFeed(payload);
        // If a write happened while this GET was in flight, get a fresh snapshot
        // instead of accepting a response which may predate the change.
        if (!refreshPending) snapshot = { announcements, confirmedAt: Date.now() };
        failures = 0;
      } catch (error) {
        if (stopped) return;
        const status = error?.response?.status;
        if (status === 401 || status === 403) snapshot = null;
        failures += 1;
      } finally {
        inFlight = false;
        if (!stopped) {
          display();
          if (refreshPending) {
            // A write or foreground transition requested one follow-up fetch.
            pollTimer = window.setTimeout(poll, 0);
          } else {
            const delay = Math.min(ADMIN_MAX_STALE_MS, pollMs * 2 ** Math.min(failures, 6));
            const jitter = failures ? 0.9 + Math.random() * 0.2 : 1;
            pollTimer = window.setTimeout(poll, Math.min(ADMIN_MAX_STALE_MS, delay * jitter));
          }
        }
      }
    };

    const refresh = () => {
      if (stopped) return;
      display();
      if (inFlight) refreshPending = true;
      else void poll();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };

    display();
    void poll();
    window.addEventListener(ANNOUNCEMENTS_CHANGED_EVENT, refresh);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", refresh);
    return () => {
      stopped = true;
      controller?.abort();
      window.clearTimeout(pollTimer);
      window.clearTimeout(boundaryTimer);
      window.removeEventListener(ANNOUNCEMENTS_CHANGED_EVENT, refresh);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", refresh);
    };
  }, [scope, pollMs, load]);

  return scope && view.scope === scope ? view.notices : EMPTY;
}
