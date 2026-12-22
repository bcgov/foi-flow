import { useCallback, useLayoutEffect, useState } from "react";

// Keep a usable minimum on small windows or when the settings panel is open.
// Use the natural (unscrolled) grid top to avoid growing the grid as the
// dashboard is scrolled. All measurements are CSS pixels.
export const queueViewportHeight = (top, scrollTop, viewportHeight, dashboardBottom) => {
  if (![top, scrollTop, viewportHeight, dashboardBottom].every(Number.isFinite) || viewportHeight <= 0) return null;
  return Math.max(320, Math.floor(Math.min(viewportHeight, dashboardBottom) - top - Math.max(0, scrollTop) - 16));
};

const heightProperty = "--foi-queue-viewport-height";

export const useQueueViewport = (attachLayoutGrid, enabled) => {
  const [node, setNode] = useState(null);
  const ref = useCallback((element) => {
    attachLayoutGrid(element);
    setNode(element);
  }, [attachLayoutGrid]);

  useLayoutEffect(() => {
    if (!enabled || !node) return;
    const dashboard = node.closest(".foi-grid-container");
    let frame = null;
    let disposed = false;
    const measure = () => {
      frame = null;
      if (disposed || !node.isConnected) return;
      const height = queueViewportHeight(node.getBoundingClientRect().top,
        dashboard?.scrollTop || 0, window.innerHeight,
        dashboard?.getBoundingClientRect().bottom ?? window.innerHeight);
      if (height === null) return;
      const value = `${height}px`;
      // Updating a CSS variable avoids a parent React render on height changes.
      if (node.style.getPropertyValue(heightProperty) !== value) {
        node.style.setProperty(heightProperty, value);
      }
    };
    const schedule = () => {
      if (!disposed && frame === null) frame = window.requestAnimationFrame(measure);
    };
    measure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
    if (dashboard) observer?.observe(dashboard);
    // Observe the controls above the grid, not the grid itself. This avoids
    // height feedback loops when the column panel expands or wraps.
    for (let current = node; current && current !== dashboard; current = current.parentElement) {
      for (let sibling = current.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        observer?.observe(sibling);
      }
      if (!dashboard) break;
    }
    window.addEventListener("resize", schedule);
    return () => {
      disposed = true;
      if (frame !== null) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
      node.style.removeProperty(heightProperty);
    };
  }, [enabled, node]);

  return ref;
};
