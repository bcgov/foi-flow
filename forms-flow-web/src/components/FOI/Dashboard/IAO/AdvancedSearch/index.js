import React from "react";
import { AdvancedSearchLayout } from "../../AdvancedResults";
import { ActionProvider } from "./ActionContext";
import SearchComponent from "./SearchComponent";
import DataGridAdvancedSearch from "./DataGridAdvancedSearch";

const AdvancedSearch = React.memo(({ userDetail }) => {
  return (
    <ActionProvider>
      <AdvancedSearchLayout userDetail={userDetail} SearchForm={SearchComponent} Results={DataGridAdvancedSearch} />
    </ActionProvider>
  );
});

export default AdvancedSearch;
