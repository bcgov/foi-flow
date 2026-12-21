import { additionalQueueColumns } from "../additionalQueueColumns";
import {
  getFullName,
  getIDNumber,
  getDaysLeft,
  getReceivedDate,
  // onBehalfFullName,
  displayQueueFlagIcons,
  cellTooltipRender,
  selectedMinTooltipRender,
  pagecountcellTooltipRender,
} from "../utils";
import {
  isProcessingTeam,
  isFlexTeam,
  isIntakeTeam,
  isOITeam,
  formatDate,
} from "../../../../helper/FOI/helper";

// IMP-02 (POC): columns users can add to their queue. The queue API already
// returns these fields for Intake, Processing and Flex queues.
const optionalCfrDueColumn = {
  field: "cfrduedate",
  headerName: "CFR DUE",
  flex: 1,
  headerAlign: "left",
  valueGetter: (params) =>
    formatDate(params.row.cfrduedate, "MMM dd yyyy").toUpperCase(),
  hideByDefault: true,
};

const optionalPagesColumn = {
  field: "requestpagecount",
  headerName: "PAGES",
  headerAlign: "left",
  flex: 0.5,
  valueGetter: (params) => Number.parseInt(params.row.requestpagecount),
  renderCell: pagecountcellTooltipRender,
  hideByDefault: true,
};

const optionalReceivedDateColumn = {
  field: "receivedDate",
  headerName: "RECEIVED DATE",
  headerAlign: "left",
  valueGetter: getReceivedDate,
  flex: 1,
  hideByDefault: true,
};

const optionalExtensionsColumn = {
  field: "extensions",
  headerName: "EXT.",
  headerAlign: "left",
  flex: 0.5,
  valueGetter: (params) =>
    params.row.extensions === undefined ? "N/A" : params.row.extensions,
  hideByDefault: true,
};

const ProcessingTeamColumns = [
  {
    field: "flags",
    // renderHeader: displayHeaderIcon,
    headerName: "FLAGS",
    headerAlign: "left",
    renderCell: displayQueueFlagIcons,
    hideable: false,
    // cellClassName: 'foi-dashboard-',
    // flex: 1,
  },
  {
    field: "axisRequestId",
    headerName: "ID NUMBER",
    headerAlign: "left",
    width: 160,
    autoFitValue: getIDNumber,
    renderCell: cellTooltipRender,
    hideable: false,
  },
  {
    field: "applicantName",
    headerName: "APPLICANT NAME",
    headerAlign: "left",
    valueGetter: (params) =>
      params.row.requestType === "proactive disclosure"
        ? null
        : getFullName(params.row.firstName, params.row.lastName),
    width: 180,
  },
  {
    field: "onBehalfFormatted",
    headerName: "ON BEHALF",
    headerAlign: "left",
    // valueGetter: onBehalfFullName,
    // sortable: false,
    width: 180,
  },
  {
    field: "requestType",
    headerName: "TYPE",
    headerAlign: "left",
    flex: 0.75,
  },
  {
    field: "applicantcategory",
    headerName: "CATEGORY",
    headerAlign: "left",
    valueGetter: (params) =>
      params.row.requestType === "proactive disclosure"
        ? params.row.proactivedisclosurecategory
        : params.row.applicantcategory,
    flex: 1,
  },
  {
    field: "currentState",
    headerName: "CURRENT STATE",
    headerAlign: "left",
    flex: 1,
  },
  {
    field: "assignedToFormatted",
    headerName: "ASSIGNED TO",
    headerAlign: "left",
    flex: 1,
  },
  {
    field: "DaysLeftValue",
    headerName: "DAYS LEFT",
    headerAlign: "left",
    valueGetter: getDaysLeft,
    flex: 0.75,
    // sortable: false,
  },
  {
    field: "cfrduedate",
    headerName: "CFR DUE",
    flex: 1,
    headerAlign: "left",
    valueGetter: (params) =>
      formatDate(params.row.cfrduedate, "MMM dd yyyy").toUpperCase(),
  },
  {
    field: "extensions",
    headerName: "EXT.",
    headerAlign: "left",
    flex: 0.5,
    // sortable: false,
    valueGetter: (params) =>
      params.row.extensions === undefined ? "N/A" : params.row.extensions,
  },
  {
    field: "requestpagecount",
    headerName: "PAGES",
    headerAlign: "left",
    flex: 0.5,
    valueGetter: (params) => Number.parseInt(params.row.requestpagecount),
    renderCell: pagecountcellTooltipRender,
  },
  optionalReceivedDateColumn,
  ...additionalQueueColumns("processing"),
];

const IntakeTeamColumns = [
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
    headerAlign: "left",
    width: 160,
    autoFitValue: getIDNumber,
    renderCell: cellTooltipRender,
    hideable: false,
  },
  {
    field: "selectedMinistries",
    headerName: "MIN SELECTED",
    headerAlign: "left",
    valueGetter: (params) => {
      try {
        const ministryJSON = JSON.parse(params.row.selectedMinistries);
        if (!Array.isArray(ministryJSON) || ministryJSON.length === 0) return "None";
        let firstMinistry = ministryJSON[0]?.iaocode ?? ministryJSON[0]?.code ?? "None";
        const count = ministryJSON.length;
        return firstMinistry + (count > 1 ? ` (${count})` : "");
      } catch {
        return "None";
      }
    },
    minWidth: 70,
    flex: 0.75,
    renderCell: selectedMinTooltipRender,
  },
  {
    field: "requestType",
    headerName: "TYPE",
    headerAlign: "left",
    flex: 1,
  },
  {
    field: "applicantName",
    headerName: "APPLICANT NAME",
    headerAlign: "left",
    valueGetter: (params) =>
      params.row.requestType === "proactive disclosure"
        ? null :
        getFullName(params.row.firstName, params.row.lastName),
    width: 180,
  },
  {
    field: "onBehalfFormatted",
    headerName: "ON BEHALF",
    headerAlign: "left",
    valueGetter: (params) =>
      params.row.onBehalfFormatted === undefined ||
        params.row.onBehalfFormatted === null
        ? null
        : params.row.onBehalfFormatted,
    width: 120,
  },
  {
    field: "applicantcategory",
    headerName: "CATEGORY",
    headerAlign: "left",
    valueGetter: (params) =>
      params.row.requestType === "proactive disclosure"
        ? params.row.proactivedisclosurecategory
        : params.row.applicantcategory,
    flex: 1,
  },
  {
    field: "currentState",
    headerName: "CURRENT STATE",
    headerAlign: "left",
    flex: 1,
  },
  {
    field: "assignedToFormatted",
    headerName: "ASSIGNED TO",
    headerAlign: "left",
    flex: 1,
  },
  {
    field: "DaysLeftValue",
    headerName: "DAYS LEFT",
    headerAlign: "left",
    valueGetter: getDaysLeft,
    flex: 0.75,
    // sortable: false,
  },
  {
    field: "extensions",
    headerName: "EXT.",
    headerAlign: "left",
    flex: 0.5,
    valueGetter: (params) =>
      params.row.extensions === undefined ? 0 : params.row.extensions,
  },
  {
    field: "receivedDate",
    headerName: "RECEIVED DATE",
    headerAlign: "left",
    valueGetter: getReceivedDate,
    flex: 1,
  },
  optionalCfrDueColumn,
  optionalPagesColumn,
  ...additionalQueueColumns("intake"),
];

const FlexTeamColumns = [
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
    headerAlign: "left",
    width: 160,
    autoFitValue: getIDNumber,
    renderCell: cellTooltipRender,
    hideable: false,
  },
  {
    field: "applicantName",
    headerName: "APPLICANT NAME",
    headerAlign: "left",
    valueGetter: (params) =>
      params.row.requestType === "proactive disclosure"
        ? "N/A" :
        getFullName(params.row.firstName, params.row.lastName),
    width: 180,
  },
  {
    field: "applicantcategory",
    headerName: "CATEGORY",
    headerAlign: "left",
    valueGetter: (params) =>
      params.row.requestType === "proactive disclosure"
        ? params.row.proactivedisclosurecategory
        : params.row.applicantcategory,
    flex: 1,
  },
  {
    field: "requestType",
    headerName: "TYPE",
    headerAlign: "left",
    flex: 1,
  },
  {
    field: "currentState",
    headerName: "CURRENT STATE",
    headerAlign: "left",
    flex: 1,
  },
  {
    field: "assignedToFormatted",
    headerName: "ASSIGNED TO",
    headerAlign: "left",
    flex: 1,
  },
  {
    field: "cfrduedate",
    headerName: "CFR DUE",
    flex: 1,
    headerAlign: "left",
    valueGetter: (params) =>
      formatDate(params.row.cfrduedate, "MMM dd yyyy").toUpperCase(),
  },
  {
    field: "DaysLeftValue",
    headerName: "DAYS LEFT",
    headerAlign: "left",
    valueGetter: getDaysLeft,
    flex: 0.75,
    // sortable: false,
  },
  {
    field: "receivedDate",
    headerName: "RECEIVED DATE",
    headerAlign: "left",
    valueGetter: getReceivedDate,
    flex: 1,
  },
  optionalExtensionsColumn,
  optionalPagesColumn,
  ...additionalQueueColumns("flex"),
];

const OITeamColumns = [
  {
    field: "axisRequestId",
    headerName: "ID NUMBER",
    hideable: false,
    minWidth: 160,
    headerAlign: "left",
    valueGetter: (params) => params.row.requestType === "PD" && !params.row.axisRequestId ?
      params.row.idNumber : params.row.axisRequestId
  },
  {
    field: "currentState",
    headerName: "CURRENT STATE",
    headerAlign: "left",
    flex: 1,
  },
  {
    field: "reportPeriod",
    headerName: "REPORT PERIOD",
    sortable: false,
    filterable: false,
    flex: 1,
    headerAlign: "left",
    valueGetter: (params) => (params.row.requestType === "PD" || params.row.requestType === "proactive disclosure") ?
      params.row.reportperiod : null
  },
  {
    field: "recordspagecount",
    headerName: "PAGES",
    minWidth: 60,
    flex: 0.5,
    headerAlign: "left",
  },
  {
    field: "publicationStatus",
    headerName: "PUBLICATION STATUS",
    flex: 1,
    headerAlign: "left",
  },
  {
    field: "closedDate",
    headerName: "FROM CLOSED",
    minWidth: 110,
    flex: 0.5,
    headerAlign: "left",
  },
  {
    field: "publicationDate",
    headerName: "PUBLICATION DATE",
    flex: 1,
    headerAlign: "left",
  },
  {
    field: "assignedTo",
    headerName: "ASSIGNEE",
    flex: 1,
    headerAlign: "left",
  },
  {
    field: "applicantType",
    headerName: "CATEGORY",
    flex: 1,
    headerAlign: "left",
    valueGetter: (params) => params.row.requestType === "PD" ?
      params.row.proactivedisclosurecategory : params.row.applicantType
  },
];

const defaultSort = [{ field: "defaultSorting", sort: "asc" }];

// queueKey identifies the queue for saved column preferences (IMP-02).
// Each supported catalog has its own persisted layout, including OI.
const buildTableInfo = (columns, queueKey, sort = defaultSort) => ({
  columns,
  queueKey,
  sort,
  noAssignedClassName: "not-assigned",
});

const getTableInfo = (userGroups) => {
  if (!userGroups || isIntakeTeam(userGroups)) {
    return buildTableInfo(IntakeTeamColumns, "intake", [
      { field: "intakeSorting", sort: "asc" },
    ]);
  }

  if (isProcessingTeam(userGroups)) {
    return buildTableInfo(ProcessingTeamColumns, "processing");
  }

  if (isFlexTeam(userGroups)) {
    return buildTableInfo(FlexTeamColumns, "flex");
  }

  if (isOITeam(userGroups)) {
    return buildTableInfo(OITeamColumns, "oi");
  }

  return buildTableInfo(undefined, undefined);
};

export { getTableInfo };
