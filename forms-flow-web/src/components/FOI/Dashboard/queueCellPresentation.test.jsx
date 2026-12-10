import React from "react";
import { render, screen } from "@testing-library/react";
import { decorateQueueCell, queueStripeClass } from "./queueCellPresentation";

test("renders the whole formatted value without an arbitrary character limit", () => {
  const column = decorateQueueCell({ field: "applicantName" });
  render(column.renderCell({ value: "raw", formattedValue: "Alexandra Thompson" }));
  const label = screen.getByText("Alexandra Thompson");
  expect(label.title).toBe("Alexandra Thompson");
  expect(label.classList.contains("foi-queue-cell-wrap")).toBe(true);
});
test("keeps numeric zero visible and aligns numbers without wrapping", () => {
  const column = decorateQueueCell({ field: "extensions" });
  expect(column.align).toBe("right");
  render(column.renderCell({ value: 0 }));
  expect(screen.getByText("0").classList.contains("foi-queue-cell-wrap")).toBe(false);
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


test("OI page counts are numeric and retain zero values", () => {
  const column = decorateQueueCell({ field: "recordspagecount" });
  expect(column.align).toBe("right");
  render(column.renderCell({ value: 0 }));
  expect(screen.getByText("0").classList.contains("foi-queue-cell-wrap")).toBe(false);
});
test("OI publication status and assignee values use the normal wrapping rules", () => {
  for (const field of ["publicationStatus", "assignedTo", "applicantType"]) {
    const element = decorateQueueCell({ field }).renderCell({ value: "A longer display value" });
    expect(element.props.className).toContain("foi-queue-cell-wrap");
    expect(element.props.title).toBe("A longer display value");
  }
});
