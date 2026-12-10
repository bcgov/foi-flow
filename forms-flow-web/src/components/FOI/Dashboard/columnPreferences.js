// IMP-02 (POC): user-selectable queue columns.
//
// A queue's column list is its catalog of supported columns. Each column may set
//   hideable: false     -> always visible (e.g. ID number), cannot be hidden
//   hideByDefault: true -> available to the user but hidden in the team default
// Store visibility overrides in the server-backed requestQueue preferences.
// Removed fields are ignored and new fields use their team defaults.

export const isColumnHideable = (column) => column.hideable !== false;

export const getDefaultColumnVisibility = (columns = []) =>
  columns.reduce((model, column) => {
    model[column.field] = !isColumnHideable(column) || !column.hideByDefault;
    return model;
  }, {});

// Applies a (possibly stale or tampered) visibility model to the catalog:
// unknown fields are dropped, missing fields use the default and
// non-hideable columns are always visible.
export const normalizeColumnVisibility = (columns = [], model = {}) => {
  const defaults = getDefaultColumnVisibility(columns);
  return columns.reduce((result, column) => {
    const saved = model?.[column.field];
    result[column.field] =
      !isColumnHideable(column) || typeof saved !== "boolean"
        ? defaults[column.field]
        : saved;
    return result;
  }, {});
};

export const isDefaultColumnVisibility = (columns, model) => {
  const defaults = getDefaultColumnVisibility(columns);
  return columns.every((column) => defaults[column.field] === model?.[column.field]);
};

// Persist only deviations from the catalog, not default or locked columns.
export const getColumnVisibilityOverrides = (columns, model) => {
  const normalized = normalizeColumnVisibility(columns, model);
  const defaults = getDefaultColumnVisibility(columns);
  return Object.fromEntries(
    columns
      .filter((column) => normalized[column.field] !== defaults[column.field])
      .map((column) => [column.field, normalized[column.field]])
  );
};

// The complete layout uses stable catalog field IDs, including hidden columns.
// Required visibility is independent of movement and resizing.
export const isColumnMovable = (column) => Boolean(column && column.disableReorder !== true);
export const isColumnResizable = (column) => Boolean(column && column.resizable !== false);

export const getColumnWidthLimits = (column) => {
  const min = Math.max(36, Number.isFinite(column?.minWidth) ? Math.ceil(column.minWidth) : 0);
  const max = Math.max(min, Math.min(4096, Number.isFinite(column?.maxWidth) ? Math.floor(column.maxWidth) : 4096));
  return { min, max };
};

export const clampColumnWidth = (column, width) => {
  const { min, max } = getColumnWidthLimits(column);
  return Math.round(Math.max(min, Math.min(max, width)));
};

export const normalizeColumnLayout = (columns = [], saved = {}) => {
  const locked = columns.filter((column) => !isColumnMovable(column)).map((column) => column.field);
  const movable = columns.filter(isColumnMovable).map((column) => column.field);
  const allowed = new Set(movable);
  const order = [...locked, ...new Set([
    ...(Array.isArray(saved?.order) ? saved.order.filter((field) => allowed.has(field)) : []),
    ...movable
  ])];
  const widths = Object.fromEntries(columns.flatMap((column) => {
    const width = saved?.widths?.[column.field];
    if (!isColumnResizable(column) || !Number.isFinite(width) || width <= 0) return [];
    const bounded = clampColumnWidth(column, width);
    // A fixed-width column at its original width needs no override.
    if (!column.flex && bounded === (column.width ?? 100)) return [];
    return [[column.field, bounded]];
  }));
  return { visibility: normalizeColumnVisibility(columns, saved?.visibility), order, widths };
};

export const columnLayoutsEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export const getColumnLayoutOverrides = (columns, layout) => {
  const normalized = normalizeColumnLayout(columns, layout);
  const defaults = normalizeColumnLayout(columns);
  const visibility = getColumnVisibilityOverrides(columns, normalized.visibility);
  return {
    ...(Object.keys(visibility).length && { visibility }),
    ...(!columnLayoutsEqual(normalized.order, defaults.order) && { order: normalized.order }),
    ...(Object.keys(normalized.widths).length && { widths: normalized.widths })
  };
};

// Reorder visible columns within their visible slots. Hidden columns keep their
// slots and saved widths, so showing one again does not send it to the end.
export const moveVisibleColumn = (columns, layout, field, target, side) => {
  const model = normalizeColumnLayout(columns, layout);
  const movable = new Set(columns.filter(isColumnMovable).map((column) => column.field));
  if (field === target || !movable.has(field) || !movable.has(target) ||
      !model.visibility[field] || !model.visibility[target] || !["before", "after"].includes(side)) return model;
  const visible = model.order.filter((id) => model.visibility[id] && id !== field);
  const index = visible.indexOf(target);
  visible.splice(index + (side === "after" ? 1 : 0), 0, field);
  let i = 0;
  return { ...model, order: model.order.map((id) => model.visibility[id] ? visible[i++] : id) };
};

// MUI v5 merges incoming colDefs with previous definitions. Explicitly set
// width AND flex on every column so restoring defaults clears a fixed override.
export const getLayoutColumnDefinitions = (columns, layout, preview, viewportWidth) => {
  const model = normalizeColumnLayout(columns, layout);
  const byField = new Map(columns.map((column) => [column.field, column]));
  const definitions = model.order.map((field) => {
    const column = byField.get(field);
    const previewWidth = preview?.widths?.[field] ?? (preview?.field === field ? preview.width : undefined);
    const override = Number.isFinite(previewWidth) && isColumnResizable(column)
      ? clampColumnWidth(column, previewWidth) : model.widths[field];
    return { ...column, width: override ?? column.width ?? 100,
      minWidth: override === undefined ? (column.minWidth ?? 50) : getColumnWidthLimits(column).min,
      flex: override === undefined ? (column.flex ?? 0) : 0 };
  });
  return Number.isFinite(viewportWidth) && viewportWidth > 0
    ? fitVisibleColumnWidths(definitions, model.visibility, viewportWidth)
    : definitions;
};

// Widths are fitted only for the displayed viewport; this never writes user
// preferences. Allocate space to flexible defaults first. A soft automatic
// growth limit avoids a lone flex column swallowing the viewport. Distribute
// any remaining space proportionately, or reduce widths when space is tight,
// independent of visible column order. Scroll only when constraints require it.
const limitFor = (column) => {
  const min = Number.isFinite(column.minWidth) ? Math.ceil(column.minWidth) : 50;
  const max = getColumnWidthLimits(column).max;
  return { min, max: Math.max(min, max) };
};

const compareRoundingShares = (a, b) => {
  const byFraction = b.fraction - a.fraction;
  if (byFraction) return byFraction;
  if (a.field < b.field) return -1;
  return Number(a.field > b.field);
};

const collectPreferredWidths = (visible, widths, flexible) => {
  let fixed = 0;
  for (const column of visible) {
    const { min, max } = limitFor(column);
    if (column.flex > 0) {
      // This is an automatic allocation limit, not a manual resize limit.
      const preferred = Math.max(min, column.width ?? 100);
      flexible.push({ column, min, max: Math.min(max, Math.round(preferred * 2)) });
    }
    else {
      const width = Math.round(Math.max(min, Math.min(max, column.width ?? 100)));
      widths.set(column.field, width);
      fixed += width;
    }
  }
  return fixed;
};

const allocateFlexibleWidths = (flexible, widths, fixed, viewportWidth) => {
  const minimum = flexible.reduce((sum, item) => sum + item.min, 0);
  const maximum = flexible.reduce((sum, item) => sum + item.max, 0);
  const space = Math.max(minimum, Math.min(maximum, Math.floor(viewportWidth) - fixed));
  if (!flexible.length) return;
  // Find the common flex unit, respecting explicit min/max constraints.
  // Bounded binary search also handles a mixture of capped and uncapped
  // columns without incorrectly freezing competing constraints.
  let low = 0;
  let high = Math.max(...flexible.map(({ column, max }) => max / column.flex));
  for (let i = 0; i < 40; i++) {
    const unit = (low + high) / 2;
    const used = flexible.reduce((sum, { column, min, max }) =>
      sum + Math.max(min, Math.min(max, unit * column.flex)), 0);
    if (used < space) low = unit;
    else high = unit;
  }
  let remaining = space;
  const allocated = flexible.map(({ column, min, max }) => {
    const exact = Math.max(min, Math.min(max, high * column.flex));
    const width = Math.floor(exact + 1e-7);
    remaining -= width;
    widths.set(column.field, width);
    return { field: column.field, max, fraction: exact - width };
  });
  // Distribute rounding pixels deterministically, not on each DOM update.
  allocated.sort(compareRoundingShares);
  for (const item of allocated) {
    if (remaining > 0 && widths.get(item.field) < item.max) {
      widths.set(item.field, widths.get(item.field) + 1);
      remaining--;
    }
  }
};

const redistributeViewportSpace = (visible, widths, viewportWidth) => {
  const spare = Math.floor(viewportWidth) - [...widths.values()].reduce((sum, width) => sum + width, 0);
  // Fit in both directions. Saved pixel widths are preferred sizes, not a
  // second viewport constraint. A smaller window or restored hidden columns
  // must not force horizontal overflow if the column minimums still fit.
  // Only user gestures persist widths; viewport fitting remains display-only.
  const direction = Math.sign(spare);
  let remaining = Math.abs(spare);
  const candidates = visible.filter(isColumnResizable).map((column) => ({
    field: column.field, ...limitFor(column), weight: Math.max(1, widths.get(column.field))
  }));
  const capacity = ({ field, min, max }) => direction > 0 ? max - widths.get(field) : widths.get(field) - min;
  // Largest-remainder allocation, bounded by each column's capacity. Stable
  // field IDs break ties so changing display order cannot change the widths.
  while (remaining > 0) {
    const available = candidates.filter((item) => capacity(item) > 0);
    if (!available.length) break;
    const totalWeight = available.reduce((sum, item) => sum + item.weight, 0);
    const remainingAtStart = remaining;
    const shares = available.map((item) => {
      const exact = Math.min(capacity(item), remainingAtStart * item.weight / totalWeight);
      return { ...item, amount: Math.floor(exact), fraction: exact - Math.floor(exact) };
    });
    for (const item of shares) {
      widths.set(item.field, widths.get(item.field) + direction * item.amount);
      remaining -= item.amount;
    }
    shares.sort(compareRoundingShares);
    for (const item of shares) {
      if (remaining <= 0) break;
      if (capacity(item) > 0) {
        widths.set(item.field, widths.get(item.field) + direction);
        remaining--;
      }
    }
  }
};

export const fitVisibleColumnWidths = (definitions, visibility, viewportWidth) => {
  const visible = definitions.filter(column => visibility[column.field]);
  const widths = new Map();
  const flexible = [];
  const fixed = collectPreferredWidths(visible, widths, flexible);
  allocateFlexibleWidths(flexible, widths, fixed, viewportWidth);
  redistributeViewportSpace(visible, widths, viewportWidth);
  return definitions.map((column) => widths.has(column.field)
    ? { ...column, width: widths.get(column.field), flex: 0 }
    : column);
};

// The shared divider changes two adjacent widths in a single transaction.
// Clamp by BOTH columns' limits, so moving the divider cannot shift the rest.
export const getPairedWidthLimits = (column, neighbor, width, neighborWidth) => {
  if (!isColumnResizable(column) || !isColumnResizable(neighbor) ||
      !Number.isFinite(width) || !Number.isFinite(neighborWidth) || width <= 0 || neighborWidth <= 0) return null;
  const total = Math.round(width + neighborWidth);
  const first = getColumnWidthLimits(column);
  const second = getColumnWidthLimits(neighbor);
  const min = Math.max(first.min, total - second.max);
  const max = Math.min(first.max, total - second.min);
  return min <= max ? { min, max, total } : null;
};

export const getPairedColumnWidths = (column, neighbor, width, neighborWidth, requested) => {
  const limits = getPairedWidthLimits(column, neighbor, width, neighborWidth);
  if (!limits || !Number.isFinite(requested)) return null;
  const next = Math.round(Math.max(limits.min, Math.min(limits.max, requested)));
  return { [column.field]: next, [neighbor.field]: limits.total - next };
};

// clientWidth already excludes a traditional scrollbar. Overlay scrollbars
// occupy no layout width, so reserve a small display-only gutter when the
// body genuinely overflows. Never subtract a second gutter from classic bars.
export const usableQueueViewportWidth = (scroller, fallbackWidth = 0, borderWidth = 0) => {
  const client = scroller?.clientWidth;
  if (!Number.isFinite(client) || client <= 0) return Math.max(0, Math.floor(fallbackWidth || 0));
  const measuredGutter = (scroller.offsetWidth || client) - client - Math.max(0, borderWidth);
  const overflows = scroller.clientHeight > 0 && scroller.scrollHeight > scroller.clientHeight + 1;
  const reserve = overflows && measuredGutter < 1 ? 20 : 0;
  return Math.max(1, Math.floor(client - reserve));
};

// A resize is an explicit edit, unlike a viewport resize. If fitting would
// redistribute other columns after applying the pair, save the visible
// fitted widths in that same transaction so the released divider stays put.
// Hidden widths and unrelated preferences are never replaced by this helper.
export const completePairedResize = (columns, layout, fitted, viewportWidth, changes) => {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return changes;
  const model = normalizeColumnLayout(columns, layout);
  const visible = fitted.filter((column) => model.visibility[column.field]);
  const expected = new Map(visible.map((column) => [column.field, changes[column.field] ?? column.width]));
  const predicted = getLayoutColumnDefinitions(columns, { ...model, widths: { ...model.widths, ...changes } }, null, viewportWidth);
  if (predicted.every((column) => !expected.has(column.field) || column.width === expected.get(column.field))) return changes;
  return { ...Object.fromEntries(visible.filter(isColumnResizable).map((column) =>
    [column.field, expected.get(column.field)])), ...changes };
};
