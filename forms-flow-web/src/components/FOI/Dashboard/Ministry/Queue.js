import React, { useCallback, useEffect, useMemo } from "react";
import { DataGrid } from "@mui/x-data-grid";
import "../dashboard.scss";
import useStyles from "../CustomStyle";
import { useDispatch, useSelector } from "react-redux";
import { push } from "connected-react-router";
import { fetchFOIMinistryRequestListByPage } from "../../../../apiManager/services/FOI/foiRequestServices";
import { saveRequestQueuePageSize } from "../../../../apiManager/services/FOI/foiUserPreferenceServices";
import Loading from "../../../../containers/Loading";
import { debounce, ClickableChip } from "../utils";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import SearchIcon from "@material-ui/icons/Search";
import InputAdornment from "@mui/material/InputAdornment";
import InputBase from "@mui/material/InputBase";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import clsx from "clsx";
import QueueColumnSettings from "../QueueColumnSettings";
import { useQueueWorkspace } from "../useQueueWorkspace";
import { queueStripeClass } from "../queueCellPresentation";
import { ministryQueueColumns, updateMinistrySortModel } from "./queueColumns";
import { setQueueFilter, setQueueParams } from "../../../../actions/FOI/foiRequestActions";
import { CustomFooter } from "../CustomFooter"

const getRowId = (row) => `${row.idNumber}-${row.id}`;
const sortingOrder = ["desc", "asc"];

const Queue = ({ userDetail, tableInfo }) => {
  const dispatch = useDispatch();

  const requestQueue = useSelector(
    (state) => state.foiRequests.foiMinistryRequestsList
  );
  const isLoading = useSelector((state) => state.foiRequests.isLoading);

  const classes = useStyles();

  const filterFields = useMemo(() => [
    "applicantcategory",
    "requestType",
    "idNumber",
    "axisRequestId",
    "currentState",
    "assignedministrypersonLastName",
    "assignedministrypersonFirstName",
  ], []);

  const queueParams = useSelector((state) => state.foiRequests.queueParams);
  const rowsState = useSelector((state) => state.foiRequests.queueParams?.rowsState);
  const legacySortModel = useSelector((state) => state.foiRequests.queueParams?.sortModel || tableInfo.sort);

  const keyword = useSelector((state) => state.foiRequests.queueParams?.keyword);
  const requestFilter = useSelector((state) => state.foiRequests.queueFilter);

  const columns = ministryQueueColumns;
  const queueKey = "ministry";
  const rows = useMemo(() => {
    return requestQueue?.data || [];
  }, [requestQueue]);

  const { columnPreferences, supported, columnVisibilityModel, handleColumnVisibilityChange,
    persistPageSize, layoutScope, layout, sortPreferences, sortModel, virtualizeRows,
    flexWorkspace, workspaceExpanded, toggleWorkspace, viewportRef, readability } = useQueueWorkspace({
    rows, rowsLoading: isLoading, columns, queueKey, queueFilter: requestFilter, legacyPageSize: rowsState?.pageSize, userDetail, defaultSortModel: tableInfo.sort, legacySortModel, dispatch
  });
  const filterLabel = {
    myRequests: "My requests", All: "My team's requests",
    watchingRequests: "Watching requests", unassignedRequests: "Unassigned requests"
  }[requestFilter] || "Request queue";
  const workspaceSummary = `${filterLabel}${workspaceExpanded && keyword ? " · Search active" : ""}`;
  const rowCount = requestQueue?.meta?.total || 0;
  const pageSize = Number(columnPreferences.pageSize ?? rowsState?.pageSize) || 100;
  const page = rowsState?.page || 0;
  const pageSizeReady = !columnPreferences.canPersist || Number(rowsState?.pageSize) === pageSize;
  useEffect(() => {
    if (!pageSizeReady) dispatch(setQueueParams({ ...queueParams, rowsState: { ...rowsState, page: 0, pageSize } }));
  }, [pageSizeReady, dispatch, queueParams, rowsState, pageSize]);
  const gridComponents = useMemo(() => ({
    Footer: () => <CustomFooter key={pageSize} rowCount={rowCount} defaultSortModel={tableInfo.sort} footerFor="queue" preserveSort={supported} />
  }), [rowCount, tableInfo, supported, pageSize]);
  const getRowClassName = useCallback((params) => {
    const unassignedClass = params.row.assignedministryperson == null && "not-assigned";
    return clsx(unassignedClass, supported && queueStripeClass({ index: params.indexRelativeToCurrentPage, unassignedClass }));
  }, [supported]);

  useEffect(() => {
    if ((supported && columnPreferences.loading) || !pageSizeReady) return;
    const serverSortModel = updateMinistrySortModel(sortModel);
    // page+1 here, because initial page value is 0 for mui-data-grid
    dispatch(
      fetchFOIMinistryRequestListByPage(
        page + 1,
        pageSize,
        serverSortModel,
        filterFields,
        keyword,
        requestFilter,
        userDetail.preferred_username
      )
    );
  }, [dispatch, page, pageSize, pageSizeReady, sortModel, keyword, requestFilter, filterFields, userDetail.preferred_username, supported, columnPreferences.loading]);

  const requestFilterChange = (filter) => {
    if (filter === requestFilter) {
      return;
    }
    dispatch(setQueueParams({...queueParams, rowsState: {...rowsState, page: 0}}));
    dispatch(setQueueFilter(filter));
  };

  const setSearch = debounce((e) => {
    dispatch(setQueueParams({
      ...queueParams,
      keyword: e.target.value.trim(),
      rowsState: {...rowsState, page: 0}
    }));
  }, 500);


  const getRequestUrl = (row) => {
    if (!row.ministryrequestid) {
      return null;
    }

    return `/foi/ministryreview/${row.id}/ministryrequest/${row.ministryrequestid}`;
  };

  const openRequestInNewTab = (row) => {
    const url = getRequestUrl(row);

    if (!url) {
      return;
    }

    window.open(
      url,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const getRowFromMouseEvent = (event) => {
    const rowElement = event.target?.closest?.(".MuiDataGrid-row");
    const rowId = rowElement?.getAttribute("data-id");

    if (!rowId) {
      return null;
    }

    return rows.find((row) => String(getRowId(row)) === rowId) || null;
  };

  const renderReviewRequest = (e, event) => {
    const url = getRequestUrl(e.row);

    if (!url) {
      return;
    }

    if (event?.ctrlKey || event?.metaKey) {
      openRequestInNewTab(e.row);
      return;
    }

    dispatch(push(url));
  };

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
    if (Number(newpageSize) === pageSize) return;
    if (supported) persistPageSize(newpageSize);
    else dispatch(saveRequestQueuePageSize(newpageSize));
    dispatch(setQueueParams({ ...queueParams, rowsState: { ...rowsState, page: 0, pageSize: Number(newpageSize) } }));
  }, [dispatch, queueParams, rowsState, supported, persistPageSize, pageSize]);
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
            xs={3}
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
          page={pageSizeReady ? page : 0}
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
