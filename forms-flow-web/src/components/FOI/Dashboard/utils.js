import {
  formatDate,
  addBusinessDays,
  getBusinessDateWithCutoff,
  calculateDaysRemaining,
} from "../../../helper/FOI/helper";
import { StateEnum } from "../../../constants/FOI/statusEnum";
import { MinistryNeedsLANPages, RequestTypes } from "../../../constants/FOI/enum";
import Chip from "@mui/material/Chip";
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFlag } from '@fortawesome/free-solid-svg-icons';
import Tooltip, { tooltipClasses } from '@mui/material/Tooltip';
import { styled } from '@mui/material/styles';
import QueueHint, { QueueIdHint } from "./QueueHint";

export const debounce = (func, wait) => {
  let timeout;

  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };

    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
};

export const getAssigneeValue = (row) => {
  const groupName = row.assignedGroup ? row.assignedGroup : "Unassigned";
  return row.assignedTo && row.assignedToFirstName && row.assignedToLastName
    ? `${row.assignedToLastName}, ${row.assignedToFirstName}`
    : groupName;
};

export const getReceivedDate = (params) => {
  const receivedDateString = getBusinessDateWithCutoff(params.row.receivedDateUF);
  return formatDate(receivedDateString, "MMM dd yyyy").toUpperCase();
};

export const getIDNumber = (params) => {
  return params.row.requestType === "proactive disclosure" && !params.row.axisRequestId
    ? params.row.idNumber
    : params.row.axisRequestId;
};

export const getOIReceivedDate = (params) => {
  return params.row.oiReceivedDate;
};

export const getOIApplicantCategory = (params) => {
  if (params.row.requestType === "proactive disclosure" || params.row.requestType === "PD") {
    return params.row.proactivedisclosurecategory ? params.row.proactivedisclosurecategory : "N/A";
  }
  return params.row.applicantcategory;
};

export const getClosedDate = (params) => {
  const closedDateString = getBusinessDateWithCutoff(params.row.closedate);
  return formatDate(closedDateString, "MMM dd yyyy").toUpperCase();
};

// update sortModel for applicantName & assignedTo
export const updateSortModel = (sortModel) => {
  // let smodel = JSON.parse(JSON.stringify(sortModel));
  // if (smodel) {
  let smodel = sortModel ? JSON.parse(JSON.stringify(sortModel)) : [];
  if (smodel && Array.isArray(smodel) && smodel.length > 0) {
    let field = smodel[0]?.field;
    let order = smodel[0]?.sort;

    if (field == "applicantName") {
      smodel.shift();
      smodel.unshift(
        { field: "lastName", sort: order },
        { field: "firstName", sort: order }
      );
    }

    if (field == "DueDateValue") {
      smodel.shift();
      smodel.unshift(
        { field: "duedate", sort: order },
      );
    }

    if (field == "DaysLeftValue") {
      smodel.shift();
      smodel.unshift(
        { field: "duedate", sort: order },
      );
    }

    //add duedate to default sorting
    if (smodel.length == 1 && (field == "defaultSorting" || field == "intakeSorting")) {
      smodel.push(
        { field: "duedate", sort: order },
      );
    }
    if (smodel.length == 1 && field == "currentState") {
      smodel.push(
        { field: "receivedDateUF", sort: "desc" },
      );
    }
  }

  return smodel;
};

export const updateEventSortModel = (sortModel, isMinistry) => {
  let smodel = JSON.parse(JSON.stringify(sortModel));
  if (smodel) {
    let field = smodel[0]?.field;
    let order = smodel[0]?.sort;

    //add createdat to default sorting
    if (smodel.length == 1 && field == "defaultSorting") {
      smodel.push(
        { field: "createdat", sort: order },
      );
    }
  }

  return smodel;
};

export const getFullName = (firstName, lastName) => {
  if (!firstName && !lastName) {
    return "";
  }
  return `${lastName || ""}, ${firstName || ""}`;
};

export const onBehalfFullName = (params) => {
  if (!params.row.onBehalfFirstName && !params.row.onBehalfLastName) {
    return "N/A";
  }
  return `${params.row.onBehalfFirstName || ""} ${params.row.onBehalfLastName || ""
    }`;
};

export const formatRequestType = (requeststatus) => {
  if (!requeststatus) {
    return "";
  }
  let formattedRequestState = Object.values(StateEnum).find(state => state.label === requeststatus)?.name || requeststatus;
  return formattedRequestState;
};


export const getRecordsDue = (params) => {
  let receivedDateString = params.row.cfrduedate;
  const currentStatus = params.row.currentState;
  if (currentStatus.toLowerCase() === StateEnum.onhold.name.toLowerCase() || currentStatus.toLowerCase() === StateEnum.onholdother.name.toLowerCase()) {
    return null;
  } else if (!receivedDateString) {
    return "";
  } else {
    return formatDate(receivedDateString, "MMM dd yyyy").toUpperCase();
  }
};

export const getLDD = (params) => {
  let receivedDateString = params.row.duedate;
  const currentStatus = params.row.currentState;
  if (currentStatus.toLowerCase() === StateEnum.onhold.name.toLowerCase() || currentStatus.toLowerCase() === StateEnum.onholdother.name.toLowerCase()) {
    return "N/A";
  } else if (!receivedDateString) {
    return "";
  } else {
    return formatDate(receivedDateString, "MMM dd yyyy").toUpperCase();
  }
};

export const getDaysLeft = (params) => {
  const receivedDateString = params.row.duedate;

  if (
    [StateEnum.onhold.name.toLowerCase(), StateEnum.closed.name.toLowerCase(), StateEnum.onholdother.name.toLowerCase()].includes(params.row.currentState.toLowerCase())
  ) {
    return null;
  } else if (!receivedDateString) {
    return "";
  } else {
    return `${calculateDaysRemaining(receivedDateString)}`;
  }
};

export const ClickableChip = ({ clicked, queueChoice = false, sx = {}, color, ...rest }) => {
  return (
    <Chip
      {...(queueChoice && { component: "button", type: "button", "aria-pressed": clicked })}
      sx={[
        {
          ...(clicked
            ? {
              backgroundColor: (color === 'primary' ? "#38598A" : color),
              color: "white",
              width: "100%",
            }
            : {
              color: (color === 'primary' ? "#38598A" : color),
              border: ("1px solid " + (color === 'primary' ? "#38598A" : color)),
              width: "100%",
            }),
          ...sx
        },
        {
          // Keyboard focus on another queue must not look like a second selection.
          '&:focus': queueChoice ? {
            backgroundColor: clicked ? "#38598A" : "white",
            color: clicked ? "white" : "#38598A",
            "&:focus-visible": { outline: "2px solid currentColor", outlineOffset: "-4px" },
          } : {
            backgroundColor: (color === 'primary' ? "#38598A" : color),
            color: "white",
          }
        },
      ]}
      variant={clicked ? "filled" : "outlined"}
      {...rest}
    />
  );
};

export const addYears = (n) => {
  const currentDate = new Date();
  return currentDate.setFullYear(currentDate.getFullYear() + n);
};

export const displayIcon = (params) => {
  return (
    params?.row?.isiaorestricted ?
      <><FontAwesomeIcon icon={faFlag} size='2x' className='restrict-icon' />
      </> : ""
  );
};

export const displayIconMinistry = (params) => {
  return (
    params?.row?.isministryrestricted ?
      <><FontAwesomeIcon icon={faFlag} size='2x' className='restrict-icon' />
      </> : ""
  );
};

export const displayQueueFlagIcons = (params) => {
  let restricted = <span></span>

  if (params?.row?.isiaorestricted || params?.row?.isministryrestricted) {
    restricted = <QueueHint placement="top-end" title={
      <div style={{ whiteSpace: "pre-line" }}>
        Restricted
      </div>
    }>
      <span className="dashboard-flag-restricted"><FontAwesomeIcon icon={faFlag} size='2x' /></span>
    </QueueHint>
  } else {
    restricted = <span className="dashboard-flag-placeholder"><FontAwesomeIcon icon={faFlag} size='2x' /></span>
  }

  const oipcreview = params?.row?.isoipcreview ?
    <QueueHint placement="top-end" title={
      <div style={{ whiteSpace: "pre-line" }}>
        OIPC
      </div>
    }><span className="dashboard-flag-oipcreview"><FontAwesomeIcon icon={faFlag} size='2x' /></span>
    </QueueHint> :
    <span className="dashboard-flag-placeholder"><FontAwesomeIcon icon={faFlag} size='2x' /></span>

  const phasedrelease = params?.row?.isphasedrelease ?
    <QueueHint placement="top-end" title={
      <div style={{ whiteSpace: "pre-line" }}>
        Phased Release
      </div>
    }><span className="dashboard-flag-phasedrelease"><FontAwesomeIcon icon={faFlag} size='2x' /></span>
    </QueueHint> :
    <span className="dashboard-flag-placeholder"><FontAwesomeIcon icon={faFlag} size='2x' /></span>

  return <div>
    {restricted}
    {oipcreview}
    {phasedrelease}
  </div>
}

export const displayHeaderIcon = (params) => {
  return (
    <span className="dashboard-flag-restricted"><FontAwesomeIcon icon={faFlag} size='2x' className='restrict-icon' />
    </span>
  );
};

export const LightTooltip = styled(({ className, ...props }) => (
  <Tooltip {...props} classes={{ popper: className }} />
))(({ theme }) => ({
  [`& .${tooltipClasses.tooltip}`]: {
    backgroundColor: theme.palette.common.white,
    color: 'rgba(0, 0, 0, 0.87)',
    boxShadow: theme.shadows[1],
    fontSize: 13,
  },
}));

export const cellTooltipRender = (params) => (
  <QueueIdHint key={params.id} idNumber={getIDNumber(params)} cellFocused={params.hasFocus}
    description={params.row.description} from={params.row.fromdate} to={params.row.todate} />
);

export const selectedMinTooltipRender = (params) => {
  try {
    const ministryJSON = JSON.parse(params.row.selectedMinistries);
    if (!Array.isArray(ministryJSON) || ministryJSON.length === 0) {
      return <span className="table-cell-truncate">None</span>;
    }
    let firstMinistry = ministryJSON[0]?.iaocode ?? ministryJSON[0]?.code ?? "None";
    const count = ministryJSON.length;
    let selectedMinistries = [];

    for (let ministry of ministryJSON) {
      if (ministry.isSelected || ministry.selected) {
        selectedMinistries.push(ministry.iaocode || ministry.code)
      }
    }
    const ministries = selectedMinistries.join(", ");
    const label = firstMinistry + (count > 1 ? ` (${count})` : "");
    return <QueueHint key={params.id} cellFocused={params.hasFocus} title={ministries || label}
      onlyIfClipped={!ministries || ministries === label}>
      <span className="table-cell-truncate">{label}</span>
    </QueueHint>
  } catch {
    return <span className="table-cell-truncate">None</span>;
  }
};

export const pagecountcellTooltipRender = (params) => {
  const axispagecount = params.row.axispagecount;
  const recordspagecount = params.row.recordspagecount;
  const requestpagecount = params.row.requestpagecount;
  const lanpagecount = params.row.axislanpagecount;
  const bcgovcode = params.row.bcgovcode;
  const requestType = params.row.requestType;
  let toolTipText = "";
  if (requestpagecount > 0 || lanpagecount > 0) {
    if (requestpagecount > 0) {
      toolTipText += `AXIS pages: ${axispagecount} \n Mod pages: ${recordspagecount} \n`;
    }
    if (MinistryNeedsLANPages.includes(bcgovcode?.toUpperCase()) && requestType?.toLowerCase() === RequestTypes.personal) {
      toolTipText += `LAN pages: ${lanpagecount} \n`;
    }
  }
  return toolTipText ? (
    <QueueHint key={params.id} cellFocused={params.hasFocus} title={toolTipText.trim()}>
      <span className="table-cell-truncate">{requestpagecount}</span>
    </QueueHint>
  ) : null;
};

export const eventCellTooltipRender = (params) => {

  let notification = params.row?.notification;
  if (notification?.length > 25) {
    const truncatedNotification = notification?.length > 25 ? notification?.slice(0, 25) + '...' : notification;

    return (
      <QueueHint key={params.id} cellFocused={params.hasFocus} title={notification}>
        <span className="table-cell-truncate">{truncatedNotification}</span>
      </QueueHint>
    );
  }
};
