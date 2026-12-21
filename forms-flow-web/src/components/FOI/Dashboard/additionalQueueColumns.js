import { getDaysLeft, getLDD, getReceivedDate, getRecordsDue } from "./utils";

// These values are already present in the dashboard payload. Only opt in per
// catalog, and never send a new sorting key to a server-side grid.
const definitions = {
  DueDateValue: ["LDD", params => params.row.currentState ? getLDD(params) : ""],
  receivedDate: ["RECEIVED DATE", params => params.row.receivedDateUF ? getReceivedDate(params) : ""],
  DaysLeftValue: ["DAYS LEFT", params => params.row.currentState ? getDaysLeft(params) : ""],
  cfrduedate: ["CFR DUE", params => params.row.currentState ? getRecordsDue(params) : ""],
  notificationType: ["EVENT TYPE", params => params.row.notificationType ?? ""]
};

const fieldsByCatalog = new Map([
  ["intake", ["DueDateValue"]],
  ["processing", ["DueDateValue"]],
  ["flex", ["DueDateValue"]],
  ["ministry", ["receivedDate", "DaysLeftValue"]],
  ["iaoEvent", ["notificationType"]],
  ["ministryEvent", ["notificationType"]],
  ["iaoAdvancedIntake", ["DueDateValue", "cfrduedate", "DaysLeftValue"]],
  ["iaoAdvancedProcessing", ["DueDateValue", "cfrduedate", "receivedDate"]],
  ["iaoAdvancedFlex", ["DueDateValue", "receivedDate"]],
  ["ministryAdvanced", ["receivedDate", "DaysLeftValue"]]
]);

export function additionalQueueColumns(key, renderCell) {
  return (fieldsByCatalog.get(key) || []).map(field => {
    const [headerName, valueGetter] = definitions[field];
    return {
      field, headerName, valueGetter, headerAlign: "left", flex: 1,
      hideByDefault: true, sortable: false, filterable: false,
      ...(renderCell && { renderCell, cellClassName: "foi-advanced-search-result-cell" })
    };
  });
}
