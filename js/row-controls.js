// The parts every orderable row of the question editor shares (STYLE.md, "Orderable rows"): at the
// start a number, two small arrows stacked in one cell and a hatched drag handle; at the end a
// red x. A bank's question rows and the editor's answer choices both use them.
import { h, s } from './dom.js';

// A small rectangle with a diagonal hatch: the cue that the row can be dragged. Drawn in SVG,
// its colors from the .handle-* classes. `props` may add attributes (draggable, onDragstart).
export function dragHandle(props = {}) {
  return h('span', { class: 'drag-handle', 'aria-hidden': 'true', ...props },
    s('svg', { class: 'handle-art', viewBox: '0 0 12 18', width: 12, height: 18, focusable: 'false' },
      s('rect', { class: 'handle-box', x: 0.5, y: 0.5, width: 11, height: 17, rx: 2, fill: 'none', 'stroke-width': 1 }),
      s('path', { class: 'handle-hatch', d: 'M1 6 L6 1 M1 11 L11 1 M1 16 L11 6 M6 17 L11 12', fill: 'none', 'stroke-width': 1 })));
}

function arrow(direction, label, onClick, disabled) {
  const path = direction === 'up' ? 'M0 6 L5 0 L10 6 Z' : 'M0 0 L10 0 L5 6 Z';
  return h('button', { class: 'arrow-btn', type: 'button', 'aria-label': label, disabled, onClick },
    s('svg', { class: 'arrow-art', viewBox: '0 0 10 6', width: 10, height: 6, 'aria-hidden': 'true', focusable: 'false' },
      s('path', { d: path })));
}

// The start of a row: number, arrows (Move up, Move down), drag handle.
export function rowStart({ number, onUp, onDown, upDisabled = false, downDisabled = false, handleProps }) {
  return h('span', { class: 'row-start' },
    h('span', { class: 'row-number' }, String(number)),
    h('span', { class: 'arrows' },
      arrow('up', 'Move up', onUp, upDisabled),
      arrow('down', 'Move down', onDown, downDisabled)),
    dragHandle(handleProps));
}

// After an arrow moved a row and the list was drawn again, the keyboard stays on the moved row
// (`row`, the redrawn one): on the arrow pressed (`direction` 'up' or 'down'), or on the other
// one when the row reached the end its arrow points to.
export function focusArrow(row, direction) {
  if (!row) return;
  const up = row.querySelector('[aria-label="Move up"]');
  const down = row.querySelector('[aria-label="Move down"]');
  const [same, other] = direction === 'up' ? [up, down] : [down, up];
  const target = same && !same.disabled ? same : other;
  if (target && !target.disabled) target.focus();
}

// The red x at the end of a row; `label` is its tooltip and its name ("Delete question").
export function deleteButton(label, onClick) {
  return h('button', { class: 'delete-btn', type: 'button', title: label, 'aria-label': label, onClick }, '×');
}
