import React from "react";
import { DataGrid, GridOverlay } from "@mui/x-data-grid";
import Button from "@mui/material/Button";
import Grid from "@mui/material/Grid";
import clsx from "clsx";
import QueueColumnSettings from "./QueueColumnSettings";
import { CustomFooter } from "./CustomFooter";

// Forward the controlled server value directly. Remounting a select before
// MUI has updated its internal selector can capture the previous view's size.
const QueueGridFooter = props => <CustomFooter {...props} />;
const queueComponents = { Footer: QueueGridFooter };
const QueueError = ({ onRetry }) => <GridOverlay role="alert">
  We couldn&apos;t load these requests.
  <Button sx={{ pointerEvents: "auto", ml: 1 }} onClick={event => {
    // Retry disappears as soon as loading starts. Keep focus with the results.
    event.currentTarget.closest('[role="region"]')?.focus();
    onRetry();
  }}>Retry queue</Button>
</GridOverlay>;
const errorComponents = { ...queueComponents, NoRowsOverlay: QueueError };

const viewportStyle = (flexWorkspace, virtualizeRows) => ({
  minHeight: flexWorkspace ? undefined : 300,
  minWidth: 0,
  ...(virtualizeRows && !flexWorkspace ? { height: "var(--foi-queue-viewport-height, clamp(320px, 55vh, 520px))" } : {})
});

const queueTitles = new Map([
  ["myRequests", "My Requests"],
  ["All", "My Team's Requests"],
  ["watchingRequests", "Watching Requests"],
  ["unassignedRequests", "Unassigned Requests"]
]);

export const getQueueHeading = (filter, { eventQueue = false, searchActive = false } = {}) => {
  const title = queueTitles.get(filter);
  const parts = eventQueue ? ["Event Queue", title] : [title || "Request Queue"];
  if (searchActive) parts.push("Search active");
  return parts.filter(Boolean).join(" · ");
};

const QueueLayoutSettings = ({ filterControl, workspace, columns, sortModel, workspaceSummary, searchResults }) => {
  if (!workspace.supported) return null;
  const { layoutScope, columnPreferences, sortPreferences, readability, layout,
    workspaceExpanded, flexWorkspace, toggleWorkspace } = workspace;
  return <Grid item xs={12}>
    <QueueColumnSettings key={layoutScope} filterControl={filterControl} columns={columns} sortModel={sortModel}
      preferences={columnPreferences} sortPreferences={sortPreferences}
      readability={readability} sizing={layout.sizing} resizeToWidth={layout.resizeToWidth}
      workspaceExpanded={workspaceExpanded} onToggleWorkspace={flexWorkspace ? toggleWorkspace : undefined}
      workspaceSummary={workspaceSummary} summaryIsHeading={!searchResults} searchResults={searchResults} />
  </Grid>;
};

const QueueLayoutOverlays = ({ layout }) => <>
  <div ref={layout.dragGhostRef} aria-hidden="true" hidden className="foi-queue-drag-ghost" />
  <div ref={layout.dropIndicatorRef} aria-hidden="true" hidden className="foi-queue-drop-indicator" />
</>;

// A single presentation surface for request, event and search-result grids.
// Their controllers still own queries, navigation, rows, sort and pagination.
export const QueueGridSurface = ({ filterControl, workspace, columns, settingsSortModel, workspaceSummary,
  wrapperClassName, searchResults = false, visibility, gridProps, onMouseDown, onAuxClick }) => {
  const { supported, layout, virtualizeRows, flexWorkspace, workspaceExpanded, viewportRef,
    readability, handleColumnVisibilityChange } = workspace;
  const wrap = supported && readability.wrapText;
  const visibilityProps = supported ? { columnVisibilityModel: visibility,
    onColumnVisibilityModelChange: handleColumnVisibilityChange } : {};
  const fitWidth = process.env.NODE_ENV === "development" && supported ? layout.viewportWidth || undefined : undefined;
  return <>
    <QueueLayoutSettings filterControl={filterControl} workspace={workspace} columns={columns} sortModel={settingsSortModel}
      workspaceSummary={workspaceSummary} searchResults={searchResults} />
    <Grid item xs={12} ref={viewportRef}
      {...(!searchResults && { role: "region", "aria-label": workspaceSummary, "aria-busy": gridProps.loading, tabIndex: -1 })}
      className={clsx(wrapperClassName, supported && "foi-queue-layout", supported && searchResults && "foi-search-result-layout",
        virtualizeRows && "foi-queue-viewport", flexWorkspace && "foi-queue-flex", workspaceExpanded && "foi-queue-expanded")}
      style={viewportStyle(flexWorkspace, virtualizeRows)} data-foi-fit-width={fitWidth}
      onPointerDownCapture={layout.onPointerDownCapture} onClickCapture={layout.onClickCapture}
      onDoubleClickCapture={layout.onDoubleClickCapture} onKeyDownCapture={layout.onKeyDownCapture}
      onMouseDown={onMouseDown} onAuxClick={onAuxClick}>
      <DataGrid {...gridProps} autoHeight={!virtualizeRows}
        className={clsx(gridProps.className, wrap && "foi-queue-wrap")}
        rowHeight={wrap ? 46 : 30} headerHeight={supported ? 58 : 50} {...visibilityProps} />
      {supported && <QueueLayoutOverlays layout={layout} />}
    </Grid>
  </>;
};

export const ServerQueueGrid = ({ filterControl, workspace, columns, workspaceSummary, wrapperClassName,
  rows, getRowId, rowCount, pageSize, page, pageSizeReady, handlePageChange, handlePageSizeChange,
  defaultSortModel, sortingOrder, gridSortModel, handleSortChange, getRowClassName, renderReviewRequest,
  loading, onRetry, onMouseDown, onAuxClick }) => {
  const gridProps = {
    className: "foi-data-grid", getRowId, rows, columns: workspace.layout.gridColumns,
    rowCount, pageSize, hideFooterSelectedRowCount: true, disableColumnMenu: true,
    pagination: true, paginationMode: "server", page: pageSizeReady ? page : 0,
    onPageChange: handlePageChange, onPageSizeChange: handlePageSizeChange,
    components: onRetry ? errorComponents : queueComponents, hideFooter: Boolean(onRetry),
    componentsProps: { noRowsOverlay: onRetry ? { onRetry } : undefined, footer: { pageSize, onRowsPerPageChange: handlePageSizeChange, rowCount, defaultSortModel, footerFor: "queue", preserveSort: workspace.supported } },
    sortingOrder, sortModel: gridSortModel, sortingMode: "server", onSortModelChange: handleSortChange,
    getRowClassName, onRowClick: renderReviewRequest, loading
  };
  return <QueueGridSurface filterControl={filterControl} workspace={workspace} columns={columns} settingsSortModel={workspace.sortModel}
    workspaceSummary={workspaceSummary} wrapperClassName={wrapperClassName}
    visibility={workspace.columnVisibilityModel} gridProps={gridProps}
    onMouseDown={onMouseDown} onAuxClick={onAuxClick} />;
};
