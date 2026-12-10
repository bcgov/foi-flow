import { parseAnnouncementLink } from "./announcementLink";
import {
  isValidAnnouncement,
  selectActiveAnnouncements,
} from "./announcementUtils";

export const MAX_STALE_MS = 5 * 60 * 1000;

export const parseEmergencyFeed = (payload) => {
  if (
    !payload ||
    payload.schemaVersion !== 1 ||
    !Number.isSafeInteger(payload.revision) ||
    payload.revision < 0 ||
    !Array.isArray(payload.announcements) ||
    payload.announcements.length > 10
  ) {
    throw new Error("Invalid announcement feed");
  }

  const ids = new Set();

  const announcements = payload.announcements.map((item) => {
    if (!isValidAnnouncement(item)) {
      throw new Error("Invalid announcement");
    }

    const id = String(item.id).trim();

    if (
      ids.has(id) ||
      id.length > 100 ||
      item.title.length > 120 ||
      item.message.length > 1000
    ) {
      throw new Error("Invalid announcement fields");
    }

    ids.add(id);

    return {
      id,
      title: item.title.trim(),
      message: item.message,
      severity: item.severity,
      startsAt: item.startsAt,
      expiresAt: item.expiresAt,
      ...parseAnnouncementLink(item),
    };
  });

  return {
    schemaVersion: 1,
    revision: payload.revision,
    announcements,
  };
};

export const acceptEmergencySnapshot = (
  previous,
  payload,
  now = Date.now()
) => {
  const next = parseEmergencyFeed(payload);

  if (previous) {
    if (next.revision < previous.revision) {
      throw new Error("Older announcement revision");
    }

    if (
      next.revision === previous.revision &&
      JSON.stringify(next.announcements) !==
        JSON.stringify(previous.announcements)
    ) {
      throw new Error("Conflicting announcement revision");
    }
  }

  return {
    ...next,
    confirmedAt: now,
  };
};

export const getVisibleEmergencyAnnouncements = (
  snapshot,
  now = Date.now()
) => {
  if (
    !snapshot ||
    now - snapshot.confirmedAt >= MAX_STALE_MS
  ) {
    return [];
  }

  return selectActiveAnnouncements(
    { emergency: snapshot.announcements },
    now
  );
};
