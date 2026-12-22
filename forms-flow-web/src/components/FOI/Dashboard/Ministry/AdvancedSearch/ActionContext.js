import React, { createContext, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchFOIProgramAreaList } from "../../../../../apiManager/services/FOI/foiMasterDataServices";
import { fetchAdvancedSearchData } from "../../../../../apiManager/services/FOI/foiAdvancedSearchServices";
import { errorToast } from "../../../../../helper/FOI/helper";
import { setAdvancedSearchParams } from "../../../../../actions/FOI/foiRequestActions";
export const ActionContext = createContext();
ActionContext.displayName = "AdvancedSearchContext";
export const ActionProvider = ({ children }) => {
  const dispatch = useDispatch();

  const [queryData, setQueryData] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [advancedSearchComponentLoading, setAdvancedSearchComponentLoading] =
    useState(true);
  const [searchResults, setSearchResults] = useState(null);
  const advancedSearchParams = useSelector((state) => state.foiRequests.foiAdvancedSearchParams);

  const handleUpdateSearchFilter = (filterData) => {
    dispatch(setAdvancedSearchParams(filterData))
    setQueryData(previous => ({ ...(previous || {}), ...filterData }));
  };

  const defaultSortModel = [
    { field: "currentState", sort: "desc" },
    // { field: "receivedDateUF", sort: "desc" },
  ];

  useEffect(() => {
    dispatch(fetchFOIProgramAreaList());
  }, [dispatch]);

  useEffect(() => {
    if (!queryData) return;
    let active = true;
    fetchAdvancedSearchData({
      ...queryData,
      callback: (data) => {
        if (!active) return;
        setSearchLoading(false);
        setAdvancedSearchComponentLoading(false);
        setSearchResults(data);
      },
      errorCallback: (error) => {
        if (!active) return;
        setSearchLoading(false);
        setAdvancedSearchComponentLoading(false);
        errorToast(error);
      },
      dispatch,
    });
    // Do not let a superseded request replace the current search results.
    return () => { active = false; };
  }, [queryData, dispatch]);

  return (
    <ActionContext.Provider
      value={{
        handleUpdateSearchFilter,
        searchLoading,
        setSearchLoading,
        searchResults,
        queryData,
        defaultSortModel,
        advancedSearchComponentLoading,
        setAdvancedSearchComponentLoading,
        advancedSearchParams,
      }}
    >
      {children}
    </ActionContext.Provider>
  );
};
