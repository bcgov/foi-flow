import { calculateRecordsDueDate } from "./helper";

describe("Records Due Date", () => {
  test.each([
    ["2026-10-14T09:30", "2026-10-28"],
    ["2026-08-27T09:30", "2026-09-11"],
    ["2026-09-16T09:30", "2026-10-01"],
    ["2026-09-25T09:30", "2026-10-13"],
    ["2026-12-11T09:30", "2026-12-29"],
    ["2026-12-13T09:30", "2026-12-29"],
    ["2026-12-16T00:00", "2027-01-04"],
    ["2026-12-16T09:30", "2027-01-04"],
    ["2026-12-16T16:00", "2027-01-04"],
    ["2026-12-17T00:00", "2027-01-05"],
    ["2026-12-17T09:30", "2027-01-05"],
    ["2026-12-17T16:00", "2027-01-05"],
    // Good Friday and Easter Monday, with Tuesday available.
    ["2026-03-20T09:30", "2026-04-07"],
    ["2026-03-23T09:30", "2026-04-08"],
    // Christmas and Boxing Day both fall on the weekend.
    ["2027-12-13T09:30", "2027-12-29"],
    [new Date("2026-12-17T07:30:00Z"), "2027-01-05"],
    // Still December 16 in Vancouver.
    [new Date("2026-12-17T03:00:00Z"), "2027-01-04"],
  ])("%s yields %s", (instant, expected) => {
    expect(calculateRecordsDueDate(instant)).toBe(expected);
  });
});
