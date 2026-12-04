import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getDefaultColumnVisibility,
  getColumnVisibilityOverrides,
  isDefaultColumnVisibility,
  normalizeColumnVisibility
} from "./columnPreferences";
import {
  getSavedRequestQueueColumnVisibility,
  isRequestQueueColumnLayoutKey,
  reloadUserPreferences,
  saveRequestQueueColumnVisibility,
  saveRequestQueuePageSize
} from "../../../apiManager/services/FOI/foiUserPreferenceServices";

export const useQueueColumnPreferences = ({
  columns, queueKey, userDetail, preferenceState, dispatch
}) => {
  const user = userDetail?.sub ?? userDetail?.preferred_username;
  const supported = isRequestQueueColumnLayoutKey(queueKey);
  const scope = JSON.stringify([user, queueKey]);
  const mounted = useRef(false);
  const currentScope = useRef(scope);
  const currentUser = useRef(user);
  currentScope.current = scope;
  currentUser.current = user;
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
    } catch (_) { finish(); }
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
  const saved = canPersist
    ? getSavedRequestQueueColumnVisibility(preferenceState, queueKey)
    : undefined;
  const serverModel = useMemo(
    () => normalizeColumnVisibility(columns, saved), [columns, saved]
  );
  const [edit, setEdit] = useState(null);
  const latestEdit = useRef(null);
  useEffect(() => {
    latestEdit.current = null;
    setEdit(null);
  }, [scope]);
  const activeEdit = canPersist && edit?.scope === scope ? edit : null;
  const columnVisibilityModel = activeEdit?.model || serverModel;

  const persist = useCallback((model, { restore = false, undoModel, force = false } = {}) => {
    if (!canPersist) return;
    const nextModel = normalizeColumnVisibility(columns, model);
    const current = latestEdit.current?.scope === scope
      ? latestEdit.current.model || serverModel : serverModel;
    if (!force && !restore && columns.every((column) =>
      nextModel[column.field] === current[column.field]
    )) return;

    const operation = { scope, model: nextModel, saving: true, restore, undoModel };
    latestEdit.current = operation;
    setEdit(operation);
    const overrides = restore ? null : getColumnVisibilityOverrides(columns, nextModel);
    const settle = (savedDocument) => {
      if (latestEdit.current !== operation) return;
      const settled = savedDocument
        ? { scope, saved: true, undoModel }
        : { scope, error: true, failedModel: nextModel, restore, undoModel };
      latestEdit.current = settled;
      if (mounted.current && currentScope.current === scope) setEdit(settled);
    };
    try {
      Promise.resolve(dispatch(saveRequestQueueColumnVisibility(queueKey, overrides)))
        .then(settle, () => settle(null));
    } catch (_) { settle(null); }
  }, [canPersist, columns, dispatch, queueKey, scope, serverModel]);

  const handleColumnVisibilityChange = useCallback((model) => persist(model), [persist]);
  const restoreDefaultColumns = useCallback(() => {
    persist(getDefaultColumnVisibility(columns), { restore: true, undoModel: columnVisibilityModel });
  }, [columns, columnVisibilityModel, persist]);
  const retrySave = useCallback(() => {
    if (activeEdit?.error) persist(activeEdit.failedModel, {
      restore: activeEdit.restore, undoModel: activeEdit.undoModel, force: true
    });
  }, [activeEdit, persist]);
  const undoReset = useCallback(() => {
    if (activeEdit && !activeEdit.saving && !activeEdit.error && activeEdit.undoModel) persist(activeEdit.undoModel, { force: true });
  }, [activeEdit, persist]);
  useEffect(() => {
    if (!activeEdit?.saved) return;
    const timer = setTimeout(() => {
      if (latestEdit.current !== activeEdit) return;
      const next = { ...activeEdit, saved: false };
      latestEdit.current = next;
      setEdit(next);
    }, 3000);
    return () => clearTimeout(timer);
  }, [activeEdit]);

  // Page size remains usable locally during an outage. Make failed persistence
  // visible, and retry only the most recent requested size (not a stale PUT).
  const [pageEdit, setPageEdit] = useState(null);
  const latestPageEdit = useRef(null);
  useEffect(() => {
    latestPageEdit.current = null;
    setPageEdit(null);
  }, [user]);
  const activePageEdit = pageEdit?.user === user ? pageEdit : null;
  const persistPageSize = useCallback((size) => {
    if (!canPersist) {
      latestPageEdit.current = null;
      setPageEdit(null);
      return;
    }
    const operation = { user, size, saving: true };
    latestPageEdit.current = operation;
    setPageEdit(operation);
    const settle = (result) => {
      if (latestPageEdit.current !== operation) return;
      const next = result ? null : { user, size, error: true };
      latestPageEdit.current = next;
      if (mounted.current && currentUser.current === user) setPageEdit(next);
    };
    try {
      Promise.resolve(dispatch(saveRequestQueuePageSize(size))).then(settle, () => settle(null));
    } catch (_) { settle(null); }
  }, [canPersist, dispatch, user]);
  const retryPageSize = useCallback(() => {
    if (activePageEdit?.error) persistPageSize(activePageEdit.size);
  }, [activePageEdit, persistPageSize]);

  return {
    supported, canPersist, loading, loadError, retryLoad,
    columnVisibilityModel, handleColumnVisibilityChange, restoreDefaultColumns,
    isDefault: isDefaultColumnVisibility(columns, columnVisibilityModel) &&
      !Object.keys(saved && typeof saved === "object" ? saved : {}).length && !activeEdit?.saving,
    saving: Boolean(activeEdit?.saving), saved: Boolean(activeEdit?.saved),
    saveError: Boolean(activeEdit?.error), retrySave,
    canUndoReset: Boolean(activeEdit && !activeEdit.saving && !activeEdit.error && activeEdit.undoModel),
    undoReset,
    persistPageSize, pageSizeSaving: Boolean(activePageEdit?.saving),
    pageSizeSaveError: Boolean(activePageEdit?.error), retryPageSize
  };
};
