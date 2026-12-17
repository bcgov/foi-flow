import { additionalQueueColumns } from "../additionalQueueColumns";
import React from "react";
import { getIDNumber, cellTooltipRender, LightTooltip } from "../utils";

// Render actual content, not a permanently truncated 25-character preview.
// The shared layout CSS handles truncation or two-line wrapping by width.
export const renderEventContent = (params) => {
  const text = params.row?.notification ?? "";
  return <LightTooltip placement="bottom-start" title={<div style={{ whiteSpace: "pre-line" }}>{text}</div>}>
    <span className="table-cell-truncate foi-queue-cell-wrap">{text}</span>
  </LightTooltip>;
};


  const EventQueueIAOColumns = [

    {
      field: "createdat",
      headerName: "DATE | TIME STAMP",
      // width: 200,
      flex: 1,
      headerAlign: "left",
    },
    {
      field: "axisRequestId",
      hideable: false,
      headerName: "ID NUMBER",
      headerAlign: "left",
      // width: 160,
      flex: 1,
      autoFitValue: getIDNumber,
      renderCell: cellTooltipRender
    },
    {
      field: "creatorFormatted",
      headerName: "FROM",
      headerAlign: "left",
      // width: 160,
      flex: 1,
    },
    {
      field: "userFormatted",
      headerName: "TO",
      headerAlign: "left",
      // width: 160,
      flex: 1,
    },
    {
      field: "assignedToFormatted",
      headerName: "ASSIGNEE",
      headerAlign: "left",
      // width: 160,
      flex: 1,
    },

    {
      field: "notification",
      headerName: "CONTENT",
      headerAlign: "left",
      // width: 300,
      flex: 1,
     renderCell: renderEventContent
    },
    ...additionalQueueColumns("iaoEvent"),
  ];

  const EventQueueMinistryColumns = [

    {
      field: "createdat",
      headerName: "DATE | TIME STAMP",
      // width: 200,
      flex: 1,
      headerAlign: "left",
    },
    {
      field: "axisRequestId",
      hideable: false,
      headerName: "ID NUMBER",
      headerAlign: "left",
      // width: 160,
      flex: 1,
    },
    {
      field: "creatorFormatted",
      headerName: "FROM",
      headerAlign: "left",
      // width: 160,
      flex: 1,
    },
    {
      field: "userFormatted",
      headerName: "TO",
      headerAlign: "left",
      // width: 160,
      flex: 1,
    },
    {
      field: "ministryAssignedToFormatted",
      headerName: "ASSIGNEE",
      headerAlign: "left",
      // width: 160,
      flex: 1,
    },

    {
      field: "notification",
      headerName: "CONTENT",
      headerAlign: "left",
      // width: 300,
      flex: 1,
     renderCell: renderEventContent
    },
    ...additionalQueueColumns("ministryEvent"),
  ];

const eventDefaultSort = [{ field: "createdat", sort: "desc" }];
const iaoTableInfo = { columns: EventQueueIAOColumns, sort: eventDefaultSort, queueKey: "iaoEvent", noAssignedClassName: "not-assigned" };
const ministryTableInfo = { columns: EventQueueMinistryColumns, sort: eventDefaultSort, queueKey: "ministryEvent", noAssignedClassName: "not-assigned" };

const getIAOEventQueueTableInfo = () => iaoTableInfo;
const getMinistryEventQueueTableInfo = () => ministryTableInfo;

// A preference key cannot choose the API or the authenticated role.
export const eventQueueLayoutKey = (isMinistry, tableInfo) => {
  const expected = isMinistry ? "ministryEvent" : "iaoEvent";
  return tableInfo?.queueKey === expected ? expected : undefined;
};
export const hasEventDateFilter = (showTable, filter) => Boolean(showTable && filter?.dateRangeType && filter?.fromDate && filter?.toDate);

export { getIAOEventQueueTableInfo, getMinistryEventQueueTableInfo };
