import React from "react";
import {render, screen, fireEvent, waitFor, within} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import AnnouncementAdmin from "./AnnouncementAdmin";

jest.mock("../../../../apiManager/services/FOI/foiAnnouncementServices", () => ({
  announcementClient: {}, usingLocalAnnouncementApi: true,
  announcementError: (err) => err?.response?.status === 409 ? "Reload before retrying." : "API unavailable.",
}));

jest.mock("./AnnouncementDeliveryStatus", () => () => null);

const admin = {groups: ["/FOI Admin"]};
const row = () => ({id: 7, title: "Maintenance", message: "Save your work.", severity: "warning", status: "draft", version: 2,
  startsAt: new Date(Date.now() - 60000).toISOString(), expiresAt: new Date(Date.now() + 7200000).toISOString(), updatedAt: new Date().toISOString()});
const makeClient = (rows = [row()]) => ({list: jest.fn().mockResolvedValue({announcements: rows, nextOffset: null}),
  create: jest.fn().mockResolvedValue(row()), createPublished: jest.fn().mockResolvedValue(row()), get: jest.fn().mockResolvedValue({...row(), version: 3}), edit: jest.fn().mockResolvedValue(row()), publish: jest.fn().mockResolvedValue(row()),
  withdraw: jest.fn().mockResolvedValue(row()), history: jest.fn().mockResolvedValue({history: [{version: 2, action: "edit", actor: "test@idir", changedAt: row().updatedAt, snapshot: row()}]})});
const show = (client, userDetail = admin) => render(<MemoryRouter><AnnouncementAdmin client={client} userDetail={userDetail}/></MemoryRouter>);
const button = (name) => screen.getByRole("button", {name});

test("denies a non-admin and never calls the API", () => {
  const client = makeClient();
  show(client, {groups: ["/Intake Team"]});
  expect(screen.getByRole("alert")).toHaveTextContent("FOI Admin access is required");
  expect(client.list).not.toHaveBeenCalled();
});

test("renders the returned rows and actions", async () => {
  const client = makeClient(); show(client);
  await screen.findByText("Maintenance");
  expect(screen.getByText("Draft")).toBeInTheDocument();
  expect(button("Publish Maintenance")).toBeEnabled();
  expect(button("Edit Maintenance")).toBeEnabled();
  expect(client.list).toHaveBeenCalledWith(0, {status: "current", severity: "all", search: "", sort: "updated"});
});

test("saves a new draft with plain-text preview and UTC timestamps", async () => {
  const client = makeClient([]); show(client);
  await screen.findByText("No announcements on this page.");
  fireEvent.click(button("New announcement"));
  fireEvent.change(screen.getByLabelText("Title"), {target: {value: "Maintenance preview"}});
  fireEvent.change(screen.getByLabelText("Message"), {target: {value: "<b>Save work</b>"}});
  fireEvent.click(screen.getByRole("radio", {name: "Schedule for later"}));
  fireEvent.click(screen.getByRole("radio", {name: "Custom expiration"}));
  fireEvent.change(screen.getByLabelText("Publication start (Pacific Time)"), {target: {value: "2024-07-15T09:30"}});
  fireEvent.change(screen.getByLabelText("Expiration (Pacific Time)"), {target: {value: "2024-07-15T10:30"}});
  const preview = screen.getByRole("region", {name: "Service announcements"});
  expect(within(preview).getByText("<b>Save work</b>")).toBeInTheDocument();
  fireEvent.click(button("Save draft"));
  await waitFor(() => expect(client.create).toHaveBeenCalledTimes(1));
  expect(client.create.mock.calls[0][0]).toEqual(expect.objectContaining({title: "Maintenance preview", message: "<b>Save work</b>", startsAt: expect.stringMatching(/Z$/), expiresAt: expect.stringMatching(/Z$/)}));
  await screen.findByText("Draft saved. Publish it when ready.");
});

test("preserves unsaved edits when a version conflict occurs", async () => {
  const client = makeClient(); client.edit.mockRejectedValue({response: {status: 409}}); show(client);
  await screen.findByText("Maintenance");
  fireEvent.click(button("Edit Maintenance"));
  fireEvent.change(screen.getByLabelText("Title"), {target: {value: "My unsaved edit"}});
  fireEvent.click(button("Save draft"));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Title")).toHaveValue("My unsaved edit");
  expect(client.edit).toHaveBeenCalledWith(7, 2, expect.objectContaining({title: "My unsaved edit"}));
});

test("requires explicit publication confirmation and uses the current version", async () => {
  const client = makeClient(); show(client); await screen.findByText("Maintenance");
  fireEvent.click(button("Publish Maintenance"));
  expect(client.publish).not.toHaveBeenCalled();
  fireEvent.click(button("Review and publish"));
  expect(client.publish).not.toHaveBeenCalled();
  fireEvent.click(button("Confirm publish"));
  await waitFor(() => expect(client.publish).toHaveBeenCalledWith(7, 2, expect.objectContaining({publication: expect.objectContaining({mode: "immediate"}), payload: expect.objectContaining({title: "Maintenance"})})));
  await screen.findByText("Announcement published.");
});

test("withdraws a published notice only after confirmation", async () => {
  const client = makeClient([{...row(), status: "published"}]); show(client); await screen.findByText("Maintenance");
  fireEvent.click(button("Withdraw Maintenance"));
  expect(client.withdraw).not.toHaveBeenCalled();
  fireEvent.click(button("Confirm withdrawal"));
  await waitFor(() => expect(client.withdraw).toHaveBeenCalledWith(7, 2));
  await screen.findByText("Announcement withdrawn.");
});

test("renders revision history with the recorded actor", async () => {
  const client = makeClient(); show(client); await screen.findByText("Maintenance");
  fireEvent.click(button("History for Maintenance"));
  await screen.findByText(/Revision 2 · Edit · test@idir/);
  expect(client.history).toHaveBeenCalledWith(7);
});

test("distinguishes a failed list request from an empty successful result", async () => {
  const client = makeClient(); client.list.mockRejectedValue(new Error("offline")); show(client);
  await screen.findByRole("alert");
  expect(screen.queryByText("No announcements on this page.")).not.toBeInTheDocument();
});

test("expired publications are read-only but can be duplicated", async () => {
  const expired = {...row(), status: "published", startsAt: "2000-01-01T00:00:00Z", expiresAt: "2000-01-01T01:00:00Z", linkText: "Details", linkUrl: "https://www.example.com/status"};
  const client = makeClient([expired]); show(client); await screen.findByText("Expired");
  expect(screen.queryByRole("button", {name: "Withdraw Maintenance"})).not.toBeInTheDocument();
  expect(screen.queryByRole("button", {name: "Edit Maintenance"})).not.toBeInTheDocument();
  expect(button("History for Maintenance")).toBeEnabled();
  fireEvent.click(button("Duplicate Maintenance"));
  expect(screen.getByLabelText("Title")).toHaveValue(expired.title);
  expect(screen.getByLabelText("Link URL")).toHaveValue(expired.linkUrl);
  expect(client.create).not.toHaveBeenCalled();
  fireEvent.click(button("Save draft"));
  await waitFor(() => expect(client.create).toHaveBeenCalledTimes(1));
  const payload = client.create.mock.calls[0][0];
  expect(payload).toEqual(expect.objectContaining({title: expired.title, linkText: expired.linkText, linkUrl: expired.linkUrl}));
  expect(Date.parse(payload.expiresAt)).toBeGreaterThan(Date.now());
  expect(payload).not.toHaveProperty("id");
  expect(client.edit).not.toHaveBeenCalled();
  expect(client.publish).not.toHaveBeenCalled();
});

test("severity is a labelled radio group with a live preview and optional hyperlink", async () => {
  const client = makeClient([]); show(client);
  await screen.findByText("No announcements on this page.");
  fireEvent.click(button("New announcement"));
  expect(screen.getByRole("group", {name: "Display duration"})).toBeInTheDocument();
  const group = screen.getByRole("group", {name: "Severity"});
  expect(within(group).getAllByRole("radio")).toHaveLength(4);
  expect(within(group).getByRole("radio", {name: "Information"})).toBeChecked();
  fireEvent.click(within(group).getByRole("radio", {name: "Critical"}));
  expect(within(group).getByRole("radio", {name: "Critical"})).toBeChecked();
  fireEvent.change(screen.getByLabelText("Title"), {target: {value: "Outage"}});
  fireEvent.change(screen.getByLabelText("Message"), {target: {value: "Details follow."}});
  fireEvent.change(screen.getByLabelText("Link display text"), {target: {value: "Status details"}});
  fireEvent.change(screen.getByLabelText("Link URL"), {target: {value: "https://www.example.com/status"}});
  const preview = screen.getByRole("region", {name: "Service announcements"});
  expect(within(preview).getByText("Service disruption:")).toBeInTheDocument();
  expect(within(preview).getByRole("link", {name: /Status details/})).toHaveAttribute("href", "https://www.example.com/status");
  fireEvent.click(button("Save draft"));
  await waitFor(() => expect(client.create).toHaveBeenCalledWith(expect.objectContaining({severity: "critical", linkText: "Status details", linkUrl: "https://www.example.com/status"})));
});


test("search, lifecycle and severity filters are passed to the server before pagination", async () => {
  const client = makeClient(); show(client); await screen.findByText("Maintenance");
  fireEvent.click(within(screen.getByRole("group", {name: "Filter by status"})).getByRole("button", {name: "History"}));
  await waitFor(() => expect(client.list).toHaveBeenLastCalledWith(0, expect.objectContaining({status: "history"})));
  await waitFor(() => expect(screen.getByLabelText("Search announcements")).toBeEnabled());
  fireEvent.change(screen.getByLabelText("Search announcements"), {target: {value: "upload delay"}});
  fireEvent.click(button("Search"));
  await waitFor(() => expect(client.list).toHaveBeenLastCalledWith(0, expect.objectContaining({search: "upload delay"})));
  await waitFor(() => expect(screen.getByLabelText("Filter by severity")).toBeEnabled());
  fireEvent.change(screen.getByLabelText("Filter by severity"), {target: {value: "critical"}});
  await waitFor(() => expect(client.list).toHaveBeenLastCalledWith(0, expect.objectContaining({severity: "critical", status: "history", search: "upload delay"})));
});

test("direct publication uses a full preview and only one confirmed create-and-publish request", async () => {
  const client = makeClient([]); show(client); await screen.findByText("No announcements on this page.");
  fireEvent.click(button("New announcement"));
  fireEvent.change(screen.getByLabelText("Title"), {target: {value: "Outage"}});
  fireEvent.change(screen.getByLabelText("Message"), {target: {value: "Details follow."}});
  fireEvent.click(screen.getByRole("radio", {name: "4 hours"}));
  fireEvent.click(button("Review and publish"));
  const confirmation = screen.getByRole("region", {name: "Confirm announcement action"});
  expect(within(confirmation).getByText("Details follow.")).toBeInTheDocument();
  expect(client.createPublished).not.toHaveBeenCalled();
  fireEvent.click(button("Confirm publish"));
  await waitFor(() => expect(client.createPublished).toHaveBeenCalledWith(expect.objectContaining({title: "Outage"}), {mode: "immediate", durationMinutes: 240}));
  expect(client.create).not.toHaveBeenCalled();
});

test("template placeholders block publication but not draft saving", async () => {
  const client = makeClient([]); show(client); await screen.findByText("No announcements on this page.");
  fireEvent.click(button("New announcement"));
  fireEvent.change(screen.getByLabelText("Start from a template (optional)"), {target: {value: "1"}});
  expect(screen.getByLabelText("Title")).toHaveValue("FOI FLOW service disruption");
  fireEvent.click(button("Review and publish"));
  expect(screen.getByRole("alert")).toHaveTextContent("Replace the template placeholders");
  expect(client.createPublished).not.toHaveBeenCalled();
  fireEvent.click(button("Save draft"));
  await waitFor(() => expect(client.create).toHaveBeenCalledTimes(1));
});

test("view details is read-only and does not open an editor", async () => {
  const client = makeClient(); show(client); await screen.findByText("Maintenance");
  fireEvent.click(button("View Maintenance"));
  expect(within(screen.getByRole("region", {name: "Announcement details"})).getByText("Save your work.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
  fireEvent.click(button("Close details"));
  expect(screen.queryByRole("region", {name: "Announcement details"})).not.toBeInTheDocument();
});

test("live edit requires confirmation, and backing out preserves the edited text", async () => {
  const client = makeClient([{...row(), status: "published"}]); show(client); await screen.findByText("Maintenance");
  fireEvent.click(button("Edit Maintenance"));
  fireEvent.change(screen.getByLabelText("Title"), {target: {value: "Updated outage"}});
  fireEvent.click(button("Review live update"));
  expect(client.edit).not.toHaveBeenCalled();
  fireEvent.click(button("Back to editor"));
  expect(screen.getByLabelText("Title")).toHaveValue("Updated outage");
  fireEvent.click(button("Review live update"));
  fireEvent.click(button("Update live announcement"));
  await waitFor(() => expect(client.edit).toHaveBeenCalledWith(7, 2, expect.objectContaining({title: "Updated outage"})));
});


test("cancel warns before discarding a changed draft", async () => {
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
  try {
    const client = makeClient([]); show(client); await screen.findByText("No announcements on this page.");
    fireEvent.click(button("New announcement"));
    fireEvent.change(screen.getByLabelText("Title"), {target: {value: "Unsaved title"}});
    fireEvent.click(button("Cancel"));
    expect(confirm).toHaveBeenCalled();
    expect(screen.getByLabelText("Title")).toHaveValue("Unsaved title");
    confirm.mockReturnValue(true);
    fireEvent.click(button("Cancel"));
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
  } finally {confirm.mockRestore();}
});

test("a stale draft can explicitly adopt the latest version without losing edits", async () => {
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
  try {
    const client = makeClient(); client.edit.mockRejectedValueOnce({response: {status: 409}}); show(client);
    await screen.findByText("Maintenance"); fireEvent.click(button("Edit Maintenance"));
    fireEvent.change(screen.getByLabelText("Title"), {target: {value: "My edit"}});
    fireEvent.click(button("Save draft")); await screen.findByRole("alert");
    fireEvent.click(button("View latest revision")); await screen.findByRole("region", {name: "Announcement details"});
    fireEvent.click(button("Use latest revision as base"));
    expect(screen.getByLabelText("Title")).toHaveValue("My edit");
    fireEvent.click(button("Save draft"));
    await waitFor(() => expect(client.edit).toHaveBeenLastCalledWith(7, 3, expect.objectContaining({title: "My edit"})));
  } finally {confirm.mockRestore();}
});


test.each([ ["info", "Information"], ["warning", "Warning"], ["critical", "Critical"], ["success", "Service restored"] ])("table shows a labelled %s severity icon", async (severity, label) => {
  const client = makeClient([{...row(), severity}]);
  const {container} = show(client);
  await screen.findByText("Maintenance");
  const cell = container.querySelector(`.announcement-table-severity--${severity}`);
  expect(cell).toHaveTextContent(label);
  expect(cell.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
});
