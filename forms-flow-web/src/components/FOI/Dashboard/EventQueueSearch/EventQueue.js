import React, { useCallback, useEffect, useMemo, useState, useContext } from "react";
import { DataGrid } from "@mui/x-data-grid";
import "../dashboard.scss";
import useStyles from "../CustomStyle";
import { useDispatch, useSelector } from "react-redux";
import { push } from "connected-react-router";
import { fetchFOIEventListByPage, fetchFOIMinistryEventListByPage } from "../../../../apiManager/services/FOI/foiEventDashboardServices";
import Loading from "../../../../containers/Loading";
import { setEventQueueFilter, setEventQueueParams } from "../../../../actions/FOI/foiRequestActions";
import {
  debounce,
  ClickableChip,
  updateEventSortModel,
} from "../utils";
import { isMinistryLogin } from "../../../../helper/FOI/helper";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import SearchIcon from "@material-ui/icons/Search";
import InputAdornment from "@mui/material/InputAdornment";
import InputBase from "@mui/material/InputBase";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import { CustomFooter } from "../CustomFooter"
import { ActionContext } from "./ActionContext";
import clsx from "clsx";
import QueueColumnSettings from "../QueueColumnSettings";
import { useQueueWorkspace } from "../useQueueWorkspace";
import { queueStripeClass } from "../queueCellPresentation";
import { eventQueueLayoutKey, hasEventDateFilter } from "./EventQueueColumns";

const getRowId = (row) => row.id;
const sortingOrder = ["asc", "desc"];
const emptyColumns = [];

const filterFields = [
    "createdat",
    "axisRequestId",
    "creatorFormatted",
    "assignedToFormatted",
    "userFormatted",
    "notification"
  ];

const ministryFilterFields = [
    "createdat",
    "axisRequestId",
    "creatorFormatted",
    "ministryAssignedToFormatted",
    "userFormatted",
    "notification"
  ];

const EventQueue = ({ userDetail, eventQueueTableInfo }) => {
  const dispatch = useDispatch();

  const userGroups = userDetail?.groups?.map(group => group.slice(1));
  const isMinistry = isMinistryLogin(userGroups);
  const eventQueue = useSelector((state) => state.foiRequests.foiEventsList);
  const isEventsLoading = useSelector((state) => state.foiRequests.isEventsLoading);
  const classes = useStyles();

  const { showEventQueueTable } = useContext(ActionContext);
  const [loading, setLoading] = useState(false);

  const eventQueueParams = useSelector((state) => state.foiRequests.eventQueueParams);
  const rowsState = useSelector((state) => state.foiRequests.eventQueueParams?.rowsState);
  const legacySortModel = useSelector((state) => state.foiRequests.eventQueueParams?.sortModel || eventQueueTableInfo.sort);


  const keyword = useSelector((state) => state.foiRequests.eventQueueParams?.keyword);
  const eventFilter = useSelector((state) => state.foiRequests.eventQueueFilter);
  const dateFilter = useSelector((state) => state.foiRequests.eventQueueParams.dateFilter);

  const columns = eventQueueTableInfo?.columns || emptyColumns;
  const queueKey = eventQueueLayoutKey(isMinistry, eventQueueTableInfo);
  const rows = useMemo(() => {
    return eventQueue?.data || [];
  }, [eventQueue]);

  const { columnPreferences, supported, columnVisibilityModel, handleColumnVisibilityChange,
    persistPageSize, layoutScope, layout, sortPreferences, sortModel, virtualizeRows,
    flexWorkspace, workspaceExpanded, toggleWorkspace, viewportRef, readability } = useQueueWorkspace({
    rows, rowsLoading: isEventsLoading, columns, queueKey, queueFilter: eventFilter, legacyPageSize: rowsState?.pageSize, userDetail, defaultSortModel: eventQueueTableInfo.sort, legacySortModel, dispatch
  });
  const filterLabel = {
    myRequests: "My requests", All: "My team's requests",
    watchingRequests: "Watching requests", unassignedRequests: "Unassigned requests"
  }[eventFilter] || "Event queue";
  const workspaceSummary = `Event queue · ${filterLabel}${workspaceExpanded && keyword ? " · Search active" : ""}`;
  const rowCount = eventQueue?.meta?.total || 0;
  const pageSize = Number(columnPreferences.pageSize ?? rowsState?.pageSize) || 100;
  const page = rowsState?.page || 0;
  const pageSizeReady = !columnPreferences.canPersist || Number(rowsState?.pageSize) === pageSize;
  useEffect(() => {
    if (!pageSizeReady) dispatch(setEventQueueParams({ ...eventQueueParams, rowsState: { ...rowsState, page: 0, pageSize } }));
  }, [pageSizeReady, dispatch, eventQueueParams, rowsState, pageSize]);
  const gridComponents = useMemo(() => ({
    Footer: () => <CustomFooter key={pageSize} rowCount={rowCount} defaultSortModel={eventQueueTableInfo.sort} footerFor="queue" preserveSort={supported} />
  }), [rowCount, pageSize, eventQueueTableInfo, supported]);
  const getRowClassName = useCallback((params) => supported ? queueStripeClass({ index: params.indexRelativeToCurrentPage }) : "", [supported]);
  const gridSortModel = useMemo(() => supported ? sortModel : [sortModel[0]], [supported, sortModel]);

  useEffect(() => {
    if (!hasEventDateFilter(showEventQueueTable, dateFilter)) {
      setLoading(false);
      return;
    }
    if ((supported && columnPreferences.loading) || !pageSizeReady) return;
    const serverSortModel = updateEventSortModel(sortModel, isMinistry);
    if (isMinistry) {
      dispatch(
        fetchFOIMinistryEventListByPage(
          page + 1,
          pageSize,
          serverSortModel,
          ministryFilterFields,
          keyword,
          eventFilter,
          userDetail.preferred_username,
          dateFilter?.dateRangeType,
          dateFilter?.fromDate,
          dateFilter?.toDate,
        )
      );
    } else {
      dispatch(
        fetchFOIEventListByPage(
          page + 1,
          pageSize,
          serverSortModel,
          filterFields,
          keyword,
          eventFilter,
          userDetail.preferred_username,
          dateFilter?.dateRangeType,
          dateFilter?.fromDate,
          dateFilter?.toDate,
        )
      );
    }
    setLoading(true)
  }, [dispatch, page, pageSize, pageSizeReady, sortModel, keyword, eventFilter, dateFilter, showEventQueueTable, isMinistry, userDetail.preferred_username, supported, columnPreferences.loading]);


  const requestFilterChange = (filter) => {
    if (filter === eventFilter) {
      return;
    }
    dispatch(setEventQueueParams({...eventQueueParams, rowsState: {...rowsState, page: 0}}));
    dispatch(setEventQueueFilter(filter));
  };

  const setSearch = debounce((e) => {
    dispatch(setEventQueueParams({
      ...eventQueueParams,
      keyword: e.target.value.trim(),
      rowsState: {...rowsState, page: 0}
    }));
  }, 500);



  const renderReviewRequest = (e) => {
    let url = ''

    if (e.row?.notificationType?.toLowerCase()?.includes('comments')) {
      url = redirectToComments(isMinistry, e.row.rawrequestid, e.row.requestid, e.row.ministryrequestid)
    }
    else if (e.row?.notificationType?.toLowerCase()?.includes('pdfstitch')) {
      url = redirectToRecords(isMinistry, e.row.requestid, e.row.ministryrequestid)
    }
    else {
      url = redirectToRequestView(isMinistry, e.row.rawrequestid, e.row.requestid, e.row.ministryrequestid)
    }
    dispatch(push(url));

  }


  const redirectToRequestView = (isMinistry, rawrequestid, requestid,  ministryrequestid) => {
    let url = "";
    if (isMinistry) {
      url = `/foi/ministryreview/${requestid}/ministryrequest/${ministryrequestid}`
    }
    else if (ministryrequestid) {
      url = `/foi/foirequests/${requestid}/ministryrequest/${ministryrequestid}`
    }
    else {
      url = `/foi/reviewrequest/${rawrequestid}`
    }
    return url;
  }

  const redirectToComments = (isMinistry, rawrequestid, requestid,  ministryrequestid) => {
    let url = "";
    if (isMinistry) {
      url = `/foi/ministryreview/${requestid}/ministryrequest/${ministryrequestid}/comments`
    }
    else if (ministryrequestid) {
      url = `/foi/foirequests/${requestid}/ministryrequest/${ministryrequestid}/comments`
    }
    else {
      url = `/foi/reviewrequest/${rawrequestid}/comments`
    }
    return url;
  }

  const redirectToRecords = (isMinistry, requestid,  ministryrequestid) => {
    let url = "";
    if (isMinistry) {
      url = `/foi/ministryreview/${requestid}/ministryrequest/${ministryrequestid}/records`
    }
    else {
      url = `/foi/foirequests/${requestid}/ministryrequest/${ministryrequestid}/records`
    }
    return url;
  }

  const changeSort = sortPreferences.changeSort;
  const handleSortChange = useCallback((model) => {
    if (!model) return;
    if (supported) changeSort(model);
    else if (model.length) dispatch(setEventQueueParams({ ...eventQueueParams, sortModel: model }));
  }, [supported, changeSort, dispatch, eventQueueParams]);
  const handlePageChange = useCallback((newPage) => dispatch(setEventQueueParams({ ...eventQueueParams, rowsState: { ...rowsState, page: newPage } })), [dispatch, eventQueueParams, rowsState]);
  const handlePageSizeChange = useCallback((newPageSize) => {
    if (Number(newPageSize) === pageSize) return;
    if (supported) persistPageSize(newPageSize);
    dispatch(setEventQueueParams({ ...eventQueueParams, rowsState: { ...rowsState, page: 0, pageSize: Number(newPageSize) } }));
  }, [dispatch, eventQueueParams, rowsState, supported, persistPageSize, pageSize]);

  if (eventQueue === null && loading) {
    return (
      <Grid item xs={12} container alignItems="center">
        <Loading costumStyle={{ position: "relative", marginTop: "4em" }} />
      </Grid>
    );
  }

  return (
    <>
    { loading && (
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
                  clicked={eventFilter === "myRequests"}
                />
                <ClickableChip
                  id="teamRequests"
                  key={`team-requests`}
                  label={"MY TEAM'S REQUESTS"}
                  color="primary"
                  size="small"
                  onClick={() => requestFilterChange("All")}
                  clicked={eventFilter === "All"}
                />
                <ClickableChip
                  id="watchingRequests"
                  key={`watching-requests`}
                  label={"WATCHING REQUESTS"}
                  color="primary"
                  size="small"
                  onClick={() => requestFilterChange("watchingRequests")}
                  clicked={eventFilter === "watchingRequests"}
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
        >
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
          loading={isEventsLoading}
        />
        {supported && <>
          <div ref={layout.dragGhostRef} aria-hidden="true" hidden className="foi-queue-drag-ghost" />
          <div ref={layout.dropIndicatorRef} aria-hidden="true" hidden className="foi-queue-drop-indicator" />
        </>}
      </Grid>
      </>
    )}
    </>
  );
};

export default EventQueue;
