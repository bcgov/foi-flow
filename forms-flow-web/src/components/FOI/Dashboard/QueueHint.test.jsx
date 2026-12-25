import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueueCellText, QueueIdHint } from "./QueueHint";
import QueueColumnSettings from "./QueueColumnSettings";
import { useQueueColumnFilters } from "./QueueColumnFilters";

const waitForHint = () => act(() => { jest.advanceTimersByTime(650); });
const tip = () => screen.queryByRole("tooltip");
const measure = (node, width = 100, height = 20) => {
  node.getBoundingClientRect = () => ({ top: 40, left: 10, width: 100, height: 20, bottom: 60, right: 110 });
  Object.defineProperties(node, {
    clientWidth: { configurable: true, value: 100 }, scrollWidth: { configurable: true, value: width },
    clientHeight: { configurable: true, value: 20 }, scrollHeight: { configurable: true, value: height }
  });
};
const hover = node => {
  fireEvent.mouseOver(node);
  waitForHint();
};

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

test.each([[100, 20, false], [151, 20, true], [100, 40, true]])(
  "ordinary text only previews actual overflow (%i by %i)", (width, height, visible) => {
    render(<QueueCellText text="Analyst, Example" />);
    const cell = screen.getByText("Analyst, Example");
    measure(cell, width, height);
    expect(cell).not.toHaveAttribute("title");
    hover(cell);
    if (visible) expect(tip()).toHaveTextContent("Analyst, Example");
    else expect(tip()).toBeNull();
  }
);

test("unchanged request hints skip range formatting and accept new details for the same ID", () => {
  const range = jest.spyOn(Date.prototype, "toLocaleDateString");
  try {
    const hint = (description, to) =>
      <QueueIdHint idNumber="ID-1" description={description} from="2025-02-01" to={to} cellFocused />;
    const view = render(hint("Original", "2025-03-01"));
    expect(range).toHaveBeenCalled();
    range.mockClear();
    view.rerender(hint("Original", "2025-03-01"));
    expect(range).not.toHaveBeenCalled();
    view.rerender(hint("Updated", "2025-04-01"));
    measure(screen.getByText("ID-1"));
    waitForHint();
    expect(tip()).toHaveTextContent("Updated");
    expect(tip()).toHaveTextContent(new Date("2025-04-01").toLocaleDateString());
    expect(tip()).not.toHaveTextContent("Original");
  } finally {
    range.mockRestore();
  }
});

test("ordinary cell hints track focus, text and layout changes in a reused cell", () => {
  const view = render(<QueueCellText text="Before" />);
  const cell = screen.getByText("Before");
  measure(cell, 150);
  view.rerender(<QueueCellText text="Before" cellFocused />);
  waitForHint();
  expect(tip()).toHaveTextContent("Before");
  view.rerender(<QueueCellText text="After" cellFocused className="wrapped" />);
  expect(cell).toHaveClass("wrapped");
  expect(cell).toHaveTextContent("After");
  expect(tip()).toHaveTextContent("After");
  view.rerender(<QueueCellText text="After" className="wrapped" />);
  waitForHint();
  expect(tip()).toBeNull();
});

test("request ID includes the whole ID, description and date range even when the ID fits", () => {
  const from = new Date(2026, 0, 3);
  const to = new Date(2026, 1, 4);
  render(<QueueIdHint idNumber="ABC-2026-000001" description="Meeting minutes" from={from} to={to} />);
  const cell = screen.getByText("ABC-2026-000001");
  measure(cell);
  hover(cell);
  expect(tip()).toHaveTextContent("ABC-2026-000001");
  expect(tip()).toHaveTextContent("Meeting minutes");
  expect(tip()).toHaveTextContent(from.toLocaleDateString() + " to " + to.toLocaleDateString());
  expect(cell).not.toHaveAttribute("title");
  fireEvent.keyDown(document, { key: "Escape" });
  waitForHint();
  expect(tip()).toBeNull();
});

test("missing details and malformed dates do not produce a blank or misleading popup", () => {
  render(<QueueIdHint idNumber="ABC-2026-000002" description={null} from="bad" to="2026-01-01" />);
  const cell = screen.getByText("ABC-2026-000002");
  measure(cell);
  hover(cell);
  expect(tip()).toBeNull();
  fireEvent.mouseLeave(cell);
  waitForHint();
  measure(cell, 130);
  hover(cell);
  expect(tip().textContent).toBe("ABC-2026-000002");
});

test("grid focus reveals the preview and moving to another row drops the old text", () => {
  const view = render(<QueueIdHint key="row1" idNumber="ID-1" description="Original" cellFocused />);
  const cell = screen.getByText("ID-1");
  measure(cell);
  expect(cell).not.toHaveAttribute("tabindex");
  waitForHint();
  expect(tip()).toHaveTextContent("Original");
  view.rerender(<QueueIdHint key="row2" idNumber="ID-2" description="Other" />);
  waitForHint();
  expect(tip()).toBeNull();
});

test.each(["Escape", "Close"])("the full request preview focuses the scroll area and returns to the button on %s", close => {
  const row = jest.fn();
  const description = "First line\n" + "Long description. ".repeat(120) + "Last line";
  const from = new Date(2026, 0, 3);
  const to = new Date(2026, 1, 4);
  render(<div onClick={row} onKeyDown={row}>
    <QueueIdHint idNumber="ID-1" description={description} from={from} to={to} cellFocused />
  </div>);
  measure(screen.getByText("ID-1"));
  waitForHint();
  expect(tip()).toBeVisible();
  const button = screen.getByRole("button", { name: "Preview request ID-1" });
  act(() => button.focus());
  fireEvent.keyDown(button, { key: "Enter" });
  fireEvent.click(button);
  waitForHint();
  expect(tip()).toBeNull();
  expect(screen.getByRole("dialog", { name: "ID-1" })).toBeVisible();
  const content = screen.getByRole("region", { name: "Request description" });
  expect(content).toHaveFocus();
  expect(content).toHaveStyle({ overflowY: "auto" });
  expect(content.textContent).toContain(description);
  expect(content).toHaveTextContent(from.toLocaleDateString() + " to " + to.toLocaleDateString());
  if (close === "Escape") fireEvent.keyDown(content, { key: "Escape" });
  else fireEvent.click(screen.getByRole("button", { name: "Close" }));
  waitForHint();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(button).toHaveFocus();
  expect(row).not.toHaveBeenCalled();
});

test("only a focused ID with a description offers the action, and revisiting it restores the hint", () => {
  const id = (focused, text = "Minutes") => <QueueIdHint idNumber="ID-1" description={text} cellFocused={focused} />;
  const view = render(id(false));
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(id(true, "   "));
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(id(true));
  measure(screen.getByText("ID-1"));
  const button = screen.getByRole("button");
  act(() => button.focus());
  waitForHint();
  expect(tip()).toBeNull();
  view.rerender(id(false));
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(id(true));
  waitForHint();
  expect(tip()).toHaveTextContent("Minutes");
});

test("quick pointer movement cancels a pending preview", () => {
  render(<QueueIdHint idNumber="ABC" description="Do not flash" />);
  const cell = screen.getByText("ABC");
  measure(cell);
  fireEvent.mouseOver(cell);
  fireEvent.mouseLeave(cell);
  waitForHint();
  expect(tip()).toBeNull();
});

function QueueToolbar({ onToggleWorkspace }) {
  const { filterControl } = useQueueColumnFilters({
    enabled: true, account: "example", queueKey: "intake", requestFilter: "myRequests", onPageChange: () => {}
  });
  return <QueueColumnSettings columns={[{ field: "axisRequestId" }]} preferences={{ canPersist: true }}
    workspaceSummary="My Requests" summaryIsHeading filterControl={filterControl}
    onToggleWorkspace={onToggleWorkspace} />;
}

test("filters and their summary follow the queue name, with view controls together", () => {
  const toggle = jest.fn();
  render(<QueueToolbar onToggleWorkspace={toggle} />);
  const heading = screen.getByRole("heading", { name: "My Requests" });
  const filters = screen.getByText("Filters").closest("button");
  expect(heading.nextElementSibling).toBe(filters);
  measure(filters);
  fireEvent.click(filters);
  fireEvent.click(screen.getByLabelText("Personal"));
  fireEvent.click(screen.getByText("Apply filters"));
  waitForHint();
  const summary = screen.getByRole("button", { name: "Remove Personal" });
  expect(summary.closest(".foi-filter-choice")).toHaveTextContent("Personal");
  expect(summary).not.toHaveAttribute("title");
  expect(filters.nextElementSibling).toContainElement(summary);
  expect(filters.nextElementSibling).toContainElement(screen.getByText("Clear filters"));
  const expand = screen.getByText("Expand queue").closest("button");
  expect(expand.nextElementSibling).toHaveTextContent("Columns");
  fireEvent.click(expand);
  expect(toggle).toHaveBeenCalledTimes(1);
});
