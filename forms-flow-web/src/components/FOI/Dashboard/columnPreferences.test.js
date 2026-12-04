import {
  getDefaultColumnVisibility,
  normalizeColumnVisibility,
  getColumnVisibilityOverrides,
  isDefaultColumnVisibility
} from "./columnPreferences";

const columns = [
  { field: "axisRequestId", hideable: false },
  { field: "currentState" },
  { field: "cfrduedate", hideByDefault: true },
];

describe("queue column preferences", () => {
  it("builds the team default from the catalog", () => {
    expect(getDefaultColumnVisibility(columns)).toEqual({
      axisRequestId: true, currentState: true, cfrduedate: false,
    });
  });

  it("keeps locked columns visible, drops retired and defaults new columns", () => {
    const saved = { axisRequestId: false, cfrduedate: true, retiredColumn: true };
    expect(normalizeColumnVisibility(columns, saved)).toEqual({
      axisRequestId: true, currentState: true, cfrduedate: true,
    });
  });

  it.each([undefined, null, {}, { currentState: "false" }])(
    "uses team defaults for missing or invalid values: %p", (model) => {
      expect(normalizeColumnVisibility(columns, model)).toEqual(getDefaultColumnVisibility(columns));
    }
  );

  it("stores only supported differences from the team default", () => {
    expect(getColumnVisibilityOverrides(columns, {
      axisRequestId: false, currentState: false, cfrduedate: true, retiredColumn: true,
    })).toEqual({ currentState: false, cfrduedate: true });
    expect(getColumnVisibilityOverrides(columns, getDefaultColumnVisibility(columns))).toEqual({});
  });

  it("detects whether the current choice is the team default", () => {
    expect(isDefaultColumnVisibility(columns, getDefaultColumnVisibility(columns))).toBe(true);
    expect(isDefaultColumnVisibility(columns, { axisRequestId: true, currentState: true, cfrduedate: true })).toBe(false);
  });
});
