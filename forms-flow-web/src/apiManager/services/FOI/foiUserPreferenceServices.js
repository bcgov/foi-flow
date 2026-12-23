import { batch } from "react-redux";
import { captureSession } from "../../../services/sessionOwnership";
import { activeFlags, pickFlags, queueFlags } from "../../../constants/FOI/queueFlags";
import {
  httpGETRequest,
  httpPUTRequest
} from "../../httpRequestHandler";

import API from "../../endpoints";

import {
  setQueueParams
} from "../../../actions/FOI/foiRequestActions";

import {
  setUserPreferences,
  setUserPreferencesLoadFailed
} from "../../../actions/FOI/userPreferenceActions";

import {
  USER_PREFERENCE_SCHEMA_VERSION,
  DEFAULT_REQUEST_QUEUE_PAGE_SIZE,
  DEFAULT_USER_PREFERENCE_DOCUMENT
} from "../../../constants/FOI/userPreferences";


const normalizePageSize = (pageSize) => {
  const numericPageSize = Number(pageSize);

  if (
    Number.isInteger(numericPageSize) &&
    numericPageSize > 0
  ) {
    return numericPageSize;
  }

  return DEFAULT_REQUEST_QUEUE_PAGE_SIZE;
};


export const normalizeUserPreferenceDocument = (document = {}) => {
  const sourcePreferences =
    document &&
    typeof document.preferences === "object" &&
    document.preferences !== null
      ? document.preferences
      : {};

  const sourceRequestQueue =
    sourcePreferences.requestQueue &&
    typeof sourcePreferences.requestQueue === "object" &&
    !Array.isArray(sourcePreferences.requestQueue)
      ? sourcePreferences.requestQueue
      : {};

  return {
    schemaVersion: USER_PREFERENCE_SCHEMA_VERSION,
    preferences: {
      ...sourcePreferences,
      requestQueue: {
        ...sourceRequestQueue,
        pageSize: normalizePageSize(sourceRequestQueue.pageSize)
      }
    }
  };
};


export const buildQueuePageSizePreferenceDocument = (
  currentDocument,
  pageSize
) => {
  const normalized =
    normalizeUserPreferenceDocument(currentDocument);

  return {
    schemaVersion: USER_PREFERENCE_SCHEMA_VERSION,
    preferences: {
      ...normalized.preferences,
      requestQueue: {
        ...normalized.preferences.requestQueue,
        pageSize: normalizePageSize(pageSize)
      }
    }
  };
};


const asRecord = (value) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

const columnLayoutQueueKeys = new Set(["intake", "processing", "flex", "oi", "ministry", "iaoEvent", "ministryEvent", "iaoAdvancedIntake", "iaoAdvancedProcessing", "iaoAdvancedFlex", "iaoAdvancedOi", "iaoHistorical", "ministryAdvanced", "iaoKeyword"]);

// The values are the existing Redux filter identifiers, never arbitrary user input.
const commonFilters = ["myRequests", "All", "watchingRequests"];
const filterLayoutParents = new Map();
for (const queue of ["intake", "processing", "flex", "oi", "ministry", "iaoEvent", "ministryEvent"]) {
  const filters = ["intake", "processing", "flex", "oi"].includes(queue)
    ? [...commonFilters, "unassignedRequests"] : commonFilters;
  for (const filter of filters) filterLayoutParents.set(`${queue}:${filter}`, queue);
}

export const getQueueFilterLayoutKey = (queueKey, filter) => {
  if (typeof queueKey !== "string" || typeof filter !== "string") return undefined;
  const key = `${queueKey}:${filter}`;
  return filterLayoutParents.has(key) ? key : undefined;
};
export const isFilteredQueueLayoutKey = (key) => filterLayoutParents.has(key);
export const isRequestQueueColumnLayoutKey = (queueKey) =>
  columnLayoutQueueKeys.has(queueKey) || isFilteredQueueLayoutKey(queueKey);

// A filter initially inherits its old queue layout. Materialize only on edit,
// not on login or navigation. An explicitly empty/cleared filter must never
// fall back to the parent again. Parent layouts remain backward compatible.
const resolveQueueLayout = (layouts, key) => {
  if (Object.hasOwn(layouts, key)) {
    const value = layouts[key];
    return value && asRecord(value) === value ? value : undefined;
  }
  const parent = filterLayoutParents.get(key);
  return parent ? resolveQueueLayout(layouts, parent) : undefined;
};
const validScopedPageSize = (value) => (typeof value === "number" || typeof value === "string") &&
  [10, 20, 50, 100].includes(Number(value));
const defaultScopedPageSize = (requestQueue, key) => {
  const parent = filterLayoutParents.get(key);
  if (parent === "iaoEvent" || parent === "ministryEvent") return 100;
  return validScopedPageSize(requestQueue.pageSize) ? Number(requestQueue.pageSize) : 100;
};
export const getSavedFilteredQueuePageSize = (document, key) => {
  if (!isFilteredQueueLayoutKey(key)) return undefined;
  const requestQueue = asRecord(document?.preferences?.requestQueue);
  const layout = resolveQueueLayout(asRecord(requestQueue.columnLayouts), key);
  return validScopedPageSize(layout?.pageSize) ? Number(layout.pageSize) : defaultScopedPageSize(requestQueue, key);
};
const writableQueueLayout = (requestQueue, layouts, key) => {
  const layout = { ...resolveQueueLayout(layouts, key) };
  if (isFilteredQueueLayoutKey(key)) layout.pageSize = getSavedFilteredQueuePageSize({ preferences: { requestQueue } }, key);
  return layout;
};

export const getSavedRequestQueueColumnVisibility = (document, queueKey) => {
  if (!isRequestQueueColumnLayoutKey(queueKey)) return undefined;
  return getSavedRequestQueueColumnLayout(document, queueKey)?.visibility;
};

// null (or no overrides) removes only this queue's visibility preference.
// Preserve other layouts and future layout fields, such as widths/order.
export const buildQueueColumnVisibilityPreferenceDocument = (
  currentDocument,
  queueKey,
  visibility
) => {
  if (!isRequestQueueColumnLayoutKey(queueKey)) {
    throw new Error("Unsupported request queue layout key");
  }
  if (visibility !== null && asRecord(visibility) !== visibility) {
    throw new Error("Column visibility must be an object or null");
  }

  const normalized = normalizeUserPreferenceDocument(currentDocument);
  const requestQueue = { ...normalized.preferences.requestQueue };
  const layouts = { ...asRecord(requestQueue.columnLayouts) };
  const layout = writableQueueLayout(requestQueue, layouts, queueKey);
  const overrides = Object.fromEntries(
    Object.entries(visibility || {}).filter(([, value]) => typeof value === "boolean")
  );

  if (Object.keys(overrides).length) {
    layout.visibility = overrides;
  } else {
    delete layout.visibility;
  }

  if (Object.keys(layout).length) {
    layouts[queueKey] = layout;
  } else {
    delete layouts[queueKey];
  }

  if (Object.keys(layouts).length) {
    requestQueue.columnLayouts = layouts;
  } else {
    delete requestQueue.columnLayouts;
  }

  return {
    ...normalized,
    preferences: { ...normalized.preferences, requestQueue }
  };
};


// A layout edit replaces only the three known layout properties for one queue.
// This builds the tab's local view. Only the edited leaves go over the wire.
export const getSavedRequestQueueColumnLayout = (document, queueKey) => {
  if (!isRequestQueueColumnLayoutKey(queueKey)) return undefined;
  return resolveQueueLayout(asRecord(document?.preferences?.requestQueue?.columnLayouts), queueKey);
};

export const buildQueueColumnLayoutPreferenceDocument = (currentDocument, queueKey, overrides) => {
  if (!isRequestQueueColumnLayoutKey(queueKey)) throw new Error("Unsupported request queue layout key");
  if (overrides !== null && (asRecord(overrides) !== overrides ||
      (overrides.visibility !== undefined && asRecord(overrides.visibility) !== overrides.visibility) ||
      (overrides.widths !== undefined && asRecord(overrides.widths) !== overrides.widths) ||
      (overrides.order !== undefined && !Array.isArray(overrides.order)))) {
    throw new Error("Invalid column layout overrides");
  }
  const normalized = normalizeUserPreferenceDocument(currentDocument);
  const requestQueue = { ...normalized.preferences.requestQueue };
  const layouts = { ...asRecord(requestQueue.columnLayouts) };
  const layout = writableQueueLayout(requestQueue, layouts, queueKey);
  delete layout.visibility;
  delete layout.widths;
  delete layout.order;
  const visibility = Object.fromEntries(Object.entries(overrides?.visibility || {}).filter(([, value]) => typeof value === "boolean"));
  const widths = Object.fromEntries(Object.entries(overrides?.widths || {}).filter(([, value]) => Number.isFinite(value) && value > 0));
  const order = [...new Set((overrides?.order || []).filter((field) => typeof field === "string" && field.length))];
  if (Object.keys(visibility).length) layout.visibility = visibility;
  if (Object.keys(widths).length) layout.widths = widths;
  if (order.length) layout.order = order;
  if (Object.keys(layout).length) layouts[queueKey] = layout;
  else delete layouts[queueKey];
  if (Object.keys(layouts).length) requestQueue.columnLayouts = layouts;
  else delete requestQueue.columnLayouts;
  return { ...normalized, preferences: { ...normalized.preferences, requestQueue } };
};

const pendingLoads = new WeakMap();
const preferenceUser = (state) =>
  state.user?.userDetail?.sub ?? state.user?.userDetail?.preferred_username;
const validDocument = data => data?.schemaVersion === USER_PREFERENCE_SCHEMA_VERSION &&
  asRecord(data.preferences) === data.preferences &&
  (!Object.hasOwn(data.preferences, "requestQueue") ||
    asRecord(data.preferences.requestQueue) === data.preferences.requestQueue);

export const fetchUserPreferences = ({ reload = false, expectedUser } = {}) => {
  return (dispatch, getState) => {
    const current = captureSession(getState);
    const user = preferenceUser(getState());
    if (!current() || (reload && user !== expectedUser)) return Promise.resolve(null);
    const operation = {};
    pendingLoads.set(dispatch, operation);
    const sameUser = error => current(error) && pendingLoads.get(dispatch) === operation &&
      preferenceUser(getState()) === user;
    return httpGETRequest(
      API.FOI_USER_PREFERENCES,
      {}
    )
      .then((res) => {
        if (!sameUser()) return null;
        if (!validDocument(res.data)) throw new Error("Invalid preference document");
        const document =
          normalizeUserPreferenceDocument(res.data);

        const currentQueueParams =
          getState().foiRequests?.queueParams || {};

        const currentRowsState =
          currentQueueParams.rowsState || {
            page: 0,
            pageSize: DEFAULT_REQUEST_QUEUE_PAGE_SIZE
          };

        // Mount the authenticated queue only after both the preference
        // document and legacy page size have settled. A scoped size can
        // then override that default without starting a second request.
        batch(() => {
          dispatch(setUserPreferences(document));
          dispatch(setQueueParams({
            ...currentQueueParams,
            rowsState: {
              ...currentRowsState,
              page: reload && currentRowsState.pageSize === document.preferences.requestQueue.pageSize
                ? currentRowsState.page : 0,
              pageSize:
                document.preferences.requestQueue.pageSize
            }
          }));
        });

        return document;
      })
      .catch((error) => {
        if (!sameUser(error)) return null;
        console.warn(
          "Unable to load user preferences; using defaults.",
          error
        );

        dispatch(setUserPreferencesLoadFailed());

        return reload ? null : DEFAULT_USER_PREFERENCE_DOCUMENT;
      });
  };
};


// One writer per live session. A hung request from a retired session must
// neither delay the next login nor dispatch to the new store generation.
const pendingPreferenceSaves = new WeakMap();
const previousOperation = (dispatch, user) => {
  const previous = pendingPreferenceSaves.get(dispatch);
  return previous?.user === user && previous?.current() ? previous : null;
};

// Explicit recovery after authentication. Deduplicate concurrent reloads and
// order the GET with PUTs because they share the entire preference document.
const pendingPreferenceReloads = new WeakMap();

export const reloadUserPreferences = () => (dispatch, getState) => {
  const current = captureSession(getState);
  const user = preferenceUser(getState());
  if (!user || !current()) return Promise.resolve(null);
  const existing = pendingPreferenceReloads.get(dispatch);
  if (existing?.user === user && existing.current()) return existing.promise;

  const previous = previousOperation(dispatch, user)?.promise || Promise.resolve();
  const operation = { user, current };
  operation.promise = previous.catch(() => null).then(() => {
    if (!current() || preferenceUser(getState()) !== user) return null;
    return fetchUserPreferences({ reload: true, expectedUser: user })(dispatch, getState);
  }).finally(() => {
    if (pendingPreferenceReloads.get(dispatch) === operation) {
      pendingPreferenceReloads.delete(dispatch);
    }
  });
  pendingPreferenceReloads.set(dispatch, operation);
  pendingPreferenceSaves.set(dispatch, operation);
  return operation.promise;
};

// Widths, visibility and filter dimensions can be edited independently.
// Arrays (column order, sort and each multi-select) are single values.
const sameValue = (a, b) => {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" ||
      Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && sameValue(a[key], b[key]));
};
const changedEntries = (before, after, keys, unconfirmed = {}) => Object.fromEntries(
  keys.filter(key => Object.hasOwn(unconfirmed, key) || !sameValue(before?.[key], after?.[key]))
    .map(key => [key, after?.[key] ?? null])
);
const layoutChanges = (before, after, { field, project }, unconfirmed = {}) => {
  if (field === "columnFilters") {
    const filters = value => ({
      states: value?.states?.length ? value.states : null,
      types: value?.types?.length ? value.types : null,
      ...pickFlags(value)
    });
    const fields = changedEntries(filters(before[field]), filters(after[field]),
      ["states", "types", ...Object.keys(queueFlags)], unconfirmed.columnFilters);
    return Object.keys(fields).length ? { columnFilters: fields } : {};
  }
  if (field !== "layout" && field !== "visibility") return { [field]: after[field] ?? null };
  const original = project ? project(before) : before;
  const edits = {};
  for (const prop of field === "layout" ? ["visibility", "widths"] : ["visibility"]) {
    const keys = Object.keys({ ...asRecord(original[prop]), ...asRecord(after[prop]), ...unconfirmed[prop] });
    const changes = changedEntries(original[prop], after[prop], keys, unconfirmed[prop]);
    if (Object.keys(changes).length) edits[prop] = changes;
  }
  if (field === "layout" && (Object.hasOwn(unconfirmed, "order") || !sameValue(original.order, after.order))) {
    edits.order = after.order ?? null;
  }
  return edits;
};

// Match only the edited leaves when retrying or acknowledging a save. A
// concurrent change elsewhere must never invalidate the user's own edit.
const selectValues = (shape, source) => Object.fromEntries(Object.entries(shape).map(([key, value]) =>
  [key, asRecord(value) === value ? selectValues(value, source?.[key]) : source?.[key] ?? null]
));
const confirms = (change, queue) => Object.entries(change).every(([key, value]) => {
  const stored = queue?.[key];
  if (asRecord(value) === value) {
    return (stored === undefined || asRecord(stored) === stored) && confirms(value, stored);
  }
  return sameValue(value, stored ?? null);
});

const queuePayload = (state, document, edit, unconfirmed) => {
  const { key, tab, retry } = edit;
  const queue = document.preferences.requestQueue;
  let previous = state.preferences?.requestQueue;
  let change;
  if (tab) change = { lastTabs: { [tab]: queue.lastTabs[tab] } };
  else if (!key) change = { pageSize: queue.pageSize };
  else {
    const before = getSavedRequestQueueColumnLayout(state, key) || {};
    const after = queue.columnLayouts?.[key] || {};
    const fields = layoutChanges(before, after, edit, unconfirmed);
    if (!Object.keys(fields).length) return null;
    change = { columnLayouts: { [key]: fields } };
    previous = { columnLayouts: { [key]: {
      ...before,
      ...(isFilteredQueueLayoutKey(key) && { pageSize: getSavedFilteredQueuePageSize(state, key) })
    } } };
  }
  return {
    schemaVersion: USER_PREFERENCE_SCHEMA_VERSION,
    preferences: { requestQueue: change },
    ...(retry && { expected: selectValues(change, previous) })
  };
};

const enqueuePreferenceSave = (buildDocument, edit) => (dispatch, getState) => {
  const current = captureSession(getState);
  const initialState = getState();
  const user = preferenceUser(initialState);
  const canSave = (state) =>
    current() && state.userPreferences?.isLoaded &&
    !state.userPreferences?.loadError &&
    preferenceUser(state) === user;

  if (!canSave(initialState)) {
    console.warn("User preferences are not available; change was not persisted.");
    return Promise.resolve(null);
  }

  pendingLoads.delete(dispatch);
  const previous = previousOperation(dispatch, user);
  const previousSave = previous?.promise || Promise.resolve();
  // A timeout can follow a successful commit. Include unacknowledged leaves
  // in the next edit of this setting, even when reverting to the local default.
  const unconfirmed = previous?.unconfirmed || new Map();
  const setting = edit.key + "/" + edit.field;
  const save = previousSave.catch(() => null).then(async () => {
    const state = getState();
    if (!canSave(state)) return null;

    const document = buildDocument(state.userPreferences);
    const payload = queuePayload(state.userPreferences, document, edit, unconfirmed.get(setting));
    if (!payload) return document;
    if (["layout", "visibility", "columnFilters"].includes(edit.field)) {
      unconfirmed.set(setting, payload.preferences.requestQueue.columnLayouts[edit.key]);
    }
    // Separate resource so an old server cannot mistake an edit for a replacement.
    const res = await httpPUTRequest(`${API.FOI_USER_PREFERENCES}/queue`, payload, undefined, true, 15000);

    // Ignore an old response if the authenticated account changed in this store.
    if (!canSave(getState())) return null;

    const change = payload.preferences.requestQueue;
    const queue = res.data?.preferences?.requestQueue;
    if (!validDocument(res.data) || asRecord(queue) !== queue || !confirms(change, queue) ||
        (isFilteredQueueLayoutKey(edit.key) && !queue.columnLayouts?.[edit.key])) {
      throw new Error("Invalid preference acknowledgement");
    }
    // This view remains local until hydration. Applying the complete merged
    // result here could navigate the user to a different tab during a resize.
    pendingLoads.delete(dispatch);
    unconfirmed.delete(setting);
    dispatch(setUserPreferences(document));
    return document;
  }).catch((error) => {
    if (!current(error)) return null;
    console.warn("Unable to save user preferences.");
    return null;
  });

  pendingPreferenceSaves.set(dispatch, { current, user, promise: save, unconfirmed });
  return save;
};

export const saveRequestQueuePageSize = (pageSize, { retry } = {}) =>
  enqueuePreferenceSave((document) =>
    buildQueuePageSizePreferenceDocument(document, pageSize), { field: "pageSize", retry }
  );

export const saveRequestQueueColumnVisibility = (queueKey, visibility, { retry } = {}) => {
  // Capture the user's edit at enqueue time, before another event can change it.
  const snapshot = visibility === null || asRecord(visibility) !== visibility
    ? visibility : { ...visibility };
  return enqueuePreferenceSave((document) =>
    buildQueueColumnVisibilityPreferenceDocument(document, queueKey, snapshot), { key: queueKey, field: "visibility", retry }
  );
};

export const saveRequestQueueColumnLayout = (queueKey, overrides, { retry, project } = {}) => {
  // Snapshot the edit before it enters the same queue as page-size changes.
  const snapshot = overrides && asRecord(overrides) === overrides
    ? {
      ...overrides,
      ...(asRecord(overrides.visibility) === overrides.visibility && { visibility: { ...overrides.visibility } }),
      ...(asRecord(overrides.widths) === overrides.widths && { widths: { ...overrides.widths } }),
      ...(Array.isArray(overrides.order) && { order: [...overrides.order] })
    } : overrides;
  return enqueuePreferenceSave((document) => buildQueueColumnLayoutPreferenceDocument(document, queueKey, snapshot),
    { key: queueKey, field: "layout", retry, project });
};

// Independent sort setting: layout reset/undo and page-size changes leave it
// untouched. Only an explicit reset removes the saved sort.
export const getSavedRequestQueueSortModel = (document, queueKey) => {
  if (!isRequestQueueColumnLayoutKey(queueKey)) return undefined;
  return getSavedRequestQueueColumnLayout(document, queueKey)?.sortModel;
};

export const buildQueueSortPreferenceDocument = (currentDocument, queueKey, sortModel) => {
  if (!isRequestQueueColumnLayoutKey(queueKey)) throw new Error("Unsupported request queue layout key");
  if (sortModel !== null && (!Array.isArray(sortModel) || sortModel.length !== 1 ||
      typeof sortModel[0]?.field !== "string" || !sortModel[0].field.trim() ||
      !["asc", "desc"].includes(sortModel[0].sort))) {
    throw new Error("Sort model must contain one field and direction, or null");
  }
  const normalized = normalizeUserPreferenceDocument(currentDocument);
  const requestQueue = { ...normalized.preferences.requestQueue };
  const layouts = { ...asRecord(requestQueue.columnLayouts) };
  const layout = writableQueueLayout(requestQueue, layouts, queueKey);
  if (sortModel === null) delete layout.sortModel;
  else layout.sortModel = [{ field: sortModel[0].field, sort: sortModel[0].sort }];
  if (Object.keys(layout).length) layouts[queueKey] = layout;
  else delete layouts[queueKey];
  if (Object.keys(layouts).length) requestQueue.columnLayouts = layouts;
  else delete requestQueue.columnLayouts;
  return { ...normalized, preferences: { ...normalized.preferences, requestQueue } };
};

export const saveRequestQueueSortModel = (queueKey, sortModel, { retry } = {}) => {
  const snapshot = Array.isArray(sortModel) ? sortModel.map((item) => item && { ...item }) : sortModel;
  return enqueuePreferenceSave((document) => buildQueueSortPreferenceDocument(document, queueKey, snapshot),
    { key: queueKey, field: "sortModel", retry });
};

// Readability is independent of layout and sorting. Use the same serialized
// document writer so changing row density cannot lose another preference.
export const getSavedRequestQueueWrapText = (document, queueKey) =>
  getSavedRequestQueueColumnLayout(document, queueKey)?.wrapText === true;

export const buildQueueWrapTextPreferenceDocument = (currentDocument, queueKey, wrapText) => {
  if (!isRequestQueueColumnLayoutKey(queueKey)) throw new Error("Unsupported request queue layout key");
  if (typeof wrapText !== "boolean") throw new Error("Text wrapping must be a boolean");
  const normalized = normalizeUserPreferenceDocument(currentDocument);
  const requestQueue = { ...normalized.preferences.requestQueue };
  const layouts = { ...asRecord(requestQueue.columnLayouts) };
  const layout = writableQueueLayout(requestQueue, layouts, queueKey);
  if (wrapText) layout.wrapText = true;
  else delete layout.wrapText; // Compact is the default; store only overrides.
  if (Object.keys(layout).length) layouts[queueKey] = layout;
  else delete layouts[queueKey];
  if (Object.keys(layouts).length) requestQueue.columnLayouts = layouts;
  else delete requestQueue.columnLayouts;
  return { ...normalized, preferences: { ...normalized.preferences, requestQueue } };
};

export const saveRequestQueueWrapText = (queueKey, wrapText, { retry } = {}) =>
  enqueuePreferenceSave((document) => buildQueueWrapTextPreferenceDocument(document, queueKey, wrapText),
    { key: queueKey, field: "wrapText", retry });

// Separate from the legacy shared page size. The existing serialized writer
// builds this edit from the latest successful document, just like layout/sort.
export const buildFilteredQueuePageSizePreferenceDocument = (currentDocument, queueKey, pageSize) => {
  if (!isFilteredQueueLayoutKey(queueKey) || !validScopedPageSize(pageSize)) throw new Error("Invalid filter page size");
  const normalized = normalizeUserPreferenceDocument(currentDocument);
  const requestQueue = { ...normalized.preferences.requestQueue };
  const layouts = { ...asRecord(requestQueue.columnLayouts) };
  layouts[queueKey] = { ...writableQueueLayout(requestQueue, layouts, queueKey), pageSize: Number(pageSize) };
  requestQueue.columnLayouts = layouts;
  return { ...normalized, preferences: { ...normalized.preferences, requestQueue } };
};
export const saveFilteredQueuePageSize = (queueKey, pageSize, { retry } = {}) =>
  enqueuePreferenceSave((document) => buildFilteredQueuePageSizePreferenceDocument(document, queueKey, pageSize),
    { key: queueKey, field: "pageSize", retry });

// Save a single view property on the latest document. Do not replace the
// other view's layout or the user's sort, page size and wrap preferences.
const normalizeViewSetting = (key, field, value) => {
  const queue = filterLayoutParents.get(key);
  if (!queue) throw new Error("Invalid queue view");
  if (field === "numericAlignment" && (value === "left" || value === "right")) return value;
  if (field === "columnFilters" && ["intake", "processing", "flex", "ministry"].includes(queue)) {
    const valid = list => Array.isArray(list) && list.length <= 64 &&
      list.every(item => typeof item === "string" && item.trim() && item.length <= 100 && !item.includes("\0"));
    if (valid(value?.states) && valid(value?.types) &&
      value.types.every(item => ["General", "Personal", "Proactive Disclosure"].includes(item))) {
      return { states: [...new Set(value.states)], types: [...new Set(value.types)], ...pickFlags(value) };
    }
  }
  throw new Error("Invalid queue view preference");
};

export const buildQueueViewPreferenceDocument = (document, key, field, value) => {
  const next = normalizeViewSetting(key, field, value);
  const normalized = normalizeUserPreferenceDocument(document);
  const requestQueue = { ...normalized.preferences.requestQueue };
  const layouts = { ...asRecord(requestQueue.columnLayouts) };
  const layout = writableQueueLayout(requestQueue, layouts, key);
  if (field === "columnFilters" && !next.states.length && !next.types.length && !activeFlags(next).length) delete layout.columnFilters;
  else layout[field] = next;
  layouts[key] = layout;
  requestQueue.columnLayouts = layouts;
  return { ...normalized, preferences: { ...normalized.preferences, requestQueue } };
};

export const saveQueueViewPreference = (key, field, value, { retry } = {}) => {
  const snapshot = normalizeViewSetting(key, field, value);
  return enqueuePreferenceSave(document => buildQueueViewPreferenceDocument(document, key, field, snapshot),
    { key, field, retry });
};

export const saveRequestQueueTab = (queueKey, tab, { retry } = {}) => {
  if (!getQueueFilterLayoutKey(queueKey, tab)) throw new Error("Unsupported queue tab");
  return enqueuePreferenceSave(current => {
    const document = normalizeUserPreferenceDocument(current);
    const queue = document.preferences.requestQueue;
    queue.lastTabs = { ...asRecord(queue.lastTabs), [queueKey]: tab };
    return document;
  }, { tab: queueKey, retry });
};
