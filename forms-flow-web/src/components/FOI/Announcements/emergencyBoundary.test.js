import React from "react";
import { act, render, screen } from "@testing-library/react";
import useEmergencyAnnouncements, { nextEmergencyBoundary } from "./useEmergencyAnnouncements";

const maxStale = 5 * 60 * 1000;
const item = (title, start = -1000, end = 3600000) => ({
  id: "one", title, message: "Test notice", severity: "warning",
  startsAt: new Date(Date.now() + start).toISOString(),
  expiresAt: new Date(Date.now() + end).toISOString(),
});
const response = (revision, announcements) => ({ ok: true, json: async () => ({ schemaVersion: 1, revision, announcements }) });
const Probe = ({ fetcher, enabled = true, pollMs = 60000 }) => {
  const notices = useEmergencyAnnouncements({ fetcher, enabled, pollMs });
  return <output data-testid="emergency-notices">{notices.map(notice => notice.title).join("|")}</output>;
};
const output = () => screen.getByTestId("emergency-notices").textContent;
const flush = async () => { await act(async () => { await Promise.resolve(); }); };
const advance = async ms => { await act(async () => { jest.advanceTimersByTime(ms); await Promise.resolve(); }); };

beforeEach(() => { jest.useFakeTimers("modern"); });
afterEach(() => { jest.useRealTimers(); });

test("computes start, expiry and stale boundaries without a recurring clock", () => {
  const now = Date.now();
  const notice = item("Scheduled", 2500, 4000);
  expect(nextEmergencyBoundary(now, [notice], now)).toBe(now + 2500);
  expect(nextEmergencyBoundary(now, [notice], now + 2500)).toBe(now + 4000);
  expect(nextEmergencyBoundary(now, [notice], now + 4000)).toBe(now + maxStale);
  expect(nextEmergencyBoundary(now, [notice], now + maxStale)).toBeNull();
  expect(nextEmergencyBoundary(now, [], now)).toBeNull();
});

test("scheduled notice appears and expires between polls", async () => {
  const fetcher = jest.fn().mockResolvedValue(response(1, [item("Scheduled", 2500, 4500)]));
  render(<Probe fetcher={fetcher}/>);
  await flush(); expect(output()).toBe("");
  await advance(2499); expect(output()).toBe("");
  await advance(1); expect(output()).toBe("Scheduled");
  await advance(1999); expect(output()).toBe("Scheduled");
  await advance(1); expect(output()).toBe("");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("a failed feed cannot keep notices beyond the five-minute stale limit", async () => {
  const fetcher = jest.fn().mockResolvedValueOnce(response(1, [item("Emergency")])).mockRejectedValue(new Error("offline"));
  render(<Probe fetcher={fetcher} pollMs={10000}/>);
  await flush(); expect(output()).toBe("Emergency");
  await advance(10000); expect(output()).toBe("Emergency");
  await advance(maxStale - 10000); expect(output()).toBe("");
});

test("successful empty revision clears immediately", async () => {
  const fetcher = jest.fn().mockResolvedValueOnce(response(1, [item("Emergency")])).mockResolvedValue(response(2, []));
  render(<Probe fetcher={fetcher} pollMs={10000}/>);
  await flush(); expect(output()).toBe("Emergency");
  await advance(10000); expect(output()).toBe("");
});

test("deadline aborts a stalled request even when the transport ignores abort", async () => {
  const fetcher = jest.fn().mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue(response(2, [item("Recovered")]));
  render(<Probe fetcher={fetcher} pollMs={10000}/>);
  const signal = fetcher.mock.calls[0][1].signal;
  await advance(4999); expect(signal.aborted).toBe(false);
  await advance(1); expect(signal.aborted).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await advance(23000); expect(output()).toBe("Recovered");
});

test("disabled delivery does not poll and disabling clears immediately", async () => {
  const fetcher = jest.fn().mockResolvedValue(response(1, [item("Emergency")]));
  const view = render(<Probe fetcher={fetcher} enabled={false}/>);
  await flush(); expect(fetcher).not.toHaveBeenCalled();
  view.rerender(<Probe fetcher={fetcher}/>); await flush(); expect(output()).toBe("Emergency");
  view.rerender(<Probe fetcher={fetcher} enabled={false}/>); expect(output()).toBe("");
  await advance(60000); expect(fetcher).toHaveBeenCalledTimes(1);
});

test("an identical revision refreshes its confirmation window", async () => {
  const current = response(1, [item("Emergency")]);
  const fetcher = jest.fn().mockResolvedValue(current);
  render(<Probe fetcher={fetcher} pollMs={60000}/>);
  await flush();
  for (let i = 0; i < 6; i += 1) await advance(60000);
  expect(output()).toBe("Emergency");
  expect(fetcher).toHaveBeenCalledTimes(7);
});

test("an older revision does not replace the current announcement", async () => {
  const fetcher = jest.fn().mockResolvedValueOnce(response(2, [item("Current")]))
    .mockResolvedValue(response(1, [item("Obsolete")]));
  render(<Probe fetcher={fetcher} pollMs={10000}/>);
  await flush(); expect(output()).toBe("Current");
  await advance(10000); expect(output()).toBe("Current");
  await advance(maxStale - 10000); expect(output()).toBe("");
});
