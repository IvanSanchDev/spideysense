// The only way views build DOM, and the few parts every view shares (a panel, a button, a note). Strings always become text nodes, never parsed as HTML, so
// text from a file or a server can never turn into markup.

// h('button', { class: 'btn', onClick: fn, disabled: false }, 'Save'): an element with its
// attributes and children. In `attrs`, on<Event> functions become listeners, true is an empty
// attribute (hidden, checked), and false, null and undefined are skipped.
export function h(tag, attrs, ...children) {
  return build(document.createElement(tag), 'h', attrs, children);
}

const SVG_NS = 'http://www.w3.org/2000/svg';

// s('rect', { width: 4, class: 'bar' }): the same as h() but in the SVG namespace, for svg, g,
// rect, text, circle, path and title. The same refusals: no style attribute, no HTML.
export function s(tag, attrs, ...children) {
  return build(document.createElementNS(SVG_NS, tag), 's', attrs, children);
}

function build(el, name, attrs, children) {
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'innerHTML' || key === 'outerHTML') throw new Error(`${name}(): HTML is not allowed`);
    // The page's Content-Security-Policy blocks style attributes, so one would silently do
    // nothing: looks belong in app.css, as classes.
    if (key === 'style') throw new Error(`${name}(): style attributes are blocked by the CSP, use a class`);
    if (key.startsWith('on')) {
      if (typeof value !== 'function') throw new Error(`${name}(): ${key} must be a function`);
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else {
      el.setAttribute(key, value === true ? '' : String(value));
    }
  }
  append(el, children);
  return el;
}

// Replaces an element's children, by the same rules as h(). Returns the element.
export function fill(el, ...children) {
  el.replaceChildren();
  append(el, children);
  return el;
}

// "1 item", "3 items": a count and a word that takes an "s" when the count is not 1.
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// A panel (STYLE.md): its band, then its body. The band holds the title (an h2, or `tag` 'h1' for
// a page's first panel), then a short gray `hint` and a `count`: an element the caller keeps
// up to date (a live count).
export function panel(title, { tag = 'h2', hint, count } = {}, ...body) {
  return h('section', { class: 'panel' },
    h('div', { class: 'band' }, h(tag, { class: 'band-title' }, title), hint && h('span', { class: 'band-count' }, hint), count),
    h('div', { class: 'panel-body' }, body));
}

// Two panels side by side (STYLE.md, Panels side by side): the narrow one (short values) first,
// then the wide one (longer text), in a row that also has the class `name`. The row wraps the wide
// one under the narrow one when the window is too narrow for both, which is the phone layout.
export function sideBySide(name, narrow, wide) {
  narrow.classList.add('panel-narrow');
  wide.classList.add('panel-wide');
  return h('div', { class: `panel-row ${name}` }, narrow, wide);
}

// A plain button; `extra` adds attributes (disabled, aria-describedby, ...).
export const btn = (label, onClick, extra = {}) => h('button', { class: 'btn', type: 'button', onClick, ...extra }, label);

// Shows a message in a note: `kind` 'warning', 'info' or 'caution' colors it; no message empties it.
export function setNote(el, message, kind) {
  el.className = kind ? `note ${kind}` : 'note';
  el.textContent = message || '';
}

// A note that is read out when it changes, with say(message, kind) to set it (setNote).
export function noteBox(id) {
  const el = h('span', { class: 'note', id, 'aria-live': 'polite' });
  return { el, say: (message, kind) => setNote(el, message, kind) };
}

// Puts a text on the clipboard; false when the browser would not.
export async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

// Arrays nest freely (a list of rows, each a list of cells); false, true, null and undefined
// are skipped so `cond && h(...)` works inline.
function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === true) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}
