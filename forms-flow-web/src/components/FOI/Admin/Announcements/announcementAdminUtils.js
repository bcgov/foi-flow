import { parseAnnouncementLink } from "../../Announcements/announcementLink";

export const PACIFIC_ZONE = "America/Vancouver";
const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: PACIFIC_ZONE,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export const isAnnouncementAdmin = (userDetail) => {
  const groups = userDetail?.groups;
  return Array.isArray(groups) && groups.every((g) => typeof g === "string") &&
    groups.some((g) => g.replace(/^\//, "") === "FOI Admin");
};

export const formatPacificInput = (value) => {
  const date = new Date(value);
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({type, value: part}) => [type, part]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
};

// Resolve a wall-clock minute using the browser's IANA timezone rules, not the
// workstation timezone or a hard-coded offset. Reject gaps and overlaps.
export const parsePacificInput = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new Error("Enter a valid Pacific date and time.");
  }
  const wall = new Date(`${value}:00Z`);
  if (!Number.isFinite(wall.getTime()) || wall.toISOString().slice(0, 16) !== value) {
    throw new Error("Enter a valid Pacific date and time.");
  }
  const offsets = new Set();
  for (let hours = -36; hours <= 36; hours += 6) {
    const instant = wall.getTime() + hours * 3600000;
    const local = Date.parse(`${formatPacificInput(instant)}:00Z`);
    offsets.add(local - instant);
  }
  const candidates = [...offsets].map((offset) => wall.getTime() - offset)
    .filter((instant) => formatPacificInput(instant) === value);
  if (candidates.length !== 1) {
    throw new Error(candidates.length === 0
      ? "That Pacific time does not exist. Choose a time outside the clock change."
      : "That Pacific time occurs twice. Choose a time outside the clock change.");
  }
  return new Date(candidates[0]).toISOString();
};

export const displayPacific = (value) => {
  if (!value) return "—";
  return `${formatPacificInput(value).replace("T", " ")} PT`;
};

export const lifecycle = (row, now = Date.now()) => {
  if (row.status !== "published") return row.status;
  if (Date.parse(row.expiresAt) <= now) return "expired";
  return Date.parse(row.startsAt) > now ? "scheduled" : "active";
};

export const createEditor = (row, now = Date.now()) => row ? {
  title: row.title, message: row.message, severity: row.severity,
  linkText: row.linkText || "", linkUrl: row.linkUrl || "",
  startsAt: formatPacificInput(row.startsAt), expiresAt: formatPacificInput(row.expiresAt),
} : {
  title: "", message: "", severity: "info", linkText: "", linkUrl: "",
  startsAt: formatPacificInput(now), expiresAt: formatPacificInput(now + 3600000),
};

// Copy content only. No source identity, revision, lifecycle or publication window.
export const createDuplicateEditor = (row, now = Date.now()) => ({
  ...createEditor(null, now), title: row.title, message: row.message, severity: row.severity,
  linkText: row.linkText || "", linkUrl: row.linkUrl || "",
});

export const buildPayload = (form, original) => {
  const title = form.title.trim();
  const message = form.message.trim();
  if (!title || title.length > 120 || !message || message.length > 1000) {
    throw new Error("Enter a title (1–120 characters) and a message (1–1,000 characters).");
  }
  if (!["info", "warning", "critical", "success"].includes(form.severity)) {
    throw new Error("Choose a valid severity.");
  }
  const timestamp = (key) => original && form[key] === formatPacificInput(original[key])
    ? original[key] : parsePacificInput(form[key]);
  const startsAt = timestamp("startsAt");
  const expiresAt = timestamp("expiresAt");
  if (Date.parse(expiresAt) <= Date.parse(startsAt)) {
    throw new Error("Expiration must be after the publication start.");
  }
  const link = parseAnnouncementLink({
    linkText: (form.linkText || "").trim() || undefined,
    linkUrl: (form.linkUrl || "").trim() || undefined,
  });
  return {title, message, severity: form.severity, startsAt, expiresAt, ...link};
};

// Publication intent is selected again when opening a saved draft. A draft retains
// concrete proposed dates; immediate relative duration is resolved on confirmation.
export const PUBLICATION_DURATIONS = [30, 60, 240, 1440];
export const createPublicationSettings = (row, now = Date.now()) => {
  if (!row) return {mode: "immediate", duration: "60"};
  if (row.status === "published" || Date.parse(row.startsAt) > now) return {mode: "scheduled", duration: "custom"};
  const minutes = Math.round((Date.parse(row.expiresAt) - Date.parse(row.startsAt)) / 60000);
  return {mode: "immediate", duration: PUBLICATION_DURATIONS.includes(minutes) ? String(minutes) : Date.parse(row.expiresAt) > now ? "custom" : "60"};
};

export const preparePublication = (form, original, settings, now = Date.now(), publishing = false) => {
  if (original?.status === "published") return {payload: buildPayload(form, original)};
  const mode = settings.mode;
  const duration = settings.duration;
  if (!["immediate", "scheduled"].includes(mode) ||
      (duration !== "custom" && !PUBLICATION_DURATIONS.includes(Number(duration)))) throw new Error("Choose publication timing.");
  const start = mode === "immediate" ? new Date(now).toISOString() :
    (original && form.startsAt === formatPacificInput(original.startsAt) ? original.startsAt : parsePacificInput(form.startsAt));
  const end = duration === "custom" ?
    (original && form.expiresAt === formatPacificInput(original.expiresAt) ? original.expiresAt : parsePacificInput(form.expiresAt)) :
    new Date(Date.parse(start) + Number(duration) * 60000).toISOString();
  // Validate content with the same existing field validation while preserving exact instants.
  const payload = buildPayload({...form, startsAt: formatPacificInput(start), expiresAt: formatPacificInput(end)}, {startsAt: start, expiresAt: end});
  if (publishing && (Date.parse(end) <= now || (mode === "scheduled" && Date.parse(start) <= now))) {
    throw new Error("Choose a publication window in the future, or publish immediately.");
  }
  return {payload, publication: {mode, ...(mode === "immediate" && duration !== "custom" ? {durationMinutes: Number(duration)} : {})}};
};
