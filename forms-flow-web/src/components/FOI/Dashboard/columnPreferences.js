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
