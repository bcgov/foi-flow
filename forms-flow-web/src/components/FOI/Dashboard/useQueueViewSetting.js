import { useCallback } from "react";
import { useScopedQueueEdit } from "./useScopedQueueEdit";

// One pending value per owner, view and setting. A save for a different
// queue, or an older save on this one, must never replace the current edit.
export const useQueueViewSetting = (scope, owner, saved, save) => {
  const [edit, setEdit, current] = useScopedQueueEdit(scope, owner);
  const change = useCallback(value => {
    const operation = { value, saving: Boolean(save) };
    setEdit(operation);
    if (!save) return;
    const finish = document => {
      if (current() === operation) setEdit(document ? null : { value, error: true });
    };
    try {
      Promise.resolve(save(value)).then(finish, () => finish(null));
    } catch (_) {
      finish(null);
    }
  }, [save, setEdit, current]);
  return {
    value: edit ? edit.value : saved,
    change,
    saving: Boolean(edit?.saving),
    error: Boolean(edit?.error),
    retry: () => { if (edit?.error && current() === edit && save) change(edit.value); }
  };
};
