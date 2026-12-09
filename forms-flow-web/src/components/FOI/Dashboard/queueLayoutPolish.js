// IMP-02: measure the loaded page on explicit auto-fit; scroll only the grid viewport.
// No additional data fetch, private MUI state changes or persistence writes.
const headerSelector = '.MuiDataGrid-columnHeader[data-field]';
const cellSelector = '.MuiDataGrid-cell[data-field]';
const px = (value) => Number.parseFloat(value) || 0;

export const getHorizontalViewport = (root) => {
  const bounds = root.getBoundingClientRect();
  const scroller = root.querySelector('.MuiDataGrid-virtualScroller');
  if (!scroller || scroller.clientWidth <= 0) return bounds;
  const rect = scroller.getBoundingClientRect();
  return { left: Math.max(bounds.left, rect.left), right: Math.min(bounds.right, rect.left + scroller.clientWidth) };
};

// Pixels per frame at 60 Hz, with a proportional ramp near each edge.
export const edgeScrollDelta = (x, left, right, offset, maximum, elapsed = 16.67) => {
  if (maximum <= 0 || right <= left || x < left || x > right) return 0;
  const zone = Math.min(48, (right - left) / 3);
  const distanceLeft = x - left;
  const distanceRight = right - x;
  let speed = 0;
  if (distanceLeft < zone) speed = -(3 + 19 * (1 - distanceLeft / zone));
  else if (distanceRight < zone) speed = 3 + 19 * (1 - distanceRight / zone);
  const requested = Math.sign(speed) * Math.max(1, Math.round(Math.abs(speed) * Math.max(0, Math.min(32, elapsed)) / 16.67));
  const delta = Math.max(-offset, Math.min(maximum - offset, requested));
  return delta === 0 ? 0 : delta;
};

export const getDragScroll = (root, point, elapsed) => {
  const scroller = root?.querySelector('.MuiDataGrid-virtualScroller');
  const headers = root?.querySelector('.MuiDataGrid-columnHeaders');
  if (!scroller || !headers || !point) return null;
  const headerBounds = headers.getBoundingClientRect();
  if (point.clientY < headerBounds.top || point.clientY > headerBounds.bottom) return null;
  const { left, right } = getHorizontalViewport(root);
  const delta = edgeScrollDelta(point.clientX, left, right, scroller.scrollLeft,
    Math.max(0, scroller.scrollWidth - scroller.clientWidth), elapsed);
  return delta ? { scroller, delta } : null;
};

// All current queue value getters use the row/value parameters. Do not call
// renderCell (which may use React hooks or render tooltips/actions). A catalog
// can supply autoFitValue when its visible text differs from the normal value.
export const getQueueAutoFitText = (column, row) => {
  if (!column || !row || column.field === "flags") return null;
  try {
    const params = { row, field: column.field, colDef: column, value: row[column.field] };
    const getter = column.autoFitValue || column.valueGetter;
    const value = getter ? getter.call(column, params) : params.value;
    const formatted = !column.autoFitValue && !column.renderCell && column.valueFormatter
      ? column.valueFormatter({ ...params, value }) : value;
    // Only displayable scalar text: never stringify arbitrary objects or
    // inspect description/tooltip content that is not shown in the cell.
    if (typeof formatted !== "string" && typeof formatted !== "boolean" &&
        !Number.isFinite(formatted)) return null;
    return String(formatted).trim() || null;
  } catch (_) {
    // Ignore an invalid offscreen value: auto-fit is best-effort and the
    // rendered values still supply a safe width for the rest of the page.
    return null;
  }
};

// Measure intrinsic, single-line text width in the same font and casing as
// the actual cell. One hidden probe per value, one batched layout read; this
// only runs on explicit auto-fit, never on every pointer move.
const contentFor = cell => cell.querySelector('.foi-queue-cell-value, .table-cell-truncate, .MuiDataGrid-cellContent') || cell;

const collectRenderedValues = (cells, column, currentWidth, measure, values, measuredText) => {
  // A custom icon-only renderer cannot be measured reliably using text.
  // Preserve its current width rather than making icons disappear.
  let minimum = column.field === 'flags' ? currentWidth : 0;
  for (const cell of cells) {
    const content = contentFor(cell);
    const text = content.textContent?.trim();
    if (text) {
      values.push(measure(cell, content, text));
      measuredText.add(text);
    }
    else if (cell.querySelector('svg, img, button, [role="img"]')) minimum = Math.max(minimum, currentWidth);
  }
  return minimum;
};

const collectLoadedValues = (cells, rows, column, measure, values, measuredText) => {
  // Use a rendered cell's real font, padding and text transformation for
  // unmounted rows. Keep rendered measurements too, including special UI.
  // If there is no cell to sample (empty/loading grid), retain header-only fit.
  if (cells.length && Array.isArray(rows) && column.field !== "flags") {
    const sample = cells.find(cell => contentFor(cell).textContent?.trim()) || cells[0];
    const template = measure(sample, contentFor(sample), "");
    for (const row of rows) {
      const text = getQueueAutoFitText(column, row);
      if (!text || measuredText.has(text)) continue;
      measuredText.add(text);
      values.push({ ...template, text });
    }
  }
};

export const measureColumnContent = (root, column, currentWidth, rows = []) => {
  if (!root || !column) return null;
  const header = Array.from(root.querySelectorAll(headerSelector)).find((element) => element.dataset.field === column.field);
  if (!header) return null;
  const doc = root.ownerDocument;
  const view = doc?.defaultView;
  if (!doc?.body || !view) return null;
  const cells = Array.from(root.querySelectorAll(cellSelector)).filter((element) => element.dataset.field === column.field);
  const measure = (element, content, text, extra = 0) => {
    const style = view.getComputedStyle(content);
    const outer = view.getComputedStyle(element);
    return { text, style: {
      fontFamily: style.fontFamily, fontSize: style.fontSize, fontStyle: style.fontStyle,
      fontWeight: style.fontWeight, fontVariant: style.fontVariant, fontVariantNumeric: style.fontVariantNumeric, letterSpacing: style.letterSpacing,
      textTransform: style.textTransform, fontStretch: style.fontStretch
    }, extra: px(outer.paddingLeft) + px(outer.paddingRight) + extra + 3 };
  };
  const title = header.querySelector('.foi-layout-title') || header;
  const values = [measure(header, title, column.headerName || column.field, column.sortable === false ? 0 : 24)];
  const measuredText = new Set();
  const minimum = collectRenderedValues(cells, column, currentWidth, measure, values, measuredText);
  collectLoadedValues(cells, rows, column, measure, values, measuredText);
  const probe = doc.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  Object.assign(probe.style, { position: 'fixed', top: '0', left: '-100000px', visibility: 'hidden', pointerEvents: 'none', width: 'max-content' });
  const spans = values.map(({ text, style }) => {
    const span = doc.createElement('span');
    Object.assign(span.style, style, { display: 'inline-block', width: 'max-content', maxWidth: 'none', whiteSpace: 'nowrap', padding: '0', margin: '0', border: '0' });
    span.textContent = text;
    probe.appendChild(span);
    return span;
  });
  doc.body.appendChild(probe);
  try {
    const widths = spans.map((span, index) => {
      const width = span.getBoundingClientRect().width;
      return width > 0 ? Math.ceil(width + values[index].extra) : 0;
    });
    const widest = Math.max(0, ...widths);
    return widest > 0 ? Math.max(minimum, widest) : null;
  } finally { probe.remove(); }
};
