import React from "react";
import Grid from "@mui/material/Grid";
import { ActionProvider } from "./ActionContext";
import SearchComponent from "./SearchComponent";
import DataGridAdvancedSearch from "./DataGridAdvancedSearch";

const AdvancedSearch = React.memo(({ userDetail }) => {
  return (
    <ActionProvider>
      <Grid item container xs={12} className="foi-queue-search-controls">
        <SearchComponent userDetail={userDetail} />
      </Grid>
      <DataGridAdvancedSearch userDetail={userDetail} />
    </ActionProvider>
  );
});

export default AdvancedSearch;
