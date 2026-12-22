import {createPublicationSettings, preparePublication, buildPayload, createDuplicateEditor, createEditor, formatPacificInput, isAnnouncementAdmin, lifecycle, parsePacificInput} from "./announcementAdminUtils";

test("recognizes only the exact admin group and rejects malformed claims", () => {
  expect(isAnnouncementAdmin({groups: ["/FOI Admin"]})).toBe(true);
  expect(isAnnouncementAdmin({groups: ["FOI Admin"]})).toBe(true);
  for (const detail of [undefined, {}, {groups: ["/FOI Admin", null]}, {groups: ["/Other/FOI Admin"]}, {groups: ["/Intake Team"]}]) {
    expect(isAnnouncementAdmin(detail)).toBe(false);
  }
});

test("converts Pacific wall-clock time independently of workstation timezone", () => {
  expect(parsePacificInput("2024-01-15T09:30")).toBe("2024-01-15T17:30:00.000Z");
  expect(parsePacificInput("2024-07-15T09:30")).toBe("2024-07-15T16:30:00.000Z");
  expect(formatPacificInput("2024-07-15T16:30:00Z")).toBe("2024-07-15T09:30");
});

test("rejects invalid calendar dates and clock-change gaps and overlaps", () => {
  for (const value of ["2024-02-30T12:00", "2024-03-10T02:30", "2024-11-03T01:30", ""]) {
    expect(() => parsePacificInput(value)).toThrow();
  }
});

test("computes status on exact publication and expiration boundaries", () => {
  const row = {status: "published", startsAt: "2024-07-15T16:30:00Z", expiresAt: "2024-07-15T17:30:00Z"};
  expect(lifecycle(row, Date.parse(row.startsAt)-1)).toBe("scheduled");
  expect(lifecycle(row, Date.parse(row.startsAt))).toBe("active");
  expect(lifecycle(row, Date.parse(row.expiresAt))).toBe("expired");
  expect(lifecycle({...row, status: "draft"})).toBe("draft");
  expect(lifecycle({...row, status: "withdrawn"})).toBe("withdrawn");
});

test("retains exact existing timestamps when an editor changes only content", () => {
  const row = {title: "Title", message: "Message", severity: "info", startsAt: "2024-07-15T16:30:15.234Z", expiresAt: "2024-07-15T17:30:10Z"};
  const form = {...createEditor(row), title: " Updated "};
  expect(buildPayload(form, row)).toEqual({...row, title: "Updated"});
});

test("rejects empty content and reversed publication window", () => {
  const form = {title: "Title", message: "Message", severity: "info", startsAt: "2024-07-15T09:30", expiresAt: "2024-07-15T10:30"};
  expect(() => buildPayload({...form, title: " "})).toThrow();
  expect(() => buildPayload({...form, expiresAt: form.startsAt})).toThrow();
  expect(Object.keys(buildPayload(form)).sort()).toEqual(["expiresAt", "message", "severity", "startsAt", "title"]);
});

test("duplicate copies content and link with a fresh publication window, not identity or revision", () => {
  const now = Date.parse("2024-07-15T16:30:00Z");
  const row = {id: 7, version: 9, status: "withdrawn", title: "Maintenance", message: "Save work", severity: "critical", startsAt: "2024-07-01T00:00:00Z", expiresAt: "2024-07-01T01:00:00Z", linkText: "Details", linkUrl: "https://www.example.com/status"};
  const form = createDuplicateEditor(row, now);
  expect(buildPayload(form, null)).toEqual({title: row.title, message: row.message, severity: row.severity, linkText: row.linkText, linkUrl: row.linkUrl, startsAt: "2024-07-15T16:30:00.000Z", expiresAt: "2024-07-15T17:30:00.000Z"});
  expect(form).not.toHaveProperty("id");
  expect(form).not.toHaveProperty("version");
});

test("optional links are validated as a pair and can be removed", () => {
  const original = {title: "Title", message: "Message", severity: "info", startsAt: "2024-07-15T16:30:00Z", expiresAt: "2024-07-15T17:30:00Z", linkText: "Details", linkUrl: "https://www.example.com"};
  const form = createEditor(original);
  expect(buildPayload(form, original)).toEqual(original);
  expect(() => buildPayload({...form, linkUrl: "javascript:alert(1)"}, original)).toThrow();
  expect(() => buildPayload({...form, linkText: ""}, original)).toThrow();
  expect(buildPayload({...form, linkText: "", linkUrl: ""}, original)).not.toHaveProperty("linkUrl");
});


test("relative publication is prepared at review time, with explicit server-side duration intent", () => {
  const opened = Date.parse("2024-07-15T16:30:00Z");
  const form = {...createEditor(null, opened), title: "Maintenance", message: "Save work"};
  const review = preparePublication(form, null, createPublicationSettings(null), opened + 45 * 60000, true);
  expect(review.publication).toEqual({mode: "immediate", durationMinutes: 60});
  expect(Date.parse(review.payload.expiresAt) - Date.parse(review.payload.startsAt)).toBe(3600000);
  expect(Date.parse(review.payload.startsAt)).toBe(opened + 45 * 60000);
});

test("expired scheduled timing is rejected on publish but can be saved as a draft", () => {
  const now = Date.parse("2024-07-15T16:30:00Z");
  const form = {...createEditor(null, now - 86400000), title: "Maintenance", message: "Save work"};
  const settings = {mode: "scheduled", duration: "60"};
  expect(() => preparePublication(form, null, settings, now, true)).toThrow(/future/);
  expect(() => preparePublication(form, null, settings, now, false)).not.toThrow();
});
