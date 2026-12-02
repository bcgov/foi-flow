// IMP-02 (POC): user-selectable queue columns.
//
// A queue's column list is its catalog of supported columns. Each column may set
//   hideable: false     -> always visible (e.g. ID number), cannot be hidden
//   hideByDefault: true -> available to the user but hidden in the team default
// The user's choice is stored per user and per queue in localStorage. Saved
// choices for columns that no longer exist are ignored; columns added later
// follow the team default until the user changes them.

const STORAGE_PREFIX = "foi.queueColumns";
const STORAGE_VERSION = 1;

export const getColumnPreferenceKey = (username, queueKey) =>
  `${STORAGE_PREFIX}:${username}:${queueKey}`;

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

const getStorage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export const loadColumnVisibility = (username, queueKey, columns) => {
  const storage = getStorage();
  if (!username || !queueKey || !storage) {
    return getDefaultColumnVisibility(columns);
  }
  try {
    const stored = JSON.parse(
      storage.getItem(getColumnPreferenceKey(username, queueKey))
    );
    if (stored?.version !== STORAGE_VERSION) {
      return getDefaultColumnVisibility(columns);
    }
    return normalizeColumnVisibility(columns, stored.columns);
  } catch {
    return getDefaultColumnVisibility(columns);
  }
};

export const saveColumnVisibility = (username, queueKey, model) => {
  const storage = getStorage();
  if (!username || !queueKey || !storage) {
    return;
  }
  try {
    storage.setItem(
      getColumnPreferenceKey(username, queueKey),
      JSON.stringify({ version: STORAGE_VERSION, columns: model })
    );
  } catch {
    // Storage full or blocked: the choice still applies for this session.
  }
};

export const clearColumnVisibility = (username, queueKey) => {
  const storage = getStorage();
  if (!username || !queueKey || !storage) {
    return;
  }
  try {
    storage.removeItem(getColumnPreferenceKey(username, queueKey));
  } catch {
    // Ignore: falling back to defaults in memory is enough.
  }
};

export const isDefaultColumnVisibility = (columns, model) => {
  const defaults = getDefaultColumnVisibility(columns);
  return columns.every((column) => defaults[column.field] === model?.[column.field]);
};
