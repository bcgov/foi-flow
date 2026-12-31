import React, { useLayoutEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import Button from "@mui/material/Button";
import FileDownload from "@mui/icons-material/FileDownload";
import { toast } from "react-toastify";
import { queueButton } from "./queueButtonStyles";
import API from "../../../apiManager/endpoints";
import { httpGETRequest } from "../../../apiManager/httpRequestHandler";
import { queueColumnParams } from "../../../constants/FOI/queueFlags";
import UserService from "../../../services/UserService";
import { captureSession } from "../../../services/sessionOwnership";
import { queueWorkbook } from "./queueWorkbook";
import { exportQueues, queueExportRows } from "./queueExportRows";

const names = { All: "Team", myRequests: "My", watchingRequests: "Watching", unassignedRequests: "Unassigned" };

function download(blob, filename, current) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  try {
    if (!current()) return false;
    link.click();
    return true;
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
}

export default function QueueExport({ workspace, queueKey, user, limit, total, loading, sort, filters, keyword, tab, selection }) {
  const [busy, setBusy] = useState(false);
  const notice = useRef(null);
  const operation = useRef(null);
  const authorized = useSelector(state => state.user?.isAuthenticated && state.user?.isAuthorized);
  const roles = useSelector(state => state.user?.roles);
  const columns = workspace.layout.gridColumns.filter(c => workspace.columnVisibilityModel[c.field] !== false);
  const scope = JSON.stringify([authorized, user?.sub, user?.preferred_username, user?.groups, roles, limit,
    queueKey, sort, filters, keyword, tab, selection, columns.map(c => c.field)]);
  function dismissNotice() {
    if (notice.current != null) toast.dismiss(notice.current);
    notice.current = null;
  }
  function notify(show, message) {
    dismissNotice();
    notice.current = show(message);
  }
  useLayoutEffect(() => {
    setBusy(false);
    return () => { operation.current = null; dismissNotice(); };
  }, [scope]);

  if (!authorized || !user?.preferred_username || !exportQueues.includes(queueKey) ||
      !Object.prototype.hasOwnProperty.call(names, tab) || (queueKey === "ministry" && tab === "unassignedRequests") ||
      !Number.isInteger(limit) || limit <= 0 || limit > 5000) return null;
  const narrow = "More than " + limit.toLocaleString() + " matches. Narrow the filters to export.";

  async function exportWorkbook(current) {
    const url = queueKey === "ministry" ? API.FOI_GET_MINISTRY_REQUESTS_PAGE_API : API.FOI_GET_REQUESTS_PAGE_API;
    const response = await httpGETRequest(url, {
      queueExport: 1, page: 1, size: 1, additionalfilter: tab,
      sortingitems: sort.map(item => item.field), sortingorders: sort.map(item => item.sort),
      keyword, filters, ...queueColumnParams(selection)
    }, UserService.getToken());
    if (!current()) return;
    const rows = queueExportRows(response, queueKey, total, limit, selection);
    const blob = await queueWorkbook(columns, rows, current);
    if (!current()) return;
    const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Vancouver" }).format(new Date());
    if (!download(blob, "FOI-" + queueKey + "-" + names[tab] + "-Requests-" + date + ".xlsx", current)) return;
    if (current()) notify(toast.success, rows.length === 1 ? "1 row exported." : rows.length.toLocaleString() + " rows exported.");
  }

  function notifyExportError(error) {
    const status = error.response?.status;
    if (status === 413) notify(toast.warning, narrow);
    else if (status === 429) notify(toast.warning, "Another export is running. Please retry shortly.");
    else notify(toast.error, "Export failed. Refresh the queue and try again.");
  }

  async function start() {
    const ownsSession = captureSession();
    if (operation.current || !total || loading || !ownsSession()) return;
    if (total > limit) { notify(toast.warning, narrow); return; }
    const id = {};
    operation.current = id;
    const current = error => operation.current === id && ownsSession(error);
    setBusy(true);
    dismissNotice();
    const pending = toast.loading("Preparing Excel export...");
    notice.current = pending;
    try {
      await exportWorkbook(current);
    } catch (error) {
      if (!current(error)) return;
      notifyExportError(error);
    } finally {
      if (operation.current === id) {
        if (notice.current === pending) dismissNotice();
        operation.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <Button variant="outlined" size="small" sx={queueButton} startIcon={<FileDownload />}
      onClick={start} disabled={loading || !total || busy}
      aria-busy={busy} title="Export all matching requests using the visible columns">
      Export
    </Button>
  );
}
