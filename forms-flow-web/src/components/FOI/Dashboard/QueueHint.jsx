import React, { useEffect, useRef, useState } from "react";
import Tooltip from "@mui/material/Tooltip";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";

const hintStyle = {
  bgcolor: "#fff", color: "#24364b", padding: "7px 11px", fontSize: "13px", fontWeight: 400,
  lineHeight: 1.5, whiteSpace: "pre-line", overflowWrap: "anywhere", textTransform: "none",
  borderRadius: "8px", border: "1px solid #d6e0eb", letterSpacing: "normal",
  maxWidth: "min(390px, calc(100vw - 32px))", maxHeight: "min(320px, 45vh)",
  boxSizing: "border-box", overflowY: "auto", overscrollBehavior: "contain",
  boxShadow: "0 4px 14px rgba(16, 39, 70, .14), 0 1px 3px rgba(16, 39, 70, .06)", userSelect: "text"
};
const stopRowClick = event => event.stopPropagation();
const rowEventGuards = { onClick: stopRowClick, onMouseDown: stopRowClick, onAuxClick: stopRowClick };
const delay = 350;

const clipped = node => node && (
  node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight
);

// The grid owns cell focus. The tooltip itself stays out of the tab order.
export default function QueueHint({ children, title, onlyIfClipped = false,
  cellFocused = false, placement = "bottom-start" }) {
  const target = useRef(null);
  const [open, setOpen] = useState(false);
  const show = () => setOpen(!onlyIfClipped || Boolean(clipped(target.current)));

  useEffect(() => {
    if (!cellFocused) return undefined;
    const timer = setTimeout(() => {
      if (!onlyIfClipped || clipped(target.current)) setOpen(true);
    }, delay);
    return () => {
      clearTimeout(timer);
      setOpen(false);
    };
  }, [cellFocused, onlyIfClipped]);

  if (title == null || title === "") return children;
  // A node avoids MUI's native title fallback while describeChild keeps
  // the cell or button's own accessible name intact.
  return (
    <Tooltip ref={target} describeChild title={<>{title}</>} placement={placement}
      open={open} onOpen={show} onClose={() => setOpen(false)}
      enterDelay={delay} enterNextDelay={delay} leaveDelay={120}
      PopperProps={rowEventGuards} componentsProps={{ tooltip: { sx: hintStyle } }}>
      {children}
    </Tooltip>
  );
}

export const QueueCellText = React.memo(function QueueCellText({ text, className, cellFocused, children }) {
  return (
    <QueueHint title={text} onlyIfClipped cellFocused={cellFocused}>
      <span className={className}>{children ?? text}</span>
    </QueueHint>
  );
});

function recordsRange(from, to) {
  if (!from || !to) return "";
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "";
  return `(${start.toLocaleDateString()} to ${end.toLocaleDateString()})`;
}

const focusDescription = node => node?.focus();

function RequestDescription({ idNumber, text, range, open, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" {...rowEventGuards}>
      <DialogTitle sx={{ color: "#003366", fontWeight: 600, overflowWrap: "anywhere" }}>
        {idNumber || "Request description"}
      </DialogTitle>
      <DialogContent dividers ref={focusDescription} tabIndex={0} role="region" aria-label="Request description"
        sx={{ color: "#24364b", whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.6,
          overscrollBehavior: "contain", "&:focus-visible": { outline: "2px solid #38598a", outlineOffset: "-3px" } }}>
        {text}
        {range && <div style={{ marginTop: 12, fontSize: "14px", color: "#52657a" }}>{range}</div>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} sx={{ color: "#38598a", textTransform: "none", fontWeight: 600 }}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

export const QueueIdHint = React.memo(function QueueIdHint({ idNumber, description, from, to, cellFocused }) {
  const [reading, setReading] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  // Arrow navigation can remove the button without a blur event. Let the
  // next visit to this cell show its keyboard preview again.
  useEffect(() => {
    if (!cellFocused) setDismissed(false);
  }, [cellFocused]);
  const text = typeof description === "string" ? description.trim() : "";
  const range = recordsRange(from, to);
  const details = Boolean(text || range);
  const preview = details ? (
    <span style={{ display: "grid", gap: "4px", padding: "2px 1px" }}>
      {idNumber && <strong style={{ color: "#285585", fontSize: "12px", fontWeight: 600 }}>{idNumber}</strong>}
      {text && <span>{text}</span>}
      {range && <span style={{ color: "#52657a", fontSize: "12px" }}>{range}</span>}
    </span>
  ) : idNumber;
  return (
    <>
      <QueueHint title={reading ? null : preview} onlyIfClipped={!details}
        cellFocused={cellFocused && !dismissed && !reading}>
        <span className="table-cell-truncate">{idNumber}</span>
      </QueueHint>
      {/* A native button lets Tab reach the action without taking initial
          focus from MUI's cell. Only the active cell offers a tab stop. */}
      {text && (cellFocused || reading) && <>
        <button type="button" className="foi-request-preview" aria-haspopup="dialog"
          aria-label={idNumber ? "Preview request " + idNumber : "Preview request"}
          onFocus={() => setDismissed(true)}
          onBlur={event => {
            if (event.relatedTarget?.contains?.(event.currentTarget)) setDismissed(false);
          }}
          onKeyDown={event => {
            if (event.key === "Enter" || event.key === " ") event.stopPropagation();
          }}
          onMouseDown={stopRowClick} onAuxClick={stopRowClick}
          onClick={event => { event.stopPropagation(); setReading(true); }}>
          <VisibilityOutlined fontSize="small" />
        </button>
        <RequestDescription idNumber={idNumber} text={text} range={range} open={reading}
          onClose={() => setReading(false)} />
      </>}
    </>
  );
});
