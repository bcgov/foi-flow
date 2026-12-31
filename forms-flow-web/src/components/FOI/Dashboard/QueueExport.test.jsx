import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { createStore } from "redux";
import { httpGETRequest } from "../../../apiManager/httpRequestHandler";
import { queueWorkbook } from "./queueWorkbook";
import { toast } from "react-toastify";
import QueueExport from "./QueueExport";

jest.mock("react-toastify", () => ({ toast: {
  loading: jest.fn(), success: jest.fn(),
  warning: jest.fn(), error: jest.fn(), dismiss: jest.fn()
} }));

jest.mock("../../../apiManager/endpoints", () => ({
  FOI_GET_REQUESTS_PAGE_API: "/iao", FOI_GET_MINISTRY_REQUESTS_PAGE_API: "/ministry"
}));
jest.mock("../../../apiManager/httpRequestHandler", () => ({ httpGETRequest: jest.fn() }));
jest.mock("../../../services/UserService", () => ({ getToken: () => "fixture" }));
jest.mock("./queueWorkbook", () => ({ queueWorkbook: jest.fn() }));

const store = createStore((state = { user: { isAuthenticated: true, isAuthorized: true } }) => state);
const props = {
  workspace: { layout: { gridColumns: ["id", "hidden", "flags"].map(field => ({ field })) },
    columnVisibilityModel: { hidden: false } },
  queueKey: "intake", user: { sub: "one", preferred_username: "one" }, limit: 5000, total: 2,
  sort: [{ field: "requestpagecount", sort: "desc" }], filters: ["idNumber"], keyword: "test",
  tab: "watchingRequests", selection: { queueRestricted: false, queueOipc: true, types: ["Personal"] }
};
const view = change => <Provider store={store}><QueueExport {...props} {...change} /></Provider>;
// Dashboard API returns a complete page with explicit navigation markers.
// Two projections may have the very same request and Ministry identifiers.
function response(queueKey = "intake") {
  const common = {
    id: 7, version: 2, idNumber: "FILE-7", axisRequestId: "0007", currentState: "Open",
    requestType: "personal", proactivedisclosurecategory: null, assignedTo: null, receivedDate: null,
    cfrduedate: null, ministryrequestid: 9
  };
  const standard = {
    ...common, requestpagecount: null, assignedToFormatted: null, ministryAssignedToFormatted: null,
    assignedToFirstName: null, assignedToLastName: null, duedate: null, receivedDateUF: "2024-04-15 00:00:00.000000",
    applicantcategory: null, isoipcreview: true, isphasedrelease: false
  };
  const oi = queueKey === "oi";
  const row = oi ? {
    ...common, foirequestid: 7, foiopeninforequestid: null, requestType: "PD", axisRequestId: null,
    publicationDate: "N/A", publicationStatus: null, closedDate: "N/A", recordspagecount: "0",
    applicantType: null, reportperiod: null
  } : queueKey === "ministry" ? { ...standard, isministryrestricted: false } : {
    ...standard, foirequestid: 7, firstName: "First", lastName: "Applicant", onBehalfFormatted: null,
    selectedMinistries: "[]", extensions: 0, isiaorestricted: false
  };
  const second = queueKey === "ministry" || oi ? { ...row } : { ...row, firstName: "Second" };
  const meta = { total: 2, page: 1, pages: 1, queueExportLimit: 5000, queueColumnFilters: !oi,
    queueFlagFilters: !oi, has_prev: false, has_next: false, next_num: null, prev_num: null };
  return { status: 200, data: { data: [row, second], meta } };
}
const result = response();
const click = () => fireEvent.click(screen.getByRole("button"));
let save;
beforeEach(() => {
  jest.clearAllMocks();
  toast.loading.mockReturnValue("pending");
  toast.success.mockReturnValue("done");
  toast.warning.mockReturnValue("warning");
  toast.error.mockReturnValue("error");
  save = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  URL.createObjectURL = jest.fn(() => "blob:fixture");
  URL.revokeObjectURL = jest.fn();
  queueWorkbook.mockResolvedValue(new Blob());
});
afterEach(() => save.mockRestore());

test.each([["intake", "/iao"], ["processing", "/iao"], ["flex", "/iao"], ["oi", "/iao"], ["ministry", "/ministry"]])("%s exports visible ordered columns once", async (queueKey, url) => {
  const result = response(queueKey);
  httpGETRequest.mockResolvedValue(result);
  render(view({ queueKey }));
  await act(async () => { click(); click(); });
  expect(httpGETRequest).toHaveBeenCalledTimes(1);
  expect(httpGETRequest).toHaveBeenCalledWith(url, expect.objectContaining({
    queueExport: 1, additionalfilter: "watchingRequests", keyword: "test", filters: ["idNumber"],
    sortingitems: ["requestpagecount"], sortingorders: ["desc"],
    queueRestricted: "false", queueOipc: "true", queueTypes: ["Personal"]
  }), "fixture");
  expect(queueWorkbook).toHaveBeenCalledWith([{ field: "id" }, { field: "flags" }], result.data.data, expect.any(Function));
  expect(save).toHaveBeenCalledTimes(1);
});

test("OI exports raw proactive disclosure and Ministry rows with valid publication dates", async () => {
  const result = response("oi");
  Object.assign(result.data.data[0], { ministryrequestid: null, axisRequestId: "FILE-7", publicationDate: "Feb 29 2024" });
  Object.assign(result.data.data[1], {
    requestType: "G", foiopeninforequestid: 10, axisRequestId: "0007", publicationDate: "Jan 01 2025"
  });
  httpGETRequest.mockResolvedValueOnce(result);
  render(view({ queueKey: "oi", selection: {} }));
  await act(async () => { click(); });
  expect(queueWorkbook).toHaveBeenCalledWith(expect.any(Array), result.data.data, expect.any(Function));
  expect(save).toHaveBeenCalledTimes(1);
});

test("Unassigned OI exports each Ministry projection awaiting its first OI record", async () => {
  const result = response("oi");
  result.data.data.forEach(row => Object.assign(row, {
    version: null, foiopeninforequestid: null, requestType: "G", axisRequestId: "FILE-7",
    publicationStatus: "First Review", assignedTo: "Unassigned"
  }));
  httpGETRequest.mockResolvedValue(result);
  render(view({ queueKey: "oi", tab: "unassignedRequests", selection: {} }));
  await act(async () => { click(); });
  expect(queueWorkbook).toHaveBeenCalledWith(expect.any(Array), result.data.data, expect.any(Function));
  expect(save).toHaveBeenCalledTimes(1);
});

test("empty or oversized queue and unsupported server do not fetch", () => {
  const ui = render(view({ total: 0 }));
  expect(screen.getByRole("button")).toBeDisabled();
  ui.rerender(view({ total: 5001 }));
  click();
  expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("Narrow"));
  ui.rerender(view({ limit: undefined }));
  expect(screen.queryByRole("button")).toBeNull();
  expect(httpGETRequest).not.toHaveBeenCalled();
});

test("changed account cannot download an old response", async () => {
  let finish;
  httpGETRequest.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const ui = render(view());
  click();
  ui.rerender(view({ user: { sub: "two", preferred_username: "two" } }));
  expect(toast.dismiss).toHaveBeenCalledWith("pending");
  await act(async () => { finish(result); });
  expect(toast.success).not.toHaveBeenCalled();
  expect(toast.error).not.toHaveBeenCalled();
  expect(queueWorkbook).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

test("incomplete response and busy export do not produce a partial file, retry succeeds", async () => {
  httpGETRequest.mockResolvedValueOnce({ data: { ...result.data, data: [{}] } })
    .mockRejectedValueOnce({ response: { status: 429 } }).mockResolvedValueOnce(result);
  render(view());
  await act(async () => { click(); });
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("failed"));
  await act(async () => { click(); });
  expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("running"));
  expect(save).not.toHaveBeenCalled();
  await act(async () => { click(); });
  expect(save).toHaveBeenCalledTimes(1);
});

test("a raw request without Ministry fields or extensions reports one row", async () => {
  const single = response();
  const row = single.data.data[0];
  row.idNumber = "U-007";
  delete row.ministryrequestid;
  delete row.extensions;
  single.data.data = [row];
  single.data.meta.total = 1;
  httpGETRequest.mockResolvedValueOnce(single);
  render(view({ total: 1 }));
  await act(async () => { click(); });
  expect(save).toHaveBeenCalledTimes(1);
  expect(toast.success).toHaveBeenCalledWith("1 row exported.");
});

test.each([
  ["partial HTTP response", r => { r.status = 206; }],
  ["missing success status", r => { delete r.status; }],
  ["invalid collection", r => { r.data.data = {}; }],
  ["missing page", r => { delete r.data.meta.page; }],
  ["second page", r => { r.data.meta.page = 2; }],
  ["more pages", r => { r.data.meta.pages = 2; }],
  ["missing completion", r => { delete r.data.meta.has_next; }],
  ["non-boolean completion", r => { r.data.meta.has_next = 0; }],
  ["has previous", r => { r.data.meta.has_prev = true; }],
  ["next page number", r => { r.data.meta.next_num = 2; }],
  ["missing previous page marker", r => { delete r.data.meta.prev_num; }],
  ["truncated matching total", r => { r.data.data.pop(); r.data.meta.total = 1; }],
  ["incorrect total", r => { r.data.meta.total = 3; }],
  ["wrong limit", r => { r.data.meta.queueExportLimit = 5001; }],
  ["wrong queue metadata", r => { r.data.meta.queueFlagFilters = false; }],
  ["wrong queue shape", r => { r.data.data = response("ministry").data.data; }],
  ["null row", r => { r.data.data[1] = null; }],
  ["missing displayed ID", r => { delete r.data.data[0].axisRequestId; }],
  ["blank displayed ID", r => { r.data.data[1].axisRequestId = " "; }],
  ["invalid request ID", r => { r.data.data[1].id = 0; }],
  ["mismatched parent", r => { r.data.data[1].foirequestid = 3; }],
  ["missing Ministry ID", r => { delete r.data.data[1].ministryrequestid; }, "ministry"],
  ["missing OI version", r => { delete r.data.data[0].version; }, "oi"],
  ["null version with existing OI record", r => {
    Object.assign(r.data.data[0], { version: null, foiopeninforequestid: 10 });
  }, "oi"],
  ["null version without Ministry projection", r => {
    Object.assign(r.data.data[0], { version: null, ministryrequestid: null, axisRequestId: "FILE-7" });
  }, "oi"],
  ...["G", "P"].map(requestType => ["missing Ministry ID on OI " + requestType, r => {
    Object.assign(r.data.data[0], { requestType, ministryrequestid: null, axisRequestId: "FILE-7" });
  }, "oi"]),
  ["raw PD with an OI record", r => {
    Object.assign(r.data.data[0], { ministryrequestid: null, axisRequestId: "FILE-7", foiopeninforequestid: 3 });
  }, "oi"],
  ["raw PD with different displayed ID", r => {
    Object.assign(r.data.data[0], { ministryrequestid: null, axisRequestId: "OTHER" });
  }, "oi"],
  ...["1", "Feb 30 2026", "Feb 29 2026", "Apr 31 2026", "Jan 1 2026", "Jan 00 2026", "Foo 10 2026", "2026-01-01"]
    .map(value => ["invalid OI publication date " + value, r => { r.data.data[0].publicationDate = value; }, "oi"]),
  ["invalid OI ID", r => { r.data.data[0].foiopeninforequestid = -1; }, "oi"],
  ["missing OI fallback ID", r => { delete r.data.data[0].idNumber; }, "oi"],
  ["invalid OI pages", r => { r.data.data[0].recordspagecount = "1x"; }, "oi"],
  ["invalid analyst", r => { r.data.data[1].assignedToLastName = {}; }, "ministry"],
  ["missing applicant name field", r => { delete r.data.data[1].firstName; }],
  ["non-string field", r => { r.data.data[0].currentState = []; }],
  ["malformed selected ministries", r => { r.data.data[0].selectedMinistries = "not JSON"; }],
  ["invalid date", r => { r.data.data[0].duedate = "tomorrow"; }],
  ["invalid count", r => { r.data.data[0].requestpagecount = -1; }],
  ["wrong type", r => { r.data.data[0].requestType = "general"; }],
  ["wrong flag", r => { r.data.data[0].isoipcreview = false; }],
  ["invalid flag", r => { r.data.data[0].isphasedrelease = "false"; }]
])("blocks %s before making a workbook and allows retry", async (name, change, queueKey = "intake") => {
  const invalid = response(queueKey);
  change(invalid);
  httpGETRequest.mockResolvedValueOnce(invalid).mockResolvedValueOnce(response(queueKey));
  render(view({ queueKey }));
  await act(async () => { click(); });
  expect(queueWorkbook).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Refresh the queue and try again"));
  await act(async () => { click(); });
  expect(save).toHaveBeenCalledTimes(1);
  expect(toast.success).toHaveBeenCalledWith("2 rows exported.");
});

test("keeps the label stable and dismisses only this export's toasts", async () => {
  let finish;
  httpGETRequest.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const ui = render(view());
  const button = screen.getByRole("button", { name: "Export" });
  click();
  expect(button).toBeDisabled();
  expect(button).toHaveTextContent("Export");
  expect(toast.loading).toHaveBeenCalledTimes(1);
  await act(async () => { finish(result); });
  expect(button).toBeEnabled();
  expect(toast.dismiss.mock.calls).toEqual([["pending"]]);
  expect(toast.success).toHaveBeenCalledWith("2 rows exported.");
  expect(screen.queryByRole("status")).toBeNull();
  ui.unmount();
  expect(toast.dismiss.mock.calls).toEqual([["pending"], ["done"]]);
});

test("server limit dismisses loading and allows retry", async () => {
  httpGETRequest.mockRejectedValueOnce({ response: { status: 413 } });
  render(view());
  await act(async () => { click(); });
  expect(toast.dismiss).toHaveBeenCalledWith("pending");
  expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("Narrow"));
  expect(screen.getByRole("button")).toBeEnabled();
});
