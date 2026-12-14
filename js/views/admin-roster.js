// The Roster tab (spec 6.1): the people the admins keep. One panel: the Add row, a Bulk add box
// (Check shows what a paste would do, then Add), and the list with each person's buttons.
// Every change goes to the Worker and the list is read again after it, so it always shows what
// the roster really holds. The Worker's Owner rules decide what is allowed; the buttons it would
// refuse are simply not drawn.
import { h, fill, plural, panel, btn, setNote } from '../dom.js';
import { request } from '../api.js';
import { confirmAction } from '../confirm.js';
import { showCode } from '../code-dialog.js';
import { MAX_PEOPLE, NAME_MAX, EMAIL_MAX } from '../limits.js';
import { problemText as sharedProblemText, peopleCount } from '../survey-common.js';

// Why a bulk line was refused, in plain words.
const REFUSED = {
  duplicate: 'already on the roster',
  duplicate_in_paste: 'listed twice in this paste',
  invalid_name: 'name missing or too long',
  invalid_email: 'email does not look right',
  full: `the roster is full (${MAX_PEOPLE} people)`,
};

// The Roster's own words for a refused call (survey-common's problemText does the rest).
const WORDS = {
  forbidden: 'Only the Owner can do that.',
  not_found: 'That person is no longer on the roster.',
  too_large: 'That paste is too large.',
  fields: { email: 'The email does not look right.' },
  invalid: 'The name is missing or too long.',
  reasons: {
    duplicate: 'That name is already on the roster.',
    full: `The roster is full (${MAX_PEOPLE} people).`,
    is_admin: 'Remove their admin rights first.',
    last_admin: 'At least one admin must stay.',
    not_admin: 'Only admins have a PIN.',
  },
};
const problemText = (res) => sharedProblemText(res, WORDS);

const countText = (people) => `${peopleCount(people.length)}, ${plural(people.filter((p) => p.isAdmin).length, 'admin')}`;

export function renderRosterTab(container, { me } = {}) {
  const viewerIsOwner = !!(me && me.isOwner);
  let people = null; // null until the first answer
  let failed = false;
  let editing = null; // { id, field: 'name' | 'email' }
  let editNote = '';
  let plan = null; // the last Check: { add, refused }
  let planText = '';

  const count = h('span', { class: 'band-count', 'aria-live': 'polite' }, 'Loading...');
  const listBox = h('div', {});
  const notice = h('span', { class: 'note', id: 'roster-notice', 'aria-live': 'polite' });
  const bulkNote = h('span', { class: 'note', id: 'bulk-note', 'aria-live': 'polite' });
  const bulkResult = h('div', {});

  const problem = (res) => setNote(notice, problemText(res), 'warning');

  async function load() {
    const res = await request('GET', '/api/people', undefined, { auth: 'admin' });
    if (res.ok && res.data && Array.isArray(res.data.people)) {
      people = res.data.people;
      failed = false;
    } else if (!people) {
      failed = true;
    }
    draw();
  }

  // ----- the Add row -----

  const nameBox = h('input', { class: 'field', type: 'text', 'aria-label': 'Name', placeholder: 'Name', maxlength: NAME_MAX, autocomplete: 'off', 'aria-describedby': 'roster-notice' });
  const emailBox = h('input', { class: 'field', type: 'text', inputmode: 'email', 'aria-label': 'Email', placeholder: 'Email (optional)', maxlength: EMAIL_MAX, autocomplete: 'off' });
  const addButton = h('button', { class: 'btn primary', type: 'submit' }, 'Add');
  const addForm = h('form', { class: 'tools', onSubmit: async (event) => {
    event.preventDefault();
    setNote(notice, '');
    addButton.disabled = true;
    const res = await request('POST', '/api/people', { name: nameBox.value, email: emailBox.value }, { auth: 'admin' });
    addButton.disabled = false;
    if (!res.ok) return problem(res);
    setNote(notice, `Added ${res.data.person.name}.`);
    nameBox.value = '';
    emailBox.value = '';
    return load();
  } }, nameBox, emailBox, notice, addButton);

  // ----- Bulk add -----

  const area = h('textarea', { class: 'field area', rows: 6, 'aria-label': 'Paste people', 'aria-describedby': 'bulk-note', onInput: () => {
    if (plan && area.value !== planText) {
      plan = null;
      drawBulk();
    }
  } });
  const checkButton = h('button', { class: 'btn', type: 'button', onClick: async () => {
    setNote(bulkNote, '');
    if (!area.value.trim()) return setNote(bulkNote, 'Paste some names first.');
    const asked = area.value;
    checkButton.disabled = true;
    const res = await request('POST', '/api/people/bulk', { text: asked, dryRun: true }, { auth: 'admin' });
    checkButton.disabled = false;
    if (!res.ok) return setNote(bulkNote, problemText(res), 'warning');
    plan = res.data;
    planText = asked;
    return drawBulk();
  } }, 'Check');
  const bulkTools = h('div', { class: 'tools' });

  async function addPlanned() {
    setNote(bulkNote, '');
    const res = await request('POST', '/api/people/bulk', { text: planText, dryRun: false }, { auth: 'admin' });
    if (!res.ok) return setNote(bulkNote, problemText(res), 'warning');
    setNote(notice, `Added ${peopleCount(res.data.add.length)}.`);
    area.value = '';
    plan = null;
    drawBulk();
    return load();
  }

  function drawBulk() {
    fill(bulkTools,
      bulkNote,
      checkButton,
      plan && plan.add.length > 0 && btn(`Add ${plan.add.length}`, addPlanned));
    fill(bulkResult, plan && [
      h('p', {}, plan.refused.length ? `Will add ${plan.add.length}. Refused ${plan.refused.length}:` : `Will add ${plan.add.length}.`),
      plan.refused.length > 0 && h('ul', { class: 'refused' },
        plan.refused.map((r) => h('li', {}, `${r.line}: ${REFUSED[r.reason] || r.reason}`))),
    ]);
  }

  const bulk = h('details', { class: 'bulk' },
    h('summary', {}, 'Bulk add'),
    h('div', { class: 'bulk-body' },
      area,
      bulkTools,
      bulkResult));

  // ----- the list -----

  async function toggleAdmin(person) {
    setNote(notice, '');
    const res = await request('POST', `/api/people/${person.id}/admin`, { isAdmin: !person.isAdmin }, { auth: 'admin' });
    if (!res.ok) {
      problem(res);
      if (res.error === 'not_found') await load();
      return;
    }
    await load();
    if (res.data.setupCode) await showSetupCode(person, res.data.setupCode);
  }

  async function resetPin(person) {
    const yes = await confirmAction({
      title: `Reset PIN for "${person.name}"?`,
      message: 'They cannot sign in until they use the new setup code. This cannot be undone.',
      confirmLabel: 'Reset PIN',
    });
    if (!yes) return undefined;
    setNote(notice, '');
    const res = await request('POST', `/api/people/${person.id}/reset-pin`, undefined, { auth: 'admin' });
    if (!res.ok) return problem(res);
    return showSetupCode(person, res.data.setupCode);
  }

  const showSetupCode = (person, code) => showCode({
    title: `Setup code for "${person.name}"`,
    message: `Give this code to ${person.name}. It works once, for 7 days.`,
    code,
  });

  async function removePerson(person) {
    const yes = await confirmAction({
      title: `Remove "${person.name}"?`,
      message: 'Their answers stay counted. This cannot be undone.',
      confirmLabel: 'Remove',
    });
    if (!yes) return;
    setNote(notice, '');
    const res = await request('DELETE', `/api/people/${person.id}`, undefined, { auth: 'admin' });
    if (!res.ok) problem(res);
    await load();
  }

  function startEdit(person, field) {
    editing = { id: person.id, field };
    editNote = '';
    draw();
    const box = container.querySelector(field === 'name' ? '[aria-label="New name"]' : '[aria-label="New email"]');
    if (box) box.focus();
  }

  function editForm(person) {
    const isName = editing.field === 'name';
    const box = h('input', {
      class: 'field', type: 'text', value: isName ? person.name : person.email || '', autocomplete: 'off',
      'aria-label': isName ? 'New name' : 'New email', maxlength: isName ? NAME_MAX : EMAIL_MAX, 'aria-describedby': 'edit-note',
    });
    const note = h('span', { class: editNote ? 'note warning' : 'note', id: 'edit-note', 'aria-live': 'polite' }, editNote);
    return h('form', { class: 'tools person-edit', onSubmit: async (event) => {
      event.preventDefault();
      const res = await request('PATCH', `/api/people/${person.id}`, { [editing.field]: box.value }, { auth: 'admin' });
      if (!res.ok) {
        editNote = problemText(res);
        setNote(note, editNote, 'warning');
        return;
      }
      editing = null;
      await load();
    } },
    box, note,
    h('button', { class: 'btn', type: 'submit' }, 'Save'),
    btn('Cancel', () => { editing = null; draw(); }));
  }

  function rowOf(person) {
    // The Owner's name and admin rights are the Owner's to change; no one else may rename them,
    // demote them, reset their PIN (the Worker refuses these, so the buttons are not drawn).
    const mayChange = !person.isOwner || viewerIsOwner;
    return h('li', { class: 'person' },
      h('span', { class: 'person-name' }, person.name),
      h('span', { class: 'person-email' }, person.email || ''),
      h('span', { class: 'person-tags' },
        person.isAdmin && h('span', { class: 'tag' }, 'Admin'),
        person.isOwner && h('span', { class: 'tag' }, 'Owner')),
      h('span', { class: 'person-actions' },
        mayChange && btn('Rename', () => startEdit(person, 'name')),
        btn('Email', () => startEdit(person, 'email')),
        !person.isOwner && btn(person.isAdmin ? 'Remove admin' : 'Make admin', () => toggleAdmin(person)),
        person.isAdmin && mayChange && btn('Reset PIN', () => resetPin(person)),
        !person.isAdmin && btn('Remove', () => removePerson(person))),
      editing && editing.id === person.id && editForm(person));
  }

  function draw() {
    if (people === null) {
      count.textContent = failed ? '' : 'Loading...';
      fill(listBox, failed
        ? h('span', { class: 'note warning' }, 'Could not load the roster.')
        : h('span', { class: 'note' }, 'Loading...'));
      return;
    }
    count.textContent = countText(people);
    fill(listBox, people.length
      ? h('ul', { class: 'people' }, people.map(rowOf))
      : h('p', { class: 'note' }, 'No one on the roster yet.'));
  }

  fill(container, panel('Roster', { count }, addForm, bulk, listBox));
  drawBulk();
  draw();
  load();
}
