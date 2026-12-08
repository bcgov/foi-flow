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
