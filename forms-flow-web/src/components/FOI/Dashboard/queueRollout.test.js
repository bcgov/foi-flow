import { getTableInfo } from "./IAO/columns";
import { additionalQueueColumns } from "./additionalQueueColumns";
import { ministryQueueColumns, updateMinistrySortModel } from "./Ministry/queueColumns";
import { getIAOEventQueueTableInfo, getMinistryEventQueueTableInfo, eventQueueLayoutKey, hasEventDateFilter, renderEventContent } from "./EventQueueSearch/EventQueueColumns";
import { normalizeColumnLayout, getDefaultColumnVisibility, getLayoutColumnDefinitions } from "./columnPreferences";
import { buildQueueColumnLayoutPreferenceDocument, buildQueueSortPreferenceDocument, buildQueueWrapTextPreferenceDocument, getSavedRequestQueueColumnLayout } from "../../../apiManager/services/FOI/foiUserPreferenceServices";

// These checks exercise pure document builders; never load the real HTTP/auth layer.
jest.mock("../../../apiManager/httpRequestHandler", () => ({ httpGETRequest: jest.fn(), httpPUTRequest: jest.fn() }));
jest.mock("../../../apiManager/endpoints", () => ({}));

const fields = columns => columns.filter(c => !c.hideByDefault).map(c => c.field);

test("Ministry catalog retains its eight visible fields and required flags/ID", () => {
  expect(fields(ministryQueueColumns)).toEqual(["flags", "axisRequestId", "applicantcategory", "requestType", "currentState", "ministryAssignedToFormatted", "CFRDueDateValue", "DueDateValue"]);
  expect(getDefaultColumnVisibility(ministryQueueColumns)).toMatchObject({ receivedDate: false, DaysLeftValue: false });
  const normalized = normalizeColumnLayout(ministryQueueColumns, { visibility: { flags: false, axisRequestId: false, cfrduedate: true } });
  expect(normalized.visibility.flags).toBe(true);
  expect(normalized.visibility.axisRequestId).toBe(true);
  expect(normalized.visibility.cfrduedate).toBeUndefined();
});
test("Ministry UI sorting retains backend date mappings and default tie-break", () => {
  const original = [{ field: "CFRDueDateValue", sort: "desc" }];
  expect(updateMinistrySortModel(original)).toEqual([{ field: "cfrduedate", sort: "desc" }]);
  expect(original[0].field).toBe("CFRDueDateValue");
  expect(updateMinistrySortModel([{ field: "DueDateValue", sort: "asc" }])).toEqual([{ field: "duedate", sort: "asc" }]);
  expect(updateMinistrySortModel([{ field: "ministrySorting", sort: "asc" }])).toEqual([{ field: "ministrySorting", sort: "asc" }, { field: "cfrduedate", sort: "asc" }]);
  expect(updateMinistrySortModel([{ field: "ministryAssignedToFormatted", sort: "desc" }])).toEqual([{ field: "ministryAssignedToFormatted", sort: "desc" }]);
});
test("IAO and Ministry event catalogs do not mutate each other", () => {
  const iao = getIAOEventQueueTableInfo();
  const ministry = getMinistryEventQueueTableInfo();
  expect(iao.queueKey).toBe("iaoEvent");
  expect(ministry.queueKey).toBe("ministryEvent");
  expect(fields(iao.columns)).toEqual(["createdat", "axisRequestId", "creatorFormatted", "userFormatted", "assignedToFormatted", "notification"]);
  expect(fields(ministry.columns)).toEqual(["createdat", "axisRequestId", "creatorFormatted", "userFormatted", "ministryAssignedToFormatted", "notification"]);
  expect(iao.sort).toEqual([{ field: "createdat", sort: "desc" }]);
  expect(eventQueueLayoutKey(false, iao)).toBe("iaoEvent");
  expect(eventQueueLayoutKey(true, ministry)).toBe("ministryEvent");
  expect(eventQueueLayoutKey(true, iao)).toBeUndefined();
  expect(eventQueueLayoutKey(false, ministry)).toBeUndefined();
});
test("event queue still requires an applied complete date search", () => {
  const filter = { dateRangeType: "eventDate", fromDate: "2026-12-01", toDate: "2026-12-08" };
  expect(hasEventDateFilter(false, filter)).toBe(false);
  expect(hasEventDateFilter(true, null)).toBe(false);
  for (const field of Object.keys(filter)) expect(hasEventDateFilter(true, { ...filter, [field]: "" })).toBe(false);
  expect(hasEventDateFilter(true, filter)).toBe(true);
});
test("event content is not permanently sliced, including short notifications", () => {
  for (const text of ["Short", "A long event notification that is longer than twenty-five characters"]) {
    const rendered = renderEventContent({ row: { notification: text } });
    expect(rendered.props.children.props.children).toBe(text);
    expect(rendered.props.children.props.className).toContain("foi-queue-cell-wrap");
  }
});
test.each(["ministry", "iaoEvent", "ministryEvent"])("%s preferences do not affect other layouts", key => {
  const keys = ["intake", "processing", "flex", "oi", "ministry", "iaoEvent", "ministryEvent"];
  const original = { schemaVersion: 1, preferences: { requestQueue: { pageSize: 50,
    columnLayouts: Object.fromEntries(keys.filter(k => k !== key).map(k => [k, { widths: { axisRequestId: 170 } }])) } } };
  const overrides = { widths: { axisRequestId: 200 }, order: ["axisRequestId"] };
  const sort = [{ field: "axisRequestId", sort: "desc" }];
  const doc = buildQueueWrapTextPreferenceDocument(buildQueueSortPreferenceDocument(buildQueueColumnLayoutPreferenceDocument(original, key, overrides), key, sort), key, true);
  expect(getSavedRequestQueueColumnLayout(doc, key)).toEqual({ ...overrides, sortModel: sort, wrapText: true });
  for (const other of keys.filter(k => k !== key)) expect(getSavedRequestQueueColumnLayout(doc, other)).toEqual(getSavedRequestQueueColumnLayout(original, other));
  expect(doc.preferences.requestQueue.pageSize).toBe(50);
  expect(getSavedRequestQueueColumnLayout(buildQueueColumnLayoutPreferenceDocument(doc, key, null), key)).toEqual({ sortModel: sort, wrapText: true });
});
test.each([[ministryQueueColumns], [getIAOEventQueueTableInfo().columns], [getMinistryEventQueueTableInfo().columns]])("new catalogs fit the measured viewport", columns => {
  const layout = normalizeColumnLayout(columns);
  const definitions = getLayoutColumnDefinitions(columns, layout, null, 1241);
  expect(definitions.filter(c => layout.visibility[c.field]).reduce((sum, c) => sum + c.width, 0)).toBe(1241);
});

test.each(["Intake Team", "Central Team", "Flex Team"])("%s adds an optional LDD without changing saved layouts", group => {
  const { columns } = getTableInfo([group]);
  const ldd = columns.find(c => c.field === "DueDateValue");
  expect(ldd).toMatchObject({ hideByDefault: true, sortable: false, filterable: false });
  expect(ldd.valueGetter({ row: {} })).toBe("");
  expect(ldd.valueGetter({ row: { currentState: "On Hold" } })).toBe("N/A");
  expect(ldd.valueGetter({ row: { currentState: "Open", duedate: "2026-11-17" } })).toMatch(/NOV .*2026/);
  const saved = { order: ["axisRequestId"], visibility: { axisRequestId: true } };
  expect(normalizeColumnLayout(columns, saved).visibility.DueDateValue).toBe(false);
  expect(normalizeColumnLayout(columns, { visibility: { DueDateValue: true } }).visibility.DueDateValue).toBe(true);
  expect(getTableInfo(["OI Team"]).columns.find(c => c.field === "DueDateValue")).toBeUndefined();
});

test.each([getIAOEventQueueTableInfo(), getMinistryEventQueueTableInfo()])("event type uses the existing label only", catalog => {
  const type = catalog.columns.find(c => c.field === "notificationType");
  expect(type).toMatchObject({ hideByDefault: true, sortable: false });
  expect(type.valueGetter({ row: { notificationType: "Reminder" } })).toBe("Reminder");
  expect(type.valueGetter({ row: {} })).toBe("");
});

test("additional date columns handle absent values and respect closed requests", () => {
  const [received, days] = additionalQueueColumns("ministry");
  expect(received.valueGetter({ row: {} })).toBe("");
  expect(days.valueGetter({ row: { currentState: "Closed", duedate: "2026-01-01" } })).toBeNull();
  for (const key of ["iaoAdvancedOi", "iaoHistorical", "iaoKeyword", "unknown"]) {
    expect(additionalQueueColumns(key)).toEqual([]);
  }
});

test("Ministry page count preserves zero and the IAO name never falls back to a team", () => {
  const find = field => ministryQueueColumns.find(column => column.field === field);
  const count = find("requestpagecount");
  const analyst = find("assignedToFormatted");
  expect(count).toMatchObject({ headerName: "PAGE COUNT", hideByDefault: true });
  expect(analyst).toMatchObject({ headerName: "IAO ASSIGNED ANALYST", hideByDefault: true });
  expect(count.valueGetter({ row: {} })).toBeNull();
  for (const n of [0, 2, 10, 100]) expect(count.valueGetter({ row: { requestpagecount: n } })).toBe(n);
  const row = { assignedToFormatted: "Processing Team", ministryAssignedToFormatted: "Ministry Person" };
  expect(analyst.valueGetter({ row })).toBe("");
  expect(analyst.valueGetter({ row: { ...row, assignedToFirstName: " Alex " } })).toBe("Alex");
  expect(analyst.valueGetter({ row: { ...row, assignedToLastName: "Brown", assignedToFirstName: "Sam" } })).toBe("Brown, Sam");
  expect(find("ministryAssignedToFormatted").headerName).toBe("ASSIGNED TO");
});

test.each(["asc", "desc"])("Ministry server sort %s keeps IAO and Ministry names separate", sort => {
  const model = field => [{ field, sort }];
  expect(updateMinistrySortModel(model("assignedToFormatted"))).toEqual([
    { field: "assignedToLastName", sort }, { field: "assignedToFirstName", sort }
  ]);
  expect(updateMinistrySortModel(model("requestpagecount"))).toEqual(model("requestpagecount"));
  expect(updateMinistrySortModel(model("ministryAssignedToFormatted"))).toEqual(model("ministryAssignedToFormatted"));
});

test("old Ministry layouts stay intact and both new columns can be shown, moved and resized", () => {
  const old = { order: ["currentState", "axisRequestId"], widths: { currentState: 204 } };
  const first = normalizeColumnLayout(ministryQueueColumns, old);
  expect(first.order.slice(0, 2)).toEqual(old.order);
  expect(first.visibility).toMatchObject({ requestpagecount: false, assignedToFormatted: false });
  const saved = { order: ["assignedToFormatted", "requestpagecount", ...old.order],
    widths: { ...old.widths, requestpagecount: 155, assignedToFormatted: 249 },
    visibility: { requestpagecount: true, assignedToFormatted: true } };
  const key = "ministry:myRequests";
  const doc = buildQueueColumnLayoutPreferenceDocument({}, key, saved);
  const result = normalizeColumnLayout(ministryQueueColumns, getSavedRequestQueueColumnLayout(doc, key));
  expect(result.order.slice(0, 4)).toEqual(saved.order);
  expect(result.visibility).toMatchObject(saved.visibility);
  expect(result.widths).toEqual(saved.widths);
});
