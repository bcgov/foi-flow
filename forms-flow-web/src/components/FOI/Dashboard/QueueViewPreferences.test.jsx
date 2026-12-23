import React, { useEffect } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, applyMiddleware } from "redux";
import { Provider, useDispatch, useSelector } from "react-redux";
import { httpPUTRequest } from "../../../apiManager/httpRequestHandler";
import {
  getQueueFilterLayoutKey, getSavedFilteredQueuePageSize, buildQueueViewPreferenceDocument,
  buildFilteredQueuePageSizePreferenceDocument, saveQueueViewPreference, saveFilteredQueuePageSize
} from "../../../apiManager/services/FOI/foiUserPreferenceServices";
import { useQueueColumnPreferences } from "./useQueueColumnPreferences";
import { useRequestQueuePaging } from "./useRequestQueueControls";
import { useQueueColumnFilters } from "./QueueColumnFilters";
import { ServerQueueGrid } from "./QueueGridSurface";
import { decorateQueueCell } from "./queueCellPresentation";

jest.mock("../../../apiManager/httpRequestHandler", () => ({
  httpPUTRequest: jest.fn(), httpGETRequest: async () => ({ data: { schemaVersion: 1, preferences: {} } })
}));
jest.mock("../../../apiManager/endpoints", () => ({ FOI_USER_PREFERENCES: "/preferences" }));
jest.mock("../../../actions/FOI/userPreferenceActions", () => ({
  setUserPreferences: document => ({ type: "saved", document })
}));
jest.mock("../../../actions/FOI/foiRequestActions", () => ({
  setQueueParams: params => ({ type: "params", params }),
  setQueueFilter: view => ({ type: "view", view })
}));
jest.mock("connected-react-router", () => ({ push: jest.fn() }));
// Deliberately lag behind the parent for the entire test. The footer must
// render the server page size even when the grid selector still returns 100.
jest.mock("@mui/x-data-grid", () => ({
  DataGrid: "Grid", useGridApiContext: () => ({ current: {} }),
  useGridSelector: (_api, selector) => selector,
  gridPageSelector: 0, gridPageSizeSelector: 100, gridPageCountSelector: 1
}));

const sizes = { myRequests: 10, All: 20, watchingRequests: 50, unassignedRequests: 100 };
const columns = [{ field: "DaysLeftValue" }];
const key = view => getQueueFilterLayoutKey("intake", view);
const user = { sub: "analyst" };
const fixture = Array.from({ length: 137 }, (_, i) => i + 1);
const seed = { schemaVersion: 1, preferences: { other: "keep", requestQueue: { pageSize: 100 } } };
const storeFor = (document = seed) => {
  const thunk = ({ dispatch, getState }) => next => action =>
    typeof action === "function" ? action(dispatch, getState) : next(action);
  const initial = {
    user: { userDetail: user }, userPreferences: { ...document, isLoaded: true },
    foiRequests: {}, view: "myRequests", params: { rowsState: { pageSize: 100, page: 0 } }
  };
  return createStore((state = initial, action) => {
    switch (action.type) {
      case "params": return { ...state, params: action.params };
      case "view": return { ...state, view: action.view };
      case "saved": return { ...state, userPreferences: { ...action.document, isLoaded: true } };
      default: return state;
    }
  }, applyMiddleware(thunk));
};

function Harness({ query }) {
  const dispatch = useDispatch();
  const view = useSelector(state => state.view);
  const params = useSelector(state => state.params);
  const preferenceState = useSelector(state => state.userPreferences);
  const prefs = useQueueColumnPreferences({ columns, queueKey: key(view), userDetail: user,
    preferenceState, dispatch, legacyPageSize: params.rowsState.pageSize });
  const workspace = { columnPreferences: prefs, supported: true, persistPageSize: prefs.persistPageSize,
    sortPreferences: {}, sortModel: [], layout: { gridColumns: columns } };
  const controls = useRequestQueuePaging({ workspace, dispatch, requestFilter: view,
    queueParams: params, rowsState: params.rowsState });
  const { page, pageSize, pageSizeReady, handlePageChange } = controls;
  const { columnFilters, filterControl } = useQueueColumnFilters({ enabled: true, flagsEnabled: true, preferences: prefs,
    account: user.sub, queueKey: "intake", requestFilter: view, onPageChange: handlePageChange });
  useEffect(() => {
    if (pageSizeReady) query(view, page + 1, pageSize, columnFilters);
  }, [query, view, page, pageSize, pageSizeReady, columnFilters]);
  const rows = fixture.slice(page * pageSize, (page + 1) * pageSize);
  const grid = ServerQueueGrid({ ...controls, workspace, rowCount: fixture.length, rows }).props.gridProps;
  const Footer = grid.components.Footer;
  return <>
    {Object.keys(sizes).map(name => <button key={name} onClick={() => controls.requestFilterChange(name)}>{name}</button>)}
    <button onClick={() => handlePageChange(1)}>Next slice</button>
    <button onClick={() => prefs.numericAlignment.change("right")}>Right align</button>
    <span data-testid="side">{prefs.numericAlignment.value}</span>
    {filterControl}
    <span data-testid="slice">{[grid.pageSize, grid.rows.length, grid.rows[0]].join("/")}</span>
    <Footer {...grid.componentsProps.footer} />
  </>;
}

const mount = (store, query) => render(<Provider store={store}><Harness query={query} /></Provider>);
const click = text => fireEvent.click(screen.getByText(text));
const sizeField = () => screen.getByLabelText("Rows per page");
const flush = async () => { await act(async () => { await Promise.resolve(); }); };
const choosePersonal = () => {
  const button = screen.getByText("Filters").closest("button");
  button.getBoundingClientRect = () => ({ top: 10, left: 10, width: 80, height: 32, bottom: 42, right: 90 });
  fireEvent.click(button);
  fireEvent.click(screen.getByLabelText("Personal"));
  click("Apply filters");
};

beforeEach(() => {
  httpPUTRequest.mockReset().mockImplementation(async (_url, document) => ({ data: document }));
});

test("137 rows, four different sizes, view switches, final slice and no saves on navigation", async () => {
  const query = jest.fn();
  const store = storeFor();
  mount(store, query);
  for (const [view, size] of Object.entries(sizes)) {
    click(view);
    fireEvent.change(sizeField(), { target: { value: String(size) } });
    expect(sizeField().value).toBe(String(size));
    await flush();
    expect(getSavedFilteredQueuePageSize(store.getState().userPreferences, key(view))).toBe(size);
    click("Next slice");
    expect(screen.getByTestId("slice").textContent).toBe([size, Math.min(size, 137 - size), size + 1].join("/"));
    expect(query).toHaveBeenLastCalledWith(view, 2, size, expect.anything());
  }
  const writes = httpPUTRequest.mock.calls.length;
  for (const view of ["watchingRequests", "myRequests", "unassignedRequests", "All", "myRequests"]) {
    query.mockClear();
    click(view);
    const size = sizes[view];
    expect(sizeField().value).toBe(String(size));
    expect(screen.getByTestId("slice").textContent).toBe([size, size, 1].join("/"));
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(view, 1, size, expect.anything());
  }
  expect(httpPUTRequest).toHaveBeenCalledTimes(writes);
});

test("a pending save cannot change the size of a different view", async () => {
  let release;
  httpPUTRequest.mockImplementationOnce((_url, document) =>
    new Promise(resolve => { release = () => resolve({ data: document }); }));
  const query = jest.fn();
  mount(storeFor(), query);
  fireEvent.change(sizeField(), { target: { value: "10" } });
  await flush();
  click("All");
  fireEvent.change(sizeField(), { target: { value: "50" } });
  click("myRequests");
  expect(sizeField().value).toBe("10");
  click("All");
  expect(sizeField().value).toBe("50");
  query.mockClear();
  await act(async () => { release(); });
  expect(sizeField().value).toBe("50");
  expect(query).not.toHaveBeenCalled();
});

test("applied filters and alignment survive a reload by view, clearing only the active view", async () => {
  const store = storeFor();
  const query = jest.fn();
  const first = mount(store, query);
  click("Next slice");
  choosePersonal();
  await flush();
  expect(query).toHaveBeenLastCalledWith("myRequests", 1, 100, { states: [], types: ["Personal"] });
  query.mockClear();
  click("Right align");
  await flush();
  expect(query).not.toHaveBeenCalled();
  click("All");
  expect(screen.queryByText("Clear filters")).toBeNull();
  expect(screen.getByTestId("side")).toHaveTextContent("left");
  click("myRequests");
  expect(screen.getByText("Filters (1)")).toBeInTheDocument();
  first.unmount();
  const fresh = storeFor(JSON.parse(JSON.stringify(store.getState().userPreferences)));
  mount(fresh, query);
  expect(screen.getByText("Filters (1)")).toBeInTheDocument();
  expect(screen.getByTestId("side")).toHaveTextContent("right");
  click("Clear filters");
  await flush();
  const layout = fresh.getState().userPreferences.preferences.requestQueue.columnLayouts[key("myRequests")];
  expect(layout.columnFilters).toBeUndefined();
  expect(layout.numericAlignment).toBe("right");
});

test("failed filter save stays visible and a retry writes the same criteria", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  try {
    httpPUTRequest.mockRejectedValueOnce(new Error("offline"));
    const store = storeFor();
    mount(store, jest.fn());
    choosePersonal();
    await flush();
    expect(screen.getByText("Filters (1)")).toBeInTheDocument();
    click("Retry filters");
    await flush();
    expect(screen.queryByText("Retry filters")).toBeNull();
    expect(store.getState().userPreferences.preferences.requestQueue.columnLayouts[key("myRequests")].columnFilters.types)
      .toEqual(["Personal"]);
  } finally { warn.mockRestore(); }
});

test("the serialized writer preserves unrelated settings and snapshots the filter at click time", async () => {
  const store = storeFor();
  const mine = key("myRequests"), team = key("All");
  const value = { states: ["Consult"], types: ["Personal"] };
  const pending = store.dispatch(saveQueueViewPreference(mine, "columnFilters", value));
  value.states.push("Open");
  await Promise.all([pending, store.dispatch(saveFilteredQueuePageSize(mine, 20)),
    store.dispatch(saveQueueViewPreference(team, "numericAlignment", "right"))]);
  const prefs = store.getState().userPreferences.preferences;
  expect(prefs.other).toBe("keep");
  expect(prefs.requestQueue.columnLayouts[mine]).toMatchObject({ pageSize: 20, columnFilters: { states: ["Consult"] } });
  expect(prefs.requestQueue.columnLayouts[team]).toMatchObject({ numericAlignment: "right" });
  expect(prefs.requestQueue.columnLayouts[team].columnFilters).toBeUndefined();
});

test("only valid filter scopes and supported alignment values can be written", () => {
  const criteria = { states: [], types: ["Personal"] };
  const doc = buildFilteredQueuePageSizePreferenceDocument(seed, "ministry:All", 20);
  const next = buildQueueViewPreferenceDocument(doc, "ministry:All", "columnFilters", criteria);
  expect(next.preferences.requestQueue.columnLayouts["ministry:All"].pageSize).toBe(20);
  for (const invalid of ["oi:myRequests", "iaoEvent:All", "ministry:unassignedRequests", "bad"]) {
    expect(() => buildQueueViewPreferenceDocument(doc, invalid, "columnFilters", criteria)).toThrow();
  }
  expect(() => buildQueueViewPreferenceDocument(doc, key("myRequests"), "numericAlignment", "center")).toThrow();
});

test.each(["extensions", "DaysLeftValue", "requestpagecount", "recordspagecount"])(
  "%s respects the same header and number alignment for every value", field => {
    for (const side of ["left", "right"]) {
      const column = decorateQueueCell({ field }, side);
      expect(column.align).toBe(side);
      expect(column.headerAlign).toBe(side);
      for (const value of [-56, 0, 7, 1717]) {
        expect(column.cellClassName({ value }).includes("foi-queue-cell-right")).toBe(side === "right");
        expect(column.renderCell({ value }).props.text).toBe(String(value));
      }
    }
  }
);

test("flag-only choices persist per tab, including No, until cleared", async () => {
  const store = storeFor();
  const query = jest.fn();
  const first = mount(store, query);
  click("Next slice");
  const button = screen.getByText("Filters").closest("button");
  button.getBoundingClientRect = () => ({ top: 10, left: 10, width: 80, height: 32, bottom: 42, right: 90 });
  fireEvent.click(button);
  fireEvent.change(screen.getByLabelText("Restricted"), { target: { value: "false" } });
  click("Apply filters");
  await flush();
  const expected = { states: [], types: [], queueRestricted: false };
  expect(query).toHaveBeenLastCalledWith("myRequests", 1, 100, expected);
  click("All");
  expect(screen.queryByText("Clear filters")).toBeNull();
  first.unmount();
  const fresh = storeFor(JSON.parse(JSON.stringify(store.getState().userPreferences)));
  mount(fresh, query);
  expect(query).toHaveBeenLastCalledWith("myRequests", 1, 100, expected);
  click("Clear filters");
  await flush();
  expect(query).toHaveBeenLastCalledWith("myRequests", 1, 100, { states: [], types: [] });
  expect(fresh.getState().userPreferences.preferences.requestQueue.columnLayouts?.[key("myRequests")]?.columnFilters).toBeUndefined();
});
