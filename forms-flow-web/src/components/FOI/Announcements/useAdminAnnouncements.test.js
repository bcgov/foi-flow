import React from "react";
import { act, render, screen } from "@testing-library/react";
import useAdminAnnouncements from "./useAdminAnnouncements";
import { ANNOUNCEMENTS_CHANGED_EVENT } from "../../../apiManager/services/FOI/foiAnnouncementServices";

jest.mock("../../../apiManager/services/FOI/foiAnnouncementServices", () => ({
  announcementClient: { active: jest.fn() },
  ANNOUNCEMENTS_CHANGED_EVENT: "foi:announcements-changed",
}));

const item = (title = "Admin notice", expires = 3600000) => ({
  id: 1, version: 1, title, message: "Test message", severity: "warning",
  startsAt: new Date(Date.now() - 60000).toISOString(),
  expiresAt: new Date(Date.now() + expires).toISOString(), updatedAt: new Date(Date.now()).toISOString(),
});
const payload = (...announcements) => ({ announcements });
const Probe = ({ scope, load, pollMs = 10000 }) => {
  const notices = useAdminAnnouncements(scope, { load, pollMs });
  return <output data-testid="notices">{notices.map(n => n.title).join("|")}</output>;
};
const text = () => screen.getByTestId("notices").textContent;
const flush = async () => { await act(async () => { await Promise.resolve(); }); };
const advance = async (ms) => { await act(async () => { jest.advanceTimersByTime(ms); await Promise.resolve(); }); };
const changed = async () => { await act(async () => { window.dispatchEvent(new Event(ANNOUNCEMENTS_CHANGED_EVENT)); await Promise.resolve(); }); };

beforeEach(() => { jest.useFakeTimers("modern"); });
afterEach(() => { jest.useRealTimers(); });

test("does not fetch until a session is authorized", async () => {
  const load = jest.fn().mockResolvedValue(payload(item()));
  const view = render(<Probe scope={null} load={load}/>);
  await flush(); expect(load).not.toHaveBeenCalled();
  view.rerender(<Probe scope="user-a" load={load}/>);
  await flush(); expect(text()).toBe("Admin notice");
});

test("polls and replaces the successful snapshot, including an empty withdrawal", async () => {
  const load = jest.fn().mockResolvedValueOnce(payload(item())).mockResolvedValueOnce(payload());
  render(<Probe scope="user-a" load={load}/>); await flush(); expect(text()).toBe("Admin notice");
  await advance(10000); expect(text()).toBe(""); expect(load).toHaveBeenCalledTimes(2);
});

test("successful writes trigger an immediate refresh", async () => {
  const load = jest.fn().mockResolvedValueOnce(payload(item())).mockResolvedValueOnce(payload(item("Edited")));
  render(<Probe scope="user-a" load={load}/>); await flush();
  await changed(); expect(text()).toBe("Edited"); expect(load).toHaveBeenCalledTimes(2);
});

test("expires a notice between network polls", async () => {
  const load = jest.fn().mockResolvedValue(payload(item("Short notice", 1500)));
  render(<Probe scope="user-a" load={load}/>); await flush(); expect(text()).toBe("Short notice");
  await advance(1500); expect(text()).toBe(""); expect(load).toHaveBeenCalledTimes(1);
});

test("keeps the last valid snapshot briefly on failure, then clears at the stale boundary", async () => {
  const load = jest.fn().mockResolvedValueOnce(payload(item())).mockRejectedValue(new Error("offline"));
  render(<Probe scope="user-a" load={load}/>); await flush();
  await advance(10000); expect(text()).toBe("Admin notice");
  await advance(290000); expect(text()).toBe("");
});

test.each([401, 403])("clears immediately on authorization failure %s", async (status) => {
  const load = jest.fn().mockResolvedValueOnce(payload(item())).mockRejectedValueOnce({ response: { status } });
  render(<Probe scope="user-a" load={load}/>); await flush(); expect(text()).toBe("Admin notice");
  await changed(); expect(text()).toBe("");
});

test("clears on logout and aborts the current request", async () => {
  const load = jest.fn().mockResolvedValueOnce(payload(item())).mockImplementation(() => new Promise(() => {}));
  const view = render(<Probe scope="user-a" load={load}/>); await flush(); await changed();
  const signal = load.mock.calls[1][0];
  view.rerender(<Probe scope={null} load={load}/>);
  expect(text()).toBe(""); expect(signal.aborted).toBe(true);
});

test("ignores an old session response after identity changes", async () => {
  let resolveOld;
  const load = jest.fn().mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
    .mockResolvedValueOnce(payload(item("New session")));
  const view = render(<Probe scope="user-a" load={load}/>);
  view.rerender(<Probe scope="user-b" load={load}/>); await flush(); expect(text()).toBe("New session");
  await act(async () => { resolveOld(payload(item("Old session"))); });
  expect(text()).toBe("New session");
});

test("does not overlap requests and refreshes after an in-flight write", async () => {
  let resolveOld;
  const load = jest.fn().mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
    .mockResolvedValueOnce(payload(item("Updated")));
  render(<Probe scope="user-a" load={load}/>);
  await changed(); expect(load).toHaveBeenCalledTimes(1);
  await act(async () => { resolveOld(payload(item("Old"))); });
  expect(text()).toBe(""); await advance(1); expect(text()).toBe("Updated");
  expect(load).toHaveBeenCalledTimes(2);
});
