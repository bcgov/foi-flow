import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import QueueColumnSettings from "./QueueColumnSettings";

const columns = [
  { field: "flags", headerName: "FLAGS", hideable: false },
  { field: "currentState", headerName: "CURRENT STATE" },
  { field: "cfrduedate", headerName: "CFR DUE", hideByDefault: true }
];
const model = { flags: true, currentState: true, cfrduedate: false };
const fixture = (overrides = {}) => ({
  canPersist: true, isDefault: false, columnVisibilityModel: model,
  handleColumnVisibilityChange: jest.fn(), restoreDefaultColumns: jest.fn(),
  retryLoad: jest.fn(), retrySave: jest.fn(), retryPageSize: jest.fn(), undoReset: jest.fn(),
  ...overrides
});
const openPanel = () => fireEvent.click(screen.getByRole("button", { name: /columns \(2 of 3\)/i }));

test("keeps reset inside a keyboard-accessible inline panel", () => {
  const preferences = fixture();
  render(<QueueColumnSettings columns={columns} preferences={preferences} />);
  expect(screen.queryByRole("button", { name: "Reset columns" })).toBeNull();
  openPanel();
  expect(screen.getByRole("region", { name: "Customize columns" })).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: /flags required/i }).disabled).toBe(true);
  expect(screen.getByRole("checkbox", { name: /flags required/i }).checked).toBe(true);
  const heading = screen.getByRole("heading", { name: "Customize columns" });
  expect(document.activeElement).toBe(heading);
  fireEvent.click(screen.getByRole("button", { name: "Reset columns" }));
  expect(preferences.restoreDefaultColumns).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(heading, { key: "Escape" });
  expect(screen.queryByRole("region", { name: "Customize columns" })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: /columns \(2 of 3\)/i }));
});

test("shows every column and groups bulk actions separately from reset", () => {
  const preferences = fixture();
  render(<QueueColumnSettings columns={columns} preferences={preferences} sortModel={[{ field: "cfrduedate", sort: "asc" }]} />);
  expect(screen.getByText("Sorted by hidden column: CFR DUE")).toBeTruthy();
  openPanel();
  expect(screen.queryByRole("textbox", { name: "Find a column" })).toBeNull();
  expect(screen.getAllByRole("checkbox")).toHaveLength(columns.length);
  expect(screen.getByRole("checkbox", { name: /current state/i })).toBeTruthy();
  const bulkGroup = screen.getByRole("group", { name: "Bulk column visibility" });
  const resetGroup = screen.getByRole("group", { name: "Restore column defaults" });
  expect(within(bulkGroup).getByRole("button", { name: "Show all" })).toBeTruthy();
  expect(within(resetGroup).getByRole("button", { name: "Reset columns" })).toBeTruthy();
  expect(within(bulkGroup).queryByRole("button", { name: "Reset columns" })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: /cfr due/i }));
  expect(preferences.handleColumnVisibilityChange).toHaveBeenLastCalledWith({ ...model, cfrduedate: true });
  fireEvent.click(screen.getByRole("button", { name: "Hide optional" }));
  expect(preferences.handleColumnVisibilityChange).toHaveBeenLastCalledWith({ flags: true, currentState: false, cfrduedate: false });
  fireEvent.click(screen.getByRole("button", { name: "Show all" }));
  expect(preferences.handleColumnVisibilityChange).toHaveBeenLastCalledWith({ flags: true, currentState: true, cfrduedate: true });
});

test("disables customization after a failed load and exposes retry without refresh", () => {
  const preferences = fixture({ canPersist: false, loadError: true });
  render(<QueueColumnSettings columns={columns} preferences={preferences} />);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(preferences.retryLoad).toHaveBeenCalledTimes(1);
  openPanel();
  expect(screen.getByRole("checkbox", { name: /current state/i }).disabled).toBe(true);
  expect(screen.getByRole("button", { name: "Reset columns" }).disabled).toBe(true);
});

test("offers undo in the panel and specific retries for save failures", () => {
  const preferences = fixture({ canUndoReset: true, isDefault: true, saveError: true, pageSizeSaveError: true });
  render(<QueueColumnSettings columns={columns} preferences={preferences} />);
  fireEvent.click(screen.getByRole("button", { name: "Retry save" }));
  fireEvent.click(screen.getByRole("button", { name: "Retry page size" }));
  expect(preferences.retrySave).toHaveBeenCalledTimes(1);
  expect(preferences.retryPageSize).toHaveBeenCalledTimes(1);
  openPanel();
  expect(screen.getByRole("button", { name: "Reset columns" }).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Undo reset" }));
  expect(preferences.undoReset).toHaveBeenCalledTimes(1);
});

test("keeps required columns disabled and checked, with no change action", () => {
  const preferences = fixture();
  render(<QueueColumnSettings columns={columns} preferences={preferences} />);
  openPanel();
  const locked = screen.getByRole("checkbox", { name: /flags required/i });
  expect(locked.disabled).toBe(true);
  expect(locked.checked).toBe(true);
  fireEvent.click(locked);
  expect(preferences.handleColumnVisibilityChange).not.toHaveBeenCalled();
});

test("Done closes settings and returns focus to the Columns button", () => {
  render(<QueueColumnSettings columns={columns} preferences={fixture()} />);
  openPanel();
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.queryByRole("region", { name: "Customize columns" })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: /columns \(2 of 3\)/i }));
});
