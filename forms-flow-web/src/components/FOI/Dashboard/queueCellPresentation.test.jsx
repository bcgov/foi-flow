import React from "react";
import { render, screen } from "@testing-library/react";
import { decorateQueueCell, queueStripeClass } from "./queueCellPresentation";

test("renders the whole formatted value without an arbitrary character limit", () => {
  const column = decorateQueueCell({ field: "applicantName" });
  render(column.renderCell({ value: "raw", formattedValue: "Alexandra Thompson" }));
  const label = screen.getByText("Alexandra Thompson");
  expect(label).not.toHaveAttribute("title");
  expect(label.classList.contains("foi-queue-cell-wrap")).toBe(true);
});
test.each([
  ["extensions", 0],
  ["requestpagecount", 0],
  ["requestpagecount", 28],
  ["recordspagecount", 0],
  ["DaysLeftValue", -56],
  ["DaysLeftValue", 7],
])("aligns %s with its header and displays %i without wrapping", (field, value) => {
  const column = decorateQueueCell({ field });
  expect(column.align).toBe("left");
  expect(column.headerAlign).toBe(column.align);
  expect(column.cellClassName({})).toContain("foi-queue-cell-numeric");
  render(column.renderCell({ value }));
  expect(screen.getByText(String(value)).classList.contains("foi-queue-cell-wrap")).toBe(false);
});
test("keeps the specified alignment on non-numeric columns", () => {
  const column = decorateQueueCell({ field: "flags", align: "center", headerAlign: "center" });
  expect(column.align).toBe("center");
  expect(column.headerAlign).toBe("center");
});
test("preserves special renderers and existing cell classes", () => {
  const renderCell = jest.fn();
  const column = decorateQueueCell({ field: "requestpagecount", renderCell, cellClassName: () => "original" });
  expect(column.renderCell).toBe(renderCell);
  expect(column.cellClassName({})).toBe("original foi-queue-cell-numeric");
});
test("stripes alternate logical rows without overriding special state and assignment colors", () => {
  expect(queueStripeClass({ index: 1, state: "open" })).toBe("foi-queue-stripe");
  expect(queueStripeClass({ index: 2, state: "open" })).toBe("");
  for (const state of ["unopened", "intakeinprogress", "callforrecords-selectdivision", "rejected"]) {
    expect(queueStripeClass({ index: 1, state })).toBe("");
  }
  expect(queueStripeClass({ index: 1, state: "open", stateClass: "flex--open" })).toBe("");
  expect(queueStripeClass({ index: 1, state: "open", unassignedClass: "not-assigned" })).toBe("");
});
test("OI publication status and assignee values use the normal wrapping rules", () => {
  for (const field of ["publicationStatus", "assignedTo", "applicantType"]) {
    const element = decorateQueueCell({ field }).renderCell({ value: "A longer display value" });
    expect(element.props.className).toContain("foi-queue-cell-wrap");
    expect(element.props.text).toBe("A longer display value");
  }
});
