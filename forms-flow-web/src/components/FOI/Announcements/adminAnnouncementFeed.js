import { isValidAnnouncement, selectActiveAnnouncements } from "./announcementUtils";
import { parseAnnouncementLink } from "./announcementLink";

export const ADMIN_MAX_STALE_MS = 5 * 60 * 1000;

// Use explicit code-unit ordering, including case and distinct Unicode strings.
const compareGroupNames = (left, right) => {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
};

// Never use the token itself as a React state/cache key.
export const announcementSessionScope = (authenticated, authorized, detail) => {
  if (authenticated !== true || authorized !== true) return null;
  const identity = detail?.sub || detail?.foi_preferred_username || detail?.preferred_username;
  const groups = detail?.groups;
  if (typeof identity !== "string" || !identity.trim() || !Array.isArray(groups) ||
      !groups.length || groups.some(group => typeof group !== "string")) return null;
  return JSON.stringify([identity, [...groups].sort(compareGroupNames)]);
};

export const parseAdminFeed = (payload) => {
  if (!payload || !Array.isArray(payload.announcements)) {
    throw new Error("Invalid active announcement response.");
  }
  const seen = new Set();
  return payload.announcements.map(notice => {
    if (!notice || !Number.isSafeInteger(notice.id) || notice.id < 1 ||
        !Number.isSafeInteger(notice.version) || notice.version < 1 || seen.has(notice.id)) {
      throw new Error("Invalid active announcement identity or version.");
    }
    const clean = {
      id: String(notice.id), version: notice.version, title: notice.title,
      message: notice.message, severity: notice.severity,
      startsAt: notice.startsAt, expiresAt: notice.expiresAt, updatedAt: notice.updatedAt,
    };
    if (!isValidAnnouncement(clean) || clean.title.length > 120 || clean.message.length > 1000 ||
        typeof clean.updatedAt !== "string" || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(clean.updatedAt) ||
        !Number.isFinite(Date.parse(clean.updatedAt))) {
      throw new Error("Invalid active announcement content.");
    }
    seen.add(notice.id);
    return { ...clean, ...parseAnnouncementLink(notice) };
  });
};

export const visibleAdminAnnouncements = (snapshot, now = Date.now()) => {
  if (!snapshot || now - snapshot.confirmedAt >= ADMIN_MAX_STALE_MS) return [];
  return selectActiveAnnouncements({ admin: snapshot.announcements }, now);
};

export const nextAdminBoundary = (snapshot, now = Date.now()) => {
  if (!snapshot || now - snapshot.confirmedAt >= ADMIN_MAX_STALE_MS) return null;
  const boundaries = [snapshot.confirmedAt + ADMIN_MAX_STALE_MS];
  snapshot.announcements.forEach(notice => {
    boundaries.push(Date.parse(notice.startsAt), Date.parse(notice.expiresAt));
  });
  return Math.min(...boundaries.filter(boundary => boundary > now));
};
