// Match dashboardservice's export shapes. The three IAO catalogs share the
// same endpoint and projection. An ID identifies a request, not an applicant.
export const exportQueues = ["intake", "processing", "flex", "ministry", "oi"];

const positive = value => Number.isSafeInteger(value) && value > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;
const digits = value => typeof value === "string" && /^\d{1,15}$/.test(value);
const text = value => typeof value === "string" && value.trim().length > 0;
const nullableText = value => value === null || typeof value === "string";
const date = value => text(value) && Number.isFinite(Date.parse(value.replace(" ", "T")));
const optionalDate = value => value === null || date(value);
const typeName = value => value.trim().toLowerCase().replace(/^proactive ?disclosure$/, "pd");

function validMinistries(value) {
  if (value === null || value === "") return true;
  if (typeof value !== "string") return false;
  const ministries = JSON.parse(value);
  return Array.isArray(ministries) && ministries.every(item =>
    nullableText(item?.code) && (item.iaocode === undefined || nullableText(item.iaocode)));
}

// The dashboard serializes OI publication dates as "%b %d %Y" or "N/A".
// Date.parse also accepts other formats and rolls impossible dates forward.
const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
function validPublicationDate(value) {
  if (value === "N/A") return true;
  const match = typeof value === "string" && /^([A-Z][a-z]{2}) (\d{2}) (\d{4})$/.exec(value);
  if (!match) return false;
  const month = months.indexOf(match[1]), day = Number(match[2]), year = Number(match[3]);
  return year >= 1901 && month >= 0 && day >= 1 && day <= new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

function validOI(row) {
  // Only raw proactive disclosures lack a Ministry ID. The query projects
  // the same identifier twice and there is no linked OI record.
  if (row.ministryrequestid === null && (row.requestType !== "PD" ||
      row.foiopeninforequestid !== null || row.axisRequestId !== row.idNumber)) return false;
  return row.foirequestid === row.id && ["G", "P", "PD"].includes(row.requestType) &&
    (row.ministryrequestid === null || positive(row.ministryrequestid)) &&
    (row.foiopeninforequestid === null || positive(row.foiopeninforequestid)) &&
    (row.recordspagecount === null || digits(row.recordspagecount)) &&
    (row.closedDate === "N/A" || digits(row.closedDate)) &&
    validPublicationDate(row.publicationDate) &&
    nullableText(row.publicationStatus) && nullableText(row.assignedTo) &&
    nullableText(row.applicantType) && nullableText(row.reportperiod);
}

function matchesFilters(row, restricted, selection) {
  const { states, types, queueRestricted, queuePhased, queueOipc } = selection || {};
  return (!states?.length || states.some(state => state.trim().toLowerCase() === row.currentState.trim().toLowerCase())) &&
    (!types?.length || types.some(type => typeName(type) === typeName(row.requestType))) &&
    (typeof queueRestricted !== "boolean" || restricted === queueRestricted) &&
    (typeof queuePhased !== "boolean" || row.isphasedrelease === queuePhased) &&
    (typeof queueOipc !== "boolean" || row.isoipcreview === queueOipc);
}

function validRow(row, queueKey, selection) {
  // First Review can precede creation of the optional Open Information
  // record. The outer join then supplies an explicit null ID and version.
  const awaitingOI = queueKey === "oi" && row?.foiopeninforequestid === null &&
    row.version === null && positive(row.ministryrequestid);
  if (!positive(row?.id) || (!awaitingOI && !positive(row.version)) || !text(row.idNumber) ||
      !text(row.currentState) || !text(row.requestType) || !nullableText(row.proactivedisclosurecategory)) return false;

  // Only proactive disclosure displays the file number when Axis is blank.
  const proactive = row.requestType === (queueKey === "oi" ? "PD" : "proactive disclosure");
  if (!text(row.axisRequestId) && !(proactive && (row.axisRequestId === "" || row.axisRequestId === null))) return false;
  if (queueKey === "oi") return validOI(row);

  const ministry = queueKey === "ministry";
  const restricted = ministry ? row.isministryrestricted : row.isiaorestricted;
  if (!["general", "personal", "pd"].includes(typeName(row.requestType)) ||
      typeof restricted !== "boolean" || typeof row.isphasedrelease !== "boolean" || typeof row.isoipcreview !== "boolean" ||
      !matchesFilters(row, restricted, selection) || !nullableText(row.applicantcategory) ||
      !nullableText(row.assignedToFormatted) || !(row.requestpagecount === null || count(row.requestpagecount)) ||
      !optionalDate(row.cfrduedate) || !optionalDate(row.duedate) || !optionalDate(row.receivedDateUF)) return false;

  if (ministry) return positive(row.ministryrequestid) && nullableText(row.ministryAssignedToFormatted) &&
    nullableText(row.assignedToFirstName) && nullableText(row.assignedToLastName);

  const raw = row.ministryrequestid === undefined;
  return row.foirequestid === row.id && nullableText(row.firstName) && nullableText(row.lastName) &&
    nullableText(row.onBehalfFormatted) && validMinistries(row.selectedMinistries) &&
    (raw ? row.idNumber === "U-00" + row.id && row.extensions === undefined
      : positive(row.ministryrequestid) && count(row.extensions));
}

export function queueExportRows(response, queueKey, total, limit, selection) {
  const { data: rows, meta } = response?.data || {};
  const filters = queueKey !== "oi";
  if (response?.status !== 200 || !exportQueues.includes(queueKey) ||
      !Array.isArray(rows) || !rows.length || rows.length !== total || rows.length !== meta?.total ||
      rows.length > limit || rows.length > 5000 || meta.queueExportLimit !== limit ||
      meta.page !== 1 || meta.pages !== 1 || meta.has_next !== false || meta.has_prev !== false ||
      meta.next_num !== null || meta.prev_num !== null ||
      meta.queueFlagFilters !== filters || meta.queueColumnFilters !== filters) {
    throw new Error("Incomplete queue export");
  }
  for (const row of rows) {
    if (!validRow(row, queueKey, selection)) throw new Error("Invalid queue row");
  }
  return rows;
}
