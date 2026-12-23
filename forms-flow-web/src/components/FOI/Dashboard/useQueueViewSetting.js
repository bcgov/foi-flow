import { useCallback, useRef } from "react";
import { useScopedQueueEdit } from "./useScopedQueueEdit";

// One pending value per owner, view and setting. A save for a different
// queue, or an older save on this one, must never replace the current edit.
export const useQueueViewSetting = (scope, owner, saved, save) => {
  const [edit, setEdit, current] = useScopedQueueEdit(scope, owner);
  const latestScope = useRef(scope);
  latestScope.current = scope;
  const change = useCallback((value, retry = false) => {
    if (latestScope.current !== scope) return;
    const operation = { value, saving: Boolean(save), temporary: !save };
    setEdit(operation);
    if (!save) return;
    const finish = document => {
      if (current() === operation) setEdit(document ? null : { value, error: true });
    };
    try {
      Promise.resolve(save(value, { retry })).then(finish, () => finish(null));
    } catch (_) {
      finish(null);
    }
  }, [scope, save, setEdit, current]);
  const error = Boolean(save && (edit?.error || edit?.temporary));
  return {
    value: edit ? edit.value : saved,
    change,
    saving: Boolean(edit?.saving),
    error,
    retry: () => { if (error && current() === edit) change(edit.value, true); }
  };
};
