import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getSavedRequestQueueSortModel,
  isRequestQueueColumnLayoutKey,
  saveRequestQueueSortModel
} from "../../../apiManager/services/FOI/foiUserPreferenceServices";

// Store the UI field, not the transformed backend sort. The existing
// updateSortModel still applies mappings and secondary sorts at query time.
export const validQueueSortModel = (columns, model) => {
  if (!Array.isArray(model) || model.length !== 1) return null;
  const item = model[0];
  if (!item || !["asc", "desc"].includes(item.sort) ||
      !columns.some((column) => column.field === item.field && column.sortable !== false)) return null;
  return [{ field: item.field, sort: item.sort }];
};

export const sortModelsEqual = (left, right) =>
  left?.length === right?.length && (left || []).every((item, index) =>
    item.field === right[index]?.field && item.sort === right[index]?.sort);

// Keep sorting separate from layout edits so reset/undo of columns never
// resets sorting. Both use the same serialized full-document PUT service.
export const useQueueSortPreferences = ({
  columns, defaultSortModel, queueKey, userDetail, preferenceState, canPersist, loading, dispatch
}) => {
  const user = userDetail?.sub ?? userDetail?.preferred_username;
  const supported = isRequestQueueColumnLayoutKey(queueKey);
  const scope = JSON.stringify([user, queueKey]);
  const currentScope = useRef(scope);
  const mounted = useRef(false);
  currentScope.current = scope;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const saved = canPersist ? getSavedRequestQueueSortModel(preferenceState, queueKey) : undefined;
  const validSaved = validQueueSortModel(columns, saved);
  const savedField = validSaved?.[0]?.field;
  const savedDirection = validSaved?.[0]?.sort;
  // Stable reference across unrelated layout/page-size PUT responses, so a
  // saved width or visibility change does not refetch the request list.
  const serverModel = useMemo(() => savedField
    ? [{ field: savedField, sort: savedDirection }] : defaultSortModel,
    [savedField, savedDirection, defaultSortModel]);

  const [edit, setEdit] = useState(null);
  const latestEdit = useRef(null);
  useEffect(() => {
    latestEdit.current = null;
    setEdit(null);
  }, [scope]);
  useEffect(() => {
    if (canPersist && latestEdit.current?.temporary) {
      latestEdit.current = null;
      setEdit(null);
    }
  }, [canPersist]);
  const scopedEdit = edit?.scope === scope ? edit : null;
  const activeEdit = canPersist && !scopedEdit?.temporary ? scopedEdit : null;
  const temporaryModel = !canPersist && !loading && scopedEdit?.temporary ? scopedEdit.model : null;
  const effective = activeEdit?.model || temporaryModel || serverModel;
  const field = effective?.[0]?.field;
  const direction = effective?.[0]?.sort;
  const sortModel = useMemo(() => field ? [{ field, sort: direction }] : [], [field, direction]);

  const persist = useCallback((model, { reset = false, force = false } = {}) => {
    if (!supported || !user || !mounted.current || currentScope.current !== scope || loading) return false;
    const next = reset ? defaultSortModel : validQueueSortModel(columns, model);
    if (!next) return false; // Ignore empty or stale grid-generated sort events.
    const pending = latestEdit.current?.scope === scope ? latestEdit.current : null;
    const current = (canPersist && !pending?.temporary ? pending?.model : !canPersist && pending?.temporary ? pending.model : null) || serverModel;
    if (!force && sortModelsEqual(next, current)) return false;
    if (!canPersist) {
      // Preserve normal sorting during a load outage, but do not overwrite an
      // unseen server preference. A successful reload resumes saved sorting.
      const operation = { scope, model: next, temporary: true };
      latestEdit.current = operation;
      setEdit(operation);
      return true;
    }
    const operation = { scope, model: next, saving: true, reset };
    latestEdit.current = operation;
    setEdit(operation);
    const settle = (result) => {
      if (latestEdit.current !== operation || currentScope.current !== scope) return;
      const settled = result
        ? { scope, saved: true }
        : { scope, error: true, failedModel: next, reset };
      latestEdit.current = settled;
      if (mounted.current) setEdit(settled);
    };
    try {
      Promise.resolve(dispatch(saveRequestQueueSortModel(queueKey, reset ? null : next)))
        .then(settle, () => settle(null));
    } catch (_) { settle(null); }
    return true;
  }, [supported, user, scope, loading, canPersist, defaultSortModel, columns, serverModel, dispatch, queueKey]);

  const changeSort = useCallback((model) => persist(model), [persist]);
  const restoreDefaultSorting = useCallback(() => persist(defaultSortModel, { reset: true, force: true }), [persist, defaultSortModel]);
  const retrySortSave = useCallback(() => {
    if (activeEdit?.error) persist(activeEdit.failedModel, { reset: activeEdit.reset, force: true });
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

  return {
    sortModel, changeSort, restoreDefaultSorting, retrySortSave,
    isDefaultSort: sortModelsEqual(sortModel, defaultSortModel) && saved === undefined,
    sortSaving: Boolean(activeEdit?.saving), sortSaved: Boolean(activeEdit?.saved),
    sortSaveError: Boolean(activeEdit?.error)
  };
};
