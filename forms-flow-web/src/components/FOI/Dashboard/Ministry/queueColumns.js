import { additionalQueueColumns } from "../additionalQueueColumns";
import { getIDNumber, cellTooltipRender, displayQueueFlagIcons } from "../utils";
import { formatDate } from "../../../../helper/FOI/helper";
import { StateEnum } from "../../../../constants/FOI/statusEnum";

// Only user-facing columns belong in this catalog. The former zero-width
// cfrduedate column was a backend sorting helper, not a displayed column.
function getRecordsDue(params) {
  let receivedDateString = params.row.cfrduedate;
  const currentStatus = params.row.currentState;
  if (currentStatus.toLowerCase() === StateEnum.onhold.name.toLowerCase() || currentStatus.toLowerCase() === StateEnum.onholdother.name.toLowerCase()) {
    return "N/A";
  } else if(!receivedDateString) {
    return "";
  } else {
    return formatDate(receivedDateString, "MMM dd yyyy").toUpperCase();
  }
}

function getLDD(params) {
  let receivedDateString = params.row.duedate;
  const currentStatus = params.row.currentState;
  if (currentStatus.toLowerCase() === StateEnum.onhold.name.toLowerCase() || currentStatus.toLowerCase() === StateEnum.onholdother.name.toLowerCase()) {
    return "N/A";
  } else if(!receivedDateString) {
    return "";
  } else {
    return formatDate(receivedDateString, "MMM dd yyyy").toUpperCase();
  }
}

export const ministryQueueColumns = [
  {
    field: "flags",
    headerName: "FLAGS",
    headerAlign: "left",
    renderCell: displayQueueFlagIcons,
    hideable: false,
  },
  {
    field: "axisRequestId",
    headerName: "ID NUMBER",
    width: 170,
    headerAlign: "left",
    autoFitValue: getIDNumber,
    renderCell: cellTooltipRender,
    hideable: false,
  },
  {
    field: "applicantcategory",
    headerName: "CATEGORY",
    flex: 1,
    headerAlign: "left",
    valueGetter: (params) =>
      params.row.requestType === "proactive disclosure" ? params.row.proactivedisclosurecategory : params.row.applicantcategory,
  },
  {
    field: "requestType",
    headerName: "TYPE",
    flex: 1,
    headerAlign: "left",
  },

  {
    field: "currentState",
    headerName: "REQUEST STATE",
    flex: 1,
    headerAlign: "left",
  },

  {
    field: "ministryAssignedToFormatted",
    headerName: "ASSIGNED TO",
    flex: 1,
    headerAlign: "left",
  },
  {
    field: "CFRDueDateValue",
    headerName: "RECORDS DUE",
    flex: 1,
    headerAlign: "left",
    valueGetter: getRecordsDue,
  },
  {
    field: "DueDateValue",
    headerName: "LDD",
    flex: 1,
    headerAlign: "left",
    valueGetter: getLDD,
  },
  ...additionalQueueColumns("ministry"),
  {
    field: "requestpagecount",
    headerName: "PAGE COUNT",
    width: 145,
    headerAlign: "left",
    hideByDefault: true,
    filterable: false,
    valueGetter: ({ row }) => row.requestpagecount ?? null,
  },
  {
    field: "assignedToFormatted",
    headerName: "IAO ASSIGNED ANALYST",
    width: 235,
    headerAlign: "left",
    hideByDefault: true,
    filterable: false,
    // The formatted API field can fall back to a team. Show only a person here.
    valueGetter: ({ row }) => [row.assignedToLastName, row.assignedToFirstName]
      .map(name => name?.trim()).filter(Boolean).join(", "),
  },
];


// Preserve the existing Ministry backend field mappings and secondary sort.
const ministrySortField = (field) => {
  if (field === "CFRDueDateValue") return "cfrduedate";
  if (field === "DueDateValue") return "duedate";
  return field;
};

export const updateMinistrySortModel = (sortModel) => {
  const model = (Array.isArray(sortModel) ? sortModel : []).flatMap(item => {
    if (item.field === "assignedToFormatted") {
      return ["assignedToLastName", "assignedToFirstName"].map(field => ({ ...item, field }));
    }
    return [{ ...item, field: ministrySortField(item.field) }];
  });
  if (model[0]?.field === "ministrySorting") model.push({ field: "cfrduedate", sort: "asc" });
  return model;
};
