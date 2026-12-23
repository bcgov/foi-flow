import { additionalQueueColumns } from "../../additionalQueueColumns";
import React, { useContext } from "react";
import { useRequestRowId } from "../../useRequestQueueControls";
import { useSearchResultQuery } from "../../useSearchResultQuery";
import { AdvancedResultsControls } from "../../AdvancedResults";
import QueueSearchResultsGrid from "../../QueueSearchResultsGrid";
import "../../dashboard.scss";
import useStyles from "../../CustomStyle";
import Loading from "../../../../../containers/Loading";
import Grid from "@mui/material/Grid";
import {
  getLDD,
  getRecordsDue,
  LightTooltip,
  displayQueueFlagIcons
} from "../../utils";
import { ActionContext } from "./ActionContext";
import { useDispatch } from "react-redux";
import Link from "@mui/material/Link";
import { push } from "connected-react-router";
import { CustomFooter } from "../../CustomFooter"

const DataGridAdvancedSearch = ({ userDetail, resultsView }) => {
  const dispatch = useDispatch();

  const {
    handleUpdateSearchFilter,
    searchResults,
    searchLoading,
    queryData,
    setSearchLoading,
    advancedSearchComponentLoading,
    advancedSearchParams,
  } = useContext(ActionContext);

  const classes = useStyles();
  const getRowId = useRequestRowId(searchResults?.data);

  const defaultRowsState = { page: 0, pageSize: 100 };
  const [rowsState, setRowsState] = React.useState(
    Object.keys(advancedSearchParams).length > 0 ? 
      {page: advancedSearchParams.page - 1, pageSize: advancedSearchParams.size} : 
      defaultRowsState
  );

  const defaultSortModel = [
    { field: "currentState", sort: "desc" },
    // { field: "receivedDateUF", sort: "desc" },
  ];
  const [sortModel, setSortModel] = React.useState(advancedSearchParams?.sort || defaultSortModel);

  useSearchResultQuery({ rowsState, sortModel, hasResults: Boolean(searchResults),
    updateSearch: handleUpdateSearchFilter, setLoading: setSearchLoading,
    userId: userDetail.preferred_username });

  const hyperlinkTooltipRenderCellforMinistry = (params) => {    
    let link;
    link = "./ministryreview/" + params.row.id + "/ministryrequest/" + params.row.ministryrequestid;
    let description = params.row.description;
    if (params.row.fromdate && params.row.todate) {
      description += "\n(" + (new Date(params.row.fromdate)).toLocaleDateString() + " to " + (new Date(params.row.todate)).toLocaleDateString() + ")"
    }
    return (<LightTooltip placement="bottom-start" title={
      <div style={{whiteSpace: "pre-line"}}>
        {description}
      </div>
    }>
      <span className="table-cell-truncate">
      <Link href={link} onClick={(e) => renderReviewRequestforMinistry(e, params.row)}>
        <div className="MuiDataGrid-cellContent">{params.value}</div>
      </Link></span>
    </LightTooltip>
    )
  };

  const hyperlinkRenderCellforMinistry = (params) => {
    let link;
    link = "./ministryreview/" + params.row.id + "/ministryrequest/" + params.row.ministryrequestid;
    return (
      <Link href={link} onClick={e => renderReviewRequestforMinistry(e, params.row)}>
        <div className="MuiDataGrid-cellContent">{params.value}</div>
      </Link>
    )
  };

  const renderReviewRequestforMinistry = (e, row) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) {
      return;
    }

    e.preventDefault()
    dispatch(push(`/foi/ministryreview/${row.id}/ministryrequest/${row.ministryrequestid}`));
  };

  const columns = [
    {
      field: "flags",
      headerName: "FLAGS",
      headerAlign: "left",
      renderCell: displayQueueFlagIcons,
    },
    {
      field: "axisRequestId",
      headerName: "ID NUMBER",
      width: 170,
      headerAlign: "left",
      renderCell: hyperlinkTooltipRenderCellforMinistry,
      cellClassName: 'foi-advanced-search-result-cell',
    },
    {
      field: "applicantcategory",
      headerName: "CATEGORY",
      flex: 1,
      headerAlign: "left",
      renderCell: hyperlinkRenderCellforMinistry,
      cellClassName: 'foi-advanced-search-result-cell',
    },
    {
      field: "requestType",
      headerName: "TYPE",
      flex: 1,
      headerAlign: "left",
      renderCell: hyperlinkRenderCellforMinistry,
      cellClassName: 'foi-advanced-search-result-cell',
    },

    {
      field: "currentState",
      headerName: "REQUEST STATE",
      flex: 1,
      headerAlign: "left",
      renderCell: hyperlinkRenderCellforMinistry,
      cellClassName: 'foi-advanced-search-result-cell',
    },

    {
      field: "ministryAssignedToFormatted",
      headerName: "ASSIGNED TO",
      flex: 1,
      headerAlign: "left",
      renderCell: hyperlinkRenderCellforMinistry,
      cellClassName: 'foi-advanced-search-result-cell',
    },
    {
      field: "cfrduedate",
      headerName: "RECORDS DUE",
      flex: 1,
      headerAlign: "left",
      renderCell: hyperlinkRenderCellforMinistry,
      cellClassName: 'foi-advanced-search-result-cell',
      valueGetter: getRecordsDue,
    },
    {
      field: "DueDateValue",
      headerName: "LDD",
      flex: 1,
      headerAlign: "left",
      renderCell: hyperlinkRenderCellforMinistry,
      cellClassName: 'foi-advanced-search-result-cell',
      valueGetter: getLDD,
    },
  ];

  columns.push(...additionalQueueColumns("ministryAdvanced", hyperlinkRenderCellforMinistry));
  columns.push({
      field: "closereason",
      headerName: "CLOSE REASON",
      headerAlign: "left",
      renderCell: hyperlinkRenderCellforMinistry,
      cellClassName: 'foi-advanced-search-result-cell',
      flex: 1,
      hideByDefault: !searchResults?.data?.some(row => row.currentState === "Closed")
    });

  if (advancedSearchComponentLoading && queryData) {
    return (
      <Grid item xs={12} container alignItems="center">
        <Loading costumStyle={{ position: "relative", marginTop: "4em" }} />
      </Grid>
    );
  }

  if (!queryData) return null;
  const resultControls = <AdvancedResultsControls view={resultsView}
    query={queryData} count={searchLoading ? null : searchResults?.meta?.total} />;
  return (
      <>
          <QueueSearchResultsGrid key="ministryAdvanced" queueKey="ministryAdvanced" userDetail={userDetail}
            resultsView={resultsView} resultControls={resultControls} workspaceClassName={classes.root}
            className="foi-data-grid"
            getRowId={getRowId}
            rows={searchResults?.data || []}
            columns={columns}
            rowCount={searchResults?.meta?.total || 0}
            pageSize={rowsState.pageSize}
            page={rowsState.page}
            // rowsPerPageOptions={[10]}
            hideFooterSelectedRowCount={true}
            disableColumnMenu={true}
            pagination
            paginationMode="server"
            initialState={{
              pagination: rowsState
            }}
            onPageChange={(newPage) => setRowsState((prev) => ({ ...prev, page: newPage }))}
            onPageSizeChange={(newpageSize) =>
              setRowsState((prev) => ({ ...prev, page: 0, pageSize: Number(newpageSize) }))
            }
            components={{
              Footer: ()=> <CustomFooter rowCount={searchResults?.meta?.total || 0} defaultSortModel={defaultSortModel} footerFor={"advancedsearch"}></CustomFooter>
            }}
            sortingOrder={["desc", "asc"]}
            sortModel={[sortModel[0]]}
            sortingMode={"server"}
            onSortModelChange={(model) => setSortModel(model)}
            getRowClassName={(params) =>
              `super-app-theme--${params.row.currentState
                .toLowerCase()
                .replace(/ +/g, "")}`
            }
            loading={searchLoading}
          />
      </>
  );
};

export default DataGridAdvancedSearch;
