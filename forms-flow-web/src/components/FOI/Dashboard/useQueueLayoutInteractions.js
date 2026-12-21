import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { unstable_batchedUpdates } from "react-dom";
import {
  getLayoutColumnDefinitions, getPairedColumnWidths, getPairedWidthLimits, getColumnWidthLimits, isColumnMovable, isColumnResizable,
  usableQueueViewportWidth, completePairedResize
} from "./columnPreferences";
import { decorateQueueCell } from "./queueCellPresentation";
import { QueueCellText } from "./QueueHint";
import { getHorizontalViewport, getDragScroll, measureColumnContent } from "./queueLayoutPolish";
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
  const bounds = getHorizontalViewport(root);
  if (x < bounds.left || x > bounds.right) return null;
  const movable = new Set(columns.filter(isColumnMovable).map((column) => column.field));
  for (const header of root.querySelectorAll(headerSelector)) {
    const target = header.dataset.field;
    if (target === field || !movable.has(target)) continue;
    const rect = header.getBoundingClientRect();
    if (rect.width <= 0 || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue;
    const side = x < rect.left + rect.width / 2 ? "before" : "after";
    const left = Math.max(bounds.left, Math.min(bounds.right, side === "before" ? rect.left : rect.right));
    return { target, side, indicator: { left, top: rect.top, height: rect.height } };
  }
  return null;
};

const gestureMode = (onBoundary, pair, column) => {
  if (onBoundary) return pair ? "resize" : null;
  return isColumnMovable(column) ? "move" : null;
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
  const leftNeighbor = allowLeft && isColumnResizable(left) ? left : null;
  const neighbor = isColumnResizable(right) ? right : leftNeighbor;
  if (!isColumnResizable(column) || !neighbor) return null;
  const measure = (id) => {
    const element = [...(root?.querySelectorAll(headerSelector) || [])].find((header) => header.dataset.field === id);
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

const commitResize = (state, changes) => state.preferences.resizeColumns(
  completePairedResize(state.columns, state.preferences.columnLayout, state.baseDefinitions, state.viewportWidth, changes));

// MUI may mount or replace its scroll elements after our wrapper ref is set.
// Measure the live viewport, not a node captured during the first render.
// Observe structural parents rather than the virtualized rows themselves.
const observeStructuralParents = (observer, gridNode, content) => {
  if (!content || !gridNode.contains(content)) {
    // The internal body may not exist during initialization.
    observer?.observe(gridNode, { childList: true, subtree: true });
    return;
  }
  // Ignore virtual row mount/unmount: only watch the structural path.
  for (let parent = content.parentElement; parent; parent = parent.parentElement) {
    observer?.observe(parent, { childList: true });
    if (parent === gridNode) break;
  }
};

export const observeQueueViewportWidth = (gridNode, onWidth) => {
  const view = gridNode.ownerDocument?.defaultView || window;
  let observed = [];
  let lastWidth;
  let disposed = false;
  let resizeObserver, mutationObserver;
  const measure = () => {
    if (disposed) return;
    const grid = gridNode.querySelector(".MuiDataGrid-root");
    const scroller = (grid || gridNode).querySelector(".MuiDataGrid-virtualScroller");
    const content = scroller?.querySelector(".MuiDataGrid-virtualScrollerContent");
    const targets = [grid, scroller, content];
    if (targets.some((element, index) => element !== observed[index])) {
      observed = targets;
      resizeObserver?.disconnect();
      for (const element of new Set([gridNode, ...targets].filter(Boolean))) {
        resizeObserver?.observe(element);
      }
      mutationObserver?.disconnect();
      observeStructuralParents(mutationObserver, gridNode, content);
    }
    const style = scroller ? view.getComputedStyle(scroller) : null;
    const borders = (Number.parseFloat(style?.borderLeftWidth) || 0) + (Number.parseFloat(style?.borderRightWidth) || 0);
    const width = usableQueueViewportWidth(scroller, grid?.clientWidth || gridNode.clientWidth || 0, borders);
    // A layout or content observer notification with unchanged available
    // width is not a reason to re-render the queue or persist preferences.
    if (width > 0 && width !== lastWidth) {
      lastWidth = width;
      onWidth(width);
    }
  };
  resizeObserver = typeof view.ResizeObserver === "function" ? new view.ResizeObserver(measure) : null;
  mutationObserver = typeof view.MutationObserver === "function" ? new view.MutationObserver(measure) : null;
  measure();
  view.addEventListener("resize", measure);
  return () => {
    disposed = true;
    resizeObserver?.disconnect();
    mutationObserver?.disconnect();
    view.removeEventListener("resize", measure);
  };
};

// Independent interactions, using the Community grid's normal colDef props.
// No internal grid state mutation, Pro feature switches, or extra dependency.
const getPointerStart = (state, root, event) => {
  const header = headerAt(root, event.target);
  if (!header) return null;
  const field = header.dataset.field;
  const column = state.columns.find((item) => item.field === field);
  if (!column || !state.preferences.columnLayout?.visibility[field]) return null;
  const rect = header.getBoundingClientRect();
  const isSeparator = Boolean(event.target.closest?.(separatorSelector));
  // Prefer the actual separator, with a 6px fallback inside the header
  // when its visual separator is not the exact event target.
  const atRightEdge = rect.width > 0 && event.clientX >= rect.right - 6 && event.clientX <= rect.right + 2;
  if (!isSeparator && event.target.closest?.(interactiveSelector)) return null;
  const onBoundary = isSeparator || atRightEdge;
  const pair = onBoundary ? sizingFor(state, field, root, false) : null;
  // The outer right edge is not an independent resizer. Resize the last
  // column using its left divider (or the fine-tune controls).
  const mode = gestureMode(onBoundary, pair, column);
  if (!mode) return null;
  return { field, column, rect, mode, pair };
};

const moveFocusedColumn = (state, field, key) => {
  const { columnLayout, moveColumn } = state.preferences;
  const visible = columnLayout.order.filter(id => columnLayout.visibility[id]);
  const index = visible.indexOf(field);
  const left = key === "ArrowLeft";
  const neighbor = visible[index + (left ? -1 : 1)];
  if (neighbor && isColumnMovable(state.columns.find(item => item.field === neighbor))) {
    moveColumn(field, neighbor, left ? "before" : "after");
  }
};

const resizeFocusedColumn = (state, field, header, key, resizeToWidth, autoFitColumn) => {
  if (key === "Home") { state.preferences.resizeColumn(field, null); return; }
  if (key === "End") { autoFitColumn(field); return; }
  const width = header.getBoundingClientRect().width;
  if (width > 0) resizeToWidth(field, Math.round(width) + (key === "ArrowUp" ? 10 : -10));
};

const applyLayoutKey = (state, column, header, key, resizeToWidth, autoFitColumn) => {
  if (["ArrowLeft", "ArrowRight"].includes(key) && isColumnMovable(column)) {
    moveFocusedColumn(state, column.field, key);
    return true;
  }
  if (["ArrowUp", "ArrowDown", "Home", "End"].includes(key) && isColumnResizable(column)) {
    resizeFocusedColumn(state, column.field, header, key, resizeToWidth, autoFitColumn);
    return true;
  }
  return false;
};

const paintDragGhost = (node, ghost) => {
  if (!node) return;
  if (!ghost) { node.hidden = true; return; }
  if (node.textContent !== ghost.label) node.textContent = ghost.label;
  const { left, top, width, height } = ghost.style;
  node.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  if (node.style.width !== `${width}px`) node.style.width = `${width}px`;
  if (node.style.height !== `${height}px`) node.style.height = `${height}px`;
  node.hidden = false;
};

const paintDropIndicator = (node, indicator) => {
  if (!node) return;
  if (!indicator) { node.hidden = true; return; }
  node.style.transform = `translate3d(${indicator.left - 1}px, ${indicator.top}px, 0)`;
  if (node.style.height !== `${indicator.height}px`) node.style.height = `${indicator.height}px`;
  node.hidden = false;
};

export const useQueueLayoutInteractions = ({ columns, preferences, scope, rows, rowsLoading = false }) => {
  const gridRef = useRef(null);
  const [gridNode, setGridNode] = useState(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const attachGrid = useCallback((node) => {
    gridRef.current = node;
    setGridNode(node);
  }, []);
  useLayoutEffect(() => {
    if (!gridNode || !preferences.supported) return;
    return observeQueueViewportWidth(gridNode, setViewportWidth);
  }, [gridNode, preferences.supported]);
  const active = useRef(null);
  const swallowClick = useRef(false);
  const [preview, setPreview] = useState(null);
  // These two inert overlays are rendered once. Only their transform and
  // visibility change during a reorder; the grid does not need a React render.
  const dragGhostRef = useRef(null);
  const dropIndicatorRef = useRef(null);
  const clearMovePreview = useCallback(() => {
    if (dragGhostRef.current) dragGhostRef.current.hidden = true;
    if (dropIndicatorRef.current) dropIndicatorRef.current.hidden = true;
  }, []);
  const paintMovePreview = useCallback((ghost, indicator) => {
    paintDragGhost(dragGhostRef.current, ghost);
    paintDropIndicator(dropIndicatorRef.current, indicator);
  }, []);
  const latest = useRef(null);

  useEffect(() => {
    // Cancel an in-progress gesture on account/queue change, lost persistence
    // capability or unmount. Never save on cancellation.
    setPreview(null);
    clearMovePreview();
    swallowClick.current = false;
    return () => { active.current?.dispose(); clearMovePreview(); };
  }, [scope, preferences.canPersist, viewportWidth, clearMovePreview]);

  const baseDefinitions = useMemo(() => preferences.supported
    ? getLayoutColumnDefinitions(columns, preferences.columnLayout, null, viewportWidth)
    : columns, [columns, preferences.supported, preferences.columnLayout, viewportWidth]);
  latest.current = { columns, preferences, scope, baseDefinitions, viewportWidth, rows, rowsLoading };

  const numberSide = preferences.numericAlignment?.value;
  const decoratedColumns = useMemo(() => {
    if (!preferences.supported) return columns;
    const defs = baseDefinitions.map(column => decorateQueueCell(column, numberSide));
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
        renderHeader: (params) => React.createElement(QueueCellText, { className: "foi-layout-title",
          text: column.headerName || column.field, cellFocused: params.hasFocus },
          column.renderHeader ? column.renderHeader(params) : (column.headerName || column.field))
      };
    });
  }, [columns, preferences.supported, preferences.canPersist, preferences.columnLayout, baseDefinitions, numberSide]);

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
    const state = { columns, preferences: { columnLayout: preferences.columnLayout }, baseDefinitions };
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
    if (changes && changes[field] !== info.width) commitResize(state, changes);
  }, []);

  const autoFitColumn = useCallback((field, allowLeft = true) => {
    const state = latest.current;
    if (!state.preferences.supported || !state.preferences.canPersist || active.current) return;
    const root = gridRef.current;
    const info = sizingFor(state, field, root, allowLeft);
    if (!info) return;
    if (state.rowsLoading) return;
    const width = measureColumnContent(root, info.column, info.width, state.rows);
    if (!Number.isFinite(width)) return;
    const changes = getPairedColumnWidths(info.column, info.neighbor, info.width, info.neighborWidth, width);
    if (changes && changes[field] !== info.width) commitResize(state, changes);
  }, []);

  const onDoubleClickCapture = useCallback((event) => {
    const state = latest.current;
    if (!state.preferences.supported || !state.preferences.canPersist || active.current || event.button !== 0) return;
    const header = headerAt(gridRef.current, event.target);
    if (!header) return;
    const rect = header.getBoundingClientRect();
    const separator = Boolean(event.target.closest?.(separatorSelector));
    if (!separator && (event.target.closest?.(interactiveSelector) || rect.width <= 0 ||
      event.clientX < rect.right - 6 || event.clientX > rect.right + 2)) return;
    event.preventDefault();
    event.stopPropagation();
    // The outer edge remains locked. Double-click fits the column on the
    // left of an internal divider; keyboard auto-fit also supports the last.
    autoFitColumn(header.dataset.field, false);
  }, [autoFitColumn]);

  const onPointerDownCapture = useCallback((event) => {
    if (active.current) return;
    swallowClick.current = false;
    const state = latest.current;
    if (!state.preferences.supported || !state.preferences.canPersist || event.button !== 0 || event.isPrimary === false) return;
    const root = gridRef.current;
    const start = getPointerStart(state, root, event);
    if (!start) return;
    const { field, column, rect, mode, pair } = start;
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
      clearMovePreview();
    };
    const cancelPointer = (e) => { if (samePointer(e)) cancel(); };
    const key = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); }
    };
    const renderFrame = (timestamp) => {
      gesture.frame = null;
      if (!valid() || !gesture.point) return;
      const elapsed = Number.isFinite(timestamp) && Number.isFinite(gesture.lastFrame)
        ? timestamp - gesture.lastFrame : 16.67;
      gesture.lastFrame = timestamp;
      // Scroll only during a reorder, never resize. Keep ticking at an edge
      // even if the pointer is stationary; the native scroll event lets MUI
      // synchronize virtualized headers before the next drop calculation.
      const scroll = mode === "move" ? getDragScroll(root, gesture.point, elapsed) : null;
      if (scroll) scroll.scroller.scrollLeft += scroll.delta;
      calculate(gesture.point);
      if (mode === "resize" && gesture.widths) setPreview((previous) => {
        const unchanged = previous?.scope === gesture.scope && Object.entries(gesture.widths).every(([id, width]) => previous?.widths?.[id] === width);
        return unchanged ? previous : { widths: gesture.widths, scope: gesture.scope };
      });
      else if (mode === "move") paintMovePreview(gesture.ghost, gesture.drop?.indicator);
      // One additional frame after the last scroll also refreshes the drop
      // target at the edge of the newly rendered header range.
      if (scroll && valid()) gesture.frame = window.requestAnimationFrame(renderFrame);
      else gesture.lastFrame = undefined;
    };
    const move = (e) => {
      if (!samePointer(e)) return;
      if (!valid() || e.buttons === 0) { cancel(); return; }
      if (Math.abs(e.clientX - startX) >= movementThreshold) {
        gesture.moved = true;
        swallowClick.current = true;
      }
      gesture.point = { clientX: e.clientX, clientY: e.clientY };
      if ((mode === "resize" || gesture.moved) && e.cancelable) e.preventDefault();
      if (!gesture.moved || gesture.frame !== null) return;
      gesture.frame = window.requestAnimationFrame(renderFrame);
    };
    const finish = (e) => {
      if (!samePointer(e)) return;
      if (!valid()) { cancel(); return; }
      calculate(e); // Use the final pointer position even if RAF has not run.
      dispose();
      unstable_batchedUpdates(() => {
        if (gesture.moved) {
          if (mode === "resize" && gesture.widths && pair.width !== gesture.widths[field]) commitResize(latest.current, gesture.widths);
          else if (mode === "move" && gesture.drop) latest.current.preferences.moveColumn(field, gesture.drop.target, gesture.drop.side);
        }
        setPreview(null);
        clearMovePreview();
      });
    };
    gesture.dispose = dispose;
    active.current = gesture;
    window.addEventListener("pointermove", move, { capture: true, passive: false });
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", cancelPointer, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", cancel);
  }, [paintMovePreview, clearMovePreview]);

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
    const field = header.dataset.field;
    const column = state.columns.find((item) => item.field === field);
    if (!column || !state.preferences.columnLayout?.visibility[field]) return;
    if (!applyLayoutKey(state, column, header, event.key, resizeToWidth, autoFitColumn)) return;
    event.preventDefault();
    event.stopPropagation();
  }, [resizeToWidth, autoFitColumn]);

  return { gridRef: attachGrid, gridColumns, viewportWidth, sizing, resizeToWidth, onPointerDownCapture, onClickCapture, onDoubleClickCapture, onKeyDownCapture, dropIndicatorRef, dragGhostRef };
};
