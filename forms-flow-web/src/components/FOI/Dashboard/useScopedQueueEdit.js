import { useCallback, useEffect, useRef, useState } from "react";

// Keep pending snapshots by account + layout scope, not just the last tab.
// Completion of an old request can settle its own scope but cannot change
// the active filter's model. No persistence is initiated by switching scopes.
export const useScopedQueueEdit = (scope, owner) => {
  const cache = useRef(null);
  if (!cache.current || cache.current.owner !== owner) cache.current = { owner, edits: new Map() };
  const store = cache.current;
  const mounted = useRef(false);
  const [, setRevision] = useState(0);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const getEdit = useCallback(() => store.edits.get(scope) || null, [store, scope]);
  const setEdit = useCallback((value) => {
    if (!mounted.current || cache.current !== store) return;
    if (value === null) store.edits.delete(scope);
    else store.edits.set(scope, value);
    setRevision(previous => previous + 1);
  }, [store, scope]);
  return [getEdit(), setEdit, getEdit];
};
