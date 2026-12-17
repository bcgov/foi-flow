import React, { useEffect, useRef, useState } from "react";
import Tooltip from "@mui/material/Tooltip";

const hintStyle = {
  bgcolor: "#fff", color: "#24364b", padding: "7px 11px", fontSize: "13px", fontWeight: 400,
  lineHeight: 1.5, whiteSpace: "pre-line", overflowWrap: "anywhere", textTransform: "none",
  borderRadius: "8px", border: "1px solid #d6e0eb", letterSpacing: "normal",
  maxWidth: "min(390px, calc(100vw - 32px))", maxHeight: "min(320px, 45vh)",
  boxSizing: "border-box", overflowY: "auto", overscrollBehavior: "contain",
  boxShadow: "0 4px 14px rgba(16, 39, 70, .14), 0 1px 3px rgba(16, 39, 70, .06)", userSelect: "text"
};
const stopRowClick = event => event.stopPropagation();
const popperProps = { onClick: stopRowClick, onMouseDown: stopRowClick, onAuxClick: stopRowClick };
const delay = 350;

const clipped = node => node && (
  node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight
);

// MUI focuses the grid cell itself. Keep the content out of the tab order
// and use the grid's focus signal for keyboard previews.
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
      PopperProps={popperProps} componentsProps={{ tooltip: { sx: hintStyle } }}>
      {children}
    </Tooltip>
  );
}

export function QueueCellText({ text, className, cellFocused, children }) {
  return (
    <QueueHint title={text} onlyIfClipped cellFocused={cellFocused}>
      <span className={className}>{children ?? text}</span>
    </QueueHint>
  );
}

function recordsRange(from, to) {
  if (!from || !to) return "";
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "";
  return `(${start.toLocaleDateString()} to ${end.toLocaleDateString()})`;
}

export function QueueIdHint({ idNumber, description, from, to, cellFocused }) {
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
    <QueueHint title={preview} onlyIfClipped={!details} cellFocused={cellFocused}>
      <span className="table-cell-truncate">{idNumber}</span>
    </QueueHint>
  );
}
