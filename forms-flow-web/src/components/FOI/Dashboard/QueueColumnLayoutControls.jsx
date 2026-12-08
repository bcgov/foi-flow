import React, { useEffect, useState } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import ExpandMore from "@mui/icons-material/ExpandMore";
import ExpandLess from "@mui/icons-material/ExpandLess";
import ArrowBack from "@mui/icons-material/ArrowBack";
import ArrowForward from "@mui/icons-material/ArrowForward";
import { isColumnMovable } from "./columnPreferences";

const inputStyle = {
  minHeight: "32px", boxSizing: "border-box", border: "1px solid #a8b6c6",
  borderRadius: "4px", bgcolor: "#fff", color: "#23415f", px: "8px",
  font: "inherit", fontSize: "0.875rem", "&:focus-visible": { outline: "2px solid #38598a", outlineOffset: "2px" },
  "&:disabled": { bgcolor: "#f1f3f5", color: "#687482" }
};
const buttonStyle = { textTransform: "none", minHeight: "32px", color: "#38598a", borderColor: "#38598a" };

// A single optional detail row, rather than a second list of all columns.
// Native labeled controls are keyboard accessible and share the same atomic
// width/order actions as the grid. Hidden columns keep their saved preferences.
export const QueueColumnLayoutControls = ({ columns, preferences, sizing = {}, resizeToWidth }) => {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState("");
  const [draft, setDraft] = useState("");
  const model = preferences.columnLayout;
  const visible = (model?.order || []).filter((field) => model.visibility[field]);
  const field = visible.includes(selection) ? selection : visible[0];
  const byField = new Map(columns.map((column) => [column.field, column]));
  const column = byField.get(field);
  const label = (id) => byField.get(id)?.headerName || id;
  const info = sizing[field];
  const enabled = preferences.canPersist;
  const width = info?.width;
  useEffect(() => { setDraft(width === undefined ? "" : String(width)); }, [field, width, open]);
  const index = visible.indexOf(field);
  const left = visible[index - 1];
  const right = visible[index + 1];
  const value = Number(draft);
  const valid = Boolean(info && draft.trim() && Number.isInteger(value) && value >= info.min && value <= info.max);
  const apply = () => { if (enabled && valid && value !== width) resizeToWidth?.(field, value); };
  const move = (target, side) => {
    if (enabled && isColumnMovable(column) && isColumnMovable(byField.get(target))) preferences.moveColumn(field, target, side);
  };
  if (!model) return null;
  return (
    <Box sx={{ mt: "8px", pt: "6px", borderTop: "1px solid #d5dde8" }}>
      <Button size="small" sx={{ ...buttonStyle, px: 0, fontWeight: 600 }}
        aria-expanded={open} aria-controls={open ? "foi-queue-fine-tune" : undefined}
        endIcon={open ? <ExpandLess /> : <ExpandMore />} onClick={() => setOpen((previous) => !previous)}>
        Fine-tune layout
      </Button>
      {open && <Box id="foi-queue-fine-tune" role="group" aria-label="Column order and width"
        sx={{ mt: "4px", p: "10px 12px", bgcolor: "#fff", border: "1px solid #d5dde8", borderRadius: "4px" }}>
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "8px 12px" }}>
          <Box sx={{ display: "flex", flexDirection: "column", gap: "3px", minWidth: "155px", flex: "1 1 180px", maxWidth: "300px" }}>
            <Typography component="label" variant="caption" htmlFor="foi-layout-column">Column</Typography>
            <Box component="select" id="foi-layout-column" sx={inputStyle} value={field || ""}
              disabled={!enabled || !visible.length} onChange={(event) => setSelection(event.target.value)}>
              {visible.map((id) => <option value={id} key={id}>{label(id)}</option>)}
            </Box>
          </Box>
          <Box role="group" aria-label="Move selected column" sx={{ display: "flex", gap: "4px" }}>
            <Button size="small" variant="outlined" sx={buttonStyle} startIcon={<ArrowBack />}
              disabled={!enabled || !isColumnMovable(column) || !isColumnMovable(byField.get(left))}
              onClick={() => move(left, "before")}>Move left</Button>
            <Button size="small" variant="outlined" sx={buttonStyle} endIcon={<ArrowForward />}
              disabled={!enabled || !isColumnMovable(column) || !isColumnMovable(byField.get(right))}
              onClick={() => move(right, "after")}>Move right</Button>
          </Box>
          <Box sx={{ display: "flex", flexDirection: "column", gap: "3px" }}>
            <Typography component="label" variant="caption" htmlFor="foi-layout-width">Width (px)</Typography>
            <Box component="input" id="foi-layout-width" type="number" min={info?.min} max={info?.max} step={1}
              aria-describedby="foi-layout-width-help" aria-invalid={Boolean(info && draft && !valid)}
              value={draft} disabled={!enabled || !info || !resizeToWidth} sx={{ ...inputStyle, width: "100px" }}
              onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
                if (event.key === "Enter") { event.preventDefault(); apply(); }
              }} />
          </Box>
          <Button size="small" variant="outlined" sx={buttonStyle} disabled={!enabled || !resizeToWidth || !valid || value === width}
            onClick={apply}>Apply width</Button>
          <Button size="small" sx={buttonStyle} disabled={!enabled || !Object.prototype.hasOwnProperty.call(model.widths, field)}
            onClick={() => preferences.resizeColumn(field, null)}>Default width</Button>
        </Box>
        <Typography id="foi-layout-width-help" variant="caption" sx={{ color: "#555", display: "block", mt: "6px" }}>
          {info ? `Width range: ${info.min}–${info.max} px. Adjusts ${label(info.neighbor)} by the opposite amount to keep the grid width stable.`
            : "Width controls are available when the grid and an adjacent visible column can be measured."}
        </Typography>
        <Typography variant="caption" sx={{ color: "#555", display: "block", mt: "2px" }}>
          Keyboard: focus a column header, then use Alt+Shift+Left/Right to move, Up/Down to widen/narrow, or Home to restore its width (with Alt+Shift held).
        </Typography>
      </Box>}
    </Box>
  );
};
