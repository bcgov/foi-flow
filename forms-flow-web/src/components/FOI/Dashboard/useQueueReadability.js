import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getSavedRequestQueueWrapText, saveRequestQueueWrapText } from "../../../apiManager/services/FOI/foiUserPreferenceServices";

// Scoped optimistic setting with rollback and explicit retry. The service
// serializes saves with layout, sorting and page size. Never save on hydration.
export const useQueueReadability = ({ scope, queueKey, preferenceState, canPersist, dispatch }) => {
  const [edit, setEdit] = useState(null);
  const pending = useRef(null);
  const latestScope = useRef(scope);
  const mounted = useRef(false);
  latestScope.current = scope;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => { pending.current = null; setEdit(null); }, [scope]);
  const saved = canPersist && getSavedRequestQueueWrapText(preferenceState, queueKey);
  const active = canPersist && edit?.scope === scope ? edit : null;
  const wrapText = active?.saving ? active.value : saved;
  const changeWrapText = useCallback((value, force = false) => {
    if (!canPersist || !mounted.current || latestScope.current !== scope ||
        typeof value !== "boolean" || pending.current?.saving || (!force && value === saved)) return;
    const operation = { scope, value, saving: true };
    pending.current = operation;
    setEdit(operation);
    const settle = (result) => {
      if (pending.current !== operation || latestScope.current !== scope) return;
      const next = result ? null : { scope, value, error: true };
      pending.current = next;
      if (mounted.current) setEdit(next);
    };
    try {
      Promise.resolve(dispatch(saveRequestQueueWrapText(queueKey, value))).then(settle, () => settle(null));
    } catch (_) { settle(null); }
  }, [canPersist, saved, scope, dispatch, queueKey]);
  const retryWrapSave = useCallback(() => {
    if (active?.error) changeWrapText(active.value, true);
  }, [active, changeWrapText]);
  return useMemo(() => ({ wrapText, changeWrapText, retryWrapSave,
    wrapSaving: Boolean(active?.saving), wrapSaveError: Boolean(active?.error)
  }), [wrapText, changeWrapText, retryWrapSave, active]);
};
