import Holidays from "date-holidays";
import {
  addBusinessDaysExpanded,
  calculateDaysRemaining,
  calculateRecordsDueDate,
  removeBusinessDaysExpanded,
} from "./helper";
import { getDaysLeft } from "../../components/FOI/Dashboard/utils";

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test("reuses annual rules in either direction and recomputes evicted years", () => {
  const provider = jest.spyOn(Holidays.prototype, "getHolidays");
  const start = new Date(2001, 11, 20);
  const end = new Date(2003, 0, 10);
  const forward = calculateDaysRemaining(end, start);
  calculateDaysRemaining(start, end);
  expect(provider.mock.calls).toEqual([[2001], [2002], [2003]]);

  for (let year = 2050; year < 2060; year++) {
    calculateDaysRemaining(new Date(year, 4, 8), new Date(year, 4, 1));
  }
  provider.mockClear();
  expect(calculateDaysRemaining(end, start)).toBe(forward);
  expect(provider.mock.calls).toEqual([[2001], [2002], [2003]]);
});

test.each([2000, 2024, 2040])("includes February 29 in %i", year => {
  const end = new Date(year, 2, 1, 12);
  expect(calculateDaysRemaining(end, new Date(year, 1, 28, 12))).toBe(3);
  expect(calculateDaysRemaining(end, new Date(year, 1, 29, 12))).toBe(2);
});

test("the same mounted request reads the current time after midnight", () => {
  jest.useFakeTimers("modern");
  const row = { currentState: "Open", duedate: "2026-02-06 00:00:00" };
  jest.setSystemTime(new Date(2026, 1, 2, 23, 59, 59));
  expect(getDaysLeft({ row })).toBe("4");
  jest.setSystemTime(new Date(2026, 1, 3, 0, 0, 1));
  expect(getDaysLeft({ row })).toBe("3");
  expect(getDaysLeft({ row: { ...row, currentState: "Closed" } })).toBeNull();
  expect(getDaysLeft({ row: { ...row, duedate: null } })).toBe("");
});

test("observed dates stay independent across deadline calculations", () => {
  for (const time of ["09:30", "16:00"]) {
    expect(calculateRecordsDueDate("2026-12-16T" + time)).toBe("2027-01-04");
    expect(addBusinessDaysExpanded("2027-12-24", 1)).toBe("2027-12-29");
    expect(removeBusinessDaysExpanded("2027-12-29", 1)).toBe("2027-12-24");
    expect(calculateRecordsDueDate("2027-12-13T" + time)).toBe("2027-12-29");
  }
});
