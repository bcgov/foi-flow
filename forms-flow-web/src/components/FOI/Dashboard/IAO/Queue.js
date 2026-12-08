import React, { useCallback, useEffect, useMemo } from "react";
import { DataGrid } from "@mui/x-data-grid";
import "../dashboard.scss";
import useStyles from "../CustomStyle";
import { useDispatch, useSelector } from "react-redux";
import { push } from "connected-react-router";
import { fetchFOIRequestListByPage } from "../../../../apiManager/services/FOI/foiRequestServices";
import { saveRequestQueuePageSize } from "../../../../apiManager/services/FOI/foiUserPreferenceServices";
import Loading from "../../../../containers/Loading";
import { setQueueFilter, setQueueParams } from "../../../../actions/FOI/foiRequestActions";
import {
  debounce,
  ClickableChip,
  updateSortModel,
} from "../utils";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import SearchIcon from "@material-ui/icons/Search";
import InputAdornment from "@mui/material/InputAdornment";
import InputBase from "@mui/material/InputBase";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import clsx from "clsx";
import { CustomFooter } from "../CustomFooter"
import { useQueueColumnPreferences } from "../useQueueColumnPreferences";

import QueueColumnSettings from "../QueueColumnSettings";
import { useQueueLayoutInteractions } from "../useQueueLayoutInteractions";
import { useQueueSortPreferences } from "../useQueueSortPreferences";
import { useQueueReadability } from "../useQueueReadability";
import { queueStripeClass } from "../queueCellPresentation";
import { useQueueViewport } from "../useQueueViewport";

const getRowId = (row) => `${row.idNumber}-${row.id}`;
const sortingOrder = ["desc", "asc"];

const Queue = ({ userDetail, tableInfo, isOITeam }) => {
  const dispatch = useDispatch();

  const requestQueue = useSelector(
    (state) => state.foiRequests.foiRequestsList
  );
  const isLoading = useSelector((state) => state.foiRequests.isLoading);

  const classes = useStyles();

  // Keep the filter list stable across layout previews and preference saves.
  const filterFields = useMemo(() => isOITeam ? [
    "publicationStatus", "axisRequestId", "assignedToFirstName",
    "assignedToLastName", "proactiveDisclosureCategory", "requestType"
  ] : [
    "firstName", "lastName", "requestType", "idNumber", "axisRequestId",
    "currentState", "assignedToLastName", "assignedToFirstName",
    "proactiveDisclosureCategory"
  ], [isOITeam]);

  const queueParams = useSelector((state) => state.foiRequests.queueParams);
  const rowsState = useSelector((state) => state.foiRequests.queueParams?.rowsState);
  const legacySortModel = useSelector((state) => state.foiRequests.queueParams?.sortModel || tableInfo.sort);

  // let serverSortModel;


  const keyword = useSelector((state) => state.foiRequests.queueParams?.keyword);
  const requestFilter = useSelector((state) => state.foiRequests.queueFilter);

  const columns = useMemo(() => {
    return tableInfo?.columns || [];
  }, [tableInfo]);

  const queueKey = isOITeam ? undefined : tableInfo?.queueKey;
  const preferenceState = useSelector((state) => state.userPreferences);
  const columnPreferences = useQueueColumnPreferences({ columns, queueKey, userDetail, preferenceState, dispatch });
  const { supported, columnVisibilityModel, handleColumnVisibilityChange, persistPageSize } = columnPreferences;
  const layoutScope = JSON.stringify([userDetail?.sub ?? userDetail?.preferred_username, queueKey]);
  const layout = useQueueLayoutInteractions({ columns, preferences: columnPreferences, scope: layoutScope });
  const sortPreferences = useQueueSortPreferences({
    columns, defaultSortModel: tableInfo.sort, queueKey, userDetail,
    preferenceState, canPersist: columnPreferences.canPersist,
    loading: columnPreferences.loading, dispatch
  });
  const sortModel = supported ? sortPreferences.sortModel : legacySortModel;
  // Virtualize supported IAO queues by default. A local-only opt-out remains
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
  const filterLabel = {
    myRequests: "My requests", All: "My team's requests",
    watchingRequests: "Watching requests", unassignedRequests: "Unassigned requests"
  }[requestFilter] || "Request queue";
  const workspaceSummary = workspaceExpanded
    ? `${filterLabel}${keyword ? " · Search active" : ""}` : undefined;
  const readability = useQueueReadability({ scope: layoutScope, queueKey, preferenceState,
    canPersist: columnPreferences.canPersist, dispatch });
  const rowCount = requestQueue?.meta?.total || 0;
  const pageSize = rowsState?.pageSize || 100;
  // Previously the footer component type changed on every pointer frame,
  // forcing React to unmount/remount it. Retain the existing page-size remount
  // behavior (NativeSelect uses defaultValue) but not on preview renders.
  const gridComponents = useMemo(() => ({
    Footer: () => <CustomFooter key={pageSize} rowCount={rowCount} defaultSortModel={tableInfo?.sort || []} footerFor="queue" preserveSort={supported} />
  }), [rowCount, tableInfo, supported, pageSize]);
  const getRowClassName = useCallback((params) => {
    const state = params?.row?.currentState?.toLowerCase()?.replace(/ +/g, "") || "unknown";
    const stateClass = tableInfo?.stateClassName?.[state];
    const unassignedClass = params?.row?.assignedTo == null &&
      userDetail?.groups?.indexOf("/" + params?.row?.assignedGroup) > -1 && tableInfo?.noAssignedClassName;
    return clsx(`super-app-theme--${state}`, stateClass, unassignedClass,
      supported && queueStripeClass({ index: params.indexRelativeToCurrentPage, state, stateClass, unassignedClass }));
  }, [tableInfo, userDetail?.groups, supported]);

  useEffect(() => {
    // Do not request default-sorted rows before saved sorting is hydrated.
    if (supported && columnPreferences.loading) return;
    let serverSortModel = updateSortModel(sortModel);
    // page+1 here, because initial page value is 0 for mui-data-grid
    dispatch(
      fetchFOIRequestListByPage(
        rowsState.page + 1,
        rowsState.pageSize,
        serverSortModel,
        filterFields,
        keyword,
        requestFilter,
        userDetail?.preferred_username
      )
    );
  }, [dispatch, rowsState, sortModel, keyword, requestFilter, filterFields, userDetail, supported, queueKey, columnPreferences.loading]);


  const rows = useMemo(() => {
    return requestQueue?.data || [];
  }, [requestQueue]);

  const requestFilterChange = (filter) => {
    if (filter === requestFilter) {
      return;
    }
    dispatch(setQueueParams({ ...queueParams, rowsState: { ...rowsState, page: 0 } }));
    dispatch(setQueueFilter(filter));
  };

  const setSearch = debounce((e) => {
    dispatch(setQueueParams({
      ...queueParams,
      keyword: e.target.value.trim(),
      rowsState: { ...rowsState, page: 0 }
    }));
  }, 500);

  const getRequestUrl = useCallback((row) => {
    if (row.ministryrequestid) {
      return `/foi/foirequests/${row.id}/ministryrequest/${row.ministryrequestid}`;
    }
    return `/foi/reviewrequest/${row.id}`;
  }, []);

  const openRequestInNewTab = useCallback((row) => {
    window.open(getRequestUrl(row), "_blank", "noopener,noreferrer");
  }, [getRequestUrl]);

  const getRowFromMouseEvent = (event) => {
    const rowElement = event.target?.closest?.(".MuiDataGrid-row");
    const rowId = rowElement?.getAttribute("data-id");

    if (!rowId) {
      return null;
    }

    return rows.find((row) => String(getRowId(row)) === rowId) || null;
  };

  const renderReviewRequest = useCallback((e, event) => {
    if (event?.ctrlKey || event?.metaKey) {
      openRequestInNewTab(e.row);
      return;
    }

    dispatch(push(getRequestUrl(e.row)));
  }, [dispatch, getRequestUrl, openRequestInNewTab]);

  const handleRowMouseDown = (event) => {
    if (event.button === 1 && getRowFromMouseEvent(event)) {
      event.preventDefault();
    }
  };

  const handleRowAuxClick = (event) => {
    if (event.button !== 1) {
      return;
    }

    const row = getRowFromMouseEvent(event);

    if (!row) {
      return;
    }

    event.preventDefault();
    openRequestInNewTab(row);
  };

  const changeSort = sortPreferences.changeSort;
  const handleSortChange = useCallback((model) => {
    if (!model) return;
    if (supported) {
      changeSort(model);
      return;
    }
    if (model.length === 0) return;
    dispatch(setQueueParams({ ...queueParams, sortModel: model }));
  }, [supported, changeSort, dispatch, queueParams]);
  const handlePageChange = useCallback((newPage) => {
    dispatch(setQueueParams({ ...queueParams, rowsState: { ...rowsState, page: newPage } }));
  }, [dispatch, queueParams, rowsState]);
  const handlePageSizeChange = useCallback((newpageSize) => {
    dispatch(setQueueParams({ ...queueParams, rowsState: { ...rowsState, page: 0, pageSize: newpageSize } }));
    if (supported) persistPageSize(newpageSize);
    else dispatch(saveRequestQueuePageSize(newpageSize));
  }, [dispatch, queueParams, rowsState, supported, persistPageSize]);
  const gridSortModel = useMemo(() => supported ? sortModel : [sortModel[0]], [supported, sortModel]);

  if (requestQueue === null) {
    return (
      <Grid item xs={12} container alignItems="center">
        <Loading costumStyle={{ position: "relative", marginTop: "4em" }} />
      </Grid>
    );
  }


  return (
    <>
      <Grid item container alignItems="center" xs={12} className="foi-queue-search-controls">
        <Paper
          component={Grid}
          sx={{
            border: "1px solid #38598A",
            color: "#38598A",
          }}
          alignItems="center"
          justifyContent="center"
          direction="row"
          container
          item
          xs={12}
          elevation={0}
        >
          <Grid
            item
            container
            alignItems="center"
            direction="row"
            xs={true}
            sx={{
              borderRight: "2px solid #38598A",
              backgroundColor: "rgba(56,89,138,0.1)",
            }}
          >
            <label className="hideContent" htmlFor="filter">Search in Queue</label>
            <InputBase
              id="filter"
              placeholder="Search in Queue ..."
              defaultValue={keyword}
              onChange={setSearch}
              sx={{
                color: "#38598A",
              }}
              startAdornment={
                <InputAdornment position="start">
                  <IconButton sx={{ color: "#38598A" }}>
                    <span className="hideContent">Search in Queue</span>
                    <SearchIcon />
                  </IconButton>
                </InputAdornment>
              }
              fullWidth
            />
          </Grid>
          <Grid
            item
            container
            alignItems="flex-start"
            justifyContent="center"
            xs={'auto'}
            minWidth="390px"
          >
            <Stack direction="row" sx={{ overflowX: "hidden" }} spacing={1}>
              <ClickableChip
                id="myRequests"
                key={`my-requests`}
                label={"MY REQUESTS"}
                color="primary"
                size="small"
                onClick={() => requestFilterChange("myRequests")}
                clicked={requestFilter === "myRequests"}
              />
              <ClickableChip
                id="teamRequests"
                key={`team-requests`}
                label={"MY TEAM'S REQUESTS"}
                color="primary"
                size="small"
                onClick={() => requestFilterChange("All")}
                clicked={requestFilter === "All"}
              />
              <ClickableChip
                id="watchingRequests"
                key={`watching-requests`}
                label={"WATCHING REQUESTS"}
                color="primary"
                size="small"
                onClick={() => requestFilterChange("watchingRequests")}
                clicked={requestFilter === "watchingRequests"}
              />
              <ClickableChip
                id="unassignedRequests"
                key={`unassigned-requests`}
                label={"UNASSIGNED REQUESTS"}
                color="primary"
                size="small"
                onClick={() => {
                  requestFilterChange("unassignedRequests")
                }}
                clicked={requestFilter === "unassignedRequests"}
              />
            </Stack>
          </Grid>
        </Paper>
      </Grid>
      {supported && (
        <Grid item xs={12}>
          <QueueColumnSettings
            key={layoutScope}
            columns={columns}
            sortModel={sortModel}
            preferences={columnPreferences}
            sortPreferences={sortPreferences}
            readability={readability}
            sizing={layout.sizing}
            resizeToWidth={layout.resizeToWidth}
            workspaceExpanded={workspaceExpanded}
            onToggleWorkspace={flexWorkspace ? toggleWorkspace : undefined}
            workspaceSummary={workspaceSummary}
          />
        </Grid>
      )}
      <Grid item xs={12} ref={viewportRef} style={{ minHeight: flexWorkspace ? undefined : 300, minWidth: 0,
        ...(virtualizeRows && !flexWorkspace ? { height: "var(--foi-queue-viewport-height, clamp(320px, 55vh, 520px))" } : {}) }}
        className={clsx(classes.root, supported && "foi-queue-layout", virtualizeRows && "foi-queue-viewport",
          flexWorkspace && "foi-queue-flex", workspaceExpanded && "foi-queue-expanded")}
        data-foi-fit-width={process.env.NODE_ENV === "development" && supported ? layout.viewportWidth || undefined : undefined}
        onPointerDownCapture={layout.onPointerDownCapture} onClickCapture={layout.onClickCapture}
        onDoubleClickCapture={layout.onDoubleClickCapture} onKeyDownCapture={layout.onKeyDownCapture}
        onMouseDown={handleRowMouseDown} onAuxClick={handleRowAuxClick}>
        <DataGrid
          autoHeight={!virtualizeRows}
          className={clsx("foi-data-grid", supported && readability.wrapText && "foi-queue-wrap")}
          getRowId={getRowId}
          rows={rows}
          columns={layout.gridColumns}
          rowHeight={supported && readability.wrapText ? 46 : 30}
          headerHeight={supported ? 58 : 50}
          rowCount={rowCount}
          pageSize={pageSize}
          hideFooterSelectedRowCount={true}
          disableColumnMenu={true}
          pagination
          paginationMode="server"
          page={rowsState?.page || 0}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
          {...(supported && {
            columnVisibilityModel,
            onColumnVisibilityModelChange: handleColumnVisibilityChange
          })}
          components={gridComponents}
          sortingOrder={sortingOrder}
          sortModel={gridSortModel}
          sortingMode={"server"}
          onSortModelChange={handleSortChange}
          getRowClassName={getRowClassName}
          onRowClick={renderReviewRequest}
          loading={isLoading}
        />
        {supported && <>
          <div ref={layout.dragGhostRef} aria-hidden="true" hidden className="foi-queue-drag-ghost" />
          <div ref={layout.dropIndicatorRef} aria-hidden="true" hidden className="foi-queue-drop-indicator" />
        </>}
      </Grid>
    </>
  );
};

export default Queue;
