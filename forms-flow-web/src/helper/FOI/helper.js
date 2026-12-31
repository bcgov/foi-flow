import dayjs from 'dayjs';
import DateHolidayjs from 'date-holidays';
import dayjsBusinessDays from 'dayjs-business-days';
import { format, utcToZonedTime } from 'date-fns-tz';
import MINISTRYGROUPS from '../../constants/FOI/foiministrygroupConstants';
import { SESSION_SECURITY_KEY, SESSION_LIFETIME } from "../../constants/constants";
import { toast } from "react-toastify";
import { KCProcessingTeams, KCScanningTeam } from "../../constants/FOI/enum";
import _ from 'lodash';
import { parseBusinessDateTime } from './businessDate';

let isBetween = require("dayjs/plugin/isBetween");
let utc = require("dayjs/plugin/utc");
let timezone = require("dayjs/plugin/timezone");
let CryptoJS = require("crypto-js");
let customParseFormat = require("dayjs/plugin/customParseFormat");

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(isBetween);
dayjs.extend(dayjsBusinessDays);
dayjs.extend(customParseFormat); 

const hd = new DateHolidayjs("CA", "BC");
hd.setHoliday("12-26", {
  name: "Boxing Day",
  type: "public"
})
hd.setHoliday("easter 1", {
  name: "Easter Monday",
  type: "public"
});
hd.setHoliday("09-30", {
  name: "National Day for Truth and Reconciliation",
  type: "public"
});

const replaceUrl = (URL, key, value) => {
  return URL.replace(key, value);
};

const formatInTimeZone = (date, fmt, tz) =>
  format(utcToZonedTime(date, tz), fmt, { timeZone: tz });

const formatDate = (d, formatString = "yyyy-MM-dd") => {
  if (d) {
    return formatInTimeZone(d, formatString, "UTC");
  } else {
    return "";
  }
};

const formatDateInPst = (d, formatString = "yyyy-MM-dd") => {
  if (d) {
    return formatInTimeZone(d, formatString, "America/Vancouver");
  } else {
    return "";
  }
};


const convertDate = (dateString, outputFormat = 'MMMM D, YYYY') => {

  if (!dateString) {
    return '';
  }

  // Check if the input dateString matches 'YYYY-MM-DD' format
  if (dayjs(dateString, 'YYYY-MM-DD').isValid()) {
    const date = dayjs(dateString).format('YYYY-MM-DD');
    const formattedDate = dayjs(date).format(outputFormat);
    return formattedDate;
  }

  // Check if the input dateString matches 'YYYY MMM, DD' format
  if (dayjs(dateString, 'YYYY MMM, DD').isValid()) {
    const date = dayjs(dateString, 'YYYY MMM, DD').format('YYYY-MM-DD');
    const formattedDate = dayjs(date).format(outputFormat);
    return formattedDate;
  }

  // Check if the input dateString matches 'YYYY-MM-DD HH:mm:ss' format
  if (dayjs(dateString, 'YYYY-MM-DD HH:mm:ss').isValid()) {
    const date = dayjs(dateString, 'YYYY-MM-DD HH:mm:ss').format('YYYY-MM-DD');
    const formattedDate = dayjs(date).format(outputFormat);
    return formattedDate;
  }

  console.error('Unsupported date format.');
  return '';
};

const businessDay = (date) => {
  return dayjs(date).isBusinessDay();
};

// Only date and type are used by the calendar calculations. Keep the fixed
// BC rules separate from per-request deadlines and the current clock.
const MAX_HOLIDAY_YEARS = 8;
const annualHolidays = new Map();

const holidaysForYear = (year) => {
  // The provider treats zero as the current year.
  if (!year) return hd.getHolidays(year);
  if (!annualHolidays.has(year)) {
    const entries = hd.getHolidays(year).map(({ date, type }) =>
      Object.freeze({ date, type })
    );
    if (annualHolidays.size === MAX_HOLIDAY_YEARS) {
      annualHolidays.delete(annualHolidays.keys().next().value);
    }
    annualHolidays.set(year, Object.freeze(entries));
  }
  return annualHolidays.get(year);
};

const getHolidayList = (startYear, endYear) => {
  let holidays = [];
  if (startYear > endYear) {
    let temp = startYear;
    startYear = endYear;
    endYear = temp;
  }
  for (; startYear <= endYear; startYear++) {
    holidays = holidays.concat(holidaysForYear(startYear));
  }
  return holidays;
};
export const getPublicHoliDays = (startDate, endDate, expandedHolidays) => {
  let publicHoliDays = 0;
  const startYear = dayjs(startDate).year();
  const endYear = dayjs(endDate).year();
  let holidays = getHolidayList(startYear, endYear);
  if (expandedHolidays) holidays = expandHolidays(holidays);
  console.log("holidays", holidays)
  for (const entry of holidays) {
    if (
      entry.type === "public" &&
      dayjs(entry.date).isBetween(startDate, endDate, null, "[]")
    ) {
      publicHoliDays++;
    }
  }
  return publicHoliDays;
};
const reconcilePublicHoliDays = (startDate, endDate) => {
  let publicHoliDays = getPublicHoliDays(startDate, endDate, false);
  endDate = endDate.businessDaysAdd(publicHoliDays);
  startDate = endDate;
  if (publicHoliDays !== 0) {
    return reconcilePublicHoliDays(startDate, endDate);
  }
  return endDate;
};
const addBusinessDays = (dateText, days) => {
  if (!dateText) {
    return 0;
  }
  let startDate = dayjs(dateText);
  let endDate = startDate.businessDaysAdd(days);
  return reconcilePublicHoliDays(startDate, endDate).format("YYYY-MM-DD");
};

// Preserve the existing receipt/closure cutoff policy, evaluated in B.C. time.
// Advance the calendar date, not a browser-local representation of the instant.
const getBusinessDateWithCutoff = (value) => {
  const date = parseBusinessDateTime(value);
  if (!date) return "";

  const dateText = date.format("YYYY-MM-DD");
  if (
    date.hour() > 16 ||
    (date.hour() === 16 && date.minute() > 30) ||
    !businessDay(dateText)
  ) {
    return addBusinessDays(date.format("YYYY-MM-DDTHH:mm:ss"), 1);
  }
  return dateText;
};

const addBusinessDaysExpanded = (dateText, days) => {
  const startDate = dayjs(dateText);
  const startYear = dayjs(startDate).year();
  const endYear = dayjs(startDate).add(1, "year").year();
  const holidays = getHolidayList(startYear, endYear);
  const expandedHolidays = expandHolidays(holidays);
  return walkBusinessDays(startDate, days, expandedHolidays);
};

const calculateRecordsDueDate = (instant) => {
  const pacific = parseBusinessDateTime(instant);
  if (!pacific) return "";

  const start = dayjs(pacific.format("YYYY-MM-DD"));
  const holidays = getHolidayList(start.year(), start.year() + 1)
    .filter(holiday => holiday.type === "public");
  // Reserve weekdays first. Weekend holidays take the next free weekday,
  // so Easter observes Monday and consecutive weekend holidays do not overlap.
  const observed = holidays.filter(holiday => businessDay(holiday.date));
  for (const holiday of holidays) {
    if (businessDay(holiday.date)) continue;
    let date = dayjs(holiday.date);
    do {
      date = date.add(1, "day");
    } while (!isBusinessDay(date, observed));
    observed.push({ ...holiday, date: date.format("YYYY-MM-DD") });
  }
  return walkBusinessDays(start, 10, observed);
};

const walkBusinessDays = (startDate, days, expandedHolidays) => {
  let businessDays = 0;
  let calcDate = startDate;
  
  while (businessDays < days) {
    calcDate = calcDate.add(1, 'day');
    if (isBusinessDay(calcDate, expandedHolidays)) {
        businessDays++;
    }
  }
  
  return calcDate.format("YYYY-MM-DD");
};

const isBusinessDay = (calcDate, holidays) => {
  const isBizDay = businessDay(calcDate);
  const isHoliday = holidays.some((holiday) => {
    return calcDate.isSame(holiday.date, "day") && holiday.type === "public"
  });
  return isBizDay && !isHoliday;
}

const getNextAvailableDate = (date, occupiedDates) => {
  //Function to address collision of holidays on same day
  while (
    [0, 6].includes(date.day()) ||
    occupiedDates.has(date.format("YYYY-MM-DD"))
  ) {
    date = date.add(1, "day");
  }

  occupiedDates.add(date.format("YYYY-MM-DD"));
  return date.format("YYYY-MM-DD");
};

const expandHolidays = (holidays) => {
  // Function to address situation where BC public holiday falls on a weekend (ie. Easter Monday, Christmas, Boxing Day etc)
  
  // Track public holidays that already fall on weekdays
  const occupiedDates = new Set(
    holidays
      .filter(h => h.type === "public" && ![0, 6].includes(dayjs(h.date).day()))
      .map(h => dayjs(h.date).format("YYYY-MM-DD"))
  );

  return holidays.map(h => {
    if (h.type !== "public") return h;
    const d = dayjs(h.date);
    
    if (d.day() === 6) {
      const newDate = getNextAvailableDate(d.add(2, "day"), occupiedDates);
      return {...h, date: newDate};
    }

    const isHoliday = holidays.some((holiday) => {
      return d.subtract(1, 'day').isSame(holiday.date, "day") && holiday.type === "public";
    });
    if (d.day() === 0 && isHoliday) {
      const newDate = getNextAvailableDate(d.add(2, "day"), occupiedDates);
      return {...h, date: newDate};
    }

    if (d.day() === 0) {
      const newDate = getNextAvailableDate(d.add(1, "day"), occupiedDates);
      return {...h, date: newDate};
    }
    return h;
  });
};

const removeBusinessDaysExpanded = (dateText, days) => {
  const startDate = dayjs(dateText);
  const startYear = dayjs(startDate).year();
  const endYear = dayjs(startDate).subtract(1, "year").year();
  const holidays = getHolidayList(startYear, endYear);
  const expandedHolidays = expandHolidays(holidays);
  let businessDays = 0;
  let calcDate = dayjs(dateText);

  while (businessDays < days) {
    calcDate = calcDate.subtract(1, 'day');
    if (isBusinessDay(calcDate, expandedHolidays)) {
        businessDays++;
    }
  }

  return calcDate.format("YYYY-MM-DD");
};

const countWeekendDays = (startDate, endDate) => {
  let ndays =
    1 +
    Math.round((endDate.getTime() - startDate.getTime()) / (24 * 3600 * 1000));
  let nsaturdays = Math.floor((startDate.getDay() + ndays) / 7);
  return 2 * nsaturdays + (startDate.getDay() === 0) - (endDate.getDay() === 6);
};

const daysBetween = (startDate, endDate) => {
  let millisecondsPerDay = 24 * 60 * 60 * 1000;
  return (endDate - startDate) / millisecondsPerDay;
};
const calculateDaysRemaining = (endDate, startDate, expandedHolidays = false) => {
  if (!startDate) {
    startDate = new Date();
  } else {
    startDate = new Date(startDate);
  }
  endDate = new Date(endDate);
  const publicHolidays = getPublicHoliDays(startDate, endDate, expandedHolidays);
  console.log("PUBLIC HOLIDAYS", publicHolidays)
  const weekendDays = countWeekendDays(startDate, endDate);
  const noOfDays = daysBetween(startDate, endDate);
  if (noOfDays < 0) {
    return (
      Math.ceil(noOfDays) +
      Math.round(publicHolidays) -
      Math.round(weekendDays)
    )
  } else {
    return (
      Math.floor(noOfDays) -
      Math.round(publicHolidays) -
      Math.round(weekendDays) +
      1
    );
  }
};
const calculateBusinessDaysBetween = (date1, date2) => {
  const from = parseBusinessDateTime(date1);
  const to = parseBusinessDateTime(date2);
  if (!from || !to) return 0;

  // UTC dates are used only for calendar arithmetic. A YYYY-MM-DD value must
  // keep its calendar day even when the user's browser is in another zone.
  const startDate = new Date(`${from.format("YYYY-MM-DD")}T00:00:00Z`);
  const endDate = new Date(`${to.format("YYYY-MM-DD")}T00:00:00Z`);
  if (startDate.getTime() === endDate.getTime()) return 0;
  
  // Determine direction and set up iteration
  const isForward = startDate <= endDate;
  let currentDate = new Date(isForward ? startDate : endDate);
  const targetDate = new Date(isForward ? endDate : startDate);
  let businessDays = 0;
  while (currentDate < targetDate) {
    currentDate.setUTCDate(currentDate.getUTCDate() + 1);
    const dateText = currentDate.toISOString().substring(0, 10);
    const isHoliday = hd.isHoliday(parseBusinessDateTime(dateText).toDate());
    const isWeekend = currentDate.getUTCDay() === 6 || currentDate.getUTCDay() === 0;
    if (!isHoliday && !isWeekend) {
      businessDays++;
    }
  }
  const result = isForward ? businessDays : -businessDays;
  // Return negative if date1 is after date2 (maintains directional information)
  return result;
};
const addBusinessDaysToDate = (date, days) => {
  if (!date) {
    return null;
  }
  let holidays = 0;
  let date2 = new Date(dayjs(date).businessDaysAdd(days));
  date = new Date(date);
  let currentDate = date;
  while(days > 0) {
    const isHoliday = hd.isHoliday(currentDate);
    const isWeekend = currentDate.getDay() === 6 || currentDate.getDay() === 0;
    if (isHoliday && !isWeekend) {
      holidays++;
    }
    currentDate.setDate(currentDate.getDate() + 1);
    days--;
  }
  return dayjs(date2).add(holidays, 'day').format('YYYY/MM/DD')
}

const isMinistryCoordinator = (userdetail, ministryteam) => {
  if (
    userdetail === undefined ||
    userdetail === null ||
    userdetail === "" ||
    userdetail.groups === undefined ||
    userdetail.groups.length === 0 ||
    ministryteam === undefined ||
    ministryteam === ""
  ) {
    return false;
  }

  if (
    userdetail.groups.indexOf("/Intake Team") !== -1 ||
    userdetail.groups.indexOf("/Flex Team") !== -1 ||
    userdetail.groups.indexOf("/Processing Team") !== -1
  ) {
    return false;
  } else if (userdetail.groups.indexOf("/" + ministryteam) !== -1) {
    return true;
  } else {
    return false;
  }
};

const isMinistryLogin = (userGroups) => {
  return Object.values(MINISTRYGROUPS).some((group) =>
    userGroups?.includes(group)
  );
};

const isProcessingTeam = (userGroups) => {
  return userGroups?.some((userGroup) =>
    KCProcessingTeams.includes(userGroup.replace("/", ""))
  );
};

const isMinistryGroup = (userGroups = []) =>
  Object.values(MINISTRYGROUPS).some(group =>
    userGroups.includes(group)
  );

const isNotMinistryGroup = (userGroups = []) =>
  !isMinistryGroup(userGroups);

const isScanningTeam = (userGroups) => {
  return userGroups?.some((userGroup) =>
    userGroup.replace("/", "") == KCScanningTeam
  );
};

const isFoiAdmin = (userGroups) => {
  return (
    userGroups?.map((userGroup) => userGroup.replace("/", "")).indexOf("FOI Admin") !== -1
  );
};

const isFlexTeam = (userGroups) => {
  return (
    userGroups?.map((userGroup) => userGroup.replace("/", "")).indexOf("Flex Team") !== -1
  );
};

const isIntakeTeam = (userGroups) => {
  return (
    userGroups?.map((userGroup) => userGroup.replace("/", "")).indexOf("Intake Team") !== -1
  );
};

const isOITeam = (userGroups) => {
  return (
    userGroups?.map((userGroup) => userGroup.replace("/", "")).indexOf("OI Team") !== -1
  );
}

const getMinistryByValue = (userGroups) => {
  const ministryGroup = Object.values(MINISTRYGROUPS).filter((element) =>
    userGroups.includes(element)
  );
  return Object.keys(MINISTRYGROUPS).find(
    (key) => MINISTRYGROUPS[key] === ministryGroup
  );
};

const encrypt = (obj) => {
  return CryptoJS.AES.encrypt(
    JSON.stringify(obj),
    SESSION_SECURITY_KEY
  ).toString();
};

const decrypt = (encrypted) => {
  if (encrypted) {
    let bytes = CryptoJS.AES.decrypt(encrypted, SESSION_SECURITY_KEY);
    return JSON.parse(bytes.toString(CryptoJS.enc.Utf8));
  } else {
    return {};
  }
};

const saveSessionData = (key, data) => {
  let expiresInMilliseconds = Date.now() + SESSION_LIFETIME;
  let sessionObject = {
    expiresAt: new Date(expiresInMilliseconds),
    sessionData: data,
  };

  sessionStorage.setItem(key, encrypt(sessionObject));
};

const getSessionData = (key) => {
  let sessionObject = decrypt(sessionStorage.getItem(key));
  if (sessionObject && sessionObject.sessionData && sessionObject.expiresAt) {
    let currentDate = new Date();
    let expirationDate = sessionObject.expiresAt;

    if (Date.parse(currentDate) < Date.parse(expirationDate)) {
      return sessionObject.sessionData;
    } else {
      sessionStorage.removeItem(key);
      console.log(`${key} session expired`);
      return null;
    }
  } else {
    return null;
  }
};

const addToFullnameList = (userArray, foiteam) => {

  if (!foiteam) return;

  const _team = foiteam.toLowerCase();
  let currentMember;

  //fullname array (all teams) -> fullname value pairs
  let fullnameArray = getSessionData("fullnameList");
  if (!Array.isArray(fullnameArray)) {
    fullnameArray = [];
  }

  //teams saved in fullnameList
  let fullnameTeamArray = getSessionData("fullnameTeamList");
  if (!Array.isArray(fullnameTeamArray)) {
    fullnameTeamArray = [];
  }

  //extract fullname and append to the array
  if (Array.isArray(userArray)) {
    userArray?.forEach((team) => {
      if (Array.isArray(team?.members)) {
        team.members?.forEach((member) => {
          if (!fullnameArray.some((e) => e.username === member.username)) {
            currentMember = {
              username: member.username,
              fullname: `${member.lastname}, ${member.firstname}`,
            };
            fullnameArray.push(currentMember);
          }
        });
      }
    });

    //save team name
    if (!fullnameTeamArray.includes(_team)) {
      fullnameTeamArray.push(_team);
      saveSessionData(`fullnameTeamList`, fullnameTeamArray);

      //save for assignedto or ministryassignto dropdown
      saveSessionData(`${_team}AssignToList`, userArray);
    }
  }
  saveSessionData("fullnameList", fullnameArray);
};

const getFullnameList = () => {
  return getSessionData("fullnameList") || [];
};

const getAssignToList = (team) => {
  return getSessionData((`${team.toLowerCase()}AssignToList`).replaceAll('"','')) || [];
};

const getFullnameTeamList = (user) => {
  const teams = getSessionData("fullnameTeamList");
  const detail = user.userDetail;
  const owner = JSON.stringify([detail.sub, detail.preferred_username, detail.groups, user.roles]);
  if (owner === getSessionData("assignmentOwner")) return teams;

  // A team code alone cannot authorize reuse across a change of account or roles.
  if (Array.isArray(teams)) {
    teams.forEach(team => sessionStorage.removeItem(team + "AssignToList"));
  }
  sessionStorage.removeItem("fullnameList");
  sessionStorage.removeItem("fullnameTeamList");
  saveSessionData("assignmentOwner", owner);
  return [];
};

const getMinistryRestrictedTagList = () => {
  return getSessionData("ministryRestrictedTagList");
};

const getIAOAssignToList = () => {
  return getSessionData("iaoAssignToList");
};

const getUserFullName = (firstName, lastName, userName, groupName = "") => {
  // let users = getSessionData("fullnameList");
  // if (userName) {
  //   const user = users?.find((user) => user.username === userName);
  //   return user ? user?.fullname : null;
  // }
  // return groupName;

  if (firstName && lastName) {
    return `${lastName}, ${firstName}`;
  } else if (userName) {
    return userName;
  } else {
    return groupName;
  }
  
}
const ConditionalComponent = ({ condition, children }) => {
  if (!condition) {
    return null;
  }

  return <>{children}</>;
};

const getMinistryCode = (userGroups) => {
  const ministryGroup = Object.values(MINISTRYGROUPS).find((element) =>
    userGroups?.includes(element)
  );
  return Object.keys(MINISTRYGROUPS).find(
    (key) => MINISTRYGROUPS[key] === ministryGroup
  );
};

const errorToast = (errorMessage) => {
  return toast.error(errorMessage, {
    position: "top-right",
    autoClose: 3000,
    hideProgressBar: true,
    closeOnClick: true,
    pauseOnHover: true,
    draggable: true,
    progress: undefined,
  });
};

const isRequestWatcherOrAssignee = (requestWatchers,requestAssignees,userId) => {
  return (_.map(requestWatchers, "watchedby").includes(userId) || (requestAssignees.assignedTo == userId));
}

const isRequestWatcherOrMinistryAssignee = (requestWatchers,ministryAssigneeValue,userId) => {
  return (_.map(requestWatchers, "watchedby").includes(userId) || (ministryAssigneeValue.includes(userId)));
}

const addToRestrictedRequestTagList = (requestWatchers, assigneeDetails) => {
  let fullnameList = getFullnameList();
  let fullnameArray = [];
  let fullnameSet = new Set();
  let currentMember;
  if(assigneeDetails){
    currentMember = {
      username: assigneeDetails?.assignedministryperson,
      firstname: assigneeDetails?.assignedministrypersonFirstName,
      lastname: assigneeDetails?.assignedministrypersonLastName,
      fullname: `${assigneeDetails?.assignedministrypersonLastName}, ${assigneeDetails?.assignedministrypersonFirstName}`,
      name: `${assigneeDetails?.assignedministrypersonLastName}, ${assigneeDetails?.assignedministrypersonFirstName}`,
    };
    fullnameArray.push(currentMember);
    fullnameSet.add(currentMember);
  }
  if(requestWatchers){
    requestWatchers?.forEach((watcher) => {
      let fullNameArray = fullnameList?.filter((e) => e.username === watcher?.watchedby);
      let fullName= fullNameArray[0].fullname;
      currentMember = {
        username: watcher?.watchedby,
        firstname: fullName?.split(",")[1],
        lastname: fullName?.split(",")[0],
        fullname: fullName,
        name: fullName,
      };
      if(!fullnameArray?.some((e) => e.username === watcher?.watchedby))
        fullnameArray.push(currentMember);
      fullnameSet.add(currentMember);

    });
  }
  let IAOList = getAssignToList('iao')?.filter((e) => e.type === 'iao');
  if(IAOList && IAOList?.length > 0){
    IAOList.forEach((team) => {
      team?.members.forEach((ministryUser) => {
        currentMember = {
          username: ministryUser?.username,
          firstname: ministryUser?.firstname,
          lastname: ministryUser?.lastname,
          fullname: `${ministryUser?.lastname}, ${ministryUser?.firstname}`,
          name: `${ministryUser?.lastname}, ${ministryUser?.firstname}`
        };
        if(!fullnameArray?.some((e) => e.username === ministryUser?.username))
          fullnameArray.push(currentMember);
        fullnameSet.add(currentMember);

      });
    });
  }
  saveSessionData("ministryRestrictedTagList", fullnameArray);
};

const getRestrictedRequestTagList = () => {
  return getSessionData("restrictedrequesttagList") || [];
};

const isRequestRestricted = (requestDetails, ministryId) => {
  if(ministryId){
    return requestDetails?.iaorestricteddetails?.isrestricted;
  } 
  else
    return requestDetails?.isiaorestricted;
}

const isRequestMinistryRestricted = (requestDetails) => {
  return requestDetails?.ministryrestricteddetails?.isrestricted;
}

const isrecordtimeout = (createDate, slaHrs) => {
  let dt1_str = createDate.replace("|", ",");
  let dt1 = new Date(dt1_str);
  let dt2 = new Date();
  let diff =  (dt2.getTime() - dt1.getTime()) / 1000;
  diff = diff/(60*60)
  let diffhrs = Math.abs(Math.round(diff));
  return diffhrs >= slaHrs;
};

const readUploadedFileAsBytes = (inputFile) => {
  const temporaryFileReader = new FileReader();

  return new Promise((resolve, reject) => {
    temporaryFileReader.onerror = () => {
      temporaryFileReader.abort();
      reject(new DOMException("Problem parsing input file."));
    };

    temporaryFileReader.onload = () => {
      resolve(temporaryFileReader.result);
    };
    temporaryFileReader.readAsArrayBuffer(inputFile);
  });
};

const getCommentTypeIdByName = (commentTypes, name) => {
  const commentType = commentTypes?.find(type => type.name === name);
  return commentType ? commentType.commenttypeid : 0;
};

const getCommentLabelFromId = (commentTypes, id) => {
  const commentType = commentTypes?.find(type => type.commenttypeid === id);
  return commentType ? commentType.label?.toUpperCase() : "";
};

const getCommentTypeFromId = (commentTypes, id) => {
  const commentType = commentTypes?.find(type => type.commenttypeid === id);
  if(commentType != null && commentType != undefined){
    if(commentType.name == "User submitted")
      return "general";
    else
      return commentType.name?.toLowerCase()
  }
  return "";
};

const convertSTRToDate = (dateString) => {
  return dayjs(dateString, "YYYY MMM DD | hh:mm A").utc().format("YYYY-MM-DDTHH:mm:ss.SSS[Z]");
}

const setTeamTagList = (bcgovcode) => {
  //let fullnameList = getFullnameList();
  let iaoFullnameArray = [];
  let fullnameSet = new Set();
  let currentMember;
  let IAOList = getAssignToList('iao')?.filter((e) => e.type === 'iao');
  if(IAOList && IAOList?.length > 0){
    IAOList.forEach((team) => {
      team?.members.forEach((ministryUser) => {
        currentMember = {
          username: ministryUser?.username,
          firstname: ministryUser?.firstname,
          lastname: ministryUser?.lastname,
          fullname: `${ministryUser?.lastname}, ${ministryUser?.firstname}`,
          name: `${ministryUser?.lastname}, ${ministryUser?.firstname}`
        };
        if(!iaoFullnameArray?.some((e) => e.username === ministryUser?.username))
          iaoFullnameArray.push(currentMember);
        fullnameSet.add(currentMember);

      });
    });
    saveSessionData("iaoTagList", iaoFullnameArray);
  }
  let fullnameArray = [];

  if(bcgovcode !== null && bcgovcode !== undefined && bcgovcode !== 'iao'){
    let ministryList= getAssignToList(bcgovcode)
    if(ministryList && ministryList?.length >0){
      ministryList.forEach((team) => {
        team?.members.forEach((ministryUser) => {
          currentMember = {
            username: ministryUser?.username,
            firstname: ministryUser?.firstname,
            lastname: ministryUser?.lastname,
            fullname: `${ministryUser?.lastname}, ${ministryUser?.firstname}`,
            name: `${ministryUser?.lastname}, ${ministryUser?.firstname}`
          };
          if(!fullnameArray?.some((e) => e.username === ministryUser?.username))
            fullnameArray.push(currentMember);
          fullnameSet.add(currentMember);
  
        });
      });
    }
    let _team = bcgovcode.toLowerCase().replace(/['"]+/g, '');
    saveSessionData(`${_team}TagList`, fullnameArray);
  }

  
};

const getIAOTagList = (bcgovcode) => {
  if (bcgovcode === null || bcgovcode === undefined) {
    return [];
  }

  const team = bcgovcode.toLowerCase().replace(/['"]+/g, '');
  let assignedToList = getAssignToList(team);

  // Preserve the existing IAO behaviour: only include IAO teams.
  if (team === 'iao') {
    assignedToList = assignedToList.filter((entry) => entry?.type === 'iao');
  }

  const tagList = [];

  assignedToList.forEach((group) => {
    group?.members?.forEach((member) => {
      if (
        member?.username &&
        !tagList.some((user) => user.username === member.username)
      ) {
        tagList.push({
          username: member.username,
          firstname: member.firstname,
          lastname: member.lastname,
          fullname: `${member.lastname}, ${member.firstname}`,
          name: `${member.lastname}, ${member.firstname}`
        });
      }
    });
  });

  return tagList;
};
export {
  replaceUrl,
  formatDate,
  businessDay,
  addBusinessDays,
  getBusinessDateWithCutoff,
  calculateDaysRemaining,
  isMinistryCoordinator,
  isMinistryLogin,
  getMinistryByValue,
  addToFullnameList,
  getFullnameList,
  getAssignToList,
  getFullnameTeamList,
  ConditionalComponent,
  getMinistryCode,
  errorToast,
  isRequestWatcherOrAssignee,
  isRequestWatcherOrMinistryAssignee,
  formatDateInPst,
  convertDate,
  isProcessingTeam,
  isScanningTeam,
  isFlexTeam,
  isIntakeTeam,
  isOITeam,
  encrypt,
  decrypt,
  addToRestrictedRequestTagList,
  getRestrictedRequestTagList,
  isRequestRestricted,
  isRequestMinistryRestricted,
  getMinistryRestrictedTagList,
  isrecordtimeout,
  isFoiAdmin,
  readUploadedFileAsBytes,
  getUserFullName,
  getCommentTypeIdByName,
  getCommentTypeFromId,
  convertSTRToDate,
  getCommentLabelFromId,
  getIAOAssignToList,
  setTeamTagList,
  calculateBusinessDaysBetween,
  addBusinessDaysToDate,
  getIAOTagList,
  isNotMinistryGroup,
  addBusinessDaysExpanded,
  calculateRecordsDueDate,
  removeBusinessDaysExpanded,
};
