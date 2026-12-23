import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueueViewSetting } from "./useQueueViewSetting";
import { useScopedQueueEdit } from "./useScopedQueueEdit";
import {
  normalizeColumnLayout, getColumnLayoutOverrides, columnLayoutsEqual,
  isColumnResizable, clampColumnWidth, moveVisibleColumn
} from "./columnPreferences";
import {
  getSavedRequestQueueColumnLayout,
  isRequestQueueColumnLayoutKey,
  reloadUserPreferences,
  saveRequestQueueColumnLayout, saveQueueViewPreference,
  saveRequestQueuePageSize, isFilteredQueueLayoutKey, getSavedFilteredQueuePageSize, saveFilteredQueuePageSize
} from "../../../apiManager/services/FOI/foiUserPreferenceServices";

export const useQueueColumnPreferences = ({
  columns, queueKey, userDetail, preferenceState, dispatch, legacyPageSize
}) => {
  const user = userDetail?.sub ?? userDetail?.preferred_username;
  const supported = isRequestQueueColumnLayoutKey(queueKey);
  const scope = JSON.stringify([user, queueKey]);
  const mounted = useRef(false);
  const currentScope = useRef(scope);
  currentScope.current = scope;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const [loadAttempt, setLoadAttempt] = useState(null);
  const pendingLoad = useRef(null);
  const automaticRetry = useRef(null);
  const loadError = Boolean(preferenceState?.loadError);
  const retryLoad = useCallback(() => {
    if (!supported || !user || !loadError || pendingLoad.current?.user === user) return;
    const operation = { user };
    pendingLoad.current = operation;
    setLoadAttempt(operation);
    const finish = () => {
      if (pendingLoad.current !== operation) return;
      pendingLoad.current = null;
      if (mounted.current) setLoadAttempt(null);
    };
    try {
      Promise.resolve(dispatch(reloadUserPreferences())).then(finish, finish);
    } catch {
      // The existing load-error state remains available for manual retry.
      finish();
    }
  }, [dispatch, loadError, supported, user]);

  // Recover once after login when initial hydration failed. A persistent
  // outage still exposes a manual retry; never loop requests indefinitely.
  useEffect(() => {
    if (supported && user && loadError && automaticRetry.current !== user) {
      automaticRetry.current = user;
      retryLoad();
    }
  }, [loadError, retryLoad, supported, user]);

  const loading = Boolean(supported && (!preferenceState?.isLoaded || loadAttempt?.user === user));
  const canPersist = Boolean(user && supported && !loading && !loadError);
  const saved = canPersist ? getSavedRequestQueueColumnLayout(preferenceState, queueKey) : undefined;
  // A whole-document PUT returns fresh objects even when this layout did not
  // change. Canonicalize the small, normalized layout (not the entire document)
  // so unrelated saves and save acknowledgements do not rebuild the grid.
  const normalizedServerKey = JSON.stringify(normalizeColumnLayout(columns, saved));
  const serverModel = useMemo(() => JSON.parse(normalizedServerKey), [normalizedServerKey]);

  const [edit, setEdit, getEdit] = useScopedQueueEdit(scope, user);
  const activeEdit = canPersist && edit?.scope === scope ? edit : null;
  const layoutKey = JSON.stringify(activeEdit?.model || serverModel);
  const columnLayout = useMemo(() => JSON.parse(layoutKey), [layoutKey]);
  const visibilityKey = JSON.stringify(columnLayout.visibility);
  const columnVisibilityModel = useMemo(() => JSON.parse(visibilityKey), [visibilityKey]);

  // Each action derives from the latest optimistic COMPLETE layout, not from
  // a potentially stale render. The service serializes these snapshots with
  // page size and reloads. Keep a failed model so a subsequent resize,
  // reorder or visibility edit includes the other unsaved changes.
  const persist = useCallback((update, { restore = false, rememberUndo = false, undoModel, force = false, retry = false } = {}) => {
    if (!canPersist || currentScope.current !== scope || !mounted.current) return;
    const current = getEdit()?.model || serverModel;
    const nextModel = normalizeColumnLayout(columns, update(current));
    if (!force && !restore && columnLayoutsEqual(nextModel, current)) return;
    const previous = rememberUndo ? current : undoModel;
    const operation = { scope, model: nextModel, saving: true, restore, undoModel: previous };
    setEdit(operation);
    const overrides = restore ? null : getColumnLayoutOverrides(columns, nextModel);
    const settle = (savedDocument) => {
      if (getEdit() !== operation) return;
      const settled = savedDocument
        ? { scope, saved: true, undoModel: previous }
        : { scope, error: true, model: nextModel, restore, undoModel: previous };
      setEdit(settled);
    };
    try {
      // Compute changes against the same column catalog, including on retry.
      const project = saved => getColumnLayoutOverrides(columns, saved);
      Promise.resolve(dispatch(saveRequestQueueColumnLayout(queueKey, overrides, { project, retry })))
        .then(settle, () => settle(null));
    } catch {
      // Synchronous dispatch failures use the same retry/error path as rejected saves.
      settle(null);
    }
  }, [canPersist, columns, dispatch, queueKey, scope, serverModel, getEdit, setEdit]);

  const handleColumnVisibilityChange = useCallback((model) => persist((current) => ({ ...current, visibility: model })), [persist]);
  // A divider changes both columns together in one edit.
  const resizeColumns = useCallback((changes) => {
    const entries = Object.entries(changes || {});
    if (!entries.length || entries.some(([field, width]) => {
      const column = columns.find((item) => item.field === field);
      return !isColumnResizable(column) || (width !== null && !Number.isFinite(width));
    })) return;
    persist((current) => {
      const widths = { ...current.widths };
      for (const [field, width] of entries) {
        const column = columns.find((item) => item.field === field);
        if (width === null) delete widths[field];
        else widths[field] = clampColumnWidth(column, width);
      }
      return { ...current, widths };
    });
  }, [columns, persist]);
  const resizeColumn = useCallback((field, width) => resizeColumns({ [field]: width }), [resizeColumns]);
  const moveColumn = useCallback((field, target, side) => {
    persist((current) => moveVisibleColumn(columns, current, field, target, side));
  }, [columns, persist]);
  const restoreDefaultColumns = useCallback(() => {
    persist(() => normalizeColumnLayout(columns), { restore: true, rememberUndo: true });
  }, [columns, persist]);
  const retrySave = useCallback(() => {
    if (activeEdit?.error && getEdit() === activeEdit) persist(() => activeEdit.model, {
      restore: activeEdit.restore, undoModel: activeEdit.undoModel, force: true, retry: true
    });
  }, [activeEdit, getEdit, persist]);
  const undoReset = useCallback(() => {
    if (activeEdit && !activeEdit.saving && !activeEdit.error && activeEdit.undoModel) persist(() => activeEdit.undoModel, { force: true });
  }, [activeEdit, persist]);
  useEffect(() => {
    if (!activeEdit?.saved) return;
    const timer = setTimeout(() => {
      if (getEdit() !== activeEdit) return;
      const next = { ...activeEdit, saved: false };
      setEdit(next);
    }, 3000);
    return () => clearTimeout(timer);
  }, [activeEdit, getEdit, setEdit]);

  // Page size remains usable locally during an outage. Make failed persistence
  // visible, and retry only the most recent requested size (not a stale PUT).
  const filtered = isFilteredQueueLayoutKey(queueKey);
  const saveColumnFilters = useCallback((value, options) =>
    dispatch(saveQueueViewPreference(queueKey, "columnFilters", value, options)), [dispatch, queueKey]);
  const saveNumericAlignment = useCallback((value, options) =>
    dispatch(saveQueueViewPreference(queueKey, "numericAlignment", value, options)), [dispatch, queueKey]);
  const numericAlignment = useQueueViewSetting(scope, user,
    saved?.numericAlignment === "right" ? "right" : "left",
    canPersist && filtered ? saveNumericAlignment : undefined);
  const [activePageEdit, setPageEdit, getPageEdit] = useScopedQueueEdit(filtered ? scope : user, user);
  const savedPageSize = filtered && canPersist ? getSavedFilteredQueuePageSize(preferenceState, queueKey) : undefined;
  const pageSize = filtered && canPersist ? activePageEdit?.size ?? savedPageSize : legacyPageSize;
  const persistPageSize = useCallback((size, retry = false) => {
    if (!mounted.current || currentScope.current !== scope) return;
    if (!canPersist) {
      setPageEdit(null);
      return;
    }
    if (filtered && ![10, 20, 50, 100].includes(Number(size))) return;
    const operation = { user, size: Number(size), saving: true };
    setPageEdit(operation);
    const settle = (result) => {
      if (getPageEdit() !== operation) return;
      setPageEdit(result ? null : { user, size: operation.size, error: true });
    };
    try {
      const action = filtered ? saveFilteredQueuePageSize(queueKey, operation.size, { retry })
        : saveRequestQueuePageSize(size, { retry });
      Promise.resolve(dispatch(action)).then(settle, () => settle(null));
    } catch {
      // Synchronous dispatch failures use the same retry/error path as rejected saves.
      settle(null);
    }
  }, [canPersist, dispatch, user, scope, filtered, queueKey, getPageEdit, setPageEdit]);
  const retryPageSize = useCallback(() => {
    if (activePageEdit?.error && getPageEdit() === activePageEdit) persistPageSize(activePageEdit.size, true);
  }, [activePageEdit, getPageEdit, persistPageSize]);

  return {
    supported, canPersist, loading, loadError, retryLoad,
    columnLayout, columnVisibilityModel,
    savedColumnFilters: filtered ? saved?.columnFilters : undefined,
    saveColumnFilters: canPersist && filtered ? saveColumnFilters : undefined,
    numericAlignment: filtered ? numericAlignment : undefined,
    handleColumnVisibilityChange, resizeColumn, resizeColumns, moveColumn, restoreDefaultColumns,
    isDefault: !Object.keys(getColumnLayoutOverrides(columns, columnLayout)).length &&
      !["visibility", "widths", "order"].some((key) => Object.keys(saved?.[key] || {}).length) && !activeEdit?.saving,
    saving: Boolean(activeEdit?.saving), saved: Boolean(activeEdit?.saved),
    saveError: Boolean(activeEdit?.error), retrySave,
    canUndoReset: Boolean(activeEdit && !activeEdit.saving && !activeEdit.error && activeEdit.undoModel),
    undoReset,
    pageSize, persistPageSize, pageSizeSaving: Boolean(activePageEdit?.saving),
    pageSizeSaveError: Boolean(activePageEdit?.error), retryPageSize
  };
};
