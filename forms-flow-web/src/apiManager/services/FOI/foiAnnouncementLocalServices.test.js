import axios from "axios";
import UserService from "../../../services/UserService";
import {announcementClient} from "./foiAnnouncementServices";

jest.mock("axios", () => jest.fn());
jest.mock("../../endpoints", () => ({}));
jest.mock("../../../services/UserService", () => ({getToken: jest.fn()}));
jest.mock("../../../constants/FOI/announcementConfig", () => ({announcementConfig: {localDemo: true}}));

const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
let fetchMock;

beforeEach(() => {
  axios.mockClear();
  UserService.getToken.mockClear();
  fetchMock = jest.fn().mockResolvedValue({ok: true, json: async () => ({announcements: []})});
  Object.defineProperty(globalThis, "fetch", {configurable: true, writable: true, value: fetchMock});
});
afterEach(() => {
  if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
  else delete globalThis.fetch;
});

test("local transport isolates the disposable API and never retrieves the real token", async () => {
  const payload = {title: "Synthetic notice"};
  await announcementClient.create(payload);
  expect(fetchMock).toHaveBeenCalledWith("http://127.0.0.1:4180/api/foiadmin/announcements", expect.objectContaining({
    method: "POST", credentials: "omit", cache: "no-store", body: JSON.stringify(payload),
    headers: expect.objectContaining({Authorization: "Bearer local-announcement-demo-only", "Content-Type": "application/json"}),
  }));
  expect(axios).not.toHaveBeenCalled();
  expect(UserService.getToken).not.toHaveBeenCalled();
});

test("local active-feed request forwards cancellation and keeps HTTP failures distinguishable", async () => {
  const controller = new AbortController();
  controller.abort();
  fetchMock.mockResolvedValueOnce({ok: false, status: 503});
  await expect(announcementClient.active(controller.signal)).rejects.toMatchObject({response: {status: 503}});
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe("http://127.0.0.1:4180/api/announcements/active");
  expect(options.signal.aborted).toBe(true);
  expect(options).not.toHaveProperty("body");
});
