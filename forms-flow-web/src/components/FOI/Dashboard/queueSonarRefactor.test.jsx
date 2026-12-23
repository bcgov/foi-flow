import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { QueueGridSurface, ServerQueueGrid } from "./QueueGridSurface";
import { iaoRequestUrl, ministryRequestUrl, requestRowId, useRequestQueueNavigation,
  useRequestQueuePaging } from "./useRequestQueueControls";
import { setQueueParams, setQueueFilter } from "../../../actions/FOI/foiRequestActions";
import { saveRequestQueuePageSize } from "../../../apiManager/services/FOI/foiUserPreferenceServices";

jest.mock("@mui/x-data-grid", () => ({ DataGrid: "MockDataGrid" }));
jest.mock("@mui/material/Grid", () => "MockGrid");
jest.mock("./QueueColumnSettings", () => "MockSettings");
jest.mock("./CustomFooter", () => ({ CustomFooter: "MockFooter" }));
jest.mock("connected-react-router", () => ({ push: url => ({ type: "PUSH", url }) }));
jest.mock("../../../actions/FOI/foiRequestActions", () => ({
  setQueueParams: params => ({ type: "PARAMS", params }),
  setQueueFilter: filter => ({ type: "FILTER", filter })
}));
jest.mock("../../../apiManager/services/FOI/foiUserPreferenceServices", () => ({
  saveRequestQueuePageSize: size => ({ type: "LEGACY_PAGE_SIZE", size })
}));

const columns = [{ field: "axisRequestId" }];
const rows = [{ id: 5, idNumber: "EDU-2026-00001", ministryrequestid: 10 }];
const sortModel = [{ field: "axisRequestId", sort: "asc" }];
const makeWorkspace = (overrides = {}) => ({
  supported: true, layoutScope: "processing:myRequests", layout: { gridColumns: columns },
  columnPreferences: { canPersist: true, pageSize: 20 }, columnVisibilityModel: { axisRequestId: true },
  handleColumnVisibilityChange: jest.fn(), persistPageSize: jest.fn(), sortPreferences: { changeSort: jest.fn() },
  sortModel, readability: { wrapText: true }, virtualizeRows: true, flexWorkspace: true, workspaceExpanded: true,
  ...overrides
});
const queueGrid = workspace => ServerQueueGrid({ workspace, columns, rows, getRowId: requestRowId,
  rowCount: 100, pageSize: 20, page: 3, pageSizeReady: false, defaultSortModel: sortModel,
  sortingOrder: ["desc", "asc"], gridSortModel: sortModel, handlePageChange: jest.fn(),
  renderReviewRequest: jest.fn(), wrapperClassName: "root" });

// Inspect the React element contracts directly. These are not real-browser MUI tests.
test("server queue surface preserves pagination, callbacks and a stable footer type", () => {
  const workspace = makeWorkspace();
  const surface = queueGrid(workspace);
  const props = surface.props.gridProps;
  expect(props.rows).toBe(rows);
  expect(props.page).toBe(0);
  expect(props.paginationMode).toBe("server");
  expect(props.sortModel).toBe(sortModel);
  expect(props.components.Footer).toBe(queueGrid(makeWorkspace()).props.gridProps.components.Footer);
  const footer = props.components.Footer(props.componentsProps.footer);
  expect(footer.props.pageSize).toBe(props.pageSize);
  expect(footer.props).toMatchObject({ rowCount: 100, preserveSort: true, footerFor: "queue" });
});

test("shared surface retains the virtualized expanded workspace and visibility", () => {
  const surface = queueGrid(makeWorkspace());
  const wrapper = QueueGridSurface(surface.props).props.children[1];
  const grid = wrapper.props.children[0];
  expect(wrapper.props.className).toContain("foi-queue-expanded");
  expect(grid.props).toMatchObject({ autoHeight: false, rowHeight: 46, headerHeight: 58,
    columnVisibilityModel: { axisRequestId: true } });
  expect(grid.props.onColumnVisibilityModelChange).toBe(surface.props.workspace.handleColumnVisibilityChange);
});

test("unsupported grids retain their original row height and native visibility", () => {
  const workspace = makeWorkspace({ supported: false, virtualizeRows: false, flexWorkspace: false, workspaceExpanded: false });
  const surface = queueGrid(workspace);
  const grid = QueueGridSurface(surface.props).props.children[1].props.children[0];
  expect(grid.props).toMatchObject({ autoHeight: true, rowHeight: 30, headerHeight: 50 });
  expect(grid.props.columnVisibilityModel).toBeUndefined();
});

test("search-result surface preserves caller-owned sorting and hidden helper fields", () => {
  const workspace = makeWorkspace();
  const searchColumns = [...columns, { field: "sortingHelper" }];
  const visibility = { axisRequestId: true, sortingHelper: false };
  const onSortModelChange = jest.fn();
  const wrapper = QueueGridSurface({ workspace, columns, searchResults: true, visibility,
    gridProps: { columns: searchColumns, rows, paginationMode: "client", sortModel, onSortModelChange } }).props.children[1];
  expect(wrapper.props.className).toContain("foi-search-result-layout");
  expect(wrapper.props.children[0].props).toMatchObject({ columns: searchColumns, columnVisibilityModel: visibility,
    paginationMode: "client", sortModel, onSortModelChange });
});

test("request queue paging hydrates the saved page size and keeps legacy save behaviour", () => {
  const workspace = makeWorkspace();
  const dispatch = jest.fn();
  const rowsState = { page: 4, pageSize: 100 };
  const queueParams = { rowsState, keyword: "request" };
  let controls;
  const Harness = ({ currentWorkspace }) => {
    controls = useRequestQueuePaging({ workspace: currentWorkspace, queueParams, rowsState, requestFilter: "myRequests", dispatch });
    return null;
  };
  let root;
  act(() => { root = TestRenderer.create(<Harness currentWorkspace={workspace} />); });
  expect(controls.pageSizeReady).toBe(false);
  expect(dispatch).toHaveBeenCalledWith(setQueueParams({ ...queueParams, rowsState: { page: 0, pageSize: 20 } }));
  dispatch.mockClear();
  act(() => controls.handlePageSizeChange("50"));
  expect(workspace.persistPageSize).toHaveBeenCalledWith("50");
  expect(dispatch).toHaveBeenCalledWith(setQueueParams({ ...queueParams, rowsState: { page: 0, pageSize: 50 } }));
  act(() => controls.requestFilterChange("All"));
  expect(dispatch).toHaveBeenCalledWith(setQueueFilter("All"));
  const legacy = makeWorkspace({ supported: false, columnPreferences: { canPersist: false } });
  act(() => root.update(<Harness currentWorkspace={legacy} />));
  dispatch.mockClear();
  act(() => controls.handlePageSizeChange("50"));
  expect(dispatch).toHaveBeenCalledWith(saveRequestQueuePageSize("50"));
  act(() => root.unmount());
});

test("shared row navigation retains role-specific URLs and modifier/middle-click handling", () => {
  const dispatch = jest.fn();
  const open = jest.spyOn(window, "open").mockImplementation(() => null);
  let controls;
  const Harness = ({ getRequestUrl }) => {
    controls = useRequestQueueNavigation({ rows, dispatch, getRequestUrl });
    return null;
  };
  let root;
  try {
    act(() => { root = TestRenderer.create(<Harness getRequestUrl={iaoRequestUrl} />); });
    controls.renderReviewRequest({ row: rows[0] }, {});
    expect(dispatch).toHaveBeenCalledWith({ type: "PUSH", url: "/foi/foirequests/5/ministryrequest/10" });
    controls.renderReviewRequest({ row: rows[0] }, { ctrlKey: true });
    expect(open).toHaveBeenCalledWith(iaoRequestUrl(rows[0]), "_blank", "noopener,noreferrer");
    act(() => root.update(<Harness getRequestUrl={ministryRequestUrl} />));
    const preventDefault = jest.fn();
    const target = { closest: () => ({ dataset: { id: requestRowId(rows[0]) } }) };
    controls.handleRowMouseDown({ button: 1, target, preventDefault });
    controls.handleRowAuxClick({ button: 1, target, preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenLastCalledWith("/foi/ministryreview/5/ministryrequest/10", "_blank", "noopener,noreferrer");
    dispatch.mockClear();
    controls.renderReviewRequest({ row: { id: 5 } }, {});
    expect(dispatch).not.toHaveBeenCalled();
  } finally {
    if (root) act(() => root.unmount());
    open.mockRestore();
  }
});

test("shared file numbers preserve each applicant, on-behalf, Ministry, raw and OI projection", () => {
  const applicant = { ...rows[0], firstName: "Test", lastName: "FirstSynthetic" };
  const projections = [
    applicant,
    { ...applicant, lastName: "SecondSynthetic" },
    { ...applicant, onBehalfLastName: "OtherSynthetic" },
    { ...applicant, ministryrequestid: 11 },
    { ...applicant, ministryrequestid: null },
    { ...applicant, foiopeninforequestid: 15 },
    { ...applicant, foiopeninforequestid: 16 }
  ];
  const ids = projections.map(requestRowId);
  expect(new Set(ids).size).toBe(projections.length);
  expect(ids.join(" ")).not.toMatch(/Synthetic|Test/);
  const reversed = [...projections].reverse().map(row => ({ ...row }));
  expect(reversed.map(requestRowId)).toEqual([...ids].reverse());
});

test("the grid and middle-click use the exact returned row, including indistinguishable mappings", () => {
  const first = Object.freeze({ ...rows[0], lastName: "Restricted", firstName: "Request" });
  const second = Object.freeze({ ...first });
  const third = Object.freeze({ ...first, ministryrequestid: 11 });
  const projections = Object.freeze([first, second, third]);
  const getRequestUrl = jest.fn(ministryRequestUrl);
  const dispatch = jest.fn();
  const open = jest.spyOn(window, "open").mockImplementation(() => null);
  let controls;
  const Harness = ({ page }) => {
    controls = useRequestQueueNavigation({ rows: page, dispatch, getRequestUrl });
    return null;
  };
  let root;
  try {
    act(() => { root = TestRenderer.create(<Harness page={projections} />); });
    const { getRowId = requestRowId } = controls;
    const keys = projections.map(getRowId);
    expect(new Set(keys).size).toBe(3);
    expect(keys.join(" ")).not.toMatch(/Restricted|Request/);
    act(() => root.update(<Harness page={projections} />));
    expect(controls.getRowId).toBe(getRowId);
    projections.forEach((row, index) => {
      const target = { closest: () => ({ dataset: { id: keys[index] } }) };
      controls.handleRowAuxClick({ button: 1, target, preventDefault: jest.fn() });
      expect(getRequestUrl.mock.calls[index][0]).toBe(row);
      expect(open).toHaveBeenLastCalledWith(ministryRequestUrl(row), "_blank", "noopener,noreferrer");
    });
    const reloaded = [third, first, second].map(row => ({ ...row }));
    act(() => root.update(<Harness page={reloaded} />));
    expect(reloaded.map(controls.getRowId)).toEqual([keys[2], keys[0], keys[1]]);
    act(() => root.update(<Harness page={[third]} />));
    expect(controls.getRowId(third)).toBe(keys[2]);
    const oldTarget = { closest: () => ({ dataset: { id: keys[0] } }) };
    controls.handleRowAuxClick({ button: 1, target: oldTarget });
    expect(open).toHaveBeenCalledTimes(3);
  } finally {
    if (root) act(() => root.unmount());
    open.mockRestore();
  }
});
