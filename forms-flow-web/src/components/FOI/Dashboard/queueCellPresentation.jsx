import React from "react";
import { QueueCellText } from "./QueueHint";

const wrappedFields = new Set(["applicantName", "onBehalfFormatted", "applicantcategory", "currentState", "assignedToFormatted", "requestType", "publicationStatus", "assignedTo", "applicantType", "ministryAssignedToFormatted", "creatorFormatted", "userFormatted"]);
const numericFields = new Set(["requestpagecount", "recordspagecount", "extensions", "DaysLeftValue"]);

// Leave custom renderers (flags, ministry tooltips, ID, page-count details)
// intact. For ordinary values, use the same formatted value MUI displays,
// and let CSS clip by actual available pixels instead of slicing strings.
export const hasNumericColumns = columns => columns.some(column => numericFields.has(column.field));

export const decorateQueueCell = (column, numericAlignment = "left") => {
  const side = numericAlignment === "right" ? "right" : "left";
  const numeric = numericFields.has(column.field);
  const wrap = wrappedFields.has(column.field);
  const original = column.cellClassName;
  return {
    ...column,
    ...(numeric && { align: side, headerAlign: side }),
    cellClassName: (params) => [typeof original === "function" ? original(params) : original,
      numeric && "foi-queue-cell-numeric", numeric && side === "right" && "foi-queue-cell-right",
      column.field === "flags" && "foi-queue-cell-flags"].filter(Boolean).join(" "),
    renderCell: column.renderCell || ((params) => {
      const value = params.formattedValue ?? params.value;
      const text = value == null ? "" : String(value);
      return <QueueCellText key={params.id} text={text} cellFocused={params.hasFocus}
        className={wrap ? "foi-queue-cell-value foi-queue-cell-wrap" : "foi-queue-cell-value"} />;
    })
  };
};

// Existing meaningful row backgrounds take precedence over ordinary stripes.
// The index comes from MUI, not the DOM, so virtualized rows retain parity.
const highlightedStates = new Set(["unopened", "intakeinprogress", "callforrecords-selectdivision", "rejected"]);
export const queueStripeClass = ({ index, state, stateClass, unassignedClass }) =>
  Number.isInteger(index) && index % 2 === 1 && !highlightedStates.has(state) &&
  !stateClass && !unassignedClass ? "foi-queue-stripe" : "";
