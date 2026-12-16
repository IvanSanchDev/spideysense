// The one question form (spec 6.2), used by the Question banks tab and by the survey editor.
// It checks a question by the same rules as the Worker's cleanQuestion (worker/src/questions.js),
// shows each field's note beside the field, and hands the cleaned question to onSave(question).
// It knows no routes: the caller sends it. onSave may be async and may return a string, a plain
// words problem that is shown beside Save. Bank-only parts (the Default checkbox) appear with
// the showDefault option; submitLabel names the Save button (the bank's panel says "Add question"); Cancel shows when onCancel is given.
// Layout: the question type, the results type, the question and its Image row on the left, the
// answer choices (each a row with number, arrows, drag handle and a red x) on the right. A picture
// pasted with nothing focused goes to this form's Image row (imagePicker's pasteWithoutFocus).
import { h, fill, plural, btn, setNote } from './dom.js';
import { MIN_OPTIONS, MAX_OPTIONS, OPTION_MAX, QUESTION_MAX, QUESTION_IMAGE_SIDE } from './limits.js';
import { rowStart, deleteButton, focusArrow } from './row-controls.js';
import { imagePicker } from './image-picker.js';
import { picture } from './pictures.js';

const TYPE_LABELS = { one: 'Pick one', many: 'Pick several', rating: 'Rating 1 to 5', text: 'Short text', person: 'Pick a person' };
// What the right side says in place of choices for the types that have none to type.
const NO_CHOICES = { text: 'People type their own answer.', person: "People pick a name from the survey's audience." };
const TYPES = Object.keys(TYPE_LABELS);
export const DISPLAY_LABELS = { bars: 'Bars', cloud: 'Word cloud' };

// A question as the Worker's writes take it: its own fields, no id. `extra` adds fields (a
// bank's isDefault).
export const questionPayload = (q, extra = {}) => ({
  type: q.type, text: q.text, options: q.options, maxPicks: q.maxPicks, lowLabel: q.lowLabel, highLabel: q.highLabel, display: q.display, imageId: q.imageId || null, ...extra,
});

const isPick = (type) => type === 'one' || type === 'many';
const defaultDisplay = (type) => (type === 'text' ? 'cloud' : 'bars');

// One line for a list: the picture's thumbnail (when there is one), the type tag, the text and,
// for a pick question, how many options.
export function questionSummary(question) {
  let detail = '';
  if (isPick(question.type)) {
    detail = plural(question.options.length, 'option');
    if (question.type === 'many' && question.maxPicks) detail += `, up to ${question.maxPicks}`;
  }
  return h('span', { class: 'summary' },
    question.imageId && picture(question.imageId, { kind: 'thumb' }),
    h('span', { class: 'tag' }, TYPE_LABELS[question.type] || question.type),
    h('span', { class: 'summary-text' }, question.text),
    detail && h('span', { class: 'summary-detail' }, detail));
}

let formCount = 0; // numbers each form's ids, so two forms never share one

// `imageOptions` goes to the Image row's imagePicker (the tests give it their own shrink and upload).
export function questionForm({ question, onSave, onCancel, showDefault = false, submitLabel = 'Save', imageOptions = {} } = {}) {
  formCount += 1;
  const id = (name) => `qf${formCount}-${name}`;
  const state = {
    type: question ? question.type : 'one',
    text: question ? question.text : '',
    options: question && question.options.length ? [...question.options] : ['', ''],
    maxPicks: question && question.maxPicks ? String(question.maxPicks) : '',
    lowLabel: (question && question.lowLabel) || '',
    highLabel: (question && question.highLabel) || '',
    display: question ? question.display : 'bars',
    isDefault: !!(question && question.isDefault),
    imageId: (question && question.imageId) || null,
  };
  let displayTouched = !!question;
  let showAll = false; // after the first Save, every field's note shows; the options note always does
  let saving = false;

  // ----- the rules: the notes, and the question to send when there are none -----

  function check() {
    const notes = {};
    const clean = { type: state.type, options: [], maxPicks: null, lowLabel: null, highLabel: null, display: state.display, imageId: state.imageId };
    const text = state.text.trim();
    if (!text) notes.text = 'Type the question.';
    else if (text.length > QUESTION_MAX) notes.text = `Keep the question under ${QUESTION_MAX} characters.`;
    clean.text = text;

    if (isPick(state.type)) {
      const options = state.options.map((o) => o.trim()).filter(Boolean);
      const seen = new Set(options.map((o) => o.toLowerCase()));
      if (options.length < MIN_OPTIONS) notes.options = `Add at least ${MIN_OPTIONS} options`;
      else if (options.length > MAX_OPTIONS) notes.options = `Up to ${MAX_OPTIONS} options`;
      else if (seen.size !== options.length) notes.options = 'Two options are the same.';
      else if (options.some((o) => o.length > OPTION_MAX)) notes.options = `Keep each option under ${OPTION_MAX} characters.`;
      clean.options = options;
      if (state.type === 'many' && state.maxPicks.trim()) {
        const raw = state.maxPicks.trim();
        const n = Number(raw);
        const top = Math.max(options.length, MIN_OPTIONS);
        if (!/^\d+$/.test(raw) || n < 2 || n > top) notes.maxPicks = `Up to must be a whole number from 2 to ${top}.`;
        else clean.maxPicks = n;
      }
    }
    if (state.type === 'rating') {
      for (const [key, value] of [['lowLabel', state.lowLabel], ['highLabel', state.highLabel]]) {
        const label = value.trim();
        if (label.length > OPTION_MAX) notes[key] = `Keep the label under ${OPTION_MAX} characters.`;
        else if (label) clean[key] = label;
      }
    }
    if (showDefault) clean.isDefault = state.isDefault;
    return { notes, clean };
  }

  // ----- the parts -----

  const note = (name) => h('span', { class: 'note', id: id(name), 'aria-live': 'polite' });
  const noteOf = { text: note('text'), options: note('options'), maxPicks: note('picks'), lowLabel: note('low'), highLabel: note('high'), form: note('form') };

  function showNotes() {
    const { notes } = check();
    for (const [name, el] of Object.entries(noteOf)) {
      if (name === 'form') continue;
      let message = name === 'options' || showAll ? notes[name] : '';
      // At the limit Add option is off: a note says why, and it never blocks a save.
      if (name === 'options' && !message && isPick(state.type) && state.options.length >= MAX_OPTIONS) message = `Up to ${MAX_OPTIONS} options`;
      setNote(el, message, message && 'warning');
    }
  }

  const typeBox = h('select', { class: 'field', 'aria-label': 'Type', onChange: () => {
    state.type = typeBox.value;
    if (!displayTouched) {
      state.display = defaultDisplay(state.type);
      displayBox.value = state.display;
    }
    drawParts();
  } }, TYPES.map((t) => h('option', { value: t }, TYPE_LABELS[t])));
  typeBox.value = state.type;

  const textBox = h('input', { class: 'field', type: 'text', 'aria-label': 'Question', placeholder: 'Question', maxlength: QUESTION_MAX, autocomplete: 'off', 'aria-describedby': id('text'),
    value: state.text, onInput: () => { state.text = textBox.value; showNotes(); } });

  const displayBox = h('select', { class: 'field', 'aria-label': 'Display', onChange: () => {
    state.display = displayBox.value;
    displayTouched = true;
  } }, Object.entries(DISPLAY_LABELS).map(([value, label]) => h('option', { value }, label)));
  displayBox.value = state.display;

  const optionsBox = h('div', { class: 'options' });
  const picksBox = h('div', { class: 'tools' });
  const labelsBox = h('div', { class: 'stack-tight' });
  const noChoicesBox = h('div', { class: 'tools' });
  let dragFrom = null; // the index of the choice being dragged by its handle

  // `direction` is the arrow pressed (none for a drag): the keyboard stays on it (focusArrow).
  function moveOption(i, to, direction) {
    if (to < 0 || to >= state.options.length || to === i) return;
    const [item] = state.options.splice(i, 1);
    state.options.splice(to, 0, item);
    drawOptions();
    if (direction) focusArrow(optionsBox.querySelectorAll('.option-row').item(to), direction);
  }

  function drawOptions() {
    const last = state.options.length - 1;
    fill(optionsBox,
      state.options.map((value, i) => h('div', { class: 'option-row',
        onDragover: (event) => { if (dragFrom !== null) event.preventDefault(); },
        onDrop: (event) => {
          event.preventDefault();
          if (dragFrom === null) return;
          const from = dragFrom;
          dragFrom = null;
          moveOption(from, i);
        } },
      rowStart({
        number: i + 1,
        onUp: () => moveOption(i, i - 1, 'up'),
        onDown: () => moveOption(i, i + 1, 'down'),
        upDisabled: i === 0,
        downDisabled: i === last,
        handleProps: {
          draggable: 'true',
          onDragstart: (event) => {
            dragFrom = i;
            if (event.dataTransfer) {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', String(i));
            }
          },
          onDragend: () => { dragFrom = null; },
        },
      }),
      h('input', { class: 'field', type: 'text', 'aria-label': `Option ${i + 1}`, maxlength: OPTION_MAX, autocomplete: 'off', 'aria-describedby': id('options'),
        value, onInput: (event) => { state.options[i] = event.target.value; showNotes(); } }),
      deleteButton('Delete choice', () => { state.options.splice(i, 1); drawOptions(); }))),
      h('div', { class: 'tools' },
        noteOf.options,
        h('button', { class: 'btn', type: 'button', disabled: state.options.length >= MAX_OPTIONS, 'aria-describedby': id('options'), onClick: () => {
          state.options.push('');
          drawOptions();
          const boxes = optionsBox.querySelectorAll('.option-row input');
          boxes.item(boxes.length - 1).focus();
        } }, 'Add option')));
    showNotes();
  }

  function drawParts() {
    const pick = isPick(state.type);
    if (pick) drawOptions();
    else fill(optionsBox);
    fill(picksBox, state.type === 'many' && [
      noteOf.maxPicks,
      h('input', { class: 'field field-narrow', type: 'text', inputmode: 'numeric', 'aria-label': 'Up to', placeholder: 'Up to (optional)', autocomplete: 'off', 'aria-describedby': id('picks'),
        value: state.maxPicks, onInput: (event) => { state.maxPicks = event.target.value; showNotes(); } }),
    ]);
    fill(noChoicesBox, NO_CHOICES[state.type] && h('span', { class: 'note' }, NO_CHOICES[state.type]));
    fill(labelsBox, state.type === 'rating' && [
      h('div', { class: 'tools' }, noteOf.lowLabel,
        h('input', { class: 'field', type: 'text', 'aria-label': 'Low end label', placeholder: 'Low end label (optional)', maxlength: OPTION_MAX, autocomplete: 'off', 'aria-describedby': id('low'),
          value: state.lowLabel, onInput: (event) => { state.lowLabel = event.target.value; showNotes(); } })),
      h('div', { class: 'tools' }, noteOf.highLabel,
        h('input', { class: 'field', type: 'text', 'aria-label': 'High end label', placeholder: 'High end label (optional)', maxlength: OPTION_MAX, autocomplete: 'off', 'aria-describedby': id('high'),
          value: state.highLabel, onInput: (event) => { state.highLabel = event.target.value; showNotes(); } })),
    ]);
    showNotes();
  }

  // Built first, empty, since the Image row takes it as its paste scope; filled below.
  const form = h('form', { class: 'question-form', onSubmit: (event) => submitForm(event) });
  const imageRow = imagePicker({
    imageId: state.imageId,
    onChange: (imageId) => { state.imageId = imageId; },
    max: { width: QUESTION_IMAGE_SIDE, height: QUESTION_IMAGE_SIDE },
    scope: form,
    pasteWithoutFocus: true,
    // A screenshot pasted in the Question box is the question's picture (text still goes to the box).
    takeFromTextFields: true,
    ...imageOptions,
  });

  const saveButton = h('button', { class: 'btn primary', type: 'submit', 'aria-describedby': id('form') }, submitLabel);

  async function submitForm(event) {
    event.preventDefault();
    if (saving) return;
    showAll = true;
    showNotes();
    const { notes, clean } = check();
    setNote(noteOf.form, '');
    if (Object.keys(notes).length) return;
    // The picture is still on its way: saving now would drop it (or keep the old one).
    if (imageRow.busy()) {
      setNote(noteOf.form, 'Wait for the picture to finish uploading.', 'warning');
      return;
    }
    saving = true;
    saveButton.disabled = true;
    const problem = await onSave(clean);
    saving = false;
    saveButton.disabled = false;
    if (typeof problem === 'string' && problem) setNote(noteOf.form, problem, 'warning');
  }

  fill(form,
  h('div', { class: 'form-sides' },
    h('div', { class: 'form-left' },
      h('div', { class: 'tools' }, typeBox, displayBox),
      h('div', { class: 'tools' }, noteOf.text, textBox),
      imageRow.el),
    h('div', { class: 'form-right' },
      optionsBox,
      picksBox,
      labelsBox,
      noChoicesBox)),
  h('div', { class: 'tools' },
    showDefault && h('label', { class: 'check' },
      h('input', { type: 'checkbox', 'aria-label': 'Default', checked: state.isDefault, onChange: (event) => { state.isDefault = event.target.checked; } }),
      ' Default'),
    noteOf.form,
    saveButton,
    onCancel && btn('Cancel', () => onCancel())));

  drawParts();
  return form;
}
