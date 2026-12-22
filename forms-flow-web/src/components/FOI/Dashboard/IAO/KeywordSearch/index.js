import React from "react";
import Grid from "@mui/material/Grid";
import { ActionProvider } from "./ActionContext";
import SearchComponent from "./SearchComponent";
import DataGridKeywordSearch from "./DataGridKeywordSearch";

const KeywordSearch = React.memo(({ userDetail }) => {
  return (
    <ActionProvider>
      <Grid item container xs={12} className="foi-queue-search-controls">
        <SearchComponent userDetail={userDetail} />
      </Grid>
      <DataGridKeywordSearch userDetail={userDetail} />
    </ActionProvider>
  );
});

export default KeywordSearch;
