import {
  addBusinessDaysExpanded,
  removeBusinessDaysExpanded,
  calculateDaysRemaining,
  getPublicHoliDays,
} from "./helper";

describe("FOI LDD business-day calculations", () => {

  describe("addBusinessDaysExpanded", () => {
    test.each([
      ["2026-08-27", 1, "2026-08-28"],
      ["2026-08-28", 1, "2026-08-31"],
      ["2026-12-24", 1, "2026-12-29"],
      ["2026-12-24", 5, "2027-01-05"],

      // Christmas Saturday + Boxing Day Sunday:
      // observed Monday and Tuesday.
      ["2027-12-24", 1, "2027-12-29"],

      ["2026-12-22", 30, "2027-02-05"],
      ["2027-03-25", 15, "2027-04-19"],
      // NTR Sunday : observed Monday
      ["2029-09-19", 8, "2029-10-02"],
      // Collision holiday check (Chirsmas Eve Saturday, Chirstmas Day Sunday and Boxing Day Monday)
      ["2033-12-20", 10, "2034-01-06"]
    ])(
      "%s + %i business days = %s",
      (start, days, expected) => {
        expect(addBusinessDaysExpanded(start, days)).toBe(expected);
      }
    );
  });

  describe("removeBusinessDaysExpanded", () => {
    test.each([
      ["2027-01-05", 1, "2027-01-04"],
      ["2027-01-04", 1, "2026-12-31"],
      ["2027-12-29", 1, "2027-12-24"],

      // Regression case:
      // walks from Jan 2027 back into Dec 2026 and must load
      // the 2026 Christmas/Boxing Day holiday calendar.
      ["2027-01-05", 5, "2026-12-24"],
    ])(
      "%s - %i business days = %s",
      (start, days, expected) => {
        expect(removeBusinessDaysExpanded(start, days)).toBe(expected);
      }
    );
  });

});

describe("business-day invariants", () => {
  test.each([
    ["2026-08-24", 1],
    ["2026-12-24", 5],
    ["2027-01-05", 5],
    ["2027-12-24", 1],
  ])(
    "add then remove returns original date: %s / %i business days",
    (start, days) => {
      const added = addBusinessDaysExpanded(start, days);
      const result = removeBusinessDaysExpanded(added, days);

      expect(result).toBe(start);
    }
  );
});

describe("calculcateBusinessDays Remaining", () => {
    test.each([
      {
        endDate: "2027-05-06",
        startDate: "2026-12-31", 
        expandedHolidays: true, 
        expected: 87 // include first day and less 4 holidays (family day, good friday, easter monday, ny)
      },
      {
        endDate:  "2027-05-06",
        startDate: "2026-12-31",
        expandedHolidays: false,
        expected: 86 // include first day less 3 holidays (missing easter monday)
      },
      {
        endDate:  "2027-05-06",
        startDate: null,
        expandedHolidays: false, // current exmaple for request CTZ-2026-004994
        expected: 86
      },
      {
        endDate: "2027-01-08",
        startDate: "2026-12-23",
        expandedHolidays: true,
        expected: 10
      },
    ],
    )(
      "Calculates $expected business days remaining from $startDate to $endDate (null startDate uses todays date)",
      ({endDate, startDate, expandedHolidays, expected}) => {
        expect(calculateDaysRemaining(endDate, startDate, expandedHolidays)).toBe(expected);
      }
    );
  });

describe("verify public holidays count for date ranges", () => {
    test.each([
      {
        endDate: "2027-05-06",
        startDate: "2026-12-31", 
        expandedHolidays: true, 
        expected: 4
      },
      {
        endDate: "2034-01-10",
        startDate: "2033-12-20", 
        expandedHolidays: true, 
        expected: 3
      }
    ],
    )(
      "$expected public holidays occur from period of $startDate to $endDate",
      ({endDate, startDate, expandedHolidays, expected}) => {
        expect(getPublicHoliDays(startDate, endDate, expandedHolidays)).toBe(expected);
      }
    );
  });
