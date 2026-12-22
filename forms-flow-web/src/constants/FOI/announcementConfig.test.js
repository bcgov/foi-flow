import { resolveAnnouncementConfig } from "./announcementConfig";

test.each(["localhost", "127.0.0.1", "foi.example.test"])(
  "production never selects the demo on %s even if its flag is present", hostname => {
    expect(resolveAnnouncementConfig("production", "true", hostname)).toEqual({
      enabled: true, localDemo: false, emergencyUrl: "/operational/announcements.json", pollMs: 60000,
    });
  }
);
test.each(["localhost", "127.0.0.1"])("explicit loopback demo works on %s", hostname => {
  expect(resolveAnnouncementConfig("development", "true", hostname)).toEqual({
    enabled: true, localDemo: true, emergencyUrl: "http://127.0.0.1:4179/operational/announcements.json", pollMs: 10000,
  });
});
test.each([
  ["development", undefined, "localhost"],
  ["development", "false", "localhost"],
  ["development", "true", "foi.example.test"],
  ["test", "true", "localhost"],
])("other configurations remain disabled: %s %s %s", (environment, flag, host) => {
  expect(resolveAnnouncementConfig(environment, flag, host)).toEqual({
    enabled: false, localDemo: false, emergencyUrl: "/operational/announcements.json", pollMs: 60000,
  });
});
