import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { getQueueFilterLayoutKey, saveRequestQueueTab } from "../../../apiManager/services/FOI/foiUserPreferenceServices";

export function initialRequestTab(key, saved) {
  return getQueueFilterLayoutKey(key, saved) ? saved : "myRequests";
}

// Keep the latest click authoritative while earlier preference PUTs finish.
export function useRequestQueueTab(key, user, current, change, dispatch) {
  const preferences = useSelector(state => state.userPreferences);
  const [choice, setChoice] = useState(null);
  const account = user?.sub ?? user?.preferred_username;
  const scope = JSON.stringify([account, key]);
  const enabled = Boolean(account && key && preferences);
  const saved = !preferences?.loadError && preferences?.preferences?.requestQueue?.lastTabs?.[key];
  const tab = choice?.scope === scope ? choice.tab : initialRequestTab(key, saved);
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
    if (!preferences.loadError) dispatch(saveRequestQueueTab(key, next));
  }
  return { ready, select };
}
