import React from "react";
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

const AnnouncementItem = ({ announcement }) => {
  const { linkText, linkUrl } = getAnnouncementLink(announcement);
  const { label, Icon } =
    SEVERITY_CONFIG[announcement.severity] ||
    SEVERITY_CONFIG.info;

  return (
    <div
      className={
        `foi-announcement foi-announcement--${announcement.severity}`
      }
    >
      <Icon
        className="foi-announcement__icon"
        aria-hidden="true"
        focusable="false"
      />

      <div className="foi-announcement__content">
        <div className="foi-announcement__heading">
          <span className="foi-announcement__severity">
            {label}:
          </span>

          <strong className="foi-announcement__title">
            {announcement.title}
          </strong>
        </div>

        <p className="foi-announcement__message">
          {announcement.message}
        </p>
        {announcement.source === "admin" && typeof announcement.updatedAt === "string" && Number.isFinite(Date.parse(announcement.updatedAt)) && (
          <p className="foi-announcement__updated">Updated <time dateTime={announcement.updatedAt}>{updatedFormatter.format(new Date(announcement.updatedAt))} PT</time></p>
        )}
        {linkUrl && (
          <a className="foi-announcement__link" href={linkUrl} target="_blank" rel="noopener noreferrer">
            {linkText}<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </div>
    </div>
  );
};

const AnnouncementBanner = ({ announcements = [] }) => {
  if (!announcements.length) {
    return null;
  }

  const [primary, ...additional] = announcements;
  const additionalCritical = additional.filter(notice => notice.severity === "critical").length;

  return (
    <section
      className="foi-announcements"
      aria-label="Service announcements"
    >
      <AnnouncementItem announcement={primary} />

      {additional.length > 0 && (
        <details className="foi-announcements__additional">
          <summary>
            {additional.length} additional service{" "}
            {additional.length === 1
              ? "announcement"
              : "announcements"}
            {additionalCritical > 0 && ` (${additionalCritical} critical)`}
          </summary>

          {additional.map((announcement) => (
            <AnnouncementItem
              key={`${announcement.source}:${announcement.id}`}
              announcement={announcement}
            />
          ))}
        </details>
      )}
    </section>
  );
};

export default AnnouncementBanner;
