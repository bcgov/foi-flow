import { useEffect, useRef } from "react";
import { updateSortModel } from "./utils";

export const searchResultQueryKey = (rowsState, sortModel) => JSON.stringify([
  Number(rowsState.page), Number(rowsState.pageSize),
  (sortModel || []).map(item => [item?.field, item?.sort])
]);

// The search form owns initial execution. Only actual changes to the grid's
// paging/sort selection should submit another query, never a result response
// or a layout preference save. Keep current and historical effects independent.
export const useSearchResultQuery = ({ rowsState, sortModel, hasResults, updateSearch, setLoading, userId }) => {
  const key = searchResultQueryKey(rowsState, sortModel);
  const previous = useRef({ key, userId });
  useEffect(() => {
    const before = previous.current;
    previous.current = { key, userId };
    if (!hasResults || before.userId !== userId || before.key === key) return;
    setLoading(true);
    updateSearch({ page: Number(rowsState.page) + 1, size: rowsState.pageSize,
      sort: updateSortModel(sortModel), userId });
  }, [key, userId, hasResults, rowsState, sortModel, updateSearch, setLoading]);
};
