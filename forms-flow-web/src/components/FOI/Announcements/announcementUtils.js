export const SEVERITIES = new Set([
  "info",
  "warning",
  "critical",
  "success",
]);

const SEVERITY_PRIORITY = {
  critical: 4,
  warning: 3,
  info: 2,
  success: 1,
};

const hasTimezone = (value) =>
  typeof value === "string" &&
  /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);

export const isValidAnnouncement = (announcement) => {
  if (!announcement || typeof announcement !== "object") {
    return false;
  }

  const {
    id,
    title,
    message,
    severity,
    startsAt,
    expiresAt,
  } = announcement;

  if (
    (typeof id !== "string" && typeof id !== "number") ||
    !String(id).trim() ||
    typeof title !== "string" ||
    !title.trim() ||
    typeof message !== "string" ||
    !message.trim() ||
    !SEVERITIES.has(severity) ||
    !hasTimezone(startsAt) ||
    !hasTimezone(expiresAt)
  ) {
    return false;
  }

  const start = Date.parse(startsAt);
  const end = Date.parse(expiresAt);

  return (
    Number.isFinite(start) &&
    Number.isFinite(end) &&
    end > start
  );
};

export const isActiveAnnouncement = (
  announcement,
  now = Date.now()
) => {
  if (!isValidAnnouncement(announcement)) {
    return false;
  }

  return (
    now >= Date.parse(announcement.startsAt) &&
    now < Date.parse(announcement.expiresAt)
  );
};

export const selectActiveAnnouncements = (
  { admin = [], emergency = [] } = {},
  now = Date.now()
) => {
  const normalize = (items, source) =>
    (Array.isArray(items) ? items : [])
      .filter((item) => isActiveAnnouncement(item, now))
      .map((item) => ({ ...item, source }));

  return [
    ...normalize(emergency, "emergency"),
    ...normalize(admin, "admin"),
  ].sort((a, b) => {
    // Emergency notices always take source priority.
    if (a.source !== b.source) {
      return a.source === "emergency" ? -1 : 1;
    }

    // Higher severity first.
    const severityDifference =
      SEVERITY_PRIORITY[b.severity] -
      SEVERITY_PRIORITY[a.severity];

    if (severityDifference !== 0) {
      return severityDifference;
    }

    // Most recent publication first.
    const dateDifference =
      Date.parse(b.startsAt) - Date.parse(a.startsAt);

    if (dateDifference !== 0) {
      return dateDifference;
    }

    return String(a.id).localeCompare(String(b.id));
  });
};
