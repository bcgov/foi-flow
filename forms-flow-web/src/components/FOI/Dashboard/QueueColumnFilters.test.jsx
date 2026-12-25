import { queueColumnParams } from "../../../constants/FOI/queueFlags";
import React from "react";
import { act, fireEvent, render, within } from "@testing-library/react";
import { useQueueColumnFilters } from "./QueueColumnFilters";

function Harness({ flagsEnabled = false, enabled = true, account = "one", queueKey = "intake", requestFilter = "All", onPageChange }) {
  const { filterControl, columnFilters } = useQueueColumnFilters({
    flagsEnabled, enabled, account, queueKey, requestFilter, onPageChange
  });
  return <>{filterControl}<span data-testid="params">{JSON.stringify(columnFilters)}</span></>;
}

const selected = view => JSON.parse(view.getByTestId("params").textContent);
const open = view => {
  const button = view.getByText(/^Filters/).closest("button");
  button.getBoundingClientRect = () => ({ top: 10, left: 10, width: 80, height: 32, bottom: 42, right: 90 });
  fireEvent.click(button);
};
const check = (view, text) => fireEvent.click(view.getByLabelText(text));

test("multiple states and a type are applied together on page one, then cleared", () => {
  const page = jest.fn();
  const view = render(<Harness onPageChange={page} />);
  open(view);
  check(view, /call for records$/i);
  check(view, /^records review$/i);
  check(view, "Personal");
  expect(page).not.toHaveBeenCalled();
  expect(selected(view)).toEqual({ states: [], types: [] });
  fireEvent.click(view.getByText("Apply filters"));
  expect(page).toHaveBeenCalledWith(0);
  expect(selected(view).states.map(s => s.toLowerCase())).toEqual(["call for records", "records review"]);
  expect(selected(view).types).toEqual(["Personal"]);
  expect(view.getByText("Filters (3)")).toBeInTheDocument();
  fireEvent.click(view.getByText("Clear filters"));
  expect(selected(view)).toEqual({ states: [], types: [] });
  expect(page).toHaveBeenCalledTimes(2);
});

test("cancel discards draft changes without paging", () => {
  const page = jest.fn();
  const view = render(<Harness onPageChange={page} queueKey="ministry" />);
  open(view);
  expect(view.getByText("Request State")).toBeInTheDocument();
  check(view, "General");
  fireEvent.click(view.getByText("Cancel"));
  expect(selected(view).types).toEqual([]);
  expect(page).not.toHaveBeenCalled();
});

test.each([{ account: "two" }, { queueKey: "ministry" }, { requestFilter: "myRequests" }, { enabled: false }])(
  "other scopes start clean and only the original user can restore their view %j", props => {
    const page = jest.fn();
    const view = render(<Harness onPageChange={page} />);
    open(view);
    check(view, "General");
    fireEvent.click(view.getByText("Apply filters"));
    expect(selected(view).types).toEqual(["General"]);
    view.rerender(<Harness {...props} onPageChange={page} />);
    expect(selected(view).types).toEqual([]);
    view.rerender(<Harness onPageChange={page} />);
    expect(selected(view).types).toEqual(props.account ? [] : ["General"]);
    expect(page).toHaveBeenCalledTimes(1);
  }
);

test("the control is absent for an unsupported API or queue", () => {
  const view = render(<Harness enabled={false} />);
  expect(view.queryByText("Filters")).toBeNull();
});

// jsdom does not measure text. Drive the same observer used for grid
// expansion, zoom and font changes, with independently sized controls.
function measureSummary(view, width) {
  const row = view.getByRole("group", { name: "Applied filters" });
  const size = (element, w) => {
    element.getBoundingClientRect = () => ({ width: w, height: 28, left: 0, right: w, top: 0, bottom: 28 });
  };
  row.style.columnGap = "6px";
  size(row, width);
  size(row.querySelector(".foi-filter-clear"), 90);
  row.querySelectorAll(".foi-filter-choice").forEach(el => size(el, 88));
  row.querySelectorAll(".foi-filter-sample").forEach((el, i) => size(el, 60 + i * 8));
  return row;
}

test("removable choices fill the row and resize without changing the applied query", () => {
  const original = window.ResizeObserver;
  let resize;
  let frame;
  const request = jest.spyOn(window, "requestAnimationFrame").mockImplementation(callback => {
    frame = callback;
    return 42;
  });
  const cancel = jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const flush = () => act(() => {
    const run = frame;
    frame = null;
    run();
  });
  const disconnect = jest.fn();
  window.ResizeObserver = class {
    constructor(callback) { resize = callback; }
    observe() {}
    disconnect() { disconnect(); }
  };
  try {
    const page = jest.fn();
    const view = render(<Harness onPageChange={page} />);
    open(view);
    ["Call For Records", "Deduplication", "Intake in Progress", "On Hold", "Personal"].forEach(name => check(view, name));
    fireEvent.click(view.getByText("Apply filters"));
    const before = selected(view);
    const row = measureSummary(view, 560); // Five 88px tags, five gaps and Clear filters.
    const remove = () => within(row).queryAllByRole("button", { name: /^Remove / });
    act(() => resize());
    flush();
    expect(remove()).toHaveLength(5);
    expect(view.queryByText(/more$/)).toBeNull();
    remove()[4].focus();
    // No synchronous layout or focus changes during observer delivery.
    // A burst of notifications should use only the final width.
    request.mockClear();
    measureSummary(view, 344);
    act(() => resize());
    measureSummary(view, 559);
    act(() => resize());
    expect(request).toHaveBeenCalledTimes(1);
    expect(remove()).toHaveLength(5);
    expect(remove()[4]).toHaveFocus();
    flush();
    expect(remove()).toHaveLength(4);
    expect(view.getByText("Filters (5)")).toHaveFocus();
    expect(view.getByText("+1 more")).toBeVisible();
    measureSummary(view, 344);
    act(() => resize());
    flush();
    expect(remove()).toHaveLength(2);
    expect(view.getByText("+3 more")).toBeVisible();
    view.getByText("+3 more").focus();
    measureSummary(view, 560);
    act(() => resize());
    flush();
    expect(view.getByText("Filters (5)")).toHaveFocus();
    expect(remove()).toHaveLength(5);
    expect(selected(view)).toEqual(before);
    expect(page).toHaveBeenCalledTimes(1);
    fireEvent.click(view.getByRole("button", { name: "Remove Deduplication" }));
    expect(selected(view).states).toEqual(["Call For Records", "Intake in Progress", "On Hold"]);
    expect(selected(view).types).toEqual(["Personal"]);
    expect(page.mock.calls).toEqual([[0], [0]]);
    cancel.mockClear();
    act(() => resize());
    view.unmount();
    expect(cancel).toHaveBeenCalledWith(42);
    expect(disconnect).toHaveBeenCalled();
  } finally {
    request.mockRestore();
    cancel.mockRestore();
    window.ResizeObserver = original;
  }
});

test("mixed overflow accounts for the actual label widths and keeps the preview scoped to hidden choices", async () => {
  const view = render(<Harness onPageChange={jest.fn()} />);
  open(view);
  ["Open", "Records Review", "General", "Personal"].forEach(name => check(view, name));
  fireEvent.click(view.getByText("Apply filters"));
  const row = measureSummary(view, 345);
  const chips = row.querySelectorAll(".foi-filter-choice");
  chips[0].getBoundingClientRect = () => ({ width: 50 });
  chips[1].getBoundingClientRect = () => ({ width: 135 });
  fireEvent(window, new Event("resize"));
  const more = view.getByRole("button", { name: "+3 more" });
  expect(view.getByRole("button", { name: "Remove Open" })).toBeVisible();
  expect(view.queryByRole("button", { name: "Remove Records Review" })).toBeNull();
  more.getBoundingClientRect = () => ({ top: 12, left: 8, width: 60, height: 28, bottom: 40, right: 68 });
  fireEvent.mouseOver(more);
  const tip = await view.findByRole("tooltip");
  expect(within(tip).getAllByRole("listitem").map(el => el.textContent))
    .toEqual(["Records Review", "General", "Personal"]);
  fireEvent.click(more);
  expect(within(view.getByRole("dialog")).getAllByRole("checkbox", { checked: true })).toHaveLength(4);
});

test("only the count and clear action may wrap when the last removable tag no longer fits", () => {
  const page = jest.fn();
  const view = render(<Harness onPageChange={page} />);
  open(view);
  check(view, "General");
  fireEvent.click(view.getByText("Apply filters"));
  const row = measureSummary(view, 184); // 88px tag + 6px gap + 90px clear.
  const resize = width => {
    measureSummary(view, width);
    fireEvent(window, new Event("resize"));
  };
  resize(184);
  expect(row).not.toHaveAttribute("data-compact");
  expect(view.getByRole("button", { name: "Remove General" })).toBeVisible();
  resize(155);
  expect(row).toHaveAttribute("data-compact", "true");
  expect(view.getByRole("button", { name: "1 selected" })).toBeVisible();
  expect(view.getByRole("button", { name: "Clear filters" })).toBeVisible();
  resize(184);
  expect(row).not.toHaveAttribute("data-compact");
  expect(view.getByRole("button", { name: "Remove General" })).toBeVisible();
  expect(page).toHaveBeenCalledTimes(1);
  resize(155);
  fireEvent.click(view.getByRole("button", { name: "Clear filters" }));
  expect(selected(view)).toEqual({ states: [], types: [] });
  expect(view.queryByRole("group", { name: "Applied filters" })).toBeNull();
  expect(view.getByText("Filters")).toHaveFocus();
});

test("large selections have an alphabetical preview and reopen with all choices intact", async () => {
  const view = render(<Harness onPageChange={jest.fn()} />);
  open(view);
  const dialog = view.getByRole("dialog", { name: "Filter requests" });
  expect(within(dialog).queryByText("Filter requests")).toBeNull();
  const group = within(dialog).getByRole("group", { name: "Current State" });
  fireEvent.click(within(group).getByText("Select all"));
  const count = within(group).getAllByRole("checkbox").length;
  expect(count).toBeGreaterThan(10);
  fireEvent.click(view.getByText("Apply filters"));
  measureSummary(view, 155);
  fireEvent(window, new Event("resize"));
  const summary = view.getByText(count + " selected");
  summary.getBoundingClientRect = () => ({ top: 12, left: 8, width: 150, height: 32, bottom: 44, right: 158 });
  fireEvent.mouseOver(summary);
  const tip = await view.findByRole("tooltip");
  const labels = within(tip).getAllByRole("listitem").map(item => item.textContent);
  expect(labels).toEqual([...selected(view).states].sort((a, b) => a.localeCompare(b)));
  fireEvent.click(summary);
  expect(within(view.getByRole("group", { name: "Current State" }))
    .getAllByRole("checkbox", { checked: true })).toHaveLength(count);
});

test("state search changes the draft only and a group clear keeps the other group", () => {
  const page = jest.fn();
  const view = render(<Harness onPageChange={page} />);
  open(view);
  check(view, "Open");
  const search = view.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "on hold" } });
  fireEvent.click(view.getByText("Select matches"));
  fireEvent.change(search, { target: { value: "unknown xyz" } });
  expect(view.getByText("No matching states")).toBeInTheDocument();
  fireEvent.change(search, { target: { value: "" } });
  const type = within(view.getByRole("group", { name: "Type" }));
  fireEvent.click(type.getByText("Select all"));
  fireEvent.click(type.getByText("Clear"));
  check(view, "Personal");
  expect(page).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Apply filters"));
  expect(selected(view).states).toEqual(expect.arrayContaining(["Open", "On Hold", "On Hold - Other"]));
  fireEvent.click(view.getByRole("button", { name: "Remove Personal" }));
  expect(selected(view).types).toEqual([]);
  expect(selected(view).states).toHaveLength(3);
  expect(page.mock.calls).toEqual([[0], [0]]);
});

test("older API retains state and type controls without unsupported flags", () => {
  const view = render(<Harness />);
  open(view);
  expect(view.queryByLabelText("Restricted")).toBeNull();
  expect(view.getByLabelText("Personal")).toBeInTheDocument();
});

test.each(["ministry", "intake"])("%s flags combine with type, cancel, chip removal and clear", queueKey => {
  const page = jest.fn();
  const view = render(<Harness queueKey={queueKey} flagsEnabled onPageChange={page} />);
  open(view);
  const choose = (label, value) => fireEvent.change(view.getByLabelText(label), { target: { value } });
  choose("OIPC Review", "true");
  fireEvent.click(view.getByText("Cancel"));
  expect(page).not.toHaveBeenCalled();
  open(view);
  expect(view.getByLabelText("OIPC Review").value).toBe("");
  choose("OIPC Review", "true");
  choose("Phased Release", "false");
  choose("Restricted", "true");
  check(view, "Personal");
  fireEvent.click(view.getByText("Apply filters"));
  expect(page).toHaveBeenCalledWith(0);
  expect(view.getByText("Filters (4)")).toBeInTheDocument();
  expect(queueColumnParams(selected(view))).toEqual({
    queueOipc: "true", queuePhased: "false", queueRestricted: "true", queueTypes: ["Personal"]
  });
  const removeRestricted = view.getByRole("button", { name: "Remove Restricted: Yes" });
  const chip = removeRestricted.closest(".foi-filter-choice");
  expect(chip).toHaveTextContent("Restricted: Yes");
  expect(removeRestricted).toHaveTextContent(/^×$/);
  fireEvent.click(chip);
  expect(selected(view).queueRestricted).toBe(true);
  expect(page).toHaveBeenCalledTimes(1);
  fireEvent.click(removeRestricted);
  expect(view.getByText("Filters (3)")).toHaveFocus();
  expect(queueColumnParams(selected(view))).not.toHaveProperty("queueRestricted");
  fireEvent.click(view.getByText("Clear filters"));
  expect(queueColumnParams(selected(view))).toEqual({});
});
