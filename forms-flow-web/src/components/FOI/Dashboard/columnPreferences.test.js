import {
  normalizeColumnLayout, getColumnLayoutOverrides, moveVisibleColumn,
  getLayoutColumnDefinitions, clampColumnWidth, getPairedColumnWidths, getPairedWidthLimits,
  usableQueueViewportWidth, completePairedResize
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
  expect(visibleWidths(getLayoutColumnDefinitions(columns, model, null, 500), model)).toEqual({ a: 200, b: 167, c: 133 });
  expect(model.widths).toEqual({ a: 120, c: 80 });
  expect(visibleWidths(getLayoutColumnDefinitions(columns, model, null, 200), model)).toEqual({ a: 80, b: 67, c: 53 });
});

test("allocates remaining viewport space to flex defaults and respects minimums", () => {
  const columns = [{ field: "fixed", width: 100 }, { field: "a", flex: 1, minWidth: 100 }, { field: "b", flex: 2, minWidth: 50 }, { field: "hidden", flex: 5, hideByDefault: true }];
  const model = normalizeColumnLayout(columns);
  expect(visibleWidths(getLayoutColumnDefinitions(columns, model, null, 400), model)).toEqual({ fixed: 100, a: 100, b: 200 });
  expect(visibleWidths(getLayoutColumnDefinitions(columns, model, null, 200), model)).toEqual({ fixed: 50, a: 100, b: 50 });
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


test("distributes spare width independently of order, without mutating saved preferences", () => {
  const columns = [{ field: "a", width: 100 }, { field: "b", width: 200 }, { field: "days", width: 50 }];
  const original = normalizeColumnLayout(columns);
  const moved = normalizeColumnLayout(columns, { order: ["days", "b", "a"] });
  const fit = (model) => visibleWidths(getLayoutColumnDefinitions(columns, model, null, 700), model);
  expect(fit(original)).toEqual({ a: 200, b: 400, days: 100 });
  expect(fit(moved)).toEqual(fit(original));
  expect(original.widths).toEqual({});
});

test("a lone flex column does not absorb the entire available width", () => {
  const columns = [{ field: "a", width: 100 }, { field: "b", width: 200 }, { field: "days", flex: 1, width: 50 }];
  const model = normalizeColumnLayout(columns);
  const fitted = visibleWidths(getLayoutColumnDefinitions(columns, model, null, 800), model);
  expect(fitted).toEqual({ a: 200, b: 400, days: 200 });
});

test("reserves overlay scrollbar clearance but does not double-count classic scrollbars", () => {
  const overlay = { clientWidth: 1000, offsetWidth: 1000, clientHeight: 400, scrollHeight: 1800 };
  expect(usableQueueViewportWidth(overlay)).toBe(980);
  expect(usableQueueViewportWidth({ ...overlay, clientWidth: 983 })).toBe(983);
  expect(usableQueueViewportWidth({ ...overlay, offsetWidth: 1002 }, 0, 2)).toBe(980);
  expect(usableQueueViewportWidth({ ...overlay, scrollHeight: 400 })).toBe(1000);
  expect(usableQueueViewportWidth(null, 800)).toBe(800);
});

test("committing a pair after automatic growth keeps the other displayed columns in place", () => {
  const columns = [{ field: "a", width: 100 }, { field: "b", width: 200 }, { field: "c", width: 50 }, { field: "hidden", hideByDefault: true }];
  const model = normalizeColumnLayout(columns, { widths: { hidden: 170 } });
  const fitted = getLayoutColumnDefinitions(columns, model, null, 700);
  const changes = { a: 220, b: 380 };
  const committed = completePairedResize(columns, model, fitted, 700, changes);
  const restored = normalizeColumnLayout(columns, { ...model, widths: { ...model.widths, ...committed } });
  expect(visibleWidths(getLayoutColumnDefinitions(columns, restored, null, 700), restored)).toEqual({ a: 220, b: 380, c: 100 });
  expect(restored.widths.hidden).toBe(170);
  expect(model.widths).toEqual({ hidden: 170 });
});

test("fits within minimums and maxima, preserving non-resizable columns", () => {
  const columns = [{ field: "a", width: 100, maxWidth: 120 }, { field: "b", width: 100, maxWidth: 180 }, { field: "c", width: 100, resizable: false }];
  const model = normalizeColumnLayout(columns);
  const fit = (width) => visibleWidths(getLayoutColumnDefinitions(columns, model, null, width), model);
  expect(fit(800)).toEqual({ a: 120, b: 180, c: 100 });
  expect(fit(200)).toEqual({ a: 50, b: 50, c: 100 });
  expect(fit(150)).toEqual({ a: 50, b: 50, c: 100 });
});


test("fits the observed 1797px layout into the 1241px scroller without changing saved preferences", () => {
  const observed = {
    axisRequestId: 52, selectedMinistries: 194, flags: 156, cfrduedate: 77,
    requestType: 358, applicantName: 428, receivedDate: 229, extensions: 229,
    requestpagecount: 74
  };
  const columns = Object.keys(observed).map((field) => ({ field,
    ...(field === "selectedMinistries" ? { minWidth: 70 } : {}) }));
  const model = normalizeColumnLayout(columns, { widths: observed });
  const fit = (width, layout = model) => visibleWidths(getLayoutColumnDefinitions(columns, layout, null, width), layout);
  const compact = fit(1241);
  expect(Object.values(compact).reduce((sum, width) => sum + width, 0)).toBe(1241);
  expect(compact.axisRequestId).toBeGreaterThanOrEqual(36);
  expect(compact.selectedMinistries).toBeGreaterThanOrEqual(70);
  expect(fit(1797)).toEqual(observed);
  expect(model.widths).toEqual(observed);
  const moved = moveVisibleColumn(columns, model, "extensions", "flags", "before");
  expect(fit(1241, moved)).toEqual(compact);
});

test("showing hidden columns fits the viewport without overwriting their preferred widths", () => {
  const columns = [{ field: "a", width: 100 }, { field: "b", width: 100 }, { field: "c", hideByDefault: true }];
  const hidden = normalizeColumnLayout(columns, { widths: { a: 240, b: 240, c: 180 } });
  const shown = normalizeColumnLayout(columns, { ...hidden, visibility: { ...hidden.visibility, c: true } });
  const fit = (model) => visibleWidths(getLayoutColumnDefinitions(columns, model, null, 480), model);
  expect(fit(hidden)).toEqual({ a: 240, b: 240 });
  expect(Object.values(fit(shown)).reduce((sum, width) => sum + width, 0)).toBe(480);
  expect(shown.widths).toEqual(hidden.widths);
  expect(fit(normalizeColumnLayout(columns, { ...shown, visibility: hidden.visibility }))).toEqual(fit(hidden));
});

test("a manual paired resize in a compact viewport still retains unrelated displayed widths", () => {
  const columns = [{ field: "a", width: 100 }, { field: "b", width: 100 }, { field: "c", width: 100 }, { field: "hidden", hideByDefault: true }];
  const model = normalizeColumnLayout(columns, { widths: { a: 240, b: 240, c: 240, hidden: 180 } });
  const fitted = getLayoutColumnDefinitions(columns, model, null, 360);
  const changes = getPairedColumnWidths(columns[0], columns[1], 120, 120, 150);
  const committed = completePairedResize(columns, model, fitted, 360, changes);
  const restored = normalizeColumnLayout(columns, { ...model, widths: { ...model.widths, ...committed } });
  expect(visibleWidths(getLayoutColumnDefinitions(columns, restored, null, 360), restored)).toEqual({ a: 150, b: 90, c: 120 });
  expect(restored.widths.hidden).toBe(180);
  expect(model.widths).toEqual({ a: 240, b: 240, c: 240, hidden: 180 });
});
