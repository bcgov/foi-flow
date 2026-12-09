import React, { useCallback, useMemo } from "react";
import { useDispatch } from "react-redux";
import { DataGrid } from "@mui/x-data-grid";
import Grid from "@mui/material/Grid";
import clsx from "clsx";
import QueueColumnSettings from "./QueueColumnSettings";
import { useQueueWorkspace } from "./useQueueWorkspace";
import { queueStripeClass } from "./queueCellPresentation";
import { buildSearchResultCatalog, getSearchHelperColumns, searchResultVisibility } from "./searchResultColumns";
import "./queueColumnLayout.scss";

const emptySort = [];
// Search controllers continue to own query execution, sorting, pagination,
// filters, links and loading. Only layout and readability are server-backed.
const QueueSearchResultsGrid = ({ queueKey, userDetail, columns: sourceColumns,
  workspaceSummary, workspaceClassName, className, getRowClassName, ...gridProps }) => {
  const dispatch = useDispatch();
  const columns = useMemo(() => buildSearchResultCatalog(sourceColumns), [sourceColumns]);
  const helpers = useMemo(() => getSearchHelperColumns(sourceColumns), [sourceColumns]);
  const { columnPreferences, supported, columnVisibilityModel, handleColumnVisibilityChange,
    layoutScope, layout, virtualizeRows, flexWorkspace, workspaceExpanded, toggleWorkspace,
    viewportRef, readability } = useQueueWorkspace({ columns, queueKey, userDetail,
    defaultSortModel: emptySort, legacySortModel: gridProps.sortModel, dispatch, manageSort: false,
    rows: gridProps.rows, rowsLoading: gridProps.loading });
  const gridColumns = useMemo(() => [...layout.gridColumns, ...helpers], [layout.gridColumns, helpers]);
  const visibility = useMemo(() => searchResultVisibility(columnVisibilityModel, helpers), [columnVisibilityModel, helpers]);
  const stripeRows = useCallback(params => {
    const existing = getRowClassName?.(params) || "";
    const state = (params.row.currentState || params.row.requeststatus || "").toLowerCase().replace(/ +/g, "");
    const highlighted = /(?:^|\s)(?:flex--open|not-assigned)(?:\s|$)/.test(existing);
    return clsx(existing, supported && queueStripeClass({ index: params.indexRelativeToCurrentPage, state, stateClass: highlighted }));
  }, [getRowClassName, supported]);
  return <>
    {supported && <Grid item xs={12}>
      <QueueColumnSettings key={layoutScope} columns={columns} sortModel={gridProps.sortModel}
        preferences={columnPreferences} readability={readability} sizing={layout.sizing}
        resizeToWidth={layout.resizeToWidth} workspaceExpanded={workspaceExpanded}
        onToggleWorkspace={flexWorkspace ? toggleWorkspace : undefined}
        workspaceSummary={workspaceExpanded ? workspaceSummary : undefined} />
    </Grid>}
    <Grid item xs={12} ref={viewportRef}
      className={clsx(workspaceClassName, supported && "foi-queue-layout foi-search-result-layout",
        virtualizeRows && "foi-queue-viewport", flexWorkspace && "foi-queue-flex", workspaceExpanded && "foi-queue-expanded")}
      style={{ minHeight: flexWorkspace ? undefined : 300, minWidth: 0,
        ...(virtualizeRows && !flexWorkspace ? { height: "var(--foi-queue-viewport-height, clamp(320px, 55vh, 520px))" } : {}) }}
      data-foi-fit-width={process.env.NODE_ENV === "development" && supported ? layout.viewportWidth || undefined : undefined}
      onPointerDownCapture={layout.onPointerDownCapture} onClickCapture={layout.onClickCapture}
      onDoubleClickCapture={layout.onDoubleClickCapture} onKeyDownCapture={layout.onKeyDownCapture}>
      <DataGrid {...gridProps} autoHeight={!virtualizeRows}
        className={clsx(className, supported && readability.wrapText && "foi-queue-wrap")}
        columns={gridColumns} rowHeight={supported && readability.wrapText ? 46 : 30}
        headerHeight={supported ? 58 : 50} getRowClassName={stripeRows}
        {...(supported && { columnVisibilityModel: visibility, onColumnVisibilityModelChange: handleColumnVisibilityChange })} />
      {supported && <>
        <div ref={layout.dragGhostRef} aria-hidden="true" hidden className="foi-queue-drag-ghost" />
        <div ref={layout.dropIndicatorRef} aria-hidden="true" hidden className="foi-queue-drop-indicator" />
      </>}
    </Grid>
  </>;
};
export default QueueSearchResultsGrid;
