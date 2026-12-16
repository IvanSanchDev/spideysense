// The image picker (spec 4.2): a row with its label, Add image (a file picker for pictures) or, once
// there is one, the picture's thumbnail with Replace and Remove, and a note beside the buttons.
// A picture also comes in by Ctrl+V. Before it is uploaded the browser shrinks it to a JPEG of at
// most `max` sides, drawn on white (so a transparent logo does not turn black). One over
// IMAGE_MAX_BYTES is saved again at a lower quality, then smaller (JPEG_TRIES), and refused only
// when none of those fits. The Worker answers the new image's id, which goes to onChange.
//
// Paste: one listener on the document serves every picker. A picker is live while its row is on
// the page. The paste goes to the live picker whose `scope` (the form it belongs to) holds the
// focus. With the focus anywhere else (the page itself, the page's main element, the tab button
// just clicked) it goes to the one live picker made with pasteWithoutFocus, if there is exactly
// one, unless the focus is in a text field, whose paste stays its own. In a picker's own form a
// paste that carries text into a text box is left to the box too, and a text field there (a text
// box, a text area, an editable block) keeps even a picture alone unless the picker was made with
// takeFromTextFields (the question editor, whose screenshot pasted in the Question box is the
// question's picture; the Background picker leaves Survey Name and Survey Intro alone). A picker
// still busy with the last picture leaves a paste alone.
import { h, fill, setNote, btn } from './dom.js';
import { uploadImage } from './api.js';
import { picture } from './pictures.js';
import { problemText, SOMETHING_WRONG } from './survey-common.js';
import { IMAGE_MAX_BYTES, IMAGE_TYPE, JPEG_TRIES } from './limits.js';

export const NOT_A_PICTURE = 'That file is not a picture this browser can read.';
export const TOO_LARGE = 'That picture is too large even after shrinking. Try a smaller one.';

// The size that fits in maxWidth x maxHeight keeping the shape; a smaller picture keeps its size.
export function fitSize(width, height, maxWidth, maxHeight) {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const notAPicture = () => Object.assign(new Error(NOT_A_PICTURE), { code: 'not_a_picture' });
const makeCanvas = (width, height) => h('canvas', { width, height });

// The picture on a white ground in a canvas of this size.
function draw(bitmap, { width, height }, createCanvas) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

// The picture in `blob` as a JPEG Blob of at most `max` sides on a white ground: the first of
// JPEG_TRIES that is at most IMAGE_MAX_BYTES, or the last one, still over it, when none is (the
// caller refuses that). `decode` and `createCanvas` stand in for the browser's in the tests.
export async function shrinkImage(blob, { width, height }, { decode = (b) => createImageBitmap(b), createCanvas = makeCanvas } = {}) {
  let bitmap;
  try {
    bitmap = await decode(blob);
  } catch {
    throw notAPicture();
  }
  try {
    const full = fitSize(bitmap.width, bitmap.height, width, height);
    let canvas = null;
    let drawnScale = null;
    let out = null;
    for (const { scale, quality } of JPEG_TRIES) {
      if (scale !== drawnScale) {
        canvas = draw(bitmap, fitSize(full.width, full.height, full.width * scale, full.height * scale), createCanvas);
        drawnScale = scale;
      }
      const saveFrom = canvas;
      out = await new Promise((resolve) => { saveFrom.toBlob(resolve, IMAGE_TYPE, quality); });
      if (!out) throw notAPicture();
      if (out.size <= IMAGE_MAX_BYTES) break;
    }
    return out;
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
}

// ----- paste: one listener for every picker -----

const pickers = new WeakMap(); // a picker's row -> { scope, pasteWithoutFocus, takeFromTextFields, take, busy }
let listening = null; // the document the paste listener is on (the tests make a new one each time)

const isTyping = (el) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable === true);
// Inputs that take no typed text: a picker's scope may hold them (the Background swatches' radios).
const NOT_TEXT = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);
const isTextField = (el) => isTyping(el)
  && !(el.tagName === 'INPUT' && NOT_TEXT.has(String(el.getAttribute('type') || 'text').toLowerCase()));

function onPaste(event) {
  const data = event.clipboardData;
  if (!data) return;
  const live = [...document.querySelectorAll('.image-picker')].map((row) => pickers.get(row)).filter(Boolean);
  const active = document.activeElement;
  let target = active ? live.find((p) => p.scope.contains(active)) : null;
  if (target) {
    if (isTyping(active) && Array.from(data.types || []).includes('text/plain')) return;
    if (!target.takeFromTextFields && isTextField(active)) return;
  } else {
    if (isTyping(active)) return;
    const ready = live.filter((p) => p.pasteWithoutFocus);
    target = ready.length === 1 ? ready[0] : null;
  }
  if (!target || target.busy()) return;
  const file = Array.from(data.files || []).find((f) => typeof f.type === 'string' && f.type.startsWith('image/'));
  if (!file) return;
  event.preventDefault();
  target.take(file);
}

function listen() {
  if (listening === document) return;
  listening = document;
  document.addEventListener('paste', onPaste);
}

// ----- the picker -----

let pickerCount = 0; // numbers each picker's ids

export function imagePicker({
  imageId = null, onChange, max, label = 'Image', scope, pasteWithoutFocus = false, takeFromTextFields = false,
  shrink = shrinkImage, upload = uploadImage,
} = {}) {
  pickerCount += 1;
  const labelId = `image-picker${pickerCount}-label`;
  const noteId = `image-picker${pickerCount}-note`;
  let current = imageId || null;
  let busy = false;

  const el = h('div', { class: 'tools image-picker' });
  const labelEl = h('span', { class: 'image-label', id: labelId }, label);
  const note = h('span', { class: 'note', id: noteId, 'aria-live': 'polite' });
  const describedBy = `${labelId} ${noteId}`;
  const fileBox = h('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': `${label} file`, onChange: () => {
    const file = fileBox.files && fileBox.files[0];
    fileBox.value = '';
    if (file) take(file);
  } });
  const addButton = btn('Add image', () => fileBox.click(), { 'aria-describedby': describedBy });
  const replaceButton = btn('Replace', () => fileBox.click(), { 'aria-describedby': describedBy });
  const removeButton = btn('Remove', () => {
    current = null;
    setNote(note, '');
    draw();
    onChange(null);
  }, { 'aria-describedby': describedBy });

  function draw() {
    const hadFocus = el.contains(document.activeElement);
    for (const b of [addButton, replaceButton, removeButton]) b.disabled = busy;
    fill(el, labelEl, fileBox, current && picture(current, { kind: 'thumb' }), note, current ? [replaceButton, removeButton] : addButton);
    // The button that had the keyboard left the row (Add image became Replace, or the other way).
    if (hadFocus && !el.contains(document.activeElement)) (current ? replaceButton : addButton).focus();
  }

  function refusal(res) {
    if (res.status === 413) return TOO_LARGE;
    if (res.status === 400) return NOT_A_PICTURE;
    return problemText(res);
  }

  // The new picture's id, or a refusal's words: { id } or { problem }.
  async function shrinkAndUpload(file) {
    let blob;
    try {
      blob = await shrink(file, max);
    } catch {
      return { problem: NOT_A_PICTURE };
    }
    if (!blob || blob.size > IMAGE_MAX_BYTES) return { problem: blob ? TOO_LARGE : NOT_A_PICTURE };
    setNote(note, 'Uploading...');
    const res = await upload(blob);
    if (!res || !res.ok) return { problem: res ? refusal(res) : SOMETHING_WRONG };
    if (!res.data || typeof res.data.id !== 'string' || !res.data.id) return { problem: SOMETHING_WRONG };
    return { id: res.data.id };
  }

  async function take(file) {
    if (busy) return;
    busy = true;
    draw();
    setNote(note, 'Shrinking...');
    let outcome;
    try {
      outcome = await shrinkAndUpload(file);
    } catch {
      outcome = { problem: SOMETHING_WRONG }; // an upload that threw: the row must not stay busy
    }
    busy = false;
    if (outcome.problem) {
      draw();
      setNote(note, outcome.problem, 'warning');
      return;
    }
    current = outcome.id;
    setNote(note, '');
    draw();
    onChange(current);
  }

  const isBusy = () => busy;
  pickers.set(el, { scope: scope || el, pasteWithoutFocus, takeFromTextFields, take, busy: isBusy });
  listen();
  draw();
  return {
    el,
    // True from a pick or paste until its upload has answered: a form must not save meanwhile.
    busy: isBusy,
    set(id) {
      current = id || null;
      draw();
    },
  };
}
