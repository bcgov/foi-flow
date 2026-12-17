import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { normalizeColumnLayout } from "./columnPreferences";
import { observeQueueViewportWidth, useQueueLayoutInteractions } from "./useQueueLayoutInteractions";
import { edgeScrollDelta, measureColumnContent, getQueueAutoFitText } from "./queueLayoutPolish";
import { queueViewportHeight, useQueueViewport } from "./useQueueViewport";

const columns = [
  { field: "flags", headerName: "FLAGS", hideable: false },
  { field: "axisRequestId", headerName: "ID", hideable: false, width: 160 },
  { field: "a", headerName: "A", flex: 1 },
  { field: "b", headerName: "B", width: 180 }
];
const layout = normalizeColumnLayout(columns);
const rect = (left, width) => ({ x: left, y: 0, left, right: left + width, top: 0, bottom: 50, width, height: 50 });
let result;
let renderCount = 0;
const Harness = ({ preferences, scope = "intake", sort, rows, rowsLoading }) => {
  renderCount++;
  result = useQueueLayoutInteractions({ columns, preferences, scope, rows, rowsLoading });
  return <div ref={result.gridRef} onPointerDownCapture={result.onPointerDownCapture} onClickCapture={result.onClickCapture} onDoubleClickCapture={result.onDoubleClickCapture} onKeyDownCapture={result.onKeyDownCapture} data-testid="grid">
    {result.gridColumns.map((column) => <div key={column.field} role="columnheader" data-field={column.field}
      className="MuiDataGrid-columnHeader" onClick={sort} data-testid={`header-${column.field}`}>
      {column.renderHeader ? column.renderHeader({ field: column.field }) : column.headerName}
      <span className="MuiDataGrid-columnSeparator" data-testid={`separator-${column.field}`} />
    </div>)}
    <div ref={result.dragGhostRef} data-testid="ghost" hidden />
    <div ref={result.dropIndicatorRef} data-testid="drop" hidden />
  </div>;
};
const pointer = (target, type, x, buttons = 1) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons, clientX: x, clientY: 25 });
  Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } });
  fireEvent(target, event);
};
const mount = (overrides = {}, harnessProps = {}) => {
  const preferences = { supported: true, canPersist: true, columnLayout: layout, resizeColumn: jest.fn(), resizeColumns: jest.fn(), moveColumn: jest.fn(), ...overrides };
  const sort = jest.fn();
  const ui = render(<Harness preferences={preferences} sort={sort} {...harnessProps} />);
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
  expect(header.querySelector(".foi-layout-title")).toHaveTextContent("A");
  expect(header.querySelector("[title]")).toBeNull();
  pointer(header, "pointerdown", 250);
  pointer(window, "pointermove", 253);
  expect(screen.getByTestId("ghost").hidden).toBe(true);
  pointer(window, "pointermove", 510);
  act(() => frame());
  expect(screen.getByTestId("drop").hidden).toBe(false);
  expect(screen.getByTestId("drop").style.transform).toBe("translate3d(539px, 0px, 0)");
  expect(screen.getByTestId("ghost").textContent).toBe("A");
  expect(preferences.moveColumn).not.toHaveBeenCalled();
  pointer(window, "pointerup", 510, 0);
  expect(preferences.moveColumn).toHaveBeenCalledTimes(1);
  expect(preferences.moveColumn).toHaveBeenCalledWith("a", "b", "after");
  expect(screen.getByTestId("drop").hidden).toBe(true);
  expect(screen.getByTestId("ghost").hidden).toBe(true);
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
  expect(screen.getByTestId("ghost").hidden).toBe(false);
  rerender(<Harness preferences={preferences} scope="flex" sort={sort} />);
  pointer(window, "pointerup", 510, 0);
  expect(preferences.moveColumn).not.toHaveBeenCalled();
  expect(screen.getByTestId("ghost").hidden).toBe(true);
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
  expect(screen.getByTestId("drop").hidden).toBe(true);
  expect(screen.getByTestId("ghost").hidden).toBe(false);
  pointer(window, "pointerup", 650, 0);
  expect(preferences.moveColumn).not.toHaveBeenCalled();
  expect(screen.getByTestId("ghost").hidden).toBe(true);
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


const makeOverflow = () => {
  const root = screen.getByTestId("grid");
  const headerBar = document.createElement("div");
  headerBar.className = "MuiDataGrid-columnHeaders";
  headerBar.getBoundingClientRect = () => rect(0, 600);
  const scroller = document.createElement("div");
  scroller.className = "MuiDataGrid-virtualScroller";
  scroller.getBoundingClientRect = () => rect(0, 600);
  Object.defineProperties(scroller, { clientWidth: { value: 600 }, scrollWidth: { value: 1000 } });
  root.append(headerBar, scroller);
  return scroller;
};

const mockIntrinsicWidths = () => {
  const native = HTMLElement.prototype.getBoundingClientRect;
  return jest.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    if (this.parentElement?.style.left === "-100000px") return rect(0, (this.textContent || "").length * 10);
    return native.call(this);
  });
};
const appendCell = (field, text) => {
  const cell = document.createElement("div");
  cell.className = "MuiDataGrid-cell";
  cell.setAttribute("data-field", field);
  cell.style.padding = "0px 5px";
  cell.textContent = text;
  screen.getByTestId("grid").appendChild(cell);
  return cell;
};

test("double-click auto-fit uses rendered content, preserves paired width and saves once", () => {
  const { preferences, sort } = mount();
  const measurement = mockIntrinsicWidths();
  try {
    appendCell("a", "012345678901234567");
    appendCell("b", "x".repeat(100));
    fireEvent.doubleClick(screen.getByTestId("separator-a"), { button: 0, clientX: 359 });
    expect(preferences.resizeColumns).toHaveBeenCalledTimes(1);
    expect(preferences.resizeColumns).toHaveBeenCalledWith({ a: 193, b: 107 });
    expect(sort).not.toHaveBeenCalled();
    expect(document.querySelector('div[aria-hidden="true"][style*="-100000px"]')).toBeNull();
  } finally { measurement.mockRestore(); }
});

test("auto-fit is bounded by the adjacent column minimum, with keyboard support for the last column", () => {
  const { preferences } = mount();
  const measurement = mockIntrinsicWidths();
  try {
    appendCell("a", "x".repeat(100));
    appendCell("b", "x".repeat(100));
    fireEvent.doubleClick(screen.getByTestId("separator-a"), { button: 0, clientX: 359 });
    expect(preferences.resizeColumns).toHaveBeenLastCalledWith({ a: 264, b: 36 });
    fireEvent.doubleClick(screen.getByTestId("separator-b"), { button: 0, clientX: 539 });
    expect(preferences.resizeColumns).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByTestId("header-b"), { altKey: true, shiftKey: true, key: "End" });
    expect(preferences.resizeColumns).toHaveBeenLastCalledWith({ b: 264, a: 36 });
  } finally { measurement.mockRestore(); }
});

test("normal header double-clicks and failed hydration do not auto-fit", () => {
  const { preferences, sort, rerender } = mount();
  const measurement = mockIntrinsicWidths();
  try {
    fireEvent.doubleClick(screen.getByTestId("header-a"), { button: 0, clientX: 280 });
    expect(preferences.resizeColumns).not.toHaveBeenCalled();
    rerender(<Harness preferences={{ ...preferences, canPersist: false }} sort={sort} />);
    fireEvent.doubleClick(screen.getByTestId("separator-a"), { button: 0, clientX: 359 });
    expect(preferences.resizeColumns).not.toHaveBeenCalled();
  } finally { measurement.mockRestore(); }
});

test("auto-fit preserves icon-only column width and does not measure another field", () => {
  mount();
  const measurement = mockIntrinsicWidths();
  try {
    appendCell("flags", "").appendChild(document.createElement("img"));
    appendCell("a", "x".repeat(100));
    expect(measureColumnContent(screen.getByTestId("grid"), columns[0], 100)).toBe(100);
  } finally { measurement.mockRestore(); }
});

test("edge scrolling is directional, bounded and inactive outside its edge zones", () => {
  expect(edgeScrollDelta(300, 0, 600, 100, 400)).toBe(0);
  expect(edgeScrollDelta(590, 0, 600, 100, 400)).toBeGreaterThan(0);
  expect(edgeScrollDelta(10, 0, 600, 100, 400)).toBeLessThan(0);
  expect(edgeScrollDelta(590, 0, 600, 399, 400)).toBe(1);
  expect(edgeScrollDelta(10, 0, 600, 1, 400)).toBe(-1);
  expect(edgeScrollDelta(590, 0, 600, 400, 400)).toBe(0);
  expect(edgeScrollDelta(10, 0, 600, 0, 400)).toBe(0);
  expect(edgeScrollDelta(610, 0, 600, 100, 400)).toBe(0);
  expect(edgeScrollDelta(590, 0, 600, 0, 0)).toBe(0);
});

test("stationary pointer near the edge keeps scrolling until cancellation without saving", async () => {
  const { preferences } = mount();
  const scroller = makeOverflow();
  pointer(screen.getByTestId("header-a"), "pointerdown", 280);
  pointer(window, "pointermove", 590);
  act(() => frame(16));
  const first = scroller.scrollLeft;
  expect(first).toBeGreaterThan(0);
  act(() => frame(33));
  expect(scroller.scrollLeft).toBeGreaterThan(first);
  expect(preferences.moveColumn).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: "Escape" });
  const stopped = scroller.scrollLeft;
  act(() => frame(50)); // A queued callback cannot act after cancellation.
  expect(scroller.scrollLeft).toBe(stopped);
  expect(preferences.moveColumn).not.toHaveBeenCalled();
  // Deliver the real jsdom MutationObserver notification within act.
  await act(async () => { await Promise.resolve(); });
});

test("reorder auto-scroll stops on drop; resize never scrolls", async () => {
  const { preferences } = mount();
  const scroller = makeOverflow();
  pointer(screen.getByTestId("separator-a"), "pointerdown", 359);
  pointer(window, "pointermove", 590);
  act(() => frame(16));
  expect(scroller.scrollLeft).toBe(0);
  pointer(window, "pointerup", 590, 0);
  pointer(screen.getByTestId("header-a"), "pointerdown", 280);
  pointer(window, "pointermove", 590);
  act(() => frame(33));
  expect(scroller.scrollLeft).toBeGreaterThan(0);
  pointer(window, "pointerup", 510, 0);
  expect(preferences.moveColumn).toHaveBeenCalledTimes(1);
  expect(preferences.moveColumn).toHaveBeenCalledWith("a", "b", "after");
  const stopped = scroller.scrollLeft;
  act(() => frame(50));
  expect(scroller.scrollLeft).toBe(stopped);
  // Deliver the real jsdom MutationObserver notification within act.
  await act(async () => { await Promise.resolve(); });
});


test("reorder frames update the ghost and drop marker without re-rendering the queue", () => {
  const { preferences } = mount();
  const before = renderCount;
  pointer(screen.getByTestId("header-a"), "pointerdown", 280);
  pointer(window, "pointermove", 410);
  act(() => frame(16));
  expect(screen.getByTestId("ghost").hidden).toBe(false);
  const firstTransform = screen.getByTestId("ghost").style.transform;
  pointer(window, "pointermove", 510);
  act(() => frame(33));
  expect(screen.getByTestId("ghost").style.transform).not.toBe(firstTransform);
  expect(renderCount).toBe(before);
  expect(preferences.moveColumn).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.getByTestId("ghost").hidden).toBe(true);
  expect(screen.getByTestId("drop").hidden).toBe(true);
  expect(preferences.moveColumn).not.toHaveBeenCalled();
});


test("viewport height fills available space without following dashboard scroll", () => {
  expect(queueViewportHeight(300, 0, 900, 900)).toBe(584);
  expect(queueViewportHeight(200, 100, 900, 900)).toBe(584);
  expect(queueViewportHeight(300, 0, 1200, 1000)).toBe(684);
  expect(queueViewportHeight(720, 0, 800, 800)).toBe(320);
  expect(queueViewportHeight(NaN, 0, 900, 900)).toBeNull();
});

test("viewport observes controls and releases its CSS height when disabled", () => {
  const attach = jest.fn();
  const Wrapper = ({ enabled }) => {
    const viewport = useQueueViewport(attach, enabled);
    return <div className="foi-grid-container" data-testid="dashboard">
      <div data-testid="controls" />
      <div ref={viewport} data-testid="viewport" />
    </div>;
  };
  const previous = global.ResizeObserver;
  const observe = jest.fn();
  const disconnect = jest.fn();
  let notify;
  global.ResizeObserver = function (callback) { notify = callback; this.observe = observe; this.disconnect = disconnect; };
  const ui = render(<Wrapper enabled={true} />);
  try {
    const node = screen.getByTestId("viewport");
    const dashboard = screen.getByTestId("dashboard");
    dashboard.getBoundingClientRect = () => ({ bottom: window.innerHeight });
    node.getBoundingClientRect = () => ({ top: 100 });
    expect(observe).toHaveBeenCalledWith(screen.getByTestId("controls"));
    expect(observe).not.toHaveBeenCalledWith(node);
    act(() => { notify(); frame(16); });
    expect(node.style.getPropertyValue("--foi-queue-viewport-height")).toBe(`${Math.max(320, window.innerHeight - 116)}px`);
    ui.rerender(<Wrapper enabled={false} />);
    expect(disconnect).toHaveBeenCalled();
    expect(node.style.getPropertyValue("--foi-queue-viewport-height")).toBe("");
  } finally { ui.unmount(); global.ResizeObserver = previous; }
});

// The real MUI scroll container can be mounted after the wrapper's effect, or
// replaced when the grid reinitializes. Model the 1256/1241px browser case.
const mockWidthObservers = () => {
  const previousResize = window.ResizeObserver;
  const previousMutation = window.MutationObserver;
  const resize = { observe: jest.fn(), disconnect: jest.fn() };
  const mutation = { observe: jest.fn(), disconnect: jest.fn() };
  window.ResizeObserver = function (callback) { resize.notify = callback; return resize; };
  window.MutationObserver = function (callback) { mutation.notify = callback; return mutation; };
  return { resize, mutation, restore: () => {
    window.ResizeObserver = previousResize;
    window.MutationObserver = previousMutation;
  } };
};
const makeMeasuredScroller = (client = 1241, outer = 1256) => {
  const grid = document.createElement("div");
  grid.className = "MuiDataGrid-root";
  Object.defineProperty(grid, "clientWidth", { value: outer });
  const scroller = document.createElement("div");
  scroller.className = "MuiDataGrid-virtualScroller";
  const size = { clientWidth: client, offsetWidth: outer, clientHeight: 500, scrollHeight: 2000 };
  for (const name of Object.keys(size)) Object.defineProperty(scroller, name, { get: () => size[name] });
  const content = document.createElement("div");
  content.className = "MuiDataGrid-virtualScrollerContent";
  scroller.appendChild(content);
  grid.appendChild(scroller);
  return { grid, scroller, content, size };
};

test("fits to a late-mounted live scroller rather than the full outer grid width", () => {
  const mocks = mockWidthObservers();
  const wrapper = document.createElement("div");
  Object.defineProperty(wrapper, "clientWidth", { value: 1256 });
  const onWidth = jest.fn();
  const stop = observeQueueViewportWidth(wrapper, onWidth);
  try {
    expect(onWidth.mock.calls).toEqual([[1256]]);
    expect(mocks.mutation.observe).toHaveBeenCalledWith(wrapper, { childList: true, subtree: true });
    const next = makeMeasuredScroller();
    wrapper.appendChild(next.grid);
    mocks.mutation.notify();
    expect(onWidth.mock.calls).toEqual([[1256], [1241]]);
    expect(mocks.resize.observe).toHaveBeenCalledWith(next.scroller);
    expect(mocks.resize.observe).toHaveBeenCalledWith(next.content);
    expect(mocks.mutation.observe).toHaveBeenCalledWith(next.scroller, { childList: true });
    expect(mocks.mutation.observe).not.toHaveBeenCalledWith(next.content, expect.anything());
    mocks.resize.notify();
    window.dispatchEvent(new Event("resize"));
    expect(onWidth).toHaveBeenCalledTimes(2);
  } finally { stop(); mocks.restore(); }
});

test("reattaches to a replacement scroller and handles scrollbar changes without redundant callbacks", () => {
  const mocks = mockWidthObservers();
  const wrapper = document.createElement("div");
  const first = makeMeasuredScroller();
  wrapper.appendChild(first.grid);
  const onWidth = jest.fn();
  const stop = observeQueueViewportWidth(wrapper, onWidth);
  try {
    expect(onWidth.mock.calls).toEqual([[1241]]);
    const replacement = makeMeasuredScroller(1256);
    replacement.size.scrollHeight = 500;
    wrapper.replaceChild(replacement.grid, first.grid);
    mocks.mutation.notify();
    expect(onWidth.mock.calls).toEqual([[1241], [1256]]);
    expect(mocks.resize.observe).toHaveBeenCalledWith(replacement.scroller);
    first.size.clientWidth = 100;
    mocks.resize.notify();
    expect(onWidth).toHaveBeenCalledTimes(2);
    replacement.size.scrollHeight = 2000; // overlay scrollbar, no classic gutter
    mocks.resize.notify();
    expect(onWidth).toHaveBeenLastCalledWith(1236);
    replacement.size.clientWidth = 1241; // classic scrollbar now occupies 15px
    mocks.resize.notify();
    expect(onWidth).toHaveBeenLastCalledWith(1241);
    mocks.resize.notify();
    expect(onWidth).toHaveBeenCalledTimes(4);
    stop();
    replacement.size.clientWidth = 1200;
    mocks.resize.notify();
    mocks.mutation.notify();
    window.dispatchEvent(new Event("resize"));
    expect(onWidth).toHaveBeenCalledTimes(4);
  } finally { stop(); mocks.restore(); }
});

test("a late scrollbar measurement updates fitted definitions without saving preferences", () => {
  const mocks = mockWidthObservers();
  const ui = mount();
  try {
    const wrapper = screen.getByTestId("grid");
    const next = makeMeasuredScroller();
    act(() => { wrapper.appendChild(next.grid); mocks.mutation.notify(); });
    expect(result.viewportWidth).toBe(1241);
    expect(result.gridColumns.reduce((sum, column) => sum + column.width, 0)).toBe(1241);
    expect(ui.preferences.resizeColumns).not.toHaveBeenCalled();
    expect(ui.preferences.resizeColumn).not.toHaveBeenCalled();
    expect(ui.preferences.moveColumn).not.toHaveBeenCalled();
    const definitions = result.gridColumns;
    act(() => mocks.resize.notify());
    expect(result.gridColumns).toBe(definitions);
  } finally { ui.unmount(); mocks.restore(); }
});


test("auto-fit considers the longest unmounted row without creating grid cells", () => {
  const { preferences } = mount({}, { rows: [{ a: "short" }, { a: "x".repeat(20) }] });
  const measurement = mockIntrinsicWidths();
  try {
    appendCell("a", "short");
    fireEvent.doubleClick(screen.getByTestId("separator-a"), { button: 0, clientX: 359 });
    expect(preferences.resizeColumns).toHaveBeenCalledTimes(1);
    expect(preferences.resizeColumns).toHaveBeenCalledWith({ a: 213, b: 87 });
    expect(screen.getByTestId("grid").querySelectorAll('.MuiDataGrid-cell[data-field="a"]')).toHaveLength(1);
    expect(document.querySelector('div[aria-hidden="true"][style*="-100000px"]')).toBeNull();
  } finally { measurement.mockRestore(); }
});

test("auto-fit uses the latest loaded page after a scope change", () => {
  const { preferences, sort, rerender } = mount({}, { rows: [{ a: "x".repeat(25) }] });
  const measurement = mockIntrinsicWidths();
  try {
    appendCell("a", "short");
    rerender(<Harness preferences={preferences} scope="intake:All" sort={sort} rows={[{ a: "x".repeat(15) }]} />);
    fireEvent.doubleClick(screen.getByTestId("separator-a"), { button: 0, clientX: 359 });
    expect(preferences.resizeColumns).toHaveBeenCalledTimes(1);
    expect(preferences.resizeColumns).toHaveBeenCalledWith({ a: 163, b: 137 });
  } finally { measurement.mockRestore(); }
});

test("auto-fit does not persist widths while new rows are loading", () => {
  const { preferences } = mount({}, { rows: [{ a: "x".repeat(25) }], rowsLoading: true });
  const measurement = mockIntrinsicWidths();
  try {
    appendCell("a", "short");
    fireEvent.doubleClick(screen.getByTestId("separator-a"), { button: 0, clientX: 359 });
    fireEvent.keyDown(screen.getByTestId("header-a"), { altKey: true, shiftKey: true, key: "End" });
    expect(preferences.resizeColumns).not.toHaveBeenCalled();
  } finally { measurement.mockRestore(); }
});

test("offscreen text uses actual getter and formatter values rather than raw objects", () => {
  const row = { firstName: "Alex", lastName: "Example", amount: 0, object: { hidden: "not displayable" } };
  expect(getQueueAutoFitText({ field: "applicantName", valueGetter: p => `${p.row.lastName}, ${p.row.firstName}` }, row)).toBe("Example, Alex");
  expect(getQueueAutoFitText({ field: "amount", valueFormatter: p => `$${p.value}` }, row)).toBe("$0");
  expect(getQueueAutoFitText({ field: "amount" }, row)).toBe("0");
  expect(getQueueAutoFitText({ field: "object" }, row)).toBeNull();
  expect(getQueueAutoFitText({ field: "missing" }, row)).toBeNull();
});

test("offscreen display accessors preserve custom IDs and actions without invoking renderCell", () => {
  const renderCell = jest.fn(() => { throw new Error("do not call renderer"); });
  expect(getQueueAutoFitText({ field: "axisRequestId", autoFitValue: p => p.row.idNumber, renderCell }, { idNumber: "PD-2026-123" })).toBe("PD-2026-123");
  expect(getQueueAutoFitText({ field: "goToRecords", autoFitValue: () => "Go to records", renderCell }, {})).toBe("Go to records");
  expect(getQueueAutoFitText({ field: "flags", renderCell }, { flags: "unexpected" })).toBeNull();
  expect(renderCell).not.toHaveBeenCalled();
});

test("a malformed offscreen value is skipped and does not affect other rows or fields", () => {
  const column = { field: "a", valueGetter: p => p.row.a.trim() };
  expect(getQueueAutoFitText(column, { a: null })).toBeNull();
  expect(getQueueAutoFitText(column, { a: " valid ", b: "irrelevant" })).toBe("valid");
});

test("auto-fit skips a failing formatter and can still measure subsequent rows", () => {
  const column = { field: "amount", valueFormatter: ({ value }) => {
    if (value === null) throw new Error("unreadable value");
    return `$${value}`;
  } };
  expect(getQueueAutoFitText(column, { amount: null })).toBeNull();
  expect(getQueueAutoFitText(column, { amount: 42 })).toBe("$42");
});
