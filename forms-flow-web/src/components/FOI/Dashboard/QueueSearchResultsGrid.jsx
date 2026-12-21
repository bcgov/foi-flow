import React, { useCallback, useMemo } from "react";
import { useDispatch } from "react-redux";
import { QueueGridSurface } from "./QueueGridSurface";
import clsx from "clsx";
import { useQueueWorkspace } from "./useQueueWorkspace";
import { queueStripeClass } from "./queueCellPresentation";
import { buildSearchResultCatalog, getSearchHelperColumns, searchResultVisibility } from "./searchResultColumns";
import "./queueColumnLayout.scss";

const emptySort = [];
// Search controllers continue to own query execution, sorting, pagination,
// filters, links and loading. Only layout and readability are server-backed.
const QueueSearchResultsGrid = ({ queueKey, userDetail, columns: sourceColumns,
  workspaceSummary, resultsView, resultControls, workspaceClassName, className, getRowClassName, ...gridProps }) => {
  const dispatch = useDispatch();
  const columns = useMemo(() => buildSearchResultCatalog(sourceColumns), [sourceColumns]);
  const helpers = useMemo(() => getSearchHelperColumns(sourceColumns), [sourceColumns]);
  const workspace = useQueueWorkspace({ columns, queueKey, userDetail,
    defaultSortModel: emptySort, legacySortModel: gridProps.sortModel, dispatch, manageSort: false,
    rows: gridProps.rows, rowsLoading: gridProps.loading });
  const { supported, layout, columnVisibilityModel, workspaceExpanded } = workspace;
  const gridColumns = useMemo(() => [...layout.gridColumns, ...helpers], [layout.gridColumns, helpers]);
  const visibility = useMemo(() => searchResultVisibility(columnVisibilityModel, helpers), [columnVisibilityModel, helpers]);
  const stripeRows = useCallback(params => {
    const existing = getRowClassName?.(params) || "";
    const state = (params.row.currentState || params.row.requeststatus || "").toLowerCase().replace(/ +/g, "");
    const highlighted = /(?:^|\s)(?:flex--open|not-assigned)(?:\s|$)/.test(existing);
    return clsx(existing, supported && queueStripeClass({ index: params.indexRelativeToCurrentPage, state, stateClass: highlighted }));
  }, [getRowClassName, supported]);
  const currentWorkspace = resultsView ? {
    ...workspace, workspaceExpanded: resultsView.expanded, toggleWorkspace: resultsView.toggleExpand
  } : workspace;
  return <QueueGridSurface workspace={currentWorkspace} filterControl={resultControls} columns={columns} settingsSortModel={gridProps.sortModel}
    workspaceSummary={workspaceExpanded ? workspaceSummary : undefined} wrapperClassName={workspaceClassName}
    searchResults visibility={visibility} gridProps={{ ...gridProps, className, columns: gridColumns, getRowClassName: stripeRows }} />;
};
export default QueueSearchResultsGrid;
