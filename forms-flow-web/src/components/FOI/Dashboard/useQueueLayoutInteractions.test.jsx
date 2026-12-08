import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { normalizeColumnLayout } from "./columnPreferences";
import { useQueueLayoutInteractions } from "./useQueueLayoutInteractions";

const columns = [
  { field: "flags", headerName: "FLAGS", hideable: false },
  { field: "axisRequestId", headerName: "ID", hideable: false, width: 160 },
  { field: "a", headerName: "A", flex: 1 },
  { field: "b", headerName: "B", width: 180 }
];
const layout = normalizeColumnLayout(columns);
const rect = (left, width) => ({ x: left, y: 0, left, right: left + width, top: 0, bottom: 50, width, height: 50 });
let result;
const Harness = ({ preferences, scope = "intake", sort }) => {
  result = useQueueLayoutInteractions({ columns, preferences, scope });
  return <div ref={result.gridRef} onPointerDownCapture={result.onPointerDownCapture} onClickCapture={result.onClickCapture} onKeyDownCapture={result.onKeyDownCapture} data-testid="grid">
    {result.gridColumns.map((column) => <div key={column.field} role="columnheader" data-field={column.field}
      className="MuiDataGrid-columnHeader" onClick={sort} data-testid={`header-${column.field}`}>
      {column.renderHeader ? column.renderHeader({ field: column.field }) : column.headerName}
      <span className="MuiDataGrid-columnSeparator" data-testid={`separator-${column.field}`} />
    </div>)}
    {result.dragGhost && <div data-testid="ghost" style={result.dragGhost.style}>{result.dragGhost.label}</div>}
    {result.dropIndicator && <div data-testid="drop" style={result.dropIndicator} />}
  </div>;
};
const pointer = (target, type, x, buttons = 1) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons, clientX: x, clientY: 25 });
  Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } });
  fireEvent(target, event);
};
const mount = (overrides = {}) => {
  const preferences = { supported: true, canPersist: true, columnLayout: layout, resizeColumn: jest.fn(), resizeColumns: jest.fn(), moveColumn: jest.fn(), ...overrides };
  const sort = jest.fn();
  const ui = render(<Harness preferences={preferences} sort={sort} />);
  screen.getByTestId("grid").getBoundingClientRect = () => rect(0, 600);
  [["flags", 0, 80], ["axisRequestId", 80, 160], ["a", 240, 120], ["b", 360, 180]].forEach(([field, x, w]) => {
    screen.getByTestId(`header-${field}`).getBoundingClientRect = () => rect(x, w);
  });
  return { ...ui, preferences, sort };
};
let frame;
let raf;
let cancel;
beforeEach(() => {
  frame = null;
  raf = jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frame = cb; return 42; });
  cancel = jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
});
afterEach(() => { raf.mockRestore(); cancel.mockRestore(); });

test("resizes live without saving until pointer release and preserves ordinary sorting", () => {
  const { preferences, sort } = mount();
  pointer(screen.getByTestId("separator-a"), "pointerdown", 359);
  pointer(window, "pointermove", 439);
  act(() => frame());
  expect(result.gridColumns.find((column) => column.field === "a")).toMatchObject({ width: 200, flex: 0 });
  expect(result.gridColumns.find((column) => column.field === "b")).toMatchObject({ width: 100, flex: 0 });
  expect(preferences.resizeColumns).not.toHaveBeenCalled();
  pointer(window, "pointerup", 449, 0);
  expect(preferences.resizeColumns).toHaveBeenCalledTimes(1);
  expect(preferences.resizeColumns).toHaveBeenCalledWith({ a: 210, b: 90 });
  fireEvent.click(screen.getByTestId("header-a"), { detail: 1 });
  expect(sort).not.toHaveBeenCalled();
  pointer(screen.getByTestId("header-a"), "pointerdown", 280);
  pointer(window, "pointerup", 280, 0);
  fireEvent.click(screen.getByTestId("header-a"), { detail: 1 });
  expect(sort).toHaveBeenCalledTimes(1);
  expect(preferences.moveColumn).not.toHaveBeenCalled();
});

test("drags the header itself, shows a ghost and commits once on drop without sorting", () => {
  const { preferences, sort } = mount();
  const header = screen.getByTestId("header-a");
  expect(header.querySelector("[data-queue-column-grip]")).toBeNull();
  expect(header.querySelector("[title='A']")).toBeTruthy();
  pointer(header, "pointerdown", 250);
  pointer(window, "pointermove", 253);
  expect(screen.queryByTestId("ghost")).toBeNull();
  pointer(window, "pointermove", 510);
  act(() => frame());
  expect(screen.getByTestId("drop").style.left).toBe("540px");
  expect(screen.getByTestId("ghost").textContent).toBe("A");
  expect(preferences.moveColumn).not.toHaveBeenCalled();
  pointer(window, "pointerup", 510, 0);
  expect(preferences.moveColumn).toHaveBeenCalledTimes(1);
  expect(preferences.moveColumn).toHaveBeenCalledWith("a", "b", "after");
  expect(screen.queryByTestId("drop")).toBeNull();
  expect(screen.queryByTestId("ghost")).toBeNull();
  fireEvent.click(header, { detail: 1 });
  expect(sort).not.toHaveBeenCalled();
});

test("required columns can resize and reorder, including moving before Flags", () => {
  const { preferences } = mount();
  pointer(screen.getByTestId("separator-flags"), "pointerdown", 79);
  pointer(window, "pointermove", 130);
  pointer(window, "pointerup", 130, 0);
  expect(preferences.resizeColumns).toHaveBeenCalledWith({ flags: 131, axisRequestId: 109 });
  pointer(screen.getByTestId("header-axisRequestId"), "pointerdown", 150);
  pointer(window, "pointermove", 510);
  pointer(window, "pointerup", 510, 0);
  expect(preferences.moveColumn).toHaveBeenCalledWith("axisRequestId", "b", "after");
  pointer(screen.getByTestId("header-b"), "pointerdown", 400);
  pointer(window, "pointermove", 20);
  pointer(window, "pointerup", 20, 0);
  expect(preferences.moveColumn).toHaveBeenCalledWith("b", "flags", "before");
});

test("cancels resize or move on Escape and queue change without saving", () => {
  const { preferences, sort, rerender } = mount();
  pointer(screen.getByTestId("separator-a"), "pointerdown", 359);
  pointer(window, "pointermove", 400);
  fireEvent.keyDown(window, { key: "Escape" });
  pointer(window, "pointerup", 400, 0);
  expect(preferences.resizeColumns).not.toHaveBeenCalled();
  pointer(screen.getByTestId("header-a"), "pointerdown", 280);
  pointer(window, "pointermove", 510);
  act(() => frame());
  expect(screen.getByTestId("ghost")).toBeTruthy();
  rerender(<Harness preferences={preferences} scope="flex" sort={sort} />);
  pointer(window, "pointerup", 510, 0);
  expect(preferences.moveColumn).not.toHaveBeenCalled();
  expect(screen.queryByTestId("ghost")).toBeNull();
});

test("offers keyboard move, resize and reset on headers without intercepting ordinary keys", () => {
  const { preferences } = mount();
  const header = screen.getByTestId("header-axisRequestId");
  const keys = { altKey: true, shiftKey: true };
  fireEvent.keyDown(header, { ...keys, key: "ArrowLeft" });
  expect(preferences.moveColumn).toHaveBeenCalledWith("axisRequestId", "flags", "before");
  fireEvent.keyDown(header, { ...keys, key: "ArrowDown" });
  expect(preferences.resizeColumns).toHaveBeenCalledWith({ axisRequestId: 150, a: 130 });
  fireEvent.keyDown(header, { ...keys, key: "Home" });
  expect(preferences.resizeColumn).toHaveBeenCalledWith("axisRequestId", null);
  fireEvent.keyDown(header, { key: "ArrowRight" });
  expect(preferences.moveColumn).toHaveBeenCalledTimes(1);
});

test("dropping outside the rendered headers cancels reorder", () => {
  const { preferences } = mount();
  pointer(screen.getByTestId("header-a"), "pointerdown", 280);
  pointer(window, "pointermove", 650);
  act(() => frame());
  expect(screen.queryByTestId("drop")).toBeNull();
  expect(screen.getByTestId("ghost")).toBeTruthy();
  pointer(window, "pointerup", 650, 0);
  expect(preferences.moveColumn).not.toHaveBeenCalled();
  expect(screen.queryByTestId("ghost")).toBeNull();
});

test("does not enable layout interactions for unsupported queues or failed hydration", () => {
  const { preferences, sort, rerender } = mount({ supported: false });
  expect(result.gridColumns).toBe(columns);
  expect(screen.getByTestId("header-a").querySelector("[data-queue-column-grip]")).toBeNull();
  rerender(<Harness preferences={{ ...preferences, supported: true, canPersist: false }} sort={sort} />);
  pointer(screen.getByTestId("separator-a"), "pointerdown", 359);
  pointer(window, "pointermove", 440);
  pointer(window, "pointerup", 440, 0);
  expect(preferences.resizeColumns).not.toHaveBeenCalled();
});


test("outer right edge cannot resize; the last column changes through its left boundary", () => {
  const { preferences } = mount();
  const b = result.gridColumns.find((column) => column.field === "b");
  expect(b.headerClassName({})).toContain("foi-layout-outer-edge");
  expect(b.headerClassName({})).not.toContain("foi-layout-resizable");
  pointer(screen.getByTestId("separator-b"), "pointerdown", 539);
  pointer(window, "pointermove", 580);
  pointer(window, "pointerup", 580, 0);
  expect(preferences.resizeColumns).not.toHaveBeenCalled();
  pointer(screen.getByTestId("separator-a"), "pointerdown", 359);
  pointer(window, "pointermove", 319);
  pointer(window, "pointerup", 319, 0);
  expect(preferences.resizeColumns).toHaveBeenCalledWith({ a: 80, b: 220 });
});

test("manual and keyboard sizing of the last column uses its left neighbor", () => {
  const { preferences } = mount();
  act(() => result.resizeToWidth("b", 150));
  expect(preferences.resizeColumns).toHaveBeenLastCalledWith({ b: 150, a: 150 });
  fireEvent.keyDown(screen.getByTestId("header-b"), { key: "ArrowUp", altKey: true, shiftKey: true });
  expect(preferences.resizeColumns).toHaveBeenLastCalledWith({ b: 190, a: 110 });
});


test("a resize preview reuses unrelated column definitions and render functions", () => {
  mount();
  const before = result.gridColumns;
  pointer(screen.getByTestId("separator-a"), "pointerdown", 359);
  pointer(window, "pointermove", 379);
  act(() => frame());
  const after = result.gridColumns;
  expect(after.find(c => c.field === "flags")).toBe(before.find(c => c.field === "flags"));
  expect(after.find(c => c.field === "axisRequestId")).toBe(before.find(c => c.field === "axisRequestId"));
  expect(after.find(c => c.field === "a").renderHeader).toBe(before.find(c => c.field === "a").renderHeader);
  expect(after.find(c => c.field === "a").renderCell).toBe(before.find(c => c.field === "a").renderCell);
  pointer(window, "pointerup", 379, 0);
});

test("coalesces pointer samples and previews the latest position", () => {
  const { preferences } = mount();
  pointer(screen.getByTestId("separator-a"), "pointerdown", 359);
  pointer(window, "pointermove", 380);
  pointer(window, "pointermove", 400);
  pointer(window, "pointermove", 419);
  expect(raf).toHaveBeenCalledTimes(1);
  act(() => frame());
  expect(result.gridColumns.find(c => c.field === "a").width).toBe(180);
  expect(preferences.resizeColumns).not.toHaveBeenCalled();
  pointer(window, "pointerup", 429, 0);
  expect(preferences.resizeColumns).toHaveBeenCalledWith({ a: 190, b: 110 });
});
