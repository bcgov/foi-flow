// Use the same deliberately narrow link contract in the editor and both feeds.
// No HTML, relative URLs, credentials, IP literals, or non-HTTPS schemes.
const DNS_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

export const isSafeAnnouncementUrl = (value) => {
  if (typeof value !== "string" || !value || value.length > 2048 ||
      /[^\x21-\x7e]/.test(value) || /[\\<>"`]/.test(value) || /%(?![0-9a-f]{2})/i.test(value)) return false;
  const authority = /^https:\/\/([^/?#]+)(?:[/?#].*)?$/i.exec(value);
  if (!authority) return false;
  const match = /^([A-Za-z0-9.-]+)(?::(\d{1,5}))?$/.exec(authority[1]);
  if (!match) return false;
  const [, host, port] = match;
  const labels = host.split(".");
  if (host.length > 253 || labels.length < 2 || !labels.every(label => DNS_LABEL.test(label)) ||
      !/^[A-Za-z]/.test(labels.at(-1)) || (port && (+port < 1 || +port > 65535))) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && url.hostname === host.toLowerCase();
  } catch (_) {
    // URL parsing can reject a malformed address. Fail closed without exposing its contents.
    return false;
  }
};

// Absent/null fields are backward compatible. Present fields must form a valid pair.
export const parseAnnouncementLink = (notice) => {
  const { linkText, linkUrl } = notice || {};
  if (linkText == null && linkUrl == null) return {};
  if (typeof linkText !== "string" || !linkText.trim() || linkText.length > 120 ||
      typeof linkUrl !== "string" || linkUrl.length > 2048 || !isSafeAnnouncementUrl(linkUrl.trim())) {
    throw new Error("Provide link text (1–120 characters) and a valid HTTPS URL (up to 2,048 characters), or leave both blank.");
  }
  return { linkText: linkText.trim(), linkUrl: linkUrl.trim() };
};

// Defense in depth: never render an invalid href, even if a caller bypasses a feed parser.
export const getAnnouncementLink = (notice) => {
  try { return parseAnnouncementLink(notice); }
  catch (_) { return {}; }
};
