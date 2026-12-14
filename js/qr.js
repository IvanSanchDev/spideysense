// The QR code of a survey link, drawn as SVG: one path whose squares are the dark modules, on a
// white square with a quiet zone of 4 modules (the standard) around it. One element for the
// whole code, so a page draws it once and cheaply. The library is Pulse Check's vendored
// qrcode-generator (site/vendor/qrcode.js, a classic script that puts `qrcode` on globalThis).
// Colors are classes: the code stays black on white in both modes so phones can read it.
import { h, s } from './dom.js';

const QUIET = 4;

export function qrSvg(text, { label = 'QR code' } = {}) {
  const make = globalThis.qrcode;
  if (typeof make !== 'function') throw new Error('qrSvg(): the QR library is not loaded');
  const qr = make(0, 'M'); // type 0: the smallest version that holds the text
  qr.addData(String(text));
  qr.make();
  const count = qr.getModuleCount();
  const size = count + 2 * QUIET;
  const squares = [];
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) squares.push(`M${col + QUIET} ${row + QUIET}h1v1h-1z`);
    }
  }
  return s('svg', { class: 'qr', viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': label, 'shape-rendering': 'crispEdges' },
    s('title', null, label),
    s('rect', { class: 'qr-light', x: 0, y: 0, width: size, height: size }),
    s('path', { class: 'qr-dark', d: squares.join('') }));
}

// The survey link's QR code, or a note when the library is not there (it is a separate script
// the page loads).
export function qrOrNote(link) {
  try {
    return qrSvg(link, { label: 'QR code for the survey link' });
  } catch {
    return h('span', { class: 'note warning' }, 'The QR code could not be drawn.');
  }
}
