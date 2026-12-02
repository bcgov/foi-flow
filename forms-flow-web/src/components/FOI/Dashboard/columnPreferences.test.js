import {
  getColumnPreferenceKey,
  getDefaultColumnVisibility,
  normalizeColumnVisibility,
  loadColumnVisibility,
  saveColumnVisibility,
  clearColumnVisibility,
  isDefaultColumnVisibility,
} from "./columnPreferences";

const columns = [
  { field: "axisRequestId", hideable: false },
  { field: "currentState" },
  { field: "cfrduedate", hideByDefault: true },
];

describe("queue column preferences", () => {
  beforeEach(() => window.localStorage.clear());

  it("builds the team default from the catalog", () => {
    expect(getDefaultColumnVisibility(columns)).toEqual({
      axisRequestId: true,
      currentState: true,
      cfrduedate: false,
    });
  });

  it("keeps always-visible columns visible, drops retired and defaults new columns", () => {
    const saved = { axisRequestId: false, cfrduedate: true, retiredColumn: true };
    expect(normalizeColumnVisibility(columns, saved)).toEqual({
      axisRequestId: true,
      currentState: true,
      cfrduedate: true,
    });
  });

  it("saves and restores choices per user and queue", () => {
    saveColumnVisibility("analyst1", "intake", { currentState: false, cfrduedate: true });

    expect(loadColumnVisibility("analyst1", "intake", columns)).toEqual({
      axisRequestId: true,
      currentState: false,
      cfrduedate: true,
    });
    expect(loadColumnVisibility("analyst1", "processing", columns)).toEqual(
      getDefaultColumnVisibility(columns)
    );
    expect(loadColumnVisibility("analyst2", "intake", columns)).toEqual(
      getDefaultColumnVisibility(columns)
    );
  });

  it("restores the default after clearing", () => {
    saveColumnVisibility("analyst1", "intake", { currentState: false });
    clearColumnVisibility("analyst1", "intake");
    expect(loadColumnVisibility("analyst1", "intake", columns)).toEqual(
      getDefaultColumnVisibility(columns)
    );
  });

  it("falls back to the default for corrupt or unversioned storage", () => {
    const key = getColumnPreferenceKey("analyst1", "intake");
    window.localStorage.setItem(key, "{not json");
    expect(loadColumnVisibility("analyst1", "intake", columns)).toEqual(
      getDefaultColumnVisibility(columns)
    );
    window.localStorage.setItem(key, JSON.stringify({ currentState: false }));
    expect(loadColumnVisibility("analyst1", "intake", columns)).toEqual(
      getDefaultColumnVisibility(columns)
    );
  });

  it("uses the default and does not store anything without a user", () => {
    saveColumnVisibility(undefined, "intake", { currentState: false });
    expect(window.localStorage.length).toBe(0);
    expect(loadColumnVisibility(undefined, "intake", columns)).toEqual(
      getDefaultColumnVisibility(columns)
    );
  });

  it("detects whether the current choice is the team default", () => {
    expect(isDefaultColumnVisibility(columns, getDefaultColumnVisibility(columns))).toBe(true);
    expect(
      isDefaultColumnVisibility(columns, { axisRequestId: true, currentState: true, cfrduedate: true })
    ).toBe(false);
  });
});
