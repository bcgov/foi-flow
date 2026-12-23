import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { QUEUE_TAB_EDIT } from "../../../actions/FOI/userPreferenceActions";
import { getQueueFilterLayoutKey, saveRequestQueueTab } from "../../../apiManager/services/FOI/foiUserPreferenceServices";

export function initialRequestTab(key, saved) {
  return getQueueFilterLayoutKey(key, saved) ? saved : "myRequests";
}

// A retry is a fresh save of this choice only. A detached Retry button,
// superseded request or previous session cannot replace a newer edit.
const persistTab = (key, tab, retryOf) => async (dispatch, getState) => {
  const current = () => getState().userPreferences?.tabEdits?.[key];
  if (retryOf && current() !== retryOf) return;
  const publish = edit => dispatch({ type: QUEUE_TAB_EDIT, key, edit });
  if (getState().userPreferences.loadError) {
    publish({ tab, error: true });
    return;
  }
  const operation = { tab, retrying: Boolean(retryOf) };
  publish(operation);
  let saved;
  try {
    saved = await dispatch(saveRequestQueueTab(key, tab, { retry: Boolean(retryOf) }));
  } catch {
    // Rejected thunks and synchronous dispatch failures use the same notice.
  }
  if (current() === operation) publish(saved ? null : { tab, error: true });
};

// Keep the latest click authoritative while earlier preference PUTs finish.
export function useRequestQueueTab(key, user, current, change, dispatch) {
  const preferences = useSelector(state => state.userPreferences);
  const session = useSelector(state => state.foiRequests?.queueSession);
  const [choice, setChoice] = useState(null);
  const account = user?.sub ?? user?.preferred_username;
  const scope = JSON.stringify([account, session, key]);
  const enabled = Boolean(account && key && preferences);
  const saved = !preferences?.loadError && preferences?.preferences?.requestQueue?.lastTabs?.[key];
  const edit = preferences?.tabEdits?.[key];
  const tab = choice?.scope === scope ? choice.tab : edit?.tab ?? initialRequestTab(key, saved);
  const loaded = preferences?.isLoaded;
  const ready = !enabled || (loaded && current === tab);

  useEffect(() => {
    if (enabled && loaded && current !== tab) change(tab);
  }, [enabled, loaded, current, tab, change]);

  function select(next) {
    if (!enabled) return change(next);
    if (!ready || next === current || !getQueueFilterLayoutKey(key, next)) return;
    setChoice({ scope, tab: next });
    change(next);
    dispatch(persistTab(key, next));
  }
  const retryTab = ready && !preferences?.loadError && edit?.error && edit.tab === current
    ? () => dispatch(persistTab(key, current, edit)) : undefined;
  return { ready, select, retryTab, retryingTab: edit?.retrying };
}
