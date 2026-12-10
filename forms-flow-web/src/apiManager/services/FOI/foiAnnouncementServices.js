import axios from "axios";
import API from "../../endpoints";
import UserService from "../../../services/UserService";
import { announcementConfig } from "../../../constants/FOI/announcementConfig";

// The POC must never send production credentials or write to the existing API.
// Production configuration never selects this branch.
const localApi = announcementConfig.localDemo;
const localOrigin = "http://127.0.0.1:4180";
export const usingLocalAnnouncementApi = localApi;
export const ANNOUNCEMENTS_CHANGED_EVENT = "foi:announcements-changed";

export const announcementError = (error) => {
  const status = error?.response?.status;
  if (status === 401) return "Your session is unavailable. Sign in again.";
  if (status === 403) return "You are not authorized to manage service announcements.";
  if (status === 409) return "The announcement changed or can no longer be edited. Your unsaved text is preserved. Review the current revision or update the publication window before retrying.";
  if (status === 400) return "Invalid announcement fields. Check the content and publication window.";
  if (status === 404) return "This announcement no longer exists. Reload the list.";
  if (status === 503) return "Announcement storage is temporarily unavailable.";
  return localApi ? "Local announcement API unavailable. Start the disposable local API on port 4180." : "Unable to contact the announcement API. Try again.";
};

const requestLocal = async (method, path, {data, active, signal}) => {
  if (!["localhost", "127.0.0.1"].includes(window.location.hostname)) {
    throw new Error("Local announcement mode is restricted to localhost.");
  }
  const url = `${localOrigin}/api/${active ? "announcements/active" : "foiadmin/announcements"}${path}`;
  // Keep the demo entirely separate from any application-wide Axios interceptors.
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort, {once: true});
  const timeout = window.setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      method, signal: controller.signal, credentials: "omit", cache: "no-store",
      headers: {Authorization: "Bearer local-announcement-demo-only", Accept: "application/json", ...(data !== undefined ? {"Content-Type": "application/json"} : {})},
      ...(data !== undefined ? {body: JSON.stringify(data)} : {}),
    });
    if (!response.ok) {
      const error = new Error("Local announcement API request failed.");
      error.response = {status: response.status};
      throw error;
    }
    return await response.json();
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
};

const requestAuthenticated = async (method, path, {data, active, signal}) => {
  const url = `${active ? API.FOI_ACTIVE_ANNOUNCEMENTS : API.FOI_ADMIN_ANNOUNCEMENTS}${path}`;
  const token = UserService.getToken();
  if (typeof token !== "string" || !token.trim()) {
    const error = new Error("Authentication required.");
    error.response = {status: 401};
    throw error;
  }
  const response = await axios({method, url, data, timeout: 10000, withCredentials: false, ...(signal ? {signal} : {}),
    headers: {Authorization: `Bearer ${token}`, Accept: "application/json"}});
  return response.data;
};

const request = (method, path, options = {}) => localApi
  ? requestLocal(method, path, options)
  : requestAuthenticated(method, path, options);

const mutate = async (method, path, data) => {
  const result = await request(method, path, {data});
  window.dispatchEvent(new Event(ANNOUNCEMENTS_CHANGED_EVENT));
  return result;
};

export const announcementClient = {
  list: (offset = 0, filters = {}) => {
    const query = new URLSearchParams({limit: "20", offset: String(offset), ...filters});
    return request("GET", `?${query.toString()}`);
  },
  create: (payload) => mutate("POST", "", payload),
  edit: (id, version, payload) => mutate("PUT", `/${id}`, {...payload, version}),
  publish: (id, version, review) => mutate("POST", `/${id}/publish`, {version, ...review}),
  createPublished: (payload, publication) => mutate("POST", "", {...payload, publication}),
  withdraw: (id, version) => mutate("POST", `/${id}/withdraw`, {version}),
  get: (id) => request("GET", `/${id}`),
  history: (id) => request("GET", `/${id}/history`),
  active: (signal) => request("GET", "", {active: true, signal}),
};
