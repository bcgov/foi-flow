import React, { useEffect, useRef, useState } from "react";
import { shallowEqual } from "react-redux";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Typography from "@mui/material/Typography";
import ViewColumnOutlined from "@mui/icons-material/ViewColumnOutlined";
import ExpandMore from "@mui/icons-material/ExpandMore";
import ExpandLess from "@mui/icons-material/ExpandLess";
import LockOutlined from "@mui/icons-material/LockOutlined";
import Refresh from "@mui/icons-material/Refresh";
import Restore from "@mui/icons-material/Restore";
import Undo from "@mui/icons-material/Undo";
import Fullscreen from "@mui/icons-material/Fullscreen";
import FullscreenExit from "@mui/icons-material/FullscreenExit";
import { isColumnHideable, normalizeColumnVisibility } from "./columnPreferences";
import { QueueColumnLayoutControls } from "./QueueColumnLayoutControls";

const panelId = "foi-queue-column-settings";
const controlStyle = {
  color: "#38598A", borderColor: "#38598A", textTransform: "none",
  fontWeight: 600, minHeight: "32px", px: "12px"
};
const labelFor = (column) => column.headerName || column.field;

// Inline disclosure, intentionally outside the grid: expanding it never
// overlays queue rows, and changes do not recreate the DataGrid.
const QueueColumnSettings = ({ columns, sortModel, preferences, sortPreferences, sizing, resizeToWidth, readability,
  workspaceExpanded = false, onToggleWorkspace, workspaceSummary }) => {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const heading = useRef(null);
  const {
    canPersist, loading, loadError, retryLoad, columnVisibilityModel,
    handleColumnVisibilityChange, restoreDefaultColumns, isDefault,
    saving, saved, saveError, retrySave, canUndoReset, undoReset,
    pageSizeSaving, pageSizeSaveError, retryPageSize
  } = preferences;
  const model = normalizeColumnVisibility(columns, columnVisibilityModel);
  const count = columns.filter((column) => model[column.field]).length;
  const sortColumn = columns.find((column) => column.field === sortModel?.[0]?.field);
  const hiddenSort = sortColumn && !model[sortColumn.field];
  const unavailableMessage = loading ? "Loading saved preferences…" : "Column changes are unavailable until preferences can be loaded.";
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open]);
  const toggle = (column, checked) => {
    if (canPersist && isColumnHideable(column)) {
      handleColumnVisibilityChange({ ...model, [column.field]: checked });
    }
  };
  const bulk = (show) => {
    if (!canPersist) return;
    handleColumnVisibilityChange(Object.fromEntries(columns.map((column) => [
      column.field, !isColumnHideable(column) || show
    ])));
  };

  return (
    <Box sx={{ my: "8px" }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap", gap: "8px" }}>
        {workspaceSummary && <Typography variant="caption" sx={{ mr: "auto", color: "#38598A", fontWeight: 600 }}>
          {workspaceSummary}
        </Typography>}
        {hiddenSort && <Typography variant="caption" sx={{ color: "#555" }}>Sorted by hidden column: {labelFor(sortColumn)}</Typography>}
        {loading && <Typography role="status" variant="body2">Loading preferences…</Typography>}
        {!loading && loadError && (
          <>
            <Typography role="alert" variant="body2" sx={{ color: "#805719" }}>
              Unable to load preferences. Using team defaults; page size and sorting changes are temporary.
            </Typography>
            <Button size="small" variant="outlined" sx={controlStyle} startIcon={<Refresh />} onClick={retryLoad}>
              Retry
            </Button>
          </>
        )}
        {canPersist && (saving || pageSizeSaving || sortPreferences?.sortSaving || readability?.wrapSaving) && <Typography role="status" variant="body2">Saving preferences…</Typography>}
        {canPersist && saved && !saving && !pageSizeSaving && !saveError && !pageSizeSaveError && !sortPreferences?.sortSaving && !sortPreferences?.sortSaveError && (
          <Typography role="status" variant="body2" sx={{ color: "#2e6b43" }}>Columns saved</Typography>
        )}
        {canPersist && saveError && (
          <>
            <Typography role="alert" variant="body2" sx={{ color: "#a12622" }}>Columns could not be saved. Last saved layout restored.</Typography>
            <Button size="small" variant="outlined" sx={controlStyle} startIcon={<Refresh />} onClick={retrySave}>Retry save</Button>
          </>
        )}
        {canPersist && sortPreferences?.sortSaved && !saving && !pageSizeSaving && !sortPreferences.sortSaving && !saveError && !pageSizeSaveError && !sortPreferences.sortSaveError && (
          <Typography role="status" variant="body2" sx={{ color: "#2e6b43" }}>Sorting saved</Typography>
        )}
        {canPersist && sortPreferences?.sortSaveError && (
          <>
            <Typography role="alert" variant="body2" sx={{ color: "#a12622" }}>Sorting could not be saved. Last saved sorting restored.</Typography>
            <Button size="small" variant="outlined" sx={controlStyle} startIcon={<Refresh />} onClick={sortPreferences.retrySortSave}>Retry sorting</Button>
          </>
        )}
        {canPersist && readability?.wrapSaveError && (
          <>
            <Typography role="alert" variant="body2" sx={{ color: "#a12622" }}>Text wrapping could not be saved. Last saved setting restored.</Typography>
            <Button size="small" variant="outlined" sx={controlStyle} startIcon={<Refresh />} onClick={readability.retryWrapSave}>Retry text wrapping</Button>
          </>
        )}
        {canPersist && pageSizeSaveError && (
          <>
            <Typography role="alert" variant="body2" sx={{ color: "#a12622" }}>Page size could not be saved.</Typography>
            <Button size="small" variant="outlined" sx={controlStyle} startIcon={<Refresh />} onClick={retryPageSize}>Retry page size</Button>
          </>
        )}
        {onToggleWorkspace && <Button variant="outlined" size="small" sx={controlStyle}
          startIcon={workspaceExpanded ? <FullscreenExit /> : <Fullscreen />}
          aria-label="Expanded queue workspace" aria-pressed={workspaceExpanded}
          title={workspaceExpanded ? "Restore dashboard navigation and search" : "Maximize visible queue rows"}
          onClick={onToggleWorkspace}>
          {workspaceExpanded ? "Restore workspace" : "Expand queue"}
        </Button>}
        <Button ref={trigger} variant="outlined" size="small" sx={controlStyle}
          startIcon={<ViewColumnOutlined />} endIcon={open ? <ExpandLess /> : <ExpandMore />}
          aria-expanded={open} aria-controls={open ? panelId : undefined}
          onClick={() => open ? close() : setOpen(true)}>
          Columns ({count} of {columns.length})
        </Button>
      </Box>
      {open && (
        <Box id={panelId} className="foi-queue-column-settings-panel" component="section" aria-labelledby={`${panelId}-heading`}
          onKeyDown={(event) => {
            if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
          }}
          sx={{ mt: "8px", border: "1px solid #b7c5d5", borderRadius: "4px", bgcolor: "#f7f9fc", boxSizing: "border-box" }}
          style={{ padding: "12px 16px" }}>
          <Box style={{ marginBottom: "8px" }}>
            <Typography ref={heading} tabIndex={-1} id={`${panelId}-heading`} component="h3" variant="subtitle1"
              sx={{ fontWeight: 600, color: "#23415f", lineHeight: 1.4, m: 0 }}>
              Customize columns
            </Typography>
            <Typography variant="caption" sx={{ color: "#555", display: "block", mt: "2px" }}>
              {canPersist
                ? "Changes save automatically for this team. Required columns stay visible. Drag a header to move it, or a divider to resize adjacent columns. Double-click a divider to fit its left column; Alt+Shift+End fits the focused column."
                : unavailableMessage}
            </Typography>
          </Box>
          <Box role="group" aria-label="Column visibility"
            sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0,1fr)", sm: "repeat(2,minmax(0,1fr))", md: "repeat(3,minmax(0,1fr))", lg: "repeat(4,minmax(0,1fr))" }, gap: "2px 16px" }}>
            {columns.map((column) => {
              const locked = !isColumnHideable(column);
              const disabled = !canPersist || locked;
              return (
                <FormControlLabel key={column.field}
                  style={{ margin: 0, minWidth: 0, minHeight: "30px" }}
                  sx={{ cursor: disabled ? "not-allowed" : "pointer", borderRadius: "3px",
                    "&.Mui-disabled": { cursor: "not-allowed" },
                    ...(!disabled && { "&:hover": { bgcolor: "#eaf0f7" } }) }}
                  control={<Checkbox size="small" checked={Boolean(model[column.field])} disabled={disabled}
                    onChange={(_event, checked) => toggle(column, checked)}
                    sx={{ padding: "5px 8px 5px 4px", "&.Mui-checked:not(.Mui-disabled)": { color: "#38598A" },
                      "&.Mui-disabled, &.Mui-checked.Mui-disabled": { color: "#929eac" } }} />}
                  label={<Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: "5px", flexWrap: "wrap", minWidth: 0 }}>
                    <Typography component="span" variant="body2" sx={{ color: disabled ? "#687482" : "inherit" }}>{labelFor(column)}</Typography>
                    {locked && <><LockOutlined sx={{ fontSize: 13, color: "#687482" }} aria-hidden="true" /><Typography component="span" variant="caption" sx={{ color: "#687482" }}>Required</Typography></>}
                  </Box>} />
              );
            })}
          </Box>
          {readability && <Box sx={{ borderTop: "1px solid #d5dde8", mt: "8px", pt: "6px" }}>
            <FormControlLabel control={<Checkbox size="small" checked={Boolean(readability.wrapText)}
              disabled={!canPersist || readability.wrapSaving}
              onChange={(_event, checked) => readability.changeWrapText(checked)}
              sx={{ color: "#38598A", "&.Mui-checked": { color: "#38598A" } }} />}
              label={<Typography variant="body2">Wrap text in rows (up to two lines)</Typography>} />
            <Typography variant="caption" sx={{ display: "block", color: "#555", ml: "32px" }}>
              Names and other descriptive text wrap; IDs, dates and numbers stay on one line.
            </Typography>
          </Box>}
          {preferences.columnLayout && <QueueColumnLayoutControls columns={columns} preferences={preferences}
            sizing={sizing} resizeToWidth={resizeToWidth} />}
          <Box sx={{ borderTop: "1px solid #d5dde8", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px 16px" }}
            style={{ marginTop: "8px", paddingTop: "10px" }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: "8px 20px", flexWrap: "wrap" }}>
              <Box role="group" aria-label="Bulk column visibility" sx={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                <Button size="small" sx={controlStyle} disabled={!canPersist || count === columns.length} onClick={() => bulk(true)}>Show all</Button>
                <Button size="small" sx={controlStyle} disabled={!canPersist || !columns.some((column) => isColumnHideable(column) && model[column.field])} onClick={() => bulk(false)}>Hide optional</Button>
              </Box>
              <Box role="group" aria-label="Restore column defaults" sx={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                <Button size="small" variant="outlined" sx={controlStyle} startIcon={<Restore />}
                  title="Restore this team's default visibility, order and widths; sorting and rows per page are unchanged."
                  disabled={!canPersist || isDefault || saving} onClick={restoreDefaultColumns}>
                  Reset columns
                </Button>
                {canUndoReset && <Button size="small" sx={controlStyle} disabled={!canPersist || saving} startIcon={<Undo />} onClick={undoReset}>Undo reset</Button>}
                {sortPreferences && <Button size="small" sx={controlStyle}
                  title="Restore this team's default sort without changing the layout or rows per page."
                  disabled={!canPersist || sortPreferences.isDefaultSort || sortPreferences.sortSaving}
                  onClick={sortPreferences.restoreDefaultSorting}>Reset sorting</Button>}
              </Box>
            </Box>
            <Button size="small" variant="contained" disableElevation
              sx={{ bgcolor: "#38598A", textTransform: "none", minHeight: "32px", px: "20px", "&:hover": { bgcolor: "#27466f" } }} onClick={close}>Done</Button>
          </Box>
        </Box>
      )}
    </Box>
  );
};

// The hooks return fresh containers even if their members have not changed.
// Compare every member (including callbacks) rather than ignoring stale props.
const equalSettingsProps = (previous, next) => {
  const { preferences: a, sortPreferences: b, ...restA } = previous;
  const { preferences: c, sortPreferences: d, ...restB } = next;
  return shallowEqual(restA, restB) && shallowEqual(a, c) && shallowEqual(b, d);
};
export default React.memo(QueueColumnSettings, equalSettingsProps);
