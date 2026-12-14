// The controls a person answers with (spec 5.2): a radio group, a checkbox group that stops at
// maxPicks, a 1 to 5 row of large radio buttons and a text box. The two radio groups have Clear. Large enough for a thumb, and
// every one works by touch or keyboard. A question left alone reads as null (a skip), never ''
// and never [], which the Worker refuses.
import { h } from './dom.js';
import { ANSWER_MAX, MAX_RATING } from './limits.js';

const RATING_STEPS = Array.from({ length: MAX_RATING }, (_, i) => i + 1);
const inputsOf = (el) => [...el.querySelectorAll('input')];

// The question's answer as the Worker takes it, or null when the person has not answered.
export function readAnswer(question, element) {
  const boxes = inputsOf(element);
  if (question.type === 'text') {
    const value = boxes[0].value.trim();
    return value || null;
  }
  const on = boxes.filter((b) => b.checked);
  if (question.type === 'many') {
    return on.length ? on.map((b) => Number(b.value)).sort((a, b) => a - b) : null;
  }
  return on.length ? Number(on[0].value) : null;
}

// One option as a large tappable row: the whole label is the target.
function choice(type, name, value, label, checked, onChange) {
  return h('label', { class: 'check choice' },
    h('input', { type, name, value: String(value), checked, onChange }),
    h('span', { class: 'choice-text' }, label));
}

// Clear beside a radio group (Pick one, Rating): a tapped radio cannot be untapped, so this takes
// the answer back to blank. Off while nothing is picked; after a clear the keyboard lands on the group.
function clearButton(question, el, changed) {
  return h('button', { class: 'btn', type: 'button', 'aria-label': `Clear the answer to: ${question.text}`, onClick: () => {
    const boxes = inputsOf(el);
    for (const b of boxes) b.checked = false;
    changed();
    if (boxes[0]) boxes[0].focus();
  } }, 'Clear');
}

export function answerInput(question, value, onChange) {
  const name = `q${question.id}`;
  const el = h('div', { class: `answer answer-${question.type}` });
  let clear = null;
  const changed = () => {
    const answer = readAnswer(question, el);
    if (clear) clear.disabled = answer === null;
    onChange(answer);
  };
  // A radio group (Rating, Pick one) with Clear beside it, off while nothing is picked.
  const withClear = (group) => {
    clear = clearButton(question, el, changed);
    el.append(h('div', { class: 'answer-row' }, group, clear));
    clear.disabled = readAnswer(question, el) === null;
    return el;
  };

  if (question.type === 'text') {
    const box = h('input', { class: 'field', type: 'text', name, maxlength: ANSWER_MAX, value: typeof value === 'string' ? value : '',
      'aria-label': question.text, 'aria-describedby': `${name}-note`, onInput: changed });
    el.append(h('div', { class: 'tools' }, box, h('span', { class: 'note', id: `${name}-note` }, `Up to ${ANSWER_MAX} characters`)));
    return el;
  }

  if (question.type === 'rating') {
    const picks = RATING_STEPS.map((n) => h('label', { class: 'check rating-pick' },
      h('input', { type: 'radio', name, value: String(n), checked: value === n, onChange: changed }),
      h('span', {}, String(n))));
    return withClear(h('div', { class: 'rating', role: 'radiogroup', 'aria-label': question.text },
      h('div', { class: 'rating-picks' }, picks),
      (question.lowLabel || question.highLabel) && h('div', { class: 'rating-ends' },
        h('span', { class: 'note' }, question.lowLabel || ''),
        h('span', { class: 'note' }, question.highLabel || ''))));
  }

  if (question.type === 'many') {
    const picked = new Set(Array.isArray(value) ? value : []);
    const limit = question.maxPicks || null;
    // At the limit the boxes still unticked are switched off; ticked ones stay clickable.
    const limitBoxes = () => {
      if (!limit) return;
      const boxes = inputsOf(el);
      const full = boxes.filter((b) => b.checked).length >= limit;
      for (const b of boxes) b.disabled = full && !b.checked;
    };
    const list = h('div', { class: 'choices', role: 'group', 'aria-label': question.text },
      question.options.map((label, i) => choice('checkbox', name, i, label, picked.has(i), () => {
        limitBoxes();
        changed();
      })));
    el.append(h('div', { class: 'answer-row' }, list, limit && h('span', { class: 'note' }, `Up to ${limit}`)));
    limitBoxes();
    return el;
  }

  return withClear(h('div', { class: 'choices', role: 'radiogroup', 'aria-label': question.text },
    question.options.map((label, i) => choice('radio', name, i, label, value === i, changed))));
}
