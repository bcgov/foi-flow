import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import Grid from "@mui/material/Grid";
import {
    gridPageCountSelector,
    gridPageSelector,
    useGridApiContext,
    useGridSelector,
    gridPageSizeSelector,
  } from "@mui/x-data-grid";
import Pagination from "@mui/material/Pagination";
import NativeSelect from '@mui/material/NativeSelect';
import { setResumeDefaultSorting } from "../../../actions/FOI/foiRequestActions";
import { Typography } from "@mui/material";

const CustomPagination = ({apiRef, page, pageCount}) => {
    return (
        <Pagination
        count={pageCount}
        page={page + 1}
        onChange={(_event, value) => apiRef.current.setPage(value - 1)}
        className="footerContent"
        />
    );
};
  
const CustomPageSize = ({apiRef, pageSize, onRowsPerPageChange}) => {
    const change = event => {
      const size = Number(event.target.value);
      if (size === Number(pageSize)) return;
      if (onRowsPerPageChange) onRowsPerPageChange(size);
      else apiRef.current.setPageSize(size);
    };
    return (
      <Grid
        item
        xs={12}
        // lg={3}
        alignItems="center"
        className="footerContent"
      >
        Rows per page: 
        <NativeSelect
          value={pageSize}
          inputProps={{
            name: 'pagesize',
            'aria-label': 'Rows per page',
          }}
          sx={{
            paddingLeft: "5px",
            "& .MuiNativeSelect-select": {
              paddingRight: "28px !important", minWidth: "3.5ch", fontVariantNumeric: "tabular-nums"
            }
          }}
          onChange={change}
        >
          <option value={10}>10</option>
          <option value={20}>20</option>
          <option value={50}>50</option>
          <option value={100}>100</option>
        </NativeSelect>
      </Grid>
    );
};
  
export const CustomFooter = ({rowCount, defaultSortModel, footerFor, preserveSort = false,
    pageSize: controlledSize, onRowsPerPageChange}) => {
    const dispatch = useDispatch();
  
    const apiRef = useGridApiContext();
    const page = useGridSelector(apiRef, gridPageSelector);
    const pageCount = useGridSelector(apiRef, gridPageCountSelector);
    const gridSize = useGridSelector(apiRef, gridPageSizeSelector);
    const pageSize = controlledSize ?? gridSize;
  
    const resumeDefaultSorting = useSelector((state) => state.foiRequests.resumeDefaultSorting)
    const showAdvancedSearch = useSelector((state) => state.foiRequests.showAdvancedSearch)
  
    //apply default sorting model
    useEffect(() => {
      if(resumeDefaultSorting) {
        if((showAdvancedSearch && footerFor == 'advancedsearch') || (!showAdvancedSearch && footerFor != 'advancedsearch')) {
          // The POC queue restores its own saved sort. Other views keep the legacy reset.
          if (!preserveSort) apiRef.current.setSortModel(defaultSortModel);
          dispatch(setResumeDefaultSorting(false));
        }
      }
    }, [resumeDefaultSorting, showAdvancedSearch, footerFor, preserveSort, defaultSortModel, apiRef, dispatch]);
  
    return (
      <Grid
        container
        direction="row"
        // className="foi-grid-container"
        spacing={1}
      >
        <Grid
          item
          xs={3}
          // lg={3}
          alignItems="center"
        >
          <Typography className="footerContent">Total # of Request in Queue: {rowCount}</Typography>
        </Grid>
        <Grid
          item
          xs={6}
          // lg={3}
          alignItems="center"
        >
          <CustomPagination apiRef={apiRef} page={page} pageCount={pageCount}></CustomPagination>
        </Grid>
        <Grid
          item
          xs={3}
          // lg={3}
          // alignItems="center"
          textAlign="right"
        >
          <CustomPageSize apiRef={apiRef} pageSize={pageSize} onRowsPerPageChange={onRowsPerPageChange} />
        </Grid>
      </Grid>
    );
};