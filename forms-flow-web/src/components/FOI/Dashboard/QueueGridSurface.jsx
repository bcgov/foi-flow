import React from "react";
import { DataGrid } from "@mui/x-data-grid";
import Grid from "@mui/material/Grid";
import clsx from "clsx";
import QueueColumnSettings from "./QueueColumnSettings";
import { CustomFooter } from "./CustomFooter";

const QueueGridFooter = ({ pageSize, ...props }) => <CustomFooter key={pageSize} {...props} />;
const queueComponents = { Footer: QueueGridFooter };

const viewportStyle = (flexWorkspace, virtualizeRows) => ({
  minHeight: flexWorkspace ? undefined : 300,
  minWidth: 0,
  ...(virtualizeRows && !flexWorkspace ? { height: "var(--foi-queue-viewport-height, clamp(320px, 55vh, 520px))" } : {})
});

const QueueLayoutSettings = ({ workspace, columns, sortModel, workspaceSummary }) => {
  if (!workspace.supported) return null;
  const { layoutScope, columnPreferences, sortPreferences, readability, layout,
    workspaceExpanded, flexWorkspace, toggleWorkspace } = workspace;
  return <Grid item xs={12}>
    <QueueColumnSettings key={layoutScope} columns={columns} sortModel={sortModel}
      preferences={columnPreferences} sortPreferences={sortPreferences}
      readability={readability} sizing={layout.sizing} resizeToWidth={layout.resizeToWidth}
      workspaceExpanded={workspaceExpanded} onToggleWorkspace={flexWorkspace ? toggleWorkspace : undefined}
      workspaceSummary={workspaceSummary} />
  </Grid>;
};

const QueueLayoutOverlays = ({ layout }) => <>
  <div ref={layout.dragGhostRef} aria-hidden="true" hidden className="foi-queue-drag-ghost" />
  <div ref={layout.dropIndicatorRef} aria-hidden="true" hidden className="foi-queue-drop-indicator" />
</>;

// A single presentation surface for request, event and search-result grids.
// Their controllers still own queries, navigation, rows, sort and pagination.
export const QueueGridSurface = ({ workspace, columns, settingsSortModel, workspaceSummary,
  wrapperClassName, searchResults = false, visibility, gridProps, onMouseDown, onAuxClick }) => {
  const { supported, layout, virtualizeRows, flexWorkspace, workspaceExpanded, viewportRef,
    readability, handleColumnVisibilityChange } = workspace;
  const wrap = supported && readability.wrapText;
  const visibilityProps = supported ? { columnVisibilityModel: visibility,
    onColumnVisibilityModelChange: handleColumnVisibilityChange } : {};
  const fitWidth = process.env.NODE_ENV === "development" && supported ? layout.viewportWidth || undefined : undefined;
  return <>
    <QueueLayoutSettings workspace={workspace} columns={columns} sortModel={settingsSortModel} workspaceSummary={workspaceSummary} />
    <Grid item xs={12} ref={viewportRef}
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

export const ServerQueueGrid = ({ workspace, columns, workspaceSummary, wrapperClassName,
  rows, getRowId, rowCount, pageSize, page, pageSizeReady, handlePageChange, handlePageSizeChange,
  defaultSortModel, sortingOrder, gridSortModel, handleSortChange, getRowClassName, renderReviewRequest,
  loading, onMouseDown, onAuxClick }) => {
  const gridProps = {
    className: "foi-data-grid", getRowId, rows, columns: workspace.layout.gridColumns,
    rowCount, pageSize, hideFooterSelectedRowCount: true, disableColumnMenu: true,
    pagination: true, paginationMode: "server", page: pageSizeReady ? page : 0,
    onPageChange: handlePageChange, onPageSizeChange: handlePageSizeChange,
    components: queueComponents,
    componentsProps: { footer: { pageSize, rowCount, defaultSortModel, footerFor: "queue", preserveSort: workspace.supported } },
    sortingOrder, sortModel: gridSortModel, sortingMode: "server", onSortModelChange: handleSortChange,
    getRowClassName, onRowClick: renderReviewRequest, loading
  };
  return <QueueGridSurface workspace={workspace} columns={columns} settingsSortModel={workspace.sortModel}
    workspaceSummary={workspaceSummary} wrapperClassName={wrapperClassName}
    visibility={workspace.columnVisibilityModel} gridProps={gridProps}
    onMouseDown={onMouseDown} onAuxClick={onAuxClick} />;
};
