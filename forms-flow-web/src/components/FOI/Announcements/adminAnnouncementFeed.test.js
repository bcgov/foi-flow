import { ADMIN_MAX_STALE_MS, announcementSessionScope, nextAdminBoundary, parseAdminFeed, visibleAdminAnnouncements } from "./adminAnnouncementFeed";

const now = Date.parse("2026-12-09T22:00:00Z");
const notice = (overrides = {}) => ({
  id: 7, version: 3, title: "Maintenance", message: "Save your work.", severity: "warning",
  startsAt: "2026-12-09T21:00:00Z", expiresAt: "2026-12-09T23:00:00Z",
  updatedAt: "2026-12-09T21:30:00Z", ...overrides,
});

test("normalizes numeric IDs and allowlists display fields", () => {
  expect(parseAdminFeed({ announcements: [notice({ createdBy: "not-for-display" })] })).toEqual([
    { ...notice(), id: "7" },
  ]);
});

test.each([
  null, {}, { announcements: null }, { announcements: [notice({ id: "7" })] },
  { announcements: [notice({ version: 0 })] }, { announcements: [notice(), notice()] },
  { announcements: [notice({ severity: "unknown" })] },
  { announcements: [notice({ updatedAt: "2026-12-09T21:30:00" })] },
  { announcements: [notice({ expiresAt: "2026-12-09T20:00:00Z" })] },
])("rejects malformed or ambiguous snapshots %#", (payload) => {
  expect(() => parseAdminFeed(payload)).toThrow();
});

test("accepts a successful empty response", () => {
  expect(parseAdminFeed({ announcements: [] })).toEqual([]);
});

test("staleness is bounded and expiry takes precedence", () => {
  const snapshot = { confirmedAt: now, announcements: parseAdminFeed({ announcements: [notice()] }) };
  expect(visibleAdminAnnouncements(snapshot, now)).toHaveLength(1);
  expect(visibleAdminAnnouncements(snapshot, now + ADMIN_MAX_STALE_MS)).toEqual([]);
  const expiresAt = new Date(now + 2500).toISOString();
  const expiring = { ...snapshot, announcements: parseAdminFeed({ announcements: [notice({ expiresAt })] }) };
  expect(nextAdminBoundary(expiring, now)).toBe(now + 2500);
  expect(visibleAdminAnnouncements(expiring, now + 2500)).toEqual([]);
});

test("session scope requires an authorized identity and is stable across group ordering", () => {
  const user = { preferred_username: "test", groups: ["/Intake Team", "/FOI Admin"] };
  const scope = announcementSessionScope(true, true, user);
  expect(scope).toBeTruthy();
  expect(announcementSessionScope(true, true, { ...user, groups: [...user.groups].reverse() })).toBe(scope);
  expect(announcementSessionScope(false, true, user)).toBeNull();
  expect(announcementSessionScope(true, false, user)).toBeNull();
  expect(announcementSessionScope(true, true, {})).toBeNull();
  expect(announcementSessionScope(true, true, { ...user, preferred_username: "different" })).not.toBe(scope);
  const distinctGroups = ["/é", "/e\u0301", "/A", "/a"];
  const mixed = announcementSessionScope(true, true, {...user, groups: distinctGroups});
  expect(mixed).toEqual(JSON.stringify(["test", ["/A", "/a", "/e\u0301", "/é"]]));
  expect(announcementSessionScope(true, true, {...user, groups: [...distinctGroups].reverse()})).toBe(mixed);
});

test("accepts and preserves valid optional links and rejects unsafe pairs", () => {
  const link = {linkText: "Details", linkUrl: "https://www.example.com/status"};
  expect(parseAdminFeed({announcements: [notice(link)]})[0]).toEqual(expect.objectContaining(link));
  expect(() => parseAdminFeed({announcements: [notice({...link, linkUrl: "javascript:alert(1)"})]})).toThrow();
  expect(() => parseAdminFeed({announcements: [notice({linkUrl: link.linkUrl})]})).toThrow();
});
