import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { applyMiddleware, combineReducers, createStore } from "redux";
import { Provider } from "react-redux";
import thunk from "redux-thunk";
import { httpGETRequest } from "../../../apiManager/httpRequestHandler";
import foiRequests from "../../../modules/FOI/foiRequestsReducer";
import Queue from "./IAO/Queue";
import MinistryQueue from "./Ministry/Queue";

jest.mock("../../../apiManager/httpRequestHandler", () => ({ httpGETRequest: jest.fn(), httpPUTRequest: async (_, data) => ({ data }) }));
jest.mock("../../../apiManager/endpoints", () => ({
  FOI_GET_REQUESTS_PAGE_API: "/iao", FOI_GET_MINISTRY_REQUESTS_PAGE_API: "/ministry"
}));
jest.mock("../../../constants/tenantConstant", () => ({ _kc: {} }));
jest.mock("../../../apiManager/services/FOI/foiAttachmentServices", () => ({}));
jest.mock("../FOIRequest/utils", () => ({}));
jest.mock("./queueWorkbook", () => ({}));

// Keep the queue, page service, reducer and export control real. Expose the
// grid's controlled rows directly so this test needs no virtual viewport.
jest.mock("./QueueColumnSettings", () => ({ filterControl, workspaceSummary }) => <>
  <h2>{workspaceSummary}</h2>{filterControl}
</>);
jest.mock("@mui/x-data-grid", () => ({
  GridOverlay: "div",
  DataGrid: ({ rows, components, componentsProps }) => {
    const ErrorOverlay = components.NoRowsOverlay;
    return <>{rows.map(row => <span key={row.id}>{row.idNumber}</span>)}
      {!rows.length && ErrorOverlay && <ErrorOverlay {...componentsProps.noRowsOverlay} />}
    </>;
  }
}));

const analyst = { sub: "one", preferred_username: "one", groups: ["/Intake Team"] };
const tableInfo = {
  queueKey: "intake", columns: [{ field: "idNumber", headerName: "ID" }],
  sort: [{ field: "idNumber", sort: "asc" }]
};
const user = { isAuthenticated: true, isAuthorized: true, userDetail: analyst };
const response = id => ({ status: 200, data: {
  data: [{ id, idNumber: "SYN-" + id, axisRequestId: "SYN-" + id,
    currentState: "Open", requestType: "general", ministryrequestid: id }],
  meta: { page: 1, pages: 1, total: 1, queueExportLimit: 5000, queueColumnFilters: true, queueFlagFilters: true }
} });

const preferences = { isLoaded: true, preferences: {} };

test.each([["IAO", Queue], ["Ministry", MinistryQueue]])("%s retires My on Team failure and retries once", async (_, Component) => {
  const store = createStore(combineReducers({ user: () => user, userPreferences: () => preferences, foiRequests }), applyMiddleware(thunk));
  const exportButton = () => screen.getByRole("button", { name: /Export to Excel/i });
  httpGETRequest.mockReset().mockResolvedValueOnce(response(1))
    .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(response(2));
  render(<Provider store={store}><Component userDetail={analyst} tableInfo={tableInfo} /></Provider>);
  expect(await screen.findByText("SYN-1")).toBeVisible();
  expect(exportButton()).toBeEnabled();
  await act(async () => { fireEvent.click(screen.getByText("MY TEAM'S REQUESTS")); });
  expect(screen.getByRole("heading")).toHaveTextContent("My Team's Requests");
  expect(screen.queryByText("SYN-1")).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent(/load these requests/i);
  expect(exportButton()).toBeDisabled();
  fireEvent.click(exportButton());
  expect(httpGETRequest).toHaveBeenCalledTimes(2);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Retry queue/i })); });
  expect(httpGETRequest).toHaveBeenCalledTimes(3);
  expect(httpGETRequest.mock.calls[2][1]).toMatchObject({ additionalfilter: "All", page: 1 });
  expect(httpGETRequest.mock.calls[2][1]).toEqual(httpGETRequest.mock.calls[1][1]);
  expect(screen.getByText("SYN-2")).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(exportButton()).toBeEnabled();
});
