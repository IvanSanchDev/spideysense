// The Question banks tab (spec 6.2): a picker for the banks (New bank, Rename, Delete bank,
// Import, Export), then the Add question panel (always showing, so its form is the one that takes
// a picture pasted with nothing focused; Edit on a question loads it there and the band reads
// "Edit question"), then the chosen bank's questions: a search and a row per question (number,
// arrows, drag handle, the question, Default, Edit, Duplicate, a red x). A row can be dragged to a
// new place; the arrows do the same from the keyboard. Every change goes to the Worker and the
// bank is read again after it, so the page shows what the bank really holds.
import { h, fill, plural, panel, btn, setNote, noteBox } from '../dom.js';
import { request } from '../api.js';
import { confirmAction } from '../confirm.js';
import { questionForm, questionSummary, questionPayload } from '../question-editor.js';
import { rowStart, deleteButton, focusArrow } from '../row-controls.js';
import { BANK_NAME_MAX, IMPORT_MAX_IMAGES } from '../limits.js';
import { problemText as sharedProblemText, PICTURE_GONE } from '../survey-common.js';
import { latest } from '../view-session.js';

// The Question banks' own words for a refused call (survey-common's problemText does the rest).
const WORDS = {
  not_found: 'That bank or question is no longer there.',
  fields: {
    name: 'The name is missing or too long.',
    type: 'The question type is not right.',
    text: 'The question text is missing or too long.',
    options: 'The options are not right.',
    maxPicks: 'The "Up to" number is not right.',
    lowLabel: 'The low end label is too long.',
    highLabel: 'The high end label is too long.',
    display: 'The display is not right.',
    imageId: PICTURE_GONE,
    ids: 'The questions changed. Try again.',
  },
  reasons: { last_bank: 'The last bank cannot be deleted.' },
};
const problemText = (res) => sharedProblemText(res, WORDS);

// What an Import refusal says: the Worker's field is named ('images': too many pictures).
function importProblem(res) {
  if (res.error === 'too_large') return 'That file is too large.';
  if (res.error === 'invalid') {
    const field = res.data && res.data.field;
    if (field === 'images') return `That file has more than ${IMPORT_MAX_IMAGES} pictures.`;
    return !field || field === 'spideySenseBank' ? 'That file is not a SpideySense bank.' : `That file has a problem in "${field}".`;
  }
  return problemText(res);
}

// An Import or Export file may carry up to 20 MB of pictures, so those two calls wait longer.
const FILE_TIMEOUT_MS = 120000;
const EXPORT_TOO_LARGE = 'This bank has too many pictures, or pictures too large, to export as one file.';

// A bank name as a file name: what Windows does not allow in one becomes an underscore.
const fileName = (name) => `${name.replace(/[\\/:*?"<>|]/g, '_')}.json`;

export function renderBanksTab(container) {
  let banks = null; // null until the first answer
  let failed = false;
  let bankId = null;
  let bank = null; // { id, name, questions } of the chosen bank
  let search = '';
  let editing = null; // the id of the question loaded in the panel, or null while adding
  let panelDirty = true; // the panel's form is built again when the bank or what it holds changes
  let nameForm = null; // 'new' | 'rename'
  let dragId = null;
  const begin = latest(); // numbers each bank read, so a slow old answer cannot draw over a newer one

  const count = h('span', { class: 'band-count', 'aria-live': 'polite' }, 'Loading...');
  const { el: notice, say } = noteBox('banks-notice');
  const picker = h('select', { class: 'field', 'aria-label': 'Bank', 'aria-describedby': 'banks-notice', onChange: () => {
    bankId = Number(picker.value);
    bank = null;
    editing = null;
    panelDirty = true;
    nameForm = null;
    say('');
    drawAll();
    loadBank();
  } });
  const nameRow = h('div', {});
  const panelTitle = h('h2', { class: 'band-title' }, 'Add question');
  const panelNote = h('span', { class: 'band-count' });
  const panelBody = h('div', { class: 'panel-body' });
  const listBox = h('div', {});

  const problem = (res) => say(problemText(res), 'warning');

  // ----- loading -----

  async function loadBank() {
    const isNewest = begin();
    const res = await request('GET', `/api/banks/${bankId}`, undefined, { auth: 'admin' });
    if (!isNewest()) return;
    if (res.ok && res.data && res.data.bank) bank = res.data.bank;
    else problem(res);
    if (editing !== null && bank && !bank.questions.some((q) => q.id === editing)) {
      editing = null; // the question being edited is gone
      panelDirty = true;
    }
    drawAll();
  }

  // Reads the list of banks, keeps `wanted` chosen when it is still there (else the first), and reads that bank.
  async function loadBanks(wanted = bankId) {
    const res = await request('GET', '/api/banks', undefined, { auth: 'admin' });
    if (!res.ok || !res.data || !Array.isArray(res.data.banks)) {
      if (!banks) failed = true;
      return drawAll();
    }
    banks = res.data.banks;
    failed = false;
    bankId = banks.some((b) => b.id === wanted) ? wanted : (banks[0] ? banks[0].id : null);
    if (bankId === null) {
      bank = null;
      return drawAll();
    }
    drawAll();
    return loadBank();
  }

  // ----- the bank: New bank, Rename, Delete bank -----

  function showNameForm(mode) {
    nameForm = mode;
    say('');
    drawAll();
    const box = container.querySelector('[aria-label="Bank name"]');
    if (box) box.focus();
  }

  function drawNameForm() {
    if (!nameForm) return fill(nameRow);
    const box = h('input', { class: 'field', type: 'text', 'aria-label': 'Bank name', placeholder: 'Bank name', maxlength: BANK_NAME_MAX, autocomplete: 'off', 'aria-describedby': 'bank-name-note',
      value: nameForm === 'rename' && bank ? bank.name : '' });
    const note = h('span', { class: 'note', id: 'bank-name-note', 'aria-live': 'polite' });
    return fill(nameRow, h('form', { class: 'tools', onSubmit: async (event) => {
      event.preventDefault();
      const res = nameForm === 'new'
        ? await request('POST', '/api/banks', { name: box.value }, { auth: 'admin' })
        : await request('PATCH', `/api/banks/${bankId}`, { name: box.value }, { auth: 'admin' });
      if (!res.ok) {
        setNote(note, problemText(res), 'warning');
        return;
      }
      const created = nameForm === 'new';
      nameForm = null;
      await loadBanks(created ? res.data.bank.id : bankId);
    } }, box, note,
    h('button', { class: 'btn primary', type: 'submit' }, 'Save'),
    btn('Cancel', () => { nameForm = null; drawAll(); })));
  }

  async function deleteBank() {
    const yes = await confirmAction({
      title: `Delete "${bank.name}"?`,
      message: `The bank and its ${plural(bank.questions.length, 'question')} are deleted. Surveys already made from it are not changed. This cannot be undone.`,
      confirmLabel: 'Delete',
    });
    if (!yes) return;
    say('');
    const res = await request('DELETE', `/api/banks/${bankId}`, undefined, { auth: 'admin' });
    if (!res.ok) {
      problem(res);
      if (res.error === 'not_found') await loadBanks(null);
      return;
    }
    await loadBanks(null);
  }

  // ----- Import and Export -----

  const fileInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Bank file', onChange: async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    say('');
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      fileInput.value = '';
      return say('That file is not a SpideySense bank.', 'warning');
    }
    fileInput.value = '';
    const res = await request('POST', '/api/banks/import', parsed, { auth: 'admin', timeout: FILE_TIMEOUT_MS });
    if (!res.ok) return say(importProblem(res), 'warning');
    await loadBanks(res.data.bank.id);
    return say(`Imported "${res.data.bank.name}".`);
  } });

  const exportButton = h('button', { class: 'btn', type: 'button', 'aria-describedby': 'banks-notice', onClick: async () => {
    say('');
    exportButton.disabled = true;
    const res = await request('GET', `/api/banks/${bankId}/export`, undefined, { auth: 'admin', timeout: FILE_TIMEOUT_MS });
    exportButton.disabled = false;
    if (res.error === 'too_large') return say(EXPORT_TOO_LARGE, 'warning');
    if (!res.ok) return problem(res);
    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = h('a', { href: url, download: fileName(bank.name) });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    return say(`Exported ${link.getAttribute('download')}.`);
  } }, 'Export');

  // ----- the questions -----

  async function sendOrder(ids) {
    say('');
    const res = await request('PUT', `/api/banks/${bankId}/order`, { ids }, { auth: 'admin' });
    if (!res.ok) problem(res);
    await loadBank();
  }

  // An arrow: once the bank is read again, the keyboard stays on the moved question's arrow.
  async function move(index, by) {
    const ids = bank.questions.map((q) => q.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + by, 0, id);
    await sendOrder(ids);
    if (!bank) return;
    const at = bank.questions.findIndex((q) => q.id === id);
    if (at >= 0) focusArrow(listBox.querySelectorAll('.bank-question').item(at), by < 0 ? 'up' : 'down');
  }

  function drop(target) {
    if (dragId === null || dragId === target.id) return undefined;
    const ids = bank.questions.map((q) => q.id).filter((id) => id !== dragId);
    ids.splice(bank.questions.findIndex((q) => q.id === target.id), 0, dragId);
    dragId = null;
    return sendOrder(ids);
  }

  async function setDefault(q, on) {
    say('');
    const res = await request('PUT', `/api/banks/${bankId}/questions/${q.id}`, { question: questionPayload(q, { isDefault: on }) }, { auth: 'admin' });
    if (!res.ok) problem(res);
    await loadBank();
  }

  async function duplicate(q) {
    say('');
    const res = await request('POST', `/api/banks/${bankId}/questions/${q.id}/duplicate`, undefined, { auth: 'admin' });
    if (!res.ok) problem(res);
    await loadBanks();
  }

  async function deleteQuestion(q) {
    const yes = await confirmAction({
      title: `Delete "${q.text}"?`,
      message: 'The question is deleted from this bank. This cannot be undone.',
      confirmLabel: 'Delete',
    });
    if (!yes) return;
    say('');
    const res = await request('DELETE', `/api/banks/${bankId}/questions/${q.id}`, undefined, { auth: 'admin' });
    if (!res.ok) problem(res);
    await loadBanks();
  }

  // The panel's form: empty to add a question, or holding the question being edited.
  function editorFor(q) {
    return questionForm({
      question: q,
      showDefault: true,
      submitLabel: q ? 'Save question' : 'Add question',
      onCancel: q ? () => { editing = null; panelDirty = true; drawAll(); } : undefined,
      onSave: async (question) => {
        const res = q
          ? await request('PUT', `/api/banks/${bankId}/questions/${q.id}`, { question }, { auth: 'admin' })
          : await request('POST', `/api/banks/${bankId}/questions`, { question }, { auth: 'admin' });
        if (!res.ok) return problemText(res);
        editing = null;
        panelDirty = true;
        await loadBanks();
        return undefined;
      },
    });
  }

  function startEdit(q) {
    editing = q.id;
    panelDirty = true;
    drawAll();
    const box = panelBody.querySelector('[aria-label="Question"]');
    if (box) box.focus();
  }

  function rowOf(q, index, ordering) {
    const last = bank.questions.length - 1;
    return h('li', { class: 'bank-question', draggable: String(ordering),
      onDragstart: (event) => {
        dragId = q.id;
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', String(q.id));
        }
      },
      onDragover: (event) => { if (dragId !== null) event.preventDefault(); },
      onDrop: (event) => { event.preventDefault(); return drop(q); },
      onDragend: () => { dragId = null; } },
    rowStart({
      number: index + 1,
      onUp: () => move(index, -1),
      onDown: () => move(index, 1),
      upDisabled: !ordering || index === 0,
      downDisabled: !ordering || index === last,
    }),
    questionSummary(q),
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', 'aria-label': `Default: ${q.text}`, checked: q.isDefault, onChange: (event) => setDefault(q, event.target.checked) }),
      ' Default'),
    h('span', { class: 'row-actions' },
      btn('Edit', () => startEdit(q)),
      btn('Duplicate', () => duplicate(q))),
    deleteButton('Delete question', () => deleteQuestion(q)));
  }

  const searchBox = h('input', { class: 'field', type: 'text', 'aria-label': 'Search questions', placeholder: 'Search questions', autocomplete: 'off', 'aria-describedby': 'search-note', onInput: () => {
    search = searchBox.value;
    drawList();
  } });
  const searchNote = h('span', { class: 'note', id: 'search-note' });

  function drawList() {
    if (!bank) {
      return fill(listBox, h('span', { class: 'note' }, 'Loading...'));
    }
    const needle = search.trim().toLowerCase();
    const ordering = !needle;
    searchNote.textContent = ordering ? '' : 'Clear the search to reorder.';
    const shown = bank.questions.map((q, i) => ({ q, i })).filter(({ q }) => !needle || q.text.toLowerCase().includes(needle));
    let empty = null;
    if (!bank.questions.length) empty = 'No questions in this bank yet.';
    else if (!shown.length) empty = 'No question matches.';
    return fill(listBox,
      empty ? h('p', { class: 'note' }, empty) : h('ul', { class: 'bank-questions' }, shown.map(({ q, i }) => rowOf(q, i, ordering))));
  }

  // ----- drawing -----

  function drawPicker() {
    fill(picker, (banks || []).map((b) => h('option', { value: b.id }, b.name)));
    if (bankId !== null) picker.value = String(bankId);
  }

  // The Add question panel: built again only when its form must start over (a new bank, an Edit,
  // a save, a Cancel), so a half-typed question survives a list refresh.
  function drawPanel() {
    if (!bank) {
      panelDirty = true;
      panelNote.textContent = '';
      return fill(panelBody, h('span', { class: 'note' }, 'Loading...'));
    }
    panelNote.textContent = bank.name;
    if (!panelDirty) return undefined;
    panelDirty = false;
    const q = editing === null ? null : bank.questions.find((x) => x.id === editing);
    panelTitle.textContent = q ? 'Edit question' : 'Add question';
    return fill(panelBody, editorFor(q || null));
  }

  function drawAll() {
    if (failed) {
      count.textContent = '';
      panelDirty = true;
      fill(panelBody);
      fill(listBox, h('span', { class: 'note warning' }, 'Could not load the question banks.'));
      return;
    }
    count.textContent = bank ? `${bank.name}, ${plural(bank.questions.length, 'question')}` : 'Loading...';
    drawPicker();
    drawNameForm();
    drawPanel();
    drawList();
  }

  fill(container,
    panel('Question banks', { count },
      h('div', { class: 'tools' },
        picker,
        notice,
        btn('New bank', () => showNameForm('new')),
        btn('Rename', () => { if (bank) showNameForm('rename'); }),
        btn('Delete bank', () => { if (bank) deleteBank(); }),
        btn('Import', () => fileInput.click(), { 'aria-describedby': 'banks-notice' }),
        fileInput,
        exportButton),
      nameRow),
    // The Add question panel: its title and body change with what it holds, so it is built here.
    h('section', { class: 'panel' },
      h('div', { class: 'band' }, panelTitle, panelNote),
      panelBody),
    panel('Questions', {},
      h('div', { class: 'tools' },
        searchBox,
        searchNote),
      listBox));
  loadBanks();
}
