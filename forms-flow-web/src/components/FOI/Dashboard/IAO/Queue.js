import React, { useCallback, useEffect, useMemo } from "react";
import { useQueueColumnFilters } from "../QueueColumnFilters";
import { getQueueHeading, ServerQueueGrid } from "../QueueGridSurface";
import { requestRowId, iaoRequestUrl, useRequestQueueNavigation, useRequestQueuePaging } from "../useRequestQueueControls";
import "../dashboard.scss";
import useStyles from "../CustomStyle";
import { useDispatch, useSelector } from "react-redux";
import { fetchFOIRequestListByPage } from "../../../../apiManager/services/FOI/foiRequestServices";
import Loading from "../../../../containers/Loading";
import {
  ClickableChip,
  updateSortModel,
} from "../utils";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import Paper from "@mui/material/Paper";
import clsx from "clsx";

import QueueSearchInput from "../QueueSearchInput";
import { useQueueWorkspace } from "../useQueueWorkspace";
import { queueStripeClass } from "../queueCellPresentation";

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

  // OI has its own catalog and saved layout. Retain the prior safety guard
  // for mixed-role accounts whose OI filter and catalog do not agree.
  const queueKey = isOITeam && tableInfo?.queueKey !== "oi" ? undefined : tableInfo?.queueKey;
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
      !isOITeam && ["intake", "processing", "flex"].includes(queueKey),
    account: userDetail?.sub ?? userDetail?.preferred_username, queueKey, requestFilter,
    onPageChange: handlePageChange, preferences: columnPreferences
  });
  const { renderReviewRequest, handleRowMouseDown, handleRowAuxClick } = useRequestQueueNavigation({ rows, dispatch, getRequestUrl: iaoRequestUrl });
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
    if ((supported && columnPreferences.loading) || !pageSizeReady) return;
    let serverSortModel = updateSortModel(sortModel);
    // page+1 here, because initial page value is 0 for mui-data-grid
    dispatch(
      fetchFOIRequestListByPage(
        page + 1,
        pageSize,
        serverSortModel,
        filterFields,
        keyword,
        requestFilter,
        userDetail?.preferred_username,
        columnFilters
      )
    );
  }, [dispatch, page, pageSize, pageSizeReady, sortModel, keyword, requestFilter, filterFields, columnFilters, userDetail, supported, queueKey, columnPreferences.loading]);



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
            <QueueSearchInput key={userDetail?.sub ?? userDetail?.preferred_username} userDetail={userDetail} includeHistorical />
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
      <ServerQueueGrid filterControl={filterControl} workspace={workspace} columns={columns} workspaceSummary={workspaceSummary}
        wrapperClassName={classes.root} rows={rows} getRowId={requestRowId} rowCount={rowCount}
        pageSize={pageSize} page={page} pageSizeReady={pageSizeReady}
        handlePageChange={handlePageChange} handlePageSizeChange={handlePageSizeChange}
        defaultSortModel={tableInfo?.sort || []} sortingOrder={sortingOrder} gridSortModel={gridSortModel}
        handleSortChange={handleSortChange} getRowClassName={getRowClassName}
        renderReviewRequest={renderReviewRequest} loading={isLoading}
        onMouseDown={handleRowMouseDown} onAuxClick={handleRowAuxClick} />
    </>
  );
};

export default Queue;
