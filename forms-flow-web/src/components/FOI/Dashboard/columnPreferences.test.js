import {
  normalizeColumnLayout, getColumnLayoutOverrides, moveVisibleColumn,
  getLayoutColumnDefinitions, clampColumnWidth, getPairedColumnWidths, getPairedWidthLimits
} from "./columnPreferences";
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

const catalog = [
  { field: "flags", hideable: false },
  { field: "axisRequestId", hideable: false, width: 160 },
  { field: "a", flex: 1 },
  { field: "hidden", hideByDefault: true, flex: 0.5 },
  { field: "b", width: 180 },
  { field: "new", minWidth: 80, flex: 1 }
];

test("normalizes malformed saved layouts without locking required column positions", () => {
  const layout = normalizeColumnLayout(catalog, {
    visibility: { flags: false, a: false, retired: true },
    order: ["b", "flags", "b", "retired", "hidden", "a"],
    widths: { flags: 400, axisRequestId: 250, a: 10000, b: "200", new: 20, retired: 100 }
  });
  expect(layout.order).toEqual(["b", "flags", "hidden", "a", "axisRequestId", "new"]);
  expect(layout.visibility).toEqual({ flags: true, axisRequestId: true, a: false, hidden: false, b: true, new: true });
  expect(layout.widths).toEqual({ flags: 400, axisRequestId: 250, a: 4096, new: 80 });
});

test("moves visible columns including required columns without moving hidden slots", () => {
  const before = normalizeColumnLayout(catalog, { widths: { hidden: 200 } });
  const after = moveVisibleColumn(catalog, before, "b", "a", "before");
  expect(after.order).toEqual(["flags", "axisRequestId", "b", "hidden", "a", "new"]);
  expect(after.widths).toEqual(before.widths);
  expect(moveVisibleColumn(catalog, after, "b", "flags", "before").order).toEqual(["b", "flags", "axisRequestId", "hidden", "a", "new"]);
  expect(moveVisibleColumn(catalog, after, "axisRequestId", "a", "after").order).toEqual(["flags", "b", "a", "hidden", "axisRequestId", "new"]);
  expect(moveVisibleColumn(catalog, after, "hidden", "a", "after")).toEqual(after);
  const shown = normalizeColumnLayout(catalog, { ...after, visibility: { ...after.visibility, hidden: true } });
  expect(shown.order).toEqual(after.order);
  expect(shown.widths.hidden).toBe(200);
});

test("persists only nondefault properties and restores original flex explicitly", () => {
  const defaults = normalizeColumnLayout(catalog);
  expect(getColumnLayoutOverrides(catalog, defaults)).toEqual({});
  const changed = { ...defaults, widths: { a: 230, b: 180, hidden: 180 } };
  expect(getColumnLayoutOverrides(catalog, changed)).toEqual({ widths: { a: 230, hidden: 180 } });
  const sized = getLayoutColumnDefinitions(catalog, changed);
  expect(sized.find((col) => col.field === "a")).toMatchObject({ width: 230, flex: 0 });
  const restored = getLayoutColumnDefinitions(catalog, defaults);
  expect(restored.find((col) => col.field === "a")).toMatchObject({ width: 100, flex: 1 });
  expect(restored.find((col) => col.field === "b")).toMatchObject({ width: 180, flex: 0 });
  expect(getLayoutColumnDefinitions(catalog, defaults, { field: "a", width: 240 }).find((col) => col.field === "a")).toMatchObject({ width: 240, flex: 0 });
  expect(clampColumnWidth(catalog[5], -10)).toBe(80);
  expect(catalog[2]).toEqual({ field: "a", flex: 1 });
});


test("allows compact manual widths, preserves explicit minimums and restores MUI default dimensions", () => {
  const changed = normalizeColumnLayout(catalog, { widths: { flags: 36, axisRequestId: 25, a: 36, new: 36 } });
  expect(changed.widths).toEqual({ flags: 36, axisRequestId: 36, a: 36, new: 80 });
  const sized = getLayoutColumnDefinitions(catalog, changed);
  expect(sized.find((col) => col.field === "flags")).toMatchObject({ width: 36, minWidth: 36, flex: 0 });
  expect(sized.find((col) => col.field === "a")).toMatchObject({ width: 36, minWidth: 36, flex: 0 });
  expect(getLayoutColumnDefinitions(catalog, {}).find((col) => col.field === "a")).toMatchObject({ width: 100, minWidth: 50, flex: 1 });
  expect(getLayoutColumnDefinitions(catalog, {}).find((col) => col.field === "new")).toMatchObject({ minWidth: 80 });
});

const visibleWidths = (definitions, model) => Object.fromEntries(definitions.filter((col) => model.visibility[col.field]).map((col) => [col.field, col.width]));

test("fills the viewport with fixed saved widths, without changing preferences", () => {
  const columns = [{ field: "a", width: 100 }, { field: "b", width: 100 }, { field: "c", width: 100 }];
  const model = normalizeColumnLayout(columns, { widths: { a: 120, c: 80 } });
  expect(visibleWidths(getLayoutColumnDefinitions(columns, model, null, 500), model)).toEqual({ a: 120, b: 100, c: 280 });
  expect(model.widths).toEqual({ a: 120, c: 80 });
  expect(visibleWidths(getLayoutColumnDefinitions(columns, model, null, 200), model)).toEqual({ a: 120, b: 100, c: 80 });
});

test("allocates remaining viewport space to flex defaults and respects minimums", () => {
  const columns = [{ field: "fixed", width: 100 }, { field: "a", flex: 1, minWidth: 100 }, { field: "b", flex: 2, minWidth: 50 }, { field: "hidden", flex: 5, hideByDefault: true }];
  const model = normalizeColumnLayout(columns);
  expect(visibleWidths(getLayoutColumnDefinitions(columns, model, null, 400), model)).toEqual({ fixed: 100, a: 100, b: 200 });
  expect(visibleWidths(getLayoutColumnDefinitions(columns, model, null, 200), model)).toEqual({ fixed: 100, a: 100, b: 50 });
});

test("shared divider clamps by both limits and conserves the combined width", () => {
  const a = { field: "a", minWidth: 60, maxWidth: 200 };
  const b = { field: "b", minWidth: 80, maxWidth: 160 };
  expect(getPairedWidthLimits(a, b, 120, 130)).toEqual({ min: 90, max: 170, total: 250 });
  expect(getPairedColumnWidths(a, b, 120, 130, 500)).toEqual({ a: 170, b: 80 });
  expect(getPairedColumnWidths(a, b, 120, 130, 10)).toEqual({ a: 90, b: 160 });
  expect(getPairedColumnWidths(a, b, 120, 130, NaN)).toBeNull();
});

test("paired preview and persisted layout keep other columns and outer edge in place", () => {
  const columns = [{ field: "a", width: 100 }, { field: "b", flex: 1 }, { field: "c", flex: 1 }, { field: "d", width: 100 }];
  const model = normalizeColumnLayout(columns);
  const before = visibleWidths(getLayoutColumnDefinitions(columns, model, null, 600), model);
  expect(before).toEqual({ a: 100, b: 200, c: 200, d: 100 });
  const widths = getPairedColumnWidths(columns[1], columns[2], before.b, before.c, 260);
  const preview = visibleWidths(getLayoutColumnDefinitions(columns, model, { widths }, 600), model);
  const saved = normalizeColumnLayout(columns, { ...model, widths });
  expect(preview).toEqual({ a: 100, b: 260, c: 140, d: 100 });
  expect(visibleWidths(getLayoutColumnDefinitions(columns, saved, null, 600), model)).toEqual(preview);
});

test("fills a wide viewport even when only two required columns remain visible", () => {
  const columns = [{ field: "flags", hideable: false }, { field: "id", hideable: false, width: 160 }, { field: "hidden", hideByDefault: true }];
  const model = normalizeColumnLayout(columns);
  const widths = visibleWidths(getLayoutColumnDefinitions(columns, model, null, 1600), model);
  expect(widths.flags + widths.id).toBe(1600);
  expect(getPairedColumnWidths(columns[1], columns[0], widths.id, widths.flags, 1200)).toEqual({ id: 1200, flags: 400 });
});
