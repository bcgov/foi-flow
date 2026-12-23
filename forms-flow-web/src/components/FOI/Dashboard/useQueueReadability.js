import { useCallback, useEffect, useMemo, useRef } from "react";
import { useScopedQueueEdit } from "./useScopedQueueEdit";
import { getSavedRequestQueueWrapText, saveRequestQueueWrapText } from "../../../apiManager/services/FOI/foiUserPreferenceServices";

// Scoped optimistic setting with rollback and explicit retry. The service
// serializes saves with layout, sorting and page size. Never save on hydration.
export const useQueueReadability = ({ scope, queueKey, preferenceState, canPersist, dispatch, user }) => {
  const [edit, setEdit, getEdit] = useScopedQueueEdit(scope, user);
  const latestScope = useRef(scope);
  const mounted = useRef(false);
  latestScope.current = scope;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const saved = canPersist && getSavedRequestQueueWrapText(preferenceState, queueKey);
  const active = canPersist && edit?.scope === scope ? edit : null;
  const wrapText = active?.saving ? active.value : saved;
  const changeWrapText = useCallback((value, force = false) => {
    if (!canPersist || !mounted.current || latestScope.current !== scope ||
        typeof value !== "boolean" || getEdit()?.saving || (!force && value === saved)) return;
    const operation = { scope, value, saving: true };
    setEdit(operation);
    const settle = (result) => {
      if (getEdit() !== operation) return;
      const next = result ? null : { scope, value, error: true };
      setEdit(next);
    };
    try {
      Promise.resolve(dispatch(saveRequestQueueWrapText(queueKey, value, { retry: force }))).then(settle, () => settle(null));
    } catch (_) { settle(null); }
  }, [canPersist, saved, scope, dispatch, queueKey, getEdit, setEdit]);
  const retryWrapSave = useCallback(() => {
    if (active?.error && getEdit() === active) changeWrapText(active.value, true);
  }, [active, getEdit, changeWrapText]);
  return useMemo(() => ({ wrapText, changeWrapText, retryWrapSave,
    wrapSaving: Boolean(active?.saving), wrapSaveError: Boolean(active?.error)
  }), [wrapText, changeWrapText, retryWrapSave, active]);
};
