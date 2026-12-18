import axios from "axios";
import UserService from "../../../services/UserService";
import {announcementClient, announcementError} from "./foiAnnouncementServices";

jest.mock("axios", () => jest.fn());
jest.mock("../../endpoints", () => ({FOI_ADMIN_ANNOUNCEMENTS: "https://api.example.test/api/foiadmin/announcements", FOI_ACTIVE_ANNOUNCEMENTS: "https://api.example.test/api/announcements/active"}));
jest.mock("../../../services/UserService", () => ({getToken: jest.fn()}));

beforeEach(() => {
  axios.mockReset(); axios.mockResolvedValue({data: {ok: true}});
  UserService.getToken.mockReset(); UserService.getToken.mockReturnValue("test-token");
});

test("fetches the authenticated list with explicit pagination", async () => {
  await expect(announcementClient.list(20)).resolves.toEqual({ok: true});
  expect(axios).toHaveBeenCalledWith(expect.objectContaining({method: "GET", url: "https://api.example.test/api/foiadmin/announcements?limit=20&offset=20", timeout: 10000, headers: expect.objectContaining({Authorization: "Bearer test-token"})}));
});

test("uses the expected revision for edits and lifecycle transitions", async () => {
  await announcementClient.edit(7, 3, {title: "New"});
  expect(axios).toHaveBeenLastCalledWith(expect.objectContaining({method: "PUT", url: "https://api.example.test/api/foiadmin/announcements/7", data: {title: "New", version: 3}}));
  await announcementClient.publish(7, 4);
  expect(axios).toHaveBeenLastCalledWith(expect.objectContaining({method: "POST", url: "https://api.example.test/api/foiadmin/announcements/7/publish", data: {version: 4}}));
  await announcementClient.withdraw(7, 5);
  expect(axios).toHaveBeenLastCalledWith(expect.objectContaining({method: "POST", url: "https://api.example.test/api/foiadmin/announcements/7/withdraw", data: {version: 5}}));
});

test("requests the active feed separately from administrative records", async () => {
  await announcementClient.active();
  expect(axios).toHaveBeenCalledWith(expect.objectContaining({method: "GET", url: "https://api.example.test/api/announcements/active"}));
});

test("does not send an API request when authentication is missing", async () => {
  UserService.getToken.mockReturnValue(undefined);
  await expect(announcementClient.list()).rejects.toMatchObject({response: {status: 401}});
  expect(axios).not.toHaveBeenCalled();
});

test("does not leak raw transport errors into the user-facing message", () => {
  expect(announcementError({message: "secret-token", response: {status: 409}})).toMatch(/changed/);
  expect(announcementError({message: "secret-token"})).not.toContain("secret-token");
});


test("encodes server-side filters and publishes a reviewed notice in a single request", async () => {
  await announcementClient.list(20, {status: "history", search: "upload & review"});
  expect(axios).toHaveBeenLastCalledWith(expect.objectContaining({url: "https://api.example.test/api/foiadmin/announcements?limit=20&offset=20&status=history&search=upload+%26+review"}));
  await announcementClient.createPublished({title: "Outage"}, {mode: "immediate", durationMinutes: 60});
  expect(axios).toHaveBeenLastCalledWith(expect.objectContaining({method: "POST", data: {title: "Outage", publication: {mode: "immediate", durationMinutes: 60}}}));
});
