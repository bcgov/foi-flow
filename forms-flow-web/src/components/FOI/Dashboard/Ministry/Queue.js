import React, { useCallback, useEffect, useMemo } from "react";
import { useQueueColumnFilters } from "../QueueColumnFilters";
import { getQueueHeading, ServerQueueGrid } from "../QueueGridSurface";
import { requestRowId, ministryRequestUrl, useRequestQueueNavigation, useRequestQueuePaging } from "../useRequestQueueControls";
import "../dashboard.scss";
import useStyles from "../CustomStyle";
import { useDispatch, useSelector } from "react-redux";
import { fetchFOIMinistryRequestListByPage } from "../../../../apiManager/services/FOI/foiRequestServices";
import Loading from "../../../../containers/Loading";
import { ClickableChip } from "../utils";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import Paper from "@mui/material/Paper";
import clsx from "clsx";
import QueueSearchInput from "../QueueSearchInput";
import { useQueueWorkspace } from "../useQueueWorkspace";
import { queueStripeClass } from "../queueCellPresentation";
import { ministryQueueColumns, updateMinistrySortModel } from "./queueColumns";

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

  const workspace = useQueueWorkspace({
    rows, rowsLoading: isLoading, columns, queueKey, queueFilter: requestFilter, legacyPageSize: rowsState?.pageSize, userDetail, defaultSortModel: tableInfo.sort, legacySortModel, dispatch
  });
  const { columnPreferences, supported, sortModel, workspaceExpanded } = workspace;
  const workspaceSummary = getQueueHeading(requestFilter, { searchActive: workspaceExpanded && keyword });
  const rowCount = requestQueue?.meta?.total || 0;
  const { pageSize, page, pageSizeReady, requestFilterChange, handleSortChange, handlePageChange,
    handlePageSizeChange, gridSortModel } = useRequestQueuePaging({ workspace, queueParams, rowsState, requestFilter, dispatch });
  const { columnFilters, filterControl } = useQueueColumnFilters({
    enabled: supported && requestQueue?.meta?.queueColumnFilters === true &&
      queueKey === "ministry",
    account: userDetail?.sub ?? userDetail?.preferred_username, queueKey, requestFilter,
    onPageChange: handlePageChange, preferences: columnPreferences
  });
  const { renderReviewRequest, handleRowMouseDown, handleRowAuxClick } = useRequestQueueNavigation({ rows, dispatch, getRequestUrl: ministryRequestUrl });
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
        userDetail.preferred_username,
        columnFilters
      )
    );
  }, [dispatch, page, pageSize, pageSizeReady, sortModel, keyword, requestFilter, filterFields, columnFilters, userDetail.preferred_username, supported, columnPreferences.loading]);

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
            <QueueSearchInput key={userDetail?.sub ?? userDetail?.preferred_username} userDetail={userDetail} />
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
      <ServerQueueGrid filterControl={filterControl} workspace={workspace} columns={columns} workspaceSummary={workspaceSummary}
        wrapperClassName={classes.root} rows={rows} getRowId={requestRowId} rowCount={rowCount}
        pageSize={pageSize} page={page} pageSizeReady={pageSizeReady}
        handlePageChange={handlePageChange} handlePageSizeChange={handlePageSizeChange}
        defaultSortModel={tableInfo.sort} sortingOrder={sortingOrder} gridSortModel={gridSortModel}
        handleSortChange={handleSortChange} getRowClassName={getRowClassName}
        renderReviewRequest={renderReviewRequest} loading={isLoading}
        onMouseDown={handleRowMouseDown} onAuxClick={handleRowAuxClick} />
    </>
  );
};

export default Queue;
