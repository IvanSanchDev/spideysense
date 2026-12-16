// The Background row of a survey's Settings panel (spec 5.1): a radio group of small labeled
// swatches (None, each built-in drawing, and Your picture while the survey has an uploaded one),
// then an image picker, "Upload your own", that shrinks a picture to at most BACKGROUND_MAX_WIDTH
// x BACKGROUND_MAX_HEIGHT, uploads it and chooses it. A background can change in every state of
// the survey (it changes no answers). Leaving an uploaded picture (for a built-in, None or a new
// upload) deletes it on the Worker when no other survey uses it, so that asks first with confirmAction, Cancel the default; a
// Cancel puts Your picture back and sends nothing.
//
//   backgroundRow({ survey: () => model.survey, save, say, note, scope: settingsPanelEl })
//
// It gives { el, draw }: the Settings panel calls draw() with its own, so the row follows a survey
// read again (another admin changed it). A pick being confirmed or saved is left alone: the row
// draws itself when that is done.
// `survey` gives the survey as the page holds it now (its `background` is the choice shown).
// `save('background', value)` sends the change and answers the request's result ({ ok, ... }),
// having updated the survey on success. `note` is the row's note, shown after the swatches, and
// `say(message, kind)` sets it: a refusal puts the old choice back and says why. `scope` is the
// form a paste belongs to (the Settings panel); `imageOptions` passes shrink and upload stand-ins
// to the picker (the tests).
import { h, fill } from './dom.js';
import { imagePicker } from './image-picker.js';
import { backgroundSrc, builtinSrc } from './backgrounds.js';
import { problemText } from './survey-common.js';
import { confirmAction } from './confirm.js';
import {
  BUILTIN_BACKGROUNDS, BACKGROUND_MAX_WIDTH, BACKGROUND_MAX_HEIGHT, builtinBackground, imageBackground, backgroundImageId,
} from './limits.js';

const NONE = 'none'; // the radio value of "no background" (a radio's value is text, never null)

let rowCount = 0; // numbers each row's radio group name

const isUpload = (background) => backgroundImageId(background) !== null;

// What the confirm says before an uploaded background is let go of: the Worker deletes it unless
// another survey (a duplicate of this one) still uses it.
export const DELETE_PICTURE = {
  title: 'Delete your background picture?',
  message: 'If no other survey uses it, it is deleted. Choosing it again means uploading it again.',
  confirmLabel: 'Delete picture',
};

// The choices, in order, for a survey whose background is `current`.
function choicesFor(current) {
  const choices = [{ value: null, label: 'None', src: null }];
  for (const [name, label] of Object.entries(BUILTIN_BACKGROUNDS)) choices.push({ value: builtinBackground(name), label, src: builtinSrc(name) });
  if (isUpload(current)) choices.push({ value: current, label: 'Your picture', src: backgroundSrc(current) });
  return choices;
}

export function backgroundRow({ survey, save, say, note, scope, imageOptions = {} }) {
  rowCount += 1;
  const name = `background${rowCount}`;
  const current = () => survey().background ?? null;
  const group = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Background' });
  let drawnKey = null; // the choices the group shows, so a new choice redraws it and a pick only re-ticks
  let saving = false;
  let queued; // a pick made while a save was on its way (undefined: none)

  function swatch(choice) {
    return h('label', { class: 'swatch' },
      h('input', {
        class: 'visually-hidden', type: 'radio', name, value: choice.value ?? NONE,
        onChange: () => choose(choice.value),
      }),
      choice.src
        ? h('img', { class: 'swatch-picture', src: choice.src, alt: '' })
        : h('span', { class: 'swatch-picture swatch-none' }),
      h('span', { class: 'swatch-label' }, choice.label));
  }

  // Ticks the survey's background; draws the swatches again only when the choices changed (Your
  // picture came or went), keeping the keyboard on the group.
  function draw() {
    const value = current();
    const choices = choicesFor(value);
    const key = choices.map((c) => c.value).join('|');
    const hadFocus = group.contains(document.activeElement);
    if (key !== drawnKey) {
      fill(group, choices.map(swatch));
      drawnKey = key;
    }
    let ticked = null;
    for (const box of group.querySelectorAll('input')) {
      box.checked = box.value === (value ?? NONE);
      if (box.checked) ticked = box;
    }
    if (hadFocus && ticked && !group.contains(document.activeElement)) ticked.focus();
  }

  // Puts the survey's choice back after a Cancel, the keyboard on it if it was in the group.
  function putBack() {
    draw();
    const ticked = [...group.querySelectorAll('input')].find((box) => box.checked);
    if (ticked && group.contains(document.activeElement)) ticked.focus();
  }

  // Saves a pick; picks made meanwhile go in one more save, carrying the latest. Leaving an
  // uploaded picture asks first (the Worker deletes it with the change).
  async function choose(value) {
    if (saving) {
      queued = value;
      return;
    }
    saving = true;
    if (value !== current() && isUpload(current()) && !(await confirmAction(DELETE_PICTURE))) {
      saving = false;
      queued = undefined;
      putBack();
      return;
    }
    say('');
    const res = await save('background', value);
    saving = false;
    if (res && !res.ok) say(problemText(res), 'warning');
    draw();
    if (queued !== undefined) {
      const next = queued;
      queued = undefined;
      if (next !== current()) await choose(next);
    }
  }

  const picker = imagePicker({
    label: 'Upload your own',
    max: { width: BACKGROUND_MAX_WIDTH, height: BACKGROUND_MAX_HEIGHT },
    scope,
    onChange: (id) => {
      if (!id) return;
      picker.set(null); // ready for another; the upload shows as Your picture
      choose(imageBackground(id));
    },
    ...imageOptions,
  });

  draw();
  return {
    el: h('div', { class: 'labeled background-row' }, h('span', { class: 'field-label' }, 'Background:'), group, note, picker.el),
    draw: () => { if (!saving) draw(); },
  };
}
