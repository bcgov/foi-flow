import React from "react";
import { render } from "@testing-library/react";
import { useSearchResultQuery } from "./useSearchResultQuery";
import { buildSearchResultCatalog, getSearchHelperColumns, searchResultVisibility } from "./searchResultColumns";
import { getDefaultColumnVisibility, getLayoutColumnDefinitions, normalizeColumnLayout } from "./columnPreferences";
import { buildQueueColumnLayoutPreferenceDocument, buildQueueWrapTextPreferenceDocument, getSavedRequestQueueColumnLayout } from "../../../apiManager/services/FOI/foiUserPreferenceServices";
jest.mock("../../../apiManager/httpRequestHandler", () => ({ httpGETRequest: jest.fn(), httpPUTRequest: jest.fn() }));
jest.mock("../../../apiManager/endpoints", () => ({}));
const keys = ["iaoAdvancedIntake", "iaoAdvancedProcessing", "iaoAdvancedFlex", "iaoAdvancedOi", "iaoHistorical", "ministryAdvanced", "iaoKeyword"];
const renderCell = jest.fn();
const columns = [{ field: "axisRequestId", width: 160, renderCell }, { field: "flags" },
  { field: "receivedDateUF", hide: true, width: 0 }, { field: "closereason", hideByDefault: true, flex: 1 }];
test("keeps hidden sort helpers out of the selectable catalog and permanently hidden", () => {
  const catalog = buildSearchResultCatalog(columns);
  expect(catalog.map(c => c.field)).toEqual(["axisRequestId", "flags", "closereason"]);
  expect(getSearchHelperColumns(columns)).toEqual([columns[2]]);
  expect(searchResultVisibility({ ...getDefaultColumnVisibility(catalog), receivedDateUF: true }, getSearchHelperColumns(columns)).receivedDateUF).toBe(false);
});
test("protects required identifiers and links without replacing custom rendering", () => {
  const catalog = buildSearchResultCatalog([...columns, { field: "axisrequestid" }, { field: "requestnumber" }, { field: "goToRecords", renderCell }]);
  expect(catalog.filter(c => c.hideable === false).map(c => c.field)).toEqual(["axisRequestId", "flags", "axisrequestid", "requestnumber", "goToRecords"]);
  expect(catalog[0].renderCell).toBe(renderCell);
  expect(catalog.find(c => c.field === "goToRecords")).toMatchObject({ renderCell, sortable: false });
  expect(columns[0].hideable).toBeUndefined();
});
test("close reason stays available without changing default visibility", () => {
  const catalog = buildSearchResultCatalog(columns);
  expect(getDefaultColumnVisibility(catalog).closereason).toBe(false);
  expect(normalizeColumnLayout(catalog, { visibility: { closereason: true } }).visibility.closereason).toBe(true);
  expect(getDefaultColumnVisibility(buildSearchResultCatalog(columns.map(c => c.field === "closereason" ? { ...c, hideByDefault: false } : c))).closereason).toBe(true);
});
test("visible search columns fit the usable viewport independently of hidden helpers", () => {
  const catalog = buildSearchResultCatalog(columns);
  const model = normalizeColumnLayout(catalog);
  expect(getLayoutColumnDefinitions(catalog, model, null, 1241).filter(c => model.visibility[c.field]).reduce((sum, c) => sum + c.width, 0)).toBe(1241);
});
test.each(keys)("%s layout and wrapping preserve all other scopes and page size", key => {
  const original = { schemaVersion: 1, preferences: { requestQueue: { pageSize: 50,
    columnLayouts: Object.fromEntries(["intake", "ministry", "oi", "iaoEvent", ...keys.filter(k => k !== key)].map(k => [k, { widths: { axisRequestId: 170 } }])) } } };
  const doc = buildQueueWrapTextPreferenceDocument(buildQueueColumnLayoutPreferenceDocument(original, key, { widths: { axisRequestId: 200 } }), key, true);
  expect(getSavedRequestQueueColumnLayout(doc, key)).toEqual({ widths: { axisRequestId: 200 }, wrapText: true });
  expect(doc.preferences.requestQueue.pageSize).toBe(50);
  for (const other of Object.keys(original.preferences.requestQueue.columnLayouts)) expect(getSavedRequestQueueColumnLayout(doc, other)).toEqual(getSavedRequestQueueColumnLayout(original, other));
});

const SearchQueryHarness = props => { useSearchResultQuery(props); return null; };
const queryProps = () => ({ rowsState: { page: 0, pageSize: 20 },
  sortModel: [{ field: "applicantName", sort: "asc" }], hasResults: true,
  updateSearch: jest.fn(), setLoading: jest.fn(), userId: "analyst" });

test("result updates and identical paging/sorting selections do not submit a search", () => {
  const props = queryProps();
  const ui = render(<SearchQueryHarness {...props} hasResults={false} />);
  ui.rerender(<SearchQueryHarness {...props} />);
  ui.rerender(<SearchQueryHarness {...props} rowsState={{ page: 0, pageSize: "20" }} sortModel={[...props.sortModel]} />);
  expect(props.updateSearch).not.toHaveBeenCalled();
  expect(props.setLoading).not.toHaveBeenCalled();
});

test("real paging and sort edits submit exactly once using the existing backend mapping", () => {
  const props = queryProps();
  const ui = render(<SearchQueryHarness {...props} />);
  const changed = { ...props, rowsState: { page: 2, pageSize: 20 } };
  ui.rerender(<SearchQueryHarness {...changed} />);
  expect(props.updateSearch).toHaveBeenCalledTimes(1);
  expect(props.updateSearch).toHaveBeenLastCalledWith({ page: 3, size: 20,
    sort: [{ field: "lastName", sort: "asc" }, { field: "firstName", sort: "asc" }], userId: "analyst" });
  ui.rerender(<SearchQueryHarness {...changed} sortModel={[{ field: "currentState", sort: "desc" }]} />);
  expect(props.updateSearch).toHaveBeenCalledTimes(2);
  expect(props.updateSearch).toHaveBeenLastCalledWith({ page: 3, size: 20,
    sort: [{ field: "currentState", sort: "desc" }, { field: "receivedDateUF", sort: "desc" }], userId: "analyst" });
  expect(props.setLoading).toHaveBeenCalledTimes(2);
});

test("current and historical result queries do not trigger each other", () => {
  const current = queryProps();
  const historical = { ...queryProps(), sortModel: [{ field: "receivedDate", sort: "desc" }] };
  const Both = ({ page }) => <><SearchQueryHarness {...current} rowsState={{ page, pageSize: 20 }} /><SearchQueryHarness {...historical} /></>;
  const ui = render(<Both page={0} />);
  ui.rerender(<Both page={1} />);
  expect(current.updateSearch).toHaveBeenCalledTimes(1);
  expect(historical.updateSearch).not.toHaveBeenCalled();
});
