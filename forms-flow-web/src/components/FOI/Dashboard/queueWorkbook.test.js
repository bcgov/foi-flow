/** @jest-environment node */
import { Blob } from "buffer";
import { queueWorkbook } from "./queueWorkbook";

global.Blob = Blob;

test("all Office parts use classic ZIP 2.0 with inline CRC and size, no descriptors", async () => {
  const columns = ["axisRequestId", "applicantName", "DueDateValue", "requestpagecount"]
    .map(field => ({ field, headerName: field, width: 140 }));
  const row = { axisRequestId: "0001", applicantName: "=A1 <&> É 漢字\n🌲", DueDateValue: "2024-04-15", requestpagecount: 0 };
  const file = await queueWorkbook(columns, [row, { ...row, applicantName: "+Second" }]);
  expect(file.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const bytes = Buffer.from(await file.arrayBuffer());
  const end = bytes.length - 22;
  expect(bytes.readUInt32LE(end)).toBe(0x06054b50);
  expect(bytes.readUInt16LE(end + 10)).toBe(6);
  let central = bytes.readUInt32LE(end + 16);
  expect(central + bytes.readUInt32LE(end + 12)).toBe(end);

  let local = 0;
  const parts = {};
  for (let i = 0; i < 6; i++) {
    expect(bytes.readUInt32LE(central)).toBe(0x02014b50);
    expect(bytes.readUInt32LE(central + 42)).toBe(local);
    expect(bytes.readUInt32LE(local)).toBe(0x04034b50);
    expect(bytes.readUInt16LE(local + 4)).toBe(20);
    expect(bytes.readUInt16LE(central + 6)).toBe(20);
    expect(bytes.readUInt16LE(local + 6)).toBe(0);
    expect(bytes.readUInt16LE(local + 8)).toBe(0);
    expect(bytes.subarray(local + 4, local + 30)).toEqual(bytes.subarray(central + 6, central + 32));
    const size = bytes.readUInt32LE(local + 18);
    expect(bytes.readUInt32LE(local + 22)).toBe(size);
    const length = bytes.readUInt16LE(local + 26);
    const start = local + 30 + length;
    const name = bytes.toString("utf8", local + 30, start);
    expect(bytes.toString("utf8", central + 46, central + 46 + length)).toBe(name);
    const payload = bytes.subarray(start, start + size);
    let crc = -1;
    for (const byte of payload) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    expect(bytes.readUInt32LE(local + 14)).toBe(~crc >>> 0);
    parts[name] = payload.toString("utf8");
    local = start + size;
    central += 46 + length;
  }
  expect(local).toBe(bytes.readUInt32LE(end + 16));
  expect(central).toBe(end);
  expect(Object.keys(parts)).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml",
    "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]);
  const sheet = parts["xl/worksheets/sheet1.xml"];
  expect(sheet).toContain('state="frozen"');
  expect(sheet).toContain('autoFilter ref="A1:D3"');
  expect(sheet).toContain(">0001</t>");
  expect(sheet).toContain("=A1 &lt;&amp;&gt; É 漢字\n🌲");
  expect(sheet).toContain("+Second");
  expect(sheet).toContain('<c r="C2" s="2"><v>45397</v></c>');
  expect(sheet).toContain('<c r="D2"><v>0</v></c>');
  expect(sheet).not.toMatch(/<f[ >]/);
});
