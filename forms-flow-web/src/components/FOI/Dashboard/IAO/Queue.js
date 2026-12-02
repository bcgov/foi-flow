import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DataGrid,
  GridToolbarColumnsButton,
  GridToolbarContainer,
} from "@mui/x-data-grid";
import Button from "@mui/material/Button";
import "../dashboard.scss";
import useStyles from "../CustomStyle";
import { useDispatch, useSelector } from "react-redux";
import { push } from "connected-react-router";
import { fetchFOIRequestListByPage } from "../../../../apiManager/services/FOI/foiRequestServices";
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
import {
  clearColumnVisibility,
  getDefaultColumnVisibility,
  isDefaultColumnVisibility,
  loadColumnVisibility,
  normalizeColumnVisibility,
  saveColumnVisibility,
} from "../columnPreferences";

// IMP-02 (POC): lets users choose which supported queue columns are shown.
const QueueColumnsToolbar = ({ onRestoreDefault, isDefault }) => (
  <GridToolbarContainer sx={{ justifyContent: "flex-end", gap: 1 }}>
    <GridToolbarColumnsButton sx={{ color: "#38598A" }} />
    <Button
      size="small"
      sx={{ color: "#38598A" }}
      onClick={onRestoreDefault}
      disabled={isDefault}
    >
      Restore team default
    </Button>
  </GridToolbarContainer>
);

const Queue = ({ userDetail, tableInfo, isOITeam }) => {
  const dispatch = useDispatch();

  const requestQueue = useSelector(
    (state) => state.foiRequests.foiRequestsList
  );
  const isLoading = useSelector((state) => state.foiRequests.isLoading);

  const classes = useStyles();

  let filterFields = [
    "firstName",
    "lastName",
    "requestType",
    "idNumber",
    "axisRequestId",
    "currentState",
    "assignedToLastName",
    "assignedToFirstName",
    "proactiveDisclosureCategory",
  ];
  if (isOITeam) {
    filterFields = [
      "publicationStatus",
      "axisRequestId",
      "assignedToFirstName",
      "assignedToLastName",
      "proactiveDisclosureCategory",
      "requestType"
    ];
  }

  const queueParams = useSelector((state) => state.foiRequests.queueParams);
  const rowsState = useSelector((state) => state.foiRequests.queueParams?.rowsState);
  const sortModel = useSelector((state) => state.foiRequests.queueParams?.sortModel || tableInfo.sort);

  // let serverSortModel;


  const keyword = useSelector((state) => state.foiRequests.queueParams?.keyword);
  const requestFilter = useSelector((state) => state.foiRequests.queueFilter);

  useEffect(() => {
    //serverSortModel = updateSortModel(sortModel);    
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
  }, [rowsState, sortModel, keyword, requestFilter, isOITeam, userDetail]);

  const columns = useMemo(() => {
    return tableInfo?.columns || [];
  }, [tableInfo]);

  const username = userDetail?.preferred_username;
  const queueKey = tableInfo?.queueKey;
  const [columnVisibilityModel, setColumnVisibilityModel] = useState(() =>
    loadColumnVisibility(username, queueKey, columns)
  );

  useEffect(() => {
    setColumnVisibilityModel(loadColumnVisibility(username, queueKey, columns));
  }, [username, queueKey, columns]);

  const handleColumnVisibilityChange = useCallback(
    (model) => {
      const nextModel = normalizeColumnVisibility(columns, model);
      setColumnVisibilityModel(nextModel);
      saveColumnVisibility(username, queueKey, nextModel);
    },
    [columns, username, queueKey]
  );

  const restoreDefaultColumns = useCallback(() => {
    clearColumnVisibility(username, queueKey);
    setColumnVisibilityModel(getDefaultColumnVisibility(columns));
  }, [columns, username, queueKey]);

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

  const getRowId = (row) => `${row.idNumber}-${row.id}`;

  const getRequestUrl = (row) => {
    if (row.ministryrequestid) {
      return `/foi/foirequests/${row.id}/ministryrequest/${row.ministryrequestid}`;
    }

    return `/foi/reviewrequest/${row.id}`;
  };

  const openRequestInNewTab = (row) => {
    window.open(
      getRequestUrl(row),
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
    if (event?.ctrlKey || event?.metaKey) {
      openRequestInNewTab(e.row);
      return;
    }

    dispatch(push(getRequestUrl(e.row)));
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

  if (requestQueue === null) {
    return (
      <Grid item xs={12} container alignItems="center">
        <Loading costumStyle={{ position: "relative", marginTop: "4em" }} />
      </Grid>
    );
  }

  const handleSortChange = (model) => {
    if (model.length === 0) {
      return;
    }
    dispatch(setQueueParams({ ...queueParams, sortModel: model }));
  };

  return (
    <>
      <Grid item container alignItems="center" xs={12}>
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
      <Grid item xs={12} style={{ minHeight: 300 }} className={classes.root} onMouseDown={handleRowMouseDown} onAuxClick={handleRowAuxClick}>
        <DataGrid
          autoHeight
          className="foi-data-grid"
          getRowId={getRowId}
          rows={rows}
          columns={columns}
          rowHeight={30}
          headerHeight={50}
          rowCount={requestQueue?.meta?.total || 0}
          pageSize={rowsState?.pageSize || 100}
          hideFooterSelectedRowCount={true}
          disableColumnMenu={true}
          pagination
          paginationMode="server"
          page={rowsState?.page || 0}
          onPageChange={(newPage) => dispatch(setQueueParams({ ...queueParams, rowsState: { ...rowsState, page: newPage } }))}
          onPageSizeChange={(newpageSize) =>
            dispatch(setQueueParams({ ...queueParams, rowsState: { ...rowsState, pageSize: newpageSize } }))
          }
          columnVisibilityModel={columnVisibilityModel}
          onColumnVisibilityModelChange={handleColumnVisibilityChange}
          components={{
            Footer: () => <CustomFooter rowCount={requestQueue?.meta?.total || 0} defaultSortModel={tableInfo?.sort || []} footerFor={"queue"}></CustomFooter>,
            ...(queueKey && { Toolbar: QueueColumnsToolbar }),
          }}
          componentsProps={{
            toolbar: {
              onRestoreDefault: restoreDefaultColumns,
              isDefault: isDefaultColumnVisibility(columns, columnVisibilityModel),
            },
          }}
          sortingOrder={["desc", "asc"]}
          sortModel={[sortModel[0]]}
          sortingMode={"server"}
          onSortModelChange={(model) => {
            if (model) {
              handleSortChange(model);
            }
          }}
          getRowClassName={(params) =>
            clsx(
              `super-app-theme--${params?.row?.currentState?.toLowerCase()?.replace(/ +/g, "") || "unknown"}`,
              tableInfo?.stateClassName?.[
              params?.row?.currentState?.toLowerCase()?.replace(/ +/g, "")
              ],
              (params?.row?.assignedTo == null && userDetail?.groups?.indexOf("/" + params?.row?.assignedGroup) > -1)
              && tableInfo?.noAssignedClassName
            )
          }
          onRowClick={renderReviewRequest}
          loading={isLoading}
        />
      </Grid>
    </>
  );
};

export default Queue;
