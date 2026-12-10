// Keep the disposable demo strictly opt-in and loopback-only.
// Production uses the deployed API and a same-origin static emergency feed.
export function resolveAnnouncementConfig(environment, previewFlag, hostname) {
  const localDemo = environment === "development" && previewFlag === "true" &&
    ["localhost", "127.0.0.1"].includes(hostname);
  return {
    enabled: environment === "production" || localDemo,
    localDemo,
    emergencyUrl: localDemo
      ? "http://127.0.0.1:4179/operational/announcements.json"
      : "/operational/announcements.json",
    pollMs: localDemo ? 10000 : 60000,
  };
}

export const announcementConfig = resolveAnnouncementConfig(
  process.env.NODE_ENV,
  process.env.REACT_APP_FOI_ANNOUNCEMENT_POC,
  typeof window === "undefined" ? "" : window.location.hostname
);
export const announcementFeatureEnabled = announcementConfig.enabled;
