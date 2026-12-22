import React from "react";
import { render } from "@testing-library/react";
import { useSelector, useDispatch } from "react-redux";
import { useGridApiContext, useGridSelector } from "@mui/x-data-grid";
import { setResumeDefaultSorting } from "../../../actions/FOI/foiRequestActions";
import { CustomFooter } from "./CustomFooter";

jest.mock("react-redux", () => ({ useSelector: jest.fn(), useDispatch: jest.fn() }));
jest.mock("@mui/x-data-grid", () => ({
  useGridApiContext: jest.fn(), useGridSelector: jest.fn(),
  gridPageSelector: "page", gridPageCountSelector: "pageCount", gridPageSizeSelector: "pageSize"
}));
jest.mock("../../../actions/FOI/foiRequestActions", () => ({ setResumeDefaultSorting: jest.fn() }));
const reset = [{ field: "defaultSorting", sort: "asc" }];
const setSortModel = jest.fn();
const dispatch = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  useSelector.mockImplementation(selector => selector({ foiRequests: { resumeDefaultSorting: true, showAdvancedSearch: false } }));
  useDispatch.mockReturnValue(dispatch);
  useGridApiContext.mockReturnValue({ current: { setSortModel } });
  useGridSelector.mockImplementation((_ref, key) => ({ page: 0, pageCount: 1, pageSize: 20 })[key]);
  setResumeDefaultSorting.mockImplementation(value => ({ type: "reset", value }));
});
test("POC footer consumes reset flag without overwriting restored sort", () => {
  render(<CustomFooter rowCount={20} defaultSortModel={reset} footerFor="queue" preserveSort />);
  expect(setSortModel).not.toHaveBeenCalled();
  expect(dispatch).toHaveBeenCalledWith({ type: "reset", value: false });
});
test("non-POC footer keeps existing default-sort behaviour", () => {
  render(<CustomFooter rowCount={20} defaultSortModel={reset} footerFor="queue" />);
  expect(setSortModel).toHaveBeenCalledWith(reset);
  expect(dispatch).toHaveBeenCalledWith({ type: "reset", value: false });
});
