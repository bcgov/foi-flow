// Search result catalogs contain only existing user-facing fields. Keep
// internal sorting helpers outside the preference model, without changing IDs.
export const buildSearchResultCatalog = (columns) => columns
  .filter(column => column.hide !== true)
  .map(column => ({ ...column,
    ...(["flags", "axisRequestId", "axisrequestid", "requestnumber", "goToRecords"].includes(column.field) && { hideable: false }),
    ...(column.field === "goToRecords" && { headerName: "RECORDS", sortable: false, filterable: false, autoFitValue: () => "Go to records" })
  }));

export const getSearchHelperColumns = columns => columns.filter(column => column.hide === true);

export const searchResultVisibility = (visibility, helpers) => ({ ...visibility,
  ...Object.fromEntries(helpers.map(column => [column.field, false])) });
