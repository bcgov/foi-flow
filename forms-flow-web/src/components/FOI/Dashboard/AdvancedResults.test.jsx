import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { AdvancedSearchLayout, criteriaSummary } from "./AdvancedResults";
import IAOResults from "./IAO/AdvancedSearch/DataGridAdvancedSearch";
import MinistryResults from "./Ministry/AdvancedSearch/DataGridAdvancedSearch";
import { ActionContext as IAOContext } from "./IAO/AdvancedSearch/ActionContext";
import { ActionContext as MinistryContext } from "./Ministry/AdvancedSearch/ActionContext";

jest.mock("./IAO/AdvancedSearch/ActionContext", () => ({ ActionContext: require("react").createContext(null) }));
jest.mock("./Ministry/AdvancedSearch/ActionContext", () => ({ ActionContext: require("react").createContext(null) }));
jest.mock("../../../apiManager/httpRequestHandler", () => ({}));
jest.mock("../../../apiManager/endpoints", () => ({}));
jest.mock("../../../actions/FOI/foiRequestActions", () => ({ setAdvancedSearchFilter: value => ({ filter: value }) }));
jest.mock("connected-react-router", () => ({ push: jest.fn() }));
jest.mock("./CustomStyle", () => () => ({}));
jest.mock("../../../containers/Loading", () => () => null);
jest.mock("react-redux", () => ({
  shallowEqual: jest.requireActual("react-redux").shallowEqual,
  useDispatch: () => mockDispatch, useSelector: select => select(mockState)
}));
jest.mock("@mui/x-data-grid", () => ({
  DataGrid: props => { mockGrid = props; return null; }
}));

let mockState, mockGrid;
const mockDispatch = jest.fn();
const SearchForm = () => <input aria-label="Draft" />;
const originalCSS = window.CSS;
beforeEach(() => {
  window.CSS = { ...originalCSS, supports: () => true };
  mockDispatch.mockClear();
});
afterEach(() => { window.CSS = originalCSS; });

const setup = (group, ministry = false) => {
  const user = { preferred_username: "test", groups: [group] };
  mockState = { user: { userDetail: user }, foiRequests: { foiadvancedsearchfilter: "foimod" },
    userPreferences: { isLoaded: true, preferences: {} } };
  const query = { search: "idnumber", keywords: ["do-not-display"], requestState: ["open"] };
  const data = {
    queryData: query, queryHistoricalData: query,
    advancedSearchParams: { page: 3, size: 20 }, historicSearchParams: { page: 2, size: 50 },
    searchResults: { meta: { total: 65 }, data: [] },
    searchHistoricalSearchResults: { count: 123, data: [] },
    handleUpdateSearchFilter: jest.fn(), handleUpdateHistoricSearchFilter: jest.fn(),
    setSearchLoading: jest.fn(), setHistoricalSearchLoading: jest.fn()
  };
  const Provider = ministry ? MinistryContext.Provider : IAOContext.Provider;
  const app = () => <Provider value={data}>
    <AdvancedSearchLayout userDetail={user} SearchForm={SearchForm} Results={ministry ? MinistryResults : IAOResults} />
  </Provider>;
  const { rerender } = render(app());
  return { data, switchSource: source => {
    mockState.foiRequests.foiadvancedsearchfilter = source;
    rerender(app());
  } };
};

test("a collapsed draft survives expansion and switching result sources without running another search", () => {
  const { data, switchSource } = setup("Intake Team");
  const draft = screen.getByLabelText("Draft");
  fireEvent.change(draft, { target: { value: "unsent" } });
  expect(screen.getByRole("button", { name: /FOI MOD.*65/ })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByText("Hide criteria"));
  expect(draft).not.toBeVisible();
  expect(screen.getByText("Request ID · Open")).toBeVisible();
  fireEvent.click(screen.getByText("Expand results"));
  expect(screen.queryByText("Show criteria")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Historical AXIS.*123/ }));
  expect(mockDispatch).toHaveBeenCalledWith({ filter: "historicalsearchresults" });
  switchSource("historicalsearchresults");
  expect(screen.getByRole("button", { name: /Historical AXIS/ })).toHaveFocus();
  expect(mockGrid.pageSize).toBe(50);
  expect(mockGrid.columns.map(c => c.field)).not.toContain("DueDateValue");
  fireEvent.click(screen.getByText("Restore view"));
  expect(draft).not.toBeVisible();
  fireEvent.click(screen.getByText("Show criteria"));
  expect(draft).toBeVisible();
  expect(draft).toHaveValue("unsent");
  expect(data.handleUpdateSearchFilter).not.toHaveBeenCalled();
  expect(data.handleUpdateHistoricSearchFilter).not.toHaveBeenCalled();
  act(() => mockGrid.onPageSizeChange(10));
  expect(data.handleUpdateHistoricSearchFilter).toHaveBeenCalledWith(expect.objectContaining({ page: 1, size: 10 }));
  expect(data.handleUpdateSearchFilter).not.toHaveBeenCalled();
});

test.each([
  ["Intake Team", false, ["DueDateValue", "cfrduedate", "DaysLeftValue"]],
  ["Central Team", false, ["DueDateValue", "cfrduedate", "receivedDate"]],
  ["Flex Team", false, ["DueDateValue", "receivedDate"]],
  ["Ministry", true, ["receivedDate", "DaysLeftValue"]],
  ["OI Team", false, []]
])("%s keeps its own results and only offers applicable additional fields", (team, ministry, expected) => {
  const { data } = setup(team, ministry);
  const fields = mockGrid.columns.map(column => column.field);
  expect(new Set(fields).size).toBe(fields.length);
  if (!expected.length) expect(fields).not.toContain("DueDateValue");
  for (const field of expected) {
    expect(mockGrid.columnVisibilityModel[field]).toBe(false);
    expect(mockGrid.columns.find(c => c.field === field)).toMatchObject({ sortable: false, renderCell: expect.any(Function) });
  }
  if (ministry) {
    expect(screen.getByText("Search results (65)")).toBeVisible();
    expect(screen.queryByText("Historical AXIS")).toBeNull();
  }
  fireEvent.click(screen.getByText("Expand results"));
  fireEvent.click(screen.getByText("Restore view"));
  expect(screen.getByLabelText("Draft")).toBeVisible();
  expect(data.handleUpdateSearchFilter).not.toHaveBeenCalled();
  act(() => mockGrid.onPageSizeChange(10));
  expect(data.handleUpdateSearchFilter).toHaveBeenCalledWith(expect.objectContaining({ page: 1, size: 10 }));
  expect(data.handleUpdateHistoricSearchFilter).not.toHaveBeenCalled();
});

test("criteria summaries omit free text and correctly handle empty filters", () => {
  expect(criteriaSummary(null)).toBe("");
  expect(criteriaSummary({ keywords: [" "] })).toBe("All requests");
  expect(criteriaSummary({ search: "applicantname", keywords: ["private"], requestType: ["personal"],
    publicBodies: [1, 2], fromDate: "2026-01-01" })).toBe("Applicant name · Personal · Date range · 2 public bodies");
});
