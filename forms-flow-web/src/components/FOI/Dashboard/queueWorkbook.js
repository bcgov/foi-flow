import { strToU8, zipSync } from "fflate";

const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packages = "http://schemas.openxmlformats.org/package/2006";
const media = "application/vnd.openxmlformats-officedocument.spreadsheetml";
const dates = new Set(["receivedDate", "DueDateValue", "CFRDueDateValue", "cfrduedate", "closedDate", "publicationDate"]);
const numbers = new Set(["extensions", "requestpagecount", "recordspagecount", "DaysLeftValue"]);
const months = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");

function serial(text) {
  const parts = /^([A-Z]{3}) (\d{1,2}) (\d{4})$/.exec(text.toUpperCase());
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!parts && !iso) return null;
  const [y, m, d] = parts ? [+parts[3], months.indexOf(parts[1]), +parts[2]] : [+iso[1], +iso[2]-1, +iso[3]];
  const t = new Date(Date.UTC(y, m, d));
  if (y < 1901 || t.getUTCFullYear() !== y || t.getUTCMonth() !== m || t.getUTCDate() !== d) return null;
  return t.getTime() / 86400000 + 25569;
}

function xml(value) {
  if (value.length > 32767) throw new Error("Cell exceeds Excel text limit");
  return value.replace(/_x[0-9a-f]{4}_/gi, token => "_x005F_" + token.slice(1))
    .replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Only fixed numeric fields and parsed calendar dates use <v>. Every other
// value is literal inline text, including identifiers and formula-like input.
function cell(ref, field, value) {
  const text = value == null || Number.isNaN(value) ? "" : String(value);
  if (dates.has(field)) {
    const day = serial(text);
    if (day !== null) return `<c r="${ref}" s="2"><v>${day}</v></c>`;
  }
  if (numbers.has(field) && /^-?\d{1,15}$/.test(text)) return `<c r="${ref}"><v>${Number(text)}</v></c>`;
  return `<c r="${ref}" s="${field ? 0 : 1}" t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
}

function display(column, row) {
  if (column.field === "flags") return [
    (row.isiaorestricted || row.isministryrestricted) && "Restricted",
    row.isoipcreview && "OIPC Review", row.isphasedrelease && "Phased Release"
  ].filter(Boolean).join(", ");
  const value = row[column.field];
  if (column.field === "cfrduedate" && !value) return "";
  if (column.field === "receivedDate" && !row.receivedDateUF) return "";
  const getter = column.valueGetter || column.autoFitValue;
  return getter ? getter({ row, value, field: column.field }) : value;
}

const styles = `<styleSheet xmlns="${main}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF003366"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export async function queueWorkbook(columns, rows, current = () => true) {
  if (!columns.length || columns.length > 26 || !rows.length) throw new Error("Unexpected queue dimensions");
  const letter = i => String.fromCharCode(65 + i);
  const widths = columns.map(c => Math.min(55, Math.max(c.headerName.length + 6, Math.round(c.width / 7) || 18)));
  const lines = [`<row r="1" ht="22" customHeight="1">${columns.map((c, i) => cell(letter(i)+"1", null, c.headerName)).join("")}</row>`];
  let last = Date.now();
  for (let index = 0; index < rows.length; index++) {
    if (Date.now() - last > 30) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (!current()) throw new Error("Queue changed");
      last = Date.now();
    }
    const n = index + 2;
    const cells = columns.map((c, i) => {
      const value = display(c, rows[index]);
      widths[i] = Math.min(55, Math.max(widths[i], String(value ?? "").length + 3));
      return cell(letter(i) + n, c.field, value);
    });
    lines.push(`<row r="${n}">${cells.join("")}</row>`);
  }
  const cols = widths.map((w, i) => `<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join("");
  const sheet = `<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${lines.join("")}</sheetData><autoFilter ref="A1:${letter(columns.length-1)}${rows.length+1}"/></worksheet>`;
  const files = {
    "[Content_Types].xml": `<Types xmlns="${packages}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${media}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${media}.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${media}.worksheet+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${packages}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Requests" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${packages}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": styles,
    "xl/worksheets/sheet1.xml": sheet
  };
  // Office needs classic ZIP headers. These fixed ASCII part names have
  // no extra fields, comments or descriptors. Reject ZIP64 before packing.
  const parts = {};
  let size = 22; // End of central directory
  for (const [name, input] of Object.entries(files)) {
    parts[name] = strToU8(input);
    size += 30 + 46 + 2 * name.length + parts[name].byteLength;
    if (size >= 0xffffffff) throw new Error("Workbook exceeds classic ZIP size");
  }
  if (!current()) throw new Error("Queue changed");
  return new Blob([zipSync(parts, { level: 0 })], { type: media + ".sheet" });
}
