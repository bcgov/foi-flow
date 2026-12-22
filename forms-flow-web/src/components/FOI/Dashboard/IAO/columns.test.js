import { getTableInfo } from "./columns";
import { getDefaultColumnVisibility, normalizeColumnLayout } from "../columnPreferences";

const fields = (columns) => columns.map((column) => column.field);
const visibleByDefault = (columns) =>
  Object.entries(getDefaultColumnVisibility(columns))
    .filter(([, visible]) => visible)
    .map(([field]) => field);

describe("IAO queue column catalogs", () => {
  it.each([
    [["Intake Team"], "intake"],
    [["Scanning Team"], "processing"],
    [["Flex Team"], "flex"],
  ])("gives %s a column-preference queue key", (groups, queueKey) => {
    const tableInfo = getTableInfo(groups);
    expect(tableInfo.queueKey).toBe(queueKey);
    const locked = tableInfo.columns.filter((c) => c.hideable === false);
    expect(fields(locked)).toEqual(["flags", "axisRequestId"]);
  });

  it("keeps the previous default layout and adds optional Intake columns", () => {
    const { columns } = getTableInfo(["Intake Team"]);
    expect(visibleByDefault(columns)).toEqual([
      "flags",
      "axisRequestId",
      "selectedMinistries",
      "requestType",
      "applicantName",
      "onBehalfFormatted",
      "applicantcategory",
      "currentState",
      "assignedToFormatted",
      "DaysLeftValue",
      "extensions",
      "receivedDate",
    ]);
    expect(fields(columns)).toEqual(
      expect.arrayContaining(["cfrduedate", "requestpagecount"])
    );
  });

  it("does not let one team's sort leak into another team (fresh objects)", () => {
    expect(getTableInfo(["Intake Team"]).sort[0].field).toBe("intakeSorting");
    expect(getTableInfo(["Scanning Team"]).sort[0].field).toBe("defaultSorting");
  });

  it("enables OI with an independent key and its original visible columns", () => {
    const { columns, queueKey, sort } = getTableInfo(["OI Team"]);
    expect(queueKey).toBe("oi");
    expect(sort).toEqual([{ field: "defaultSorting", sort: "asc" }]);
    expect(visibleByDefault(columns)).toEqual([
      "axisRequestId", "currentState", "reportPeriod", "recordspagecount",
      "publicationStatus", "closedDate", "publicationDate", "assignedTo", "applicantType"
    ]);
    expect(fields(columns.filter((c) => c.hideable === false))).toEqual(["axisRequestId"]);
    expect(columns.find((c) => c.field === "reportPeriod").sortable).toBe(false);
    const layout = normalizeColumnLayout(columns, { visibility: { axisRequestId: false, publicationStatus: false } });
    expect(layout.visibility.axisRequestId).toBe(true);
    expect(layout.visibility.publicationStatus).toBe(false);
  });
});
