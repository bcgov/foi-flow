// IMP-02: measure visible content only, and scroll the grid's own viewport.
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

// Measure intrinsic, single-line text width in the same font and casing as
// the actual cell. One hidden probe per value, one batched layout read; this
// only runs on explicit auto-fit, never on every pointer move.
export const measureColumnContent = (root, column, currentWidth) => {
  if (!root || !column) return null;
  const header = Array.from(root.querySelectorAll(headerSelector)).find((element) => element.getAttribute('data-field') === column.field);
  if (!header) return null;
  const doc = root.ownerDocument;
  const view = doc?.defaultView;
  if (!doc?.body || !view) return null;
  const cells = Array.from(root.querySelectorAll(cellSelector)).filter((element) => element.getAttribute('data-field') === column.field);
  const measure = (element, content, text, extra = 0) => {
    const style = view.getComputedStyle(content);
    const outer = view.getComputedStyle(element);
    return { text, style: {
      fontFamily: style.fontFamily, fontSize: style.fontSize, fontStyle: style.fontStyle,
      fontWeight: style.fontWeight, fontVariant: style.fontVariant, letterSpacing: style.letterSpacing,
      textTransform: style.textTransform, fontStretch: style.fontStretch
    }, extra: px(outer.paddingLeft) + px(outer.paddingRight) + extra + 3 };
  };
  const title = header.querySelector('.foi-layout-title') || header;
  const values = [measure(header, title, column.headerName || column.field, column.sortable === false ? 0 : 24)];
  // A custom icon-only renderer cannot be measured reliably using text.
  // Preserve its current width rather than making icons disappear.
  let minimum = column.field === 'flags' ? currentWidth : 0;
  for (const cell of cells) {
    const content = cell.querySelector('.foi-queue-cell-value, .table-cell-truncate') || cell;
    const text = content.textContent?.trim();
    if (text) values.push(measure(cell, content, text));
    else if (cell.querySelector('svg, img, button, [role="img"]')) minimum = Math.max(minimum, currentWidth);
  }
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
