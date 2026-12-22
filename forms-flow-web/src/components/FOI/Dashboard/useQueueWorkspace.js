import React, { useCallback } from "react";
import { useSelector } from "react-redux";
import { getQueueFilterLayoutKey } from "../../../apiManager/services/FOI/foiUserPreferenceServices";
import { useQueueColumnPreferences } from "./useQueueColumnPreferences";
import { useQueueLayoutInteractions } from "./useQueueLayoutInteractions";
import { useQueueSortPreferences } from "./useQueueSortPreferences";
import { useQueueReadability } from "./useQueueReadability";
import { useQueueViewport } from "./useQueueViewport";

// Common preference, interaction and viewport wiring. Callers retain their
// own data source, sort mapping, row rendering and authorization paths.
export const useQueueWorkspace = ({ columns, queueKey: baseQueueKey, queueFilter, legacyPageSize, userDetail, defaultSortModel, legacySortModel, dispatch, manageSort = true, rows, rowsLoading }) => {
  const queueKey = queueFilter === undefined ? baseQueueKey : getQueueFilterLayoutKey(baseQueueKey, queueFilter);
  const preferenceState = useSelector((state) => state.userPreferences);
  const columnPreferences = useQueueColumnPreferences({ columns, queueKey, userDetail, preferenceState, dispatch, legacyPageSize });
  const { supported, columnVisibilityModel, handleColumnVisibilityChange, persistPageSize } = columnPreferences;
  const layoutScope = JSON.stringify([userDetail?.sub ?? userDetail?.preferred_username, queueKey]);
  const layout = useQueueLayoutInteractions({ columns, preferences: columnPreferences, scope: layoutScope, rows, rowsLoading });
  const sortPreferences = useQueueSortPreferences({
    columns, defaultSortModel, queueKey: manageSort ? queueKey : undefined, userDetail,
    preferenceState, canPersist: columnPreferences.canPersist,
    loading: columnPreferences.loading, dispatch
  });
  const sortModel = supported && manageSort ? sortPreferences.sortModel : legacySortModel;
  // Virtualize supported queues by default. A local-only opt-out remains
  // available for controlled performance comparisons until the POC is finalized.
  const [disableVirtualizationBenchmark] = React.useState(() => {
    if (!["localhost", "127.0.0.1"].includes(window.location.hostname)) return false;
    try { return window.sessionStorage.getItem("imp02.virtualizedBenchmark") === "0"; }
    catch (_) { return false; }
  });
  const virtualizeRows = supported && !disableVirtualizationBenchmark;
  // Prefer CSS layout to measuring the height of surrounding controls in JS.
  // Keep the previous viewport hook as a fallback in browsers without :has().
  const flexWorkspace = virtualizeRows && typeof CSS !== "undefined" &&
    Boolean(CSS.supports?.("selector(:has(*))"));
  const [expandedScope, setExpandedScope] = React.useState(null);
  const workspaceExpanded = flexWorkspace && expandedScope === layoutScope;
  const toggleWorkspace = useCallback(() => {
    setExpandedScope((previous) => previous === layoutScope ? null : layoutScope);
  }, [layoutScope]);
  const viewportRef = useQueueViewport(layout.gridRef, virtualizeRows && !flexWorkspace);
  const readability = useQueueReadability({ scope: layoutScope, queueKey, preferenceState, user: userDetail?.sub ?? userDetail?.preferred_username,
    canPersist: columnPreferences.canPersist, dispatch });
  return { columnPreferences, supported, columnVisibilityModel, handleColumnVisibilityChange,
    persistPageSize, layoutScope, layout, sortPreferences: manageSort ? sortPreferences : undefined, sortModel, virtualizeRows,
    flexWorkspace, workspaceExpanded, toggleWorkspace, viewportRef, readability };
};
