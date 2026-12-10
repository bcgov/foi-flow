import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import QueueColumnSettings from "./QueueColumnSettings";
import { normalizeColumnLayout } from "./columnPreferences";

const columns = [
  { field: "flags", hideable: false, headerName: "FLAGS" },
  { field: "axisRequestId", hideable: false, headerName: "ID" },
  { field: "a", headerName: "A" }
];
const columnLayout = normalizeColumnLayout(columns, { order: ["a", "flags", "axisRequestId"], widths: { flags: 36 } });
const fixture = {
  canPersist: true, isDefault: false, columnLayout, columnVisibilityModel: columnLayout.visibility,
  handleColumnVisibilityChange: jest.fn(), restoreDefaultColumns: jest.fn(),
  resizeColumn: jest.fn(), moveColumn: jest.fn()
};

test("keeps the panel simple with optional keyboard-accessible layout controls", () => {
  render(<QueueColumnSettings columns={columns} preferences={fixture} />);
  fireEvent.click(screen.getByRole("button", { name: /columns \(3 of 3\)/i }));
  expect(screen.queryByRole("group", { name: "Column order and width" })).toBeNull();
  expect(screen.queryByRole("spinbutton")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Fine-tune layout" }));
  expect(screen.getByRole("group", { name: "Column order and width" })).toBeTruthy();
  expect(screen.getByText(/keyboard: focus a column header/i)).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: /flags required/i }).disabled).toBe(true);
  expect(screen.getByRole("checkbox", { name: /id required/i }).checked).toBe(true);
  expect(screen.getByRole("button", { name: "Reset columns" }).disabled).toBe(false);
});


test("fine-tuning selects visible columns in current order, validates width, and offers accessible move actions", () => {
  const resizeToWidth = jest.fn();
  const preferences = { ...fixture, resizeColumn: jest.fn(), moveColumn: jest.fn() };
  const sizing = { a: { width: 140, min: 36, max: 250, neighbor: "flags" }, flags: { width: 36, min: 36, max: 180, neighbor: "axisRequestId" } };
  render(<QueueColumnSettings columns={columns} preferences={preferences} sizing={sizing} resizeToWidth={resizeToWidth} />);
  fireEvent.click(screen.getByRole("button", { name: /columns \(3 of 3\)/i }));
  fireEvent.click(screen.getByRole("button", { name: "Fine-tune layout" }));
  const select = screen.getByRole("combobox", { name: "Column" });
  expect([...select.options].map((option) => option.value)).toEqual(["a", "flags", "axisRequestId"]);
  expect(select.value).toBe("a");
  expect(screen.getByRole("button", { name: "Move left" }).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Move right" }));
  expect(preferences.moveColumn).toHaveBeenCalledWith("a", "flags", "after");
  const input = screen.getByRole("spinbutton", { name: "Width (px)" });
  expect(input.value).toBe("140");
  fireEvent.change(input, { target: { value: "300" } });
  expect(screen.getByRole("button", { name: "Apply width" }).disabled).toBe(true);
  fireEvent.change(input, { target: { value: "180" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(resizeToWidth).toHaveBeenCalledWith("a", 180);
  fireEvent.change(select, { target: { value: "flags" } });
  expect(input.value).toBe("36");
  fireEvent.click(screen.getByRole("button", { name: "Default width" }));
  expect(preferences.resizeColumn).toHaveBeenCalledWith("flags", null);
});

test("sort reset is separate from layout reset and failed saves have a retry", () => {
  const sortPreferences = { isDefaultSort: false, sortSaveError: true, restoreDefaultSorting: jest.fn(), retrySortSave: jest.fn() };
  fixture.restoreDefaultColumns.mockClear();
  render(<QueueColumnSettings columns={columns} preferences={fixture} sortPreferences={sortPreferences} />);
  fireEvent.click(screen.getByRole("button", { name: "Retry sorting" }));
  expect(sortPreferences.retrySortSave).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: /columns \(3 of 3\)/i }));
  fireEvent.click(screen.getByRole("button", { name: "Reset sorting" }));
  expect(sortPreferences.restoreDefaultSorting).toHaveBeenCalledTimes(1);
  expect(fixture.restoreDefaultColumns).not.toHaveBeenCalled();
});


test("offers a separate text wrapping setting without resetting layout or sort", () => {
  const readability = { wrapText: false, changeWrapText: jest.fn(), retryWrapSave: jest.fn() };
  render(<QueueColumnSettings columns={columns} preferences={fixture} readability={readability} />);
  fireEvent.click(screen.getByRole("button", { name: /columns \(3 of 3\)/i }));
  const toggle = screen.getByRole("checkbox", { name: /wrap text in rows/i });
  expect(toggle.checked).toBe(false);
  fireEvent.click(toggle);
  expect(readability.changeWrapText).toHaveBeenCalledWith(true);
});


test("workspace action preserves the open inline Columns panel and does not save preferences", () => {
  const onToggle = jest.fn();
  const preferences = { ...fixture, handleColumnVisibilityChange: jest.fn(), restoreDefaultColumns: jest.fn(), resizeColumn: jest.fn(), moveColumn: jest.fn() };
  const Harness = () => {
    const [expanded, setExpanded] = React.useState(false);
    return <div data-testid="workspace"><QueueColumnSettings columns={columns} preferences={preferences}
      workspaceExpanded={expanded} workspaceSummary={expanded ? "My requests · Search active" : undefined}
      onToggleWorkspace={() => { onToggle(); setExpanded((value) => !value); }} /></div>;
  };
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: /columns \(3 of 3\)/i }));
  const panel = screen.getByRole("region", { name: "Customize columns" });
  const toggle = screen.getByRole("button", { name: "Expanded queue workspace" });
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
  expect(toggle.textContent).toContain("Expand queue");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  expect(toggle.textContent).toContain("Restore workspace");
  expect(screen.getByText("My requests · Search active")).toBeTruthy();
  expect(screen.getByRole("region", { name: "Customize columns" })).toBe(panel);
  expect(screen.getByTestId("workspace").contains(panel)).toBe(true);
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
  expect(screen.queryByText("My requests · Search active")).toBeNull();
  expect(onToggle).toHaveBeenCalledTimes(2);
  expect(preferences.handleColumnVisibilityChange).not.toHaveBeenCalled();
  expect(preferences.restoreDefaultColumns).not.toHaveBeenCalled();
  expect(preferences.resizeColumn).not.toHaveBeenCalled();
  expect(preferences.moveColumn).not.toHaveBeenCalled();
});

test("does not offer the workspace action where flex virtualization is unavailable", () => {
  render(<QueueColumnSettings columns={columns} preferences={fixture} />);
  expect(screen.queryByRole("button", { name: "Expanded queue workspace" })).toBeNull();
  expect(screen.getByRole("button", { name: /columns \(3 of 3\)/i })).toBeTruthy();
});
