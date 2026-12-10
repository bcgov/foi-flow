import React, {useEffect, useRef, useState} from "react";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import {announcementConfig} from "../../../../constants/FOI/announcementConfig";
import {acceptEmergencySnapshot, getVisibleEmergencyAnnouncements} from "../../Announcements/emergencyAnnouncementFeed";
import {parseAdminFeed} from "../../Announcements/adminAnnouncementFeed";
import AnnouncementBanner from "../../Announcements/AnnouncementBanner";
import {displayPacific} from "./announcementAdminUtils";

function FeedHeading({label, result}) {
  let Icon = InfoOutlinedIcon;
  let state = "unchecked";
  if (result) {
    Icon = result.ok ? CheckCircleOutlineIcon : ErrorOutlineIcon;
    state = result.ok ? "available" : "unavailable";
  }
  return <strong className="announcement-feed-heading"><Icon className={`announcement-feed-icon announcement-feed-icon--${state}`} aria-hidden="true" focusable="false"/>{label}</strong>;
}

// On-demand observation from this browser, not an infrastructure-wide health check.
// No additional background polling or database dependency for the emergency feed.
export default function AnnouncementDeliveryStatus({client, fetcher = (...args) => window.fetch(...args)}) {
  const [admin, setAdmin] = useState(null);
  const [emergency, setEmergency] = useState(null);
  const [checking, setChecking] = useState(false);
  const snapshot = useRef(null);
  const running = useRef(null);
  useEffect(() => () => {running.current?.abort();}, []);

  const check = async () => {
    if (running.current) return;
    const controller = new AbortController();
    running.current = controller;
    const signal = controller.signal;
    setChecking(true);
    // Each check has an independent deadline; an aborted check never writes results.
    const deadline = async (operation, ms) => {
      let timer;
      let onAbort;
      try {
        return await Promise.race([Promise.resolve().then(operation), new Promise((_, reject) => {
          timer = window.setTimeout(() => reject(new Error("Check timed out")), ms);
          onAbort = () => reject(new Error("Check cancelled"));
          signal.addEventListener("abort", onAbort, {once: true});
        })]);
      } finally {window.clearTimeout(timer); signal.removeEventListener("abort", onAbort);}
    };
    const observeAdmin = async () => {
      try {
        const notices = parseAdminFeed(await deadline(() => client.active(signal), 10000));
        if (!signal.aborted) setAdmin({ok: true, checkedAt: Date.now(), confirmedAt: Date.now(), count: notices.length});
      } catch (_) {
        // Report failure without exposing raw transport errors or credentials.
        if (!signal.aborted) setAdmin(previous => ({ok: false, checkedAt: Date.now(), confirmedAt: previous?.confirmedAt}));
      }
    };
    const observeEmergency = async () => {
      const feedController = new AbortController();
      const abort = () => feedController.abort();
      signal.addEventListener("abort", abort, {once: true});
      try {
        const payload = await deadline(async () => {
          const response = await fetcher(announcementConfig.emergencyUrl, {cache: "no-store", credentials: "omit", signal: feedController.signal});
          if (!response.ok) throw new Error("Feed unavailable");
          return response.json();
        }, 5000);
        if (signal.aborted) return;
        const accepted = acceptEmergencySnapshot(snapshot.current, payload);
        snapshot.current = accepted;
        setEmergency({ok: true, checkedAt: Date.now(), confirmedAt: accepted.confirmedAt, revision: accepted.revision, notices: getVisibleEmergencyAnnouncements(accepted)});
      } catch (_) {
        // An invalid/stale feed is an unavailable result, not a successful empty feed.
        if (!signal.aborted) setEmergency(previous => ({ok: false, checkedAt: Date.now(), confirmedAt: previous?.confirmedAt, revision: previous?.revision}));
      } finally {abort(); signal.removeEventListener("abort", abort);}
    };
    try {await Promise.all([observeAdmin(), observeEmergency()]);}
    finally {
      if (!signal.aborted) setChecking(false);
      controller.abort(); running.current = null;
    }
  };
  const describe = (result) => {
    if (!result) return "Not checked";
    return result.ok ? "Available at last check" : "Unavailable or invalid at last check";
  };
  const stamp = result => result?.checkedAt ? ` · Checked ${displayPacific(result.checkedAt)}` : "";
  return <section className="announcement-delivery-status" aria-label="Announcement delivery">
    <div className="announcement-list-heading"><h2>Announcement delivery</h2><button type="button" disabled={checking} onClick={check}>{checking ? "Checking…" : "Check delivery"}</button></div>
    <p className="announcement-delivery-help">Read-only check from this browser. Does not verify every frontend replica or replace infrastructure monitoring.</p>
    <div role="status" aria-live="polite" className="announcement-delivery-results">
      <div><FeedHeading label="Administrative feed" result={admin}/><small>{describe(admin)}{stamp(admin)}{admin?.ok && ` · ${admin.count} active`}</small></div>
      <div><FeedHeading label="Emergency feed" result={emergency}/><small>{describe(emergency)}{stamp(emergency)}{emergency?.revision != null && ` · Last accepted revision ${emergency.revision}`}</small></div>
    </div>
    {emergency?.ok && <div><small>Emergency notices returned at the last check (DevOps managed)</small>{emergency.notices.length ? <AnnouncementBanner announcements={emergency.notices}/> : <p>No active emergency notices at the last check.</p>}</div>}
    {emergency && !emergency.ok && emergency.confirmedAt && <small>Last valid emergency response: {displayPacific(emergency.confirmedAt)}. Current content could not be confirmed.</small>}
  </section>;
}
