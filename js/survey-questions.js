// The survey page's Questions panel (spec 6.3). A draft's questions are editable: Add from bank
// (a bank picker and a checklist, where a question already in the survey says "In survey"), Write
// a question, Edit, Up, Down, Remove. Every change sends the whole list in one write (PUT), which
// the Worker only accepts for a draft. Once the survey is open or closed the list is read-only and
// each question has a Display switch (bars or cloud).
import { h, fill, plural, panel, btn, noteBox } from './dom.js';
import { confirmAction } from './confirm.js';
import { questionForm, questionSummary, questionPayload, DISPLAY_LABELS } from './question-editor.js';
import { MAX_QUESTIONS } from './limits.js';
import { focusArrow } from './row-controls.js';
import { problemText } from './survey-common.js';
import { latest } from './view-session.js';

// A question's text as Add from bank compares it: trimmed, in any case.
const sameText = (words) => String(words).trim().toLowerCase();

export function questionsPanel(ctx) {
  const { model, call } = ctx;
  let editing = null; // an index in the list, or 'new'
  let picker = null; // { banks, bankId, questions, ticked: Set } while Add from bank is open
  const begin = latest(); // numbers each bank read, so a slow old answer cannot draw over a newer one

  const count = h('span', { class: 'band-count', 'aria-live': 'polite' });
  const { el: notice, say } = noteBox('questions-notice');
  const toolsBox = h('div', { class: 'tools' });
  const pickerBox = h('div', {});
  const listBox = h('div', {});
  const isDraft = () => model.survey.state === 'draft';

  // ----- one write for any change to the list -----

  async function saveList(list) {
    say('');
    const res = await call('PUT', `/api/surveys/${model.survey.id}/questions`, { questions: list.map((q) => questionPayload(q)) });
    if (!ctx.alive()) return false;
    if (!res.ok) {
      say(problemText(res), 'warning');
      if (res.error === 'conflict') ctx.reload();
      return false;
    }
    model.questions = res.data.questions;
    ctx.changed();
    draw();
    return true;
  }

  // Up and Down: once the list is drawn again, the keyboard stays on the moved question.
  async function move(index, by) {
    const list = [...model.questions];
    const [q] = list.splice(index, 1);
    list.splice(index + by, 0, q);
    if (await saveList(list)) focusArrow(listBox.querySelectorAll('.bank-question').item(index + by), by < 0 ? 'up' : 'down');
  }

  async function removeAt(index) {
    const q = model.questions[index];
    const yes = await confirmAction({
      title: `Remove "${q.text}"?`,
      message: 'It is removed from this survey. This cannot be undone.',
      confirmLabel: 'Remove',
    });
    if (!yes) return;
    await saveList(model.questions.filter((_, i) => i !== index));
  }

  function editorFor(index) {
    const q = index === 'new' ? null : model.questions[index];
    return questionForm({
      question: q,
      onCancel: () => { editing = null; draw(); },
      onSave: async (question) => {
        const list = [...model.questions];
        if (q) list[index] = question;
        else list.push(question);
        if (list.length > MAX_QUESTIONS) return `A survey holds up to ${MAX_QUESTIONS} questions.`;
        if (await saveList(list)) {
          editing = null;
          draw();
        }
        return undefined;
      },
    });
  }

  // ----- Add from bank -----

  async function openPicker() {
    editing = null;
    picker = { banks: [], bankId: null, questions: null, ticked: new Set() };
    draw();
    const res = await call('GET', '/api/banks');
    if (!ctx.alive() || !picker) return;
    if (!res.ok) {
      say(problemText(res), 'warning');
      picker = null;
      draw();
      return;
    }
    picker.banks = res.data.banks;
    if (!picker.banks.length) {
      say('There are no question banks yet.');
      picker = null;
      draw();
      return;
    }
    await loadBank(picker.banks[0].id);
  }

  async function loadBank(bankId) {
    const isNewest = begin();
    picker.bankId = bankId;
    picker.questions = null;
    picker.ticked = new Set();
    draw();
    const res = await call('GET', `/api/banks/${bankId}`);
    if (!ctx.alive() || !picker || !isNewest()) return;
    if (res.ok) picker.questions = res.data.bank.questions;
    else say(problemText(res), 'warning');
    draw();
  }

  async function addChecked() {
    const chosen = picker.questions.filter((q) => picker.ticked.has(q.id));
    const list = [...model.questions, ...chosen];
    if (list.length > MAX_QUESTIONS) return say(`A survey holds up to ${MAX_QUESTIONS} questions.`, 'warning');
    const ok = await saveList(list);
    if (ok) picker = null;
    return draw();
  }

  function drawPicker() {
    if (!picker) return fill(pickerBox);
    const bankSelect = h('select', { class: 'field', 'aria-label': 'Bank', onChange: () => loadBank(Number(bankSelect.value)) },
      picker.banks.map((b) => h('option', { value: b.id }, b.name)));
    if (picker.bankId !== null) bankSelect.value = String(picker.bankId);
    let body;
    if (picker.questions === null) body = h('span', { class: 'note' }, 'Loading...');
    else if (!picker.questions.length) body = h('p', { class: 'note' }, 'No questions in this bank.');
    else {
      // A bank question already in the survey (the same text, trimmed, in any case) says so and
      // cannot be ticked: survey questions are copies with no link back to the bank (spec 8.1).
      const inSurvey = new Set(model.questions.map((q) => sameText(q.text)));
      body = h('ul', { class: 'bank-pick' }, picker.questions.map((q) => {
        const there = inSurvey.has(sameText(q.text));
        const noteId = `in-survey-${q.id}`;
        return h('li', { class: 'bank-pick-row' },
          h('label', { class: 'check' },
            h('input', { type: 'checkbox', 'aria-label': `Add: ${q.text}`, checked: !there && picker.ticked.has(q.id), disabled: there,
              'aria-describedby': there ? noteId : undefined, onChange: (event) => {
                if (event.target.checked) picker.ticked.add(q.id);
                else picker.ticked.delete(q.id);
                draw();
              } }),
            questionSummary(q),
            there && h('span', { class: 'note', id: noteId }, 'In survey')));
      }));
    }
    return fill(pickerBox, h('div', { class: 'row-editor' },
      h('div', { class: 'tools' },
        bankSelect,
        btn('Add checked', addChecked, { disabled: !picker.ticked.size }),
        btn('Cancel', () => { picker = null; draw(); })),
      body));
  }

  // ----- the open and closed list: a Display switch on each question -----

  async function setDisplay(q, box) {
    say('');
    const res = await call('PATCH', `/api/surveys/${model.survey.id}/questions/${q.id}`, { display: box.value });
    if (!ctx.alive()) return;
    if (!res.ok) {
      box.value = q.display;
      say(problemText(res), 'warning');
      return;
    }
    q.display = box.value;
    ctx.refreshResults();
  }

  function readOnlyRow(q) {
    const box = h('select', { class: 'field field-narrow', 'aria-label': `Display: ${q.text}`, 'aria-describedby': 'questions-notice', onChange: () => setDisplay(q, box) },
      Object.entries(DISPLAY_LABELS).map(([value, label]) => h('option', { value }, label)));
    box.value = q.display;
    return h('li', { class: 'bank-question' }, questionSummary(q), box);
  }

  function draftRow(q, index) {
    const last = model.questions.length - 1;
    return h('li', { class: 'bank-question' },
      questionSummary(q),
      h('span', { class: 'person-actions' },
        btn('Edit', () => { editing = index; picker = null; draw(); }),
        btn('Up', () => move(index, -1), { 'aria-label': 'Move up', disabled: index === 0 }),
        btn('Down', () => move(index, 1), { 'aria-label': 'Move down', disabled: index === last }),
        btn('Remove', () => removeAt(index))),
      editing === index && h('div', { class: 'row-editor' }, editorFor(index)));
  }

  // ----- drawing -----

  function draw() {
    const draft = isDraft();
    count.textContent = plural(model.questions.length, 'question');
    fill(toolsBox,
      notice,
      draft && btn('Add from bank', openPicker, { 'aria-describedby': 'questions-notice' }),
      draft && btn('Write a question', () => { editing = 'new'; picker = null; draw(); }, { 'aria-describedby': 'questions-notice' }));
    if (!draft) {
      picker = null;
      editing = null;
    }
    drawPicker();
    fill(listBox,
      draft && editing === 'new' && h('div', { class: 'row-editor' }, editorFor('new')),
      model.questions.length
        ? h('ul', { class: 'bank-questions' }, model.questions.map((q, i) => (draft ? draftRow(q, i) : readOnlyRow(q))))
        : h('p', { class: 'note' }, 'No questions yet.'));
  }

  return { el: panel('Questions', { count }, toolsBox, pickerBox, listBox), draw };
}
