import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { unstable_batchedUpdates } from "react-dom";
import {
  getLayoutColumnDefinitions, getPairedColumnWidths, getPairedWidthLimits, getColumnWidthLimits, isColumnMovable, isColumnResizable
} from "./columnPreferences";
import { decorateQueueCell } from "./queueCellPresentation";
import "./queueColumnLayout.scss";

const headerSelector = '.MuiDataGrid-columnHeader[data-field]';
const separatorSelector = '.MuiDataGrid-columnSeparator';
const movementThreshold = 5;
const interactiveSelector = 'button, a, input, select, textarea, [role="button"], [contenteditable="true"]';

const headerAt = (root, target) => {
  const header = target?.closest?.(headerSelector);
  return header && root?.contains(header) ? header : null;
};

// Only rendered, visible headers can be pointer targets. In particular, do
// not infer a column from a virtualized or offscreen DOM node.
const findDrop = (root, columns, field, x, y) => {
  if (!root) return null;
  const bounds = root.getBoundingClientRect();
  if (x < bounds.left || x > bounds.right) return null;
  const movable = new Set(columns.filter(isColumnMovable).map((column) => column.field));
  for (const header of root.querySelectorAll(headerSelector)) {
    const target = header.getAttribute("data-field");
    if (target === field || !movable.has(target)) continue;
    const rect = header.getBoundingClientRect();
    if (rect.width <= 0 || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue;
    const side = x < rect.left + rect.width / 2 ? "before" : "after";
    const left = Math.max(bounds.left, Math.min(bounds.right, side === "before" ? rect.left : rect.right));
    return { target, side, indicator: { left, top: rect.top, height: rect.height } };
  }
  return null;
};

const sizingFor = (state, field, root, allowLeft = true) => {
  const model = state.preferences.columnLayout;
  if (!model) return null;
  const visible = model.order.filter((id) => model.visibility[id]);
  const index = visible.indexOf(field);
  if (index < 0) return null;
  const column = state.columns.find((item) => item.field === field);
  const right = state.columns.find((item) => item.field === visible[index + 1]);
  const left = state.columns.find((item) => item.field === visible[index - 1]);
  const neighbor = isColumnResizable(right) ? right : allowLeft && isColumnResizable(left) ? left : null;
  if (!isColumnResizable(column) || !neighbor) return null;
  const measure = (id) => {
    const element = [...(root?.querySelectorAll(headerSelector) || [])].find((header) => header.getAttribute("data-field") === id);
    const width = element?.getBoundingClientRect().width;
    if (width > 0) return Math.round(width);
    const def = state.baseDefinitions.find((item) => item.field === id);
    // A not-yet-measured flex column does not have a reliable pixel width.
    return def && !def.flex ? def.width : undefined;
  };
  const width = measure(field);
  const neighborWidth = measure(neighbor.field);
  const limits = getPairedWidthLimits(column, neighbor, width, neighborWidth);
  return limits ? { column, neighbor, width, neighborWidth, ...limits } : null;
};

// Independent interactions, using the Community grid's normal colDef props.
// No internal grid state mutation, Pro feature switches, or extra dependency.
export const useQueueLayoutInteractions = ({ columns, preferences, scope }) => {
  const gridRef = useRef(null);
  const [gridNode, setGridNode] = useState(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const attachGrid = useCallback((node) => {
    gridRef.current = node;
    setGridNode(node);
  }, []);
  useLayoutEffect(() => {
    if (!gridNode || !preferences.supported) return;
    const scroller = gridNode.querySelector(".MuiDataGrid-virtualScroller");
    const grid = gridNode.querySelector(".MuiDataGrid-root");
    const measure = () => {
      const width = Math.floor(scroller?.clientWidth || grid?.clientWidth || gridNode.clientWidth || 0);
      if (width > 0) setViewportWidth((previous) => previous === width ? previous : width);
    };
    measure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(gridNode);
    if (scroller) observer?.observe(scroller);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, [gridNode, preferences.supported]);
  const active = useRef(null);
  const swallowClick = useRef(false);
  const [preview, setPreview] = useState(null);
  const [dropIndicator, setDropIndicator] = useState(null);
  const [dragGhost, setDragGhost] = useState(null);
  const latest = useRef(null);

  useEffect(() => {
    // Cancel an in-progress gesture on account/queue change, lost persistence
    // capability or unmount. Never save on cancellation.
    setPreview(null);
    setDropIndicator(null);
    setDragGhost(null);
    swallowClick.current = false;
    return () => active.current?.dispose();
  }, [scope, preferences.canPersist, viewportWidth]);

  const baseDefinitions = useMemo(() => preferences.supported
    ? getLayoutColumnDefinitions(columns, preferences.columnLayout, null, viewportWidth)
    : columns, [columns, preferences.supported, preferences.columnLayout, viewportWidth]);
  latest.current = { columns, preferences, scope, baseDefinitions };

  const decoratedColumns = useMemo(() => {
    if (!preferences.supported) return columns;
    const defs = baseDefinitions.map(decorateQueueCell);
    if (!preferences.canPersist) return defs;
    const visible = defs.filter((column) => preferences.columnLayout.visibility[column.field]);
    const boundary = new Set(visible.slice(0, -1).filter((column, index) =>
      isColumnResizable(column) && isColumnResizable(visible[index + 1])).map((column) => column.field));
    const last = visible[visible.length - 1]?.field;
    return defs.map((column) => {
      const original = column.headerClassName;
      const movable = isColumnMovable(column);
      return {
        ...column,
        headerClassName: (params) => [typeof original === "function" ? original(params) : original,
          boundary.has(column.field) && "foi-layout-resizable", movable && "foi-layout-movable",
          column.field === last && "foi-layout-outer-edge"].filter(Boolean).join(" "),
        renderHeader: (params) => React.createElement("span", { className: "foi-layout-title",
          title: column.headerName || column.field },
          column.renderHeader ? column.renderHeader(params) : (column.headerName || column.field))
      };
    });
  }, [columns, preferences.supported, preferences.canPersist, preferences.columnLayout, baseDefinitions]);

  // The gesture already measured and clamped both widths. Its total is fixed;
  // do not re-run the fit algorithm or recreate every renderer per frame.
  const gridColumns = useMemo(() => {
    if (!preferences.canPersist || preview?.scope !== scope) return decoratedColumns;
    return decoratedColumns.map((column) => {
      const width = preview.widths[column.field];
      if (!Number.isFinite(width)) return column;
      const original = columns.find((item) => item.field === column.field);
      return { ...column, width, flex: 0, minWidth: getColumnWidthLimits(original).min };
    });
  }, [decoratedColumns, preferences.canPersist, preview, scope, columns]);

  const sizing = useMemo(() => {
    if (!preferences.supported || !preferences.canPersist) return {};
    const state = { columns, preferences, baseDefinitions };
    return Object.fromEntries(columns.flatMap((column) => {
      // The same fitted definitions are passed to MUI; no DOM measurements
      // are necessary for offscreen columns in the settings panel.
      const info = sizingFor(state, column.field, null);
      return info ? [[column.field, { width: info.width, min: info.min, max: info.max, neighbor: info.neighbor.field }]] : [];
    }));
  }, [columns, preferences.supported, preferences.canPersist, preferences.columnLayout, baseDefinitions]);

  const resizeToWidth = useCallback((field, width) => {
    const state = latest.current;
    if (!state.preferences.supported || !state.preferences.canPersist || active.current) return;
    const info = sizingFor(state, field, gridRef.current);
    if (!info) return;
    const changes = getPairedColumnWidths(info.column, info.neighbor, info.width, info.neighborWidth, width);
    if (changes && changes[field] !== info.width) state.preferences.resizeColumns(changes);
  }, []);

  const onPointerDownCapture = useCallback((event) => {
    if (active.current) return;
    swallowClick.current = false;
    const state = latest.current;
    if (!state.preferences.supported || !state.preferences.canPersist || event.button !== 0 || event.isPrimary === false) return;
    const root = gridRef.current;
    const header = headerAt(root, event.target);
    if (!header) return;
    const field = header.getAttribute("data-field");
    const column = state.columns.find((item) => item.field === field);
    if (!column || !state.preferences.columnLayout?.visibility[field]) return;
    const rect = header.getBoundingClientRect();
    const isSeparator = Boolean(event.target.closest?.(separatorSelector));
    // Prefer the actual separator, with a 6px fallback inside the header
    // when its visual separator is not the exact event target.
    const atRightEdge = rect.width > 0 && event.clientX >= rect.right - 6 && event.clientX <= rect.right + 2;
    if (!isSeparator && event.target.closest?.(interactiveSelector)) return;
    const onBoundary = isSeparator || atRightEdge;
    const pair = onBoundary ? sizingFor(state, field, root, false) : null;
    // The outer right edge is not an independent resizer. Resize the last
    // column using its left divider (or the fine-tune controls).
    const mode = onBoundary ? (pair ? "resize" : null)
      : isColumnMovable(column) ? "move" : null;
    if (!mode) return;
    // Only a resize claims the pointer immediately. A normal header click
    // must still reach MUI; a move is claimed after crossing the threshold.
    if (mode === "resize") {
      event.preventDefault();
      event.stopPropagation();
      swallowClick.current = true;
    }

    const pointer = event.pointerId;
    const startX = event.clientX;
    const initialWidth = rect.width;
    const startY = event.clientY;
    const offsetX = Math.min(Math.max(startX - rect.left, 0), Math.min(initialWidth, 300));
    const offsetY = Math.min(Math.max(startY - rect.top, 0), rect.height);
    if (mode === "resize" && initialWidth <= 0) return;
    const gesture = { mode, field, pointer, scope: state.scope, moved: false, frame: null, widths: null };
    const valid = () => active.current === gesture && latest.current.scope === gesture.scope && latest.current.preferences.canPersist;
    const samePointer = (e) => e.pointerId === pointer;
    const calculate = (e) => {
      if (Math.abs(e.clientX - startX) >= movementThreshold) {
        gesture.moved = true;
        swallowClick.current = true;
      }
      if (!gesture.moved) return;
      if (mode === "resize") gesture.widths = getPairedColumnWidths(pair.column, pair.neighbor,
        pair.width, pair.neighborWidth, pair.width + e.clientX - startX);
      else {
        gesture.drop = findDrop(root, latest.current.columns, field, e.clientX, e.clientY);
        const ghostWidth = Math.min(initialWidth, 300, Math.max(36, window.innerWidth - 8));
        gesture.ghost = {
          label: column.headerName || field,
          style: {
            left: Math.max(4, Math.min(window.innerWidth - ghostWidth - 4, e.clientX - offsetX)),
            top: Math.max(4, Math.min(window.innerHeight - rect.height - 4, e.clientY - offsetY + 8)),
            width: ghostWidth, height: rect.height
          }
        };
      }
    };
    const dispose = () => {
      if (gesture.frame !== null) window.cancelAnimationFrame(gesture.frame);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", cancelPointer, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", cancel);
      if (active.current === gesture) active.current = null;
    };
    const cancel = () => {
      dispose();
      setPreview(null);
      setDropIndicator(null);
      setDragGhost(null);
    };
    const cancelPointer = (e) => { if (samePointer(e)) cancel(); };
    const key = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); }
    };
    const move = (e) => {
      if (!samePointer(e)) return;
      if (!valid() || e.buttons === 0) { cancel(); return; }
      // Coalesce pointer samples before measuring drop targets or creating
      // previews. Only the most recent pointer position is rendered per frame.
      if (Math.abs(e.clientX - startX) >= movementThreshold) {
        gesture.moved = true;
        swallowClick.current = true;
      }
      gesture.point = { clientX: e.clientX, clientY: e.clientY };
      if ((mode === "resize" || gesture.moved) && e.cancelable) e.preventDefault();
      if (!gesture.moved || gesture.frame !== null) return;
      gesture.frame = window.requestAnimationFrame(() => {
        gesture.frame = null;
        if (!valid()) return;
        calculate(gesture.point);
        if (mode === "resize" && gesture.widths) setPreview((previous) => {
          const unchanged = previous?.scope === gesture.scope && Object.entries(gesture.widths).every(([id, width]) => previous?.widths?.[id] === width);
          return unchanged ? previous : { widths: gesture.widths, scope: gesture.scope };
        });
        else unstable_batchedUpdates(() => {
          setDropIndicator(gesture.drop?.indicator || null);
          setDragGhost(gesture.ghost || null);
        });
      });
    };
    const finish = (e) => {
      if (!samePointer(e)) return;
      if (!valid()) { cancel(); return; }
      calculate(e); // Use the final pointer position even if RAF has not run.
      dispose();
      unstable_batchedUpdates(() => {
        if (gesture.moved) {
          if (mode === "resize" && gesture.widths && pair.width !== gesture.widths[field]) latest.current.preferences.resizeColumns(gesture.widths);
          else if (mode === "move" && gesture.drop) latest.current.preferences.moveColumn(field, gesture.drop.target, gesture.drop.side);
        }
        setPreview(null);
        setDropIndicator(null);
        setDragGhost(null);
      });
    };
    gesture.dispose = dispose;
    active.current = gesture;
    window.addEventListener("pointermove", move, { capture: true, passive: false });
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", cancelPointer, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", cancel);
  }, []);

  const onClickCapture = useCallback((event) => {
    if (!latest.current.preferences.supported || !headerAt(gridRef.current, event.target)) return;
    if (event.target.closest?.(separatorSelector) ||
        (swallowClick.current && event.detail !== 0)) {
      event.preventDefault();
      event.stopPropagation();
    }
    swallowClick.current = false;
  }, []);

  // Keep keyboard layout editing on the focused header rather than adding a
  // second visible menu. Unmodified arrows/Enter remain native grid actions.
  const onKeyDownCapture = useCallback((event) => {
    if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || active.current) return;
    const state = latest.current;
    if (!state.preferences.supported || !state.preferences.canPersist) return;
    const header = headerAt(gridRef.current, event.target);
    if (!header || event.target.closest?.(interactiveSelector)) return;
    const field = header.getAttribute("data-field");
    const column = state.columns.find((item) => item.field === field);
    if (!column || !state.preferences.columnLayout?.visibility[field]) return;
    const { columnLayout, moveColumn, resizeColumn } = state.preferences;
    if (["ArrowLeft", "ArrowRight"].includes(event.key) && isColumnMovable(column)) {
      const visible = columnLayout.order.filter((id) => columnLayout.visibility[id]);
      const index = visible.indexOf(field);
      const left = event.key === "ArrowLeft";
      const neighbor = visible[index + (left ? -1 : 1)];
      if (neighbor && isColumnMovable(state.columns.find((item) => item.field === neighbor))) {
        moveColumn(field, neighbor, left ? "before" : "after");
      }
    } else if (["ArrowUp", "ArrowDown", "Home"].includes(event.key) && isColumnResizable(column)) {
      if (event.key === "Home") resizeColumn(field, null);
      else {
        const width = header.getBoundingClientRect().width;
        if (width > 0) resizeToWidth(field, Math.round(width) + (event.key === "ArrowUp" ? 10 : -10));
      }
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }, [resizeToWidth]);

  return { gridRef: attachGrid, gridColumns, sizing, resizeToWidth, onPointerDownCapture, onClickCapture, onKeyDownCapture, dropIndicator, dragGhost };
};
