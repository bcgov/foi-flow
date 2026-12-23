import React, { useLayoutEffect, useRef, useState } from "react";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import { getAnnouncementLink } from "./announcementLink";
import "./announcementBanner.scss";

const SEVERITY_CONFIG = {
  info: {
    label: "Information",
    Icon: InfoOutlinedIcon,
  },
  warning: {
    label: "Service advisory",
    Icon: WarningAmberIcon,
  },
  critical: {
    label: "Service disruption",
    Icon: ErrorOutlineIcon,
  },
  success: {
    label: "Service update",
    Icon: CheckCircleOutlineIcon,
  },
};

const updatedFormatter = new Intl.DateTimeFormat("en-CA", {timeZone: "America/Vancouver", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"});

// Admin revisions are per notice. The emergency revision covers the entire
// feed, so an edit to another notice must not reset this one's disclosure.
const noticeRevision = (notice) =>
  notice.version ?? JSON.stringify([
    notice.title, notice.message, notice.severity, notice.startsAt,
    notice.expiresAt, notice.linkText, notice.linkUrl,
  ]);

const AnnouncementItem = ({ announcement, primary, onPrimaryExpandedChange }) => {
  const summaryRef = useRef(null);
  const linkFocused = useRef(false);
  const revision = noticeRevision(announcement);
  const [preference, setPreference] = useState(null);
  const expanded = preference ?? primary;
  const { linkText, linkUrl } = getAnnouncementLink(announcement);
  const { label, Icon } =
    SEVERITY_CONFIG[announcement.severity] ||
    SEVERITY_CONFIG.info;

  useLayoutEffect(() => {
    setPreference(null);
  }, [revision]);

  useLayoutEffect(() => {
    // A poll can remove the focused link or close its parent disclosure.
    if (linkFocused.current && (!expanded || !linkUrl)) {
      linkFocused.current = false;
      summaryRef.current.focus();
    }
  }, [expanded, linkUrl]);

  useLayoutEffect(() => {
    if (primary) onPrimaryExpandedChange?.(expanded);
  }, [primary, expanded, onPrimaryExpandedChange]);

  const handleToggle = (event) => {
    // Changing the default when a notice moves to the top also fires toggle.
    const { open } = event.currentTarget;
    if (open !== expanded) setPreference(open);
  };

  return (
    <details
      className={`foi-announcement foi-announcement--${announcement.severity}`}
      open={expanded}
      onToggle={handleToggle}
    >
      <summary
        ref={summaryRef}
        className="foi-announcement__toggle"
        aria-label={`${label}: ${announcement.title}`}
      >
        <Icon className="foi-announcement__icon" aria-hidden="true" focusable="false" />
        <span className="foi-announcement__heading">
          <span className="foi-announcement__severity">{label}:</span>
          <strong className="foi-announcement__title">{announcement.title}</strong>
        </span>
        <ExpandMoreIcon className="foi-announcement__chevron" aria-hidden="true" focusable="false" />
      </summary>

      <div className="foi-announcement__content">
        <p className="foi-announcement__message">
          {announcement.message}
        </p>
        {announcement.source === "admin" && typeof announcement.updatedAt === "string" && Number.isFinite(Date.parse(announcement.updatedAt)) && (
          <p className="foi-announcement__updated">Updated <time dateTime={announcement.updatedAt}>{updatedFormatter.format(new Date(announcement.updatedAt))} PT</time></p>
        )}
        {linkUrl && (
          <a
            className="foi-announcement__link"
            href={linkUrl}
            target="_blank"
            rel="noopener noreferrer"
            onFocus={() => { linkFocused.current = true; }}
            onBlur={() => { linkFocused.current = false; }}
          >
            {linkText} <OpenInNewIcon fontSize="inherit" aria-hidden="true" focusable="false" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </div>
    </details>
  );
};

const AnnouncementBanner = ({ announcements = [], onPrimaryExpandedChange }) => {
  if (!announcements.length) {
    return null;
  }

  return (
    <section
      className="foi-announcements"
      aria-label="Service announcements"
    >
      {announcements.map((announcement, index) => (
        <AnnouncementItem
          key={JSON.stringify([announcement.source, announcement.id])}
          announcement={announcement}
          primary={index === 0}
          onPrimaryExpandedChange={onPrimaryExpandedChange}
        />
      ))}
    </section>
  );
};

export default AnnouncementBanner;
