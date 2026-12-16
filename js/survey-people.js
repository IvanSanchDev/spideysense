// The survey page's Audience panel (0.2 spec 8.1: the old Audience and Who has answered panels in
// one). While a draft: the whole roster with checkboxes, Select all and Select none; the band counts
// the ticked people. Once open or closed: the audience as a list, each row the name, then Answered
// (with the time on a named survey) or Not yet; the band counts who answered. While open, Add people
// sits at the top, a Not yet row has Remove and an Answered row of a named survey Clear answers.
// Closed shows no controls.
import { h, fill, panel, btn, noteBox } from './dom.js';
import { confirmAction } from './confirm.js';
import { problemText, realAudience, peopleCount, answeredWords, shortDateTime } from './survey-common.js';

export function audiencePanel(ctx) {
  const { model, call } = ctx;
  let ticked = null; // a Set of person ids while a draft
  let sending = null; // the write on its way, if any
  let again = false; // ticks changed since it left

  // The open list's controls, kept across redraws: a poll redraws the panel every few seconds and
  // must not take the admin's choice or the keyboard away (final review I1).
  let pick = null; // the "Person to add" box
  let addButton = null;
  let toolsKey = null; // what the open tools box shows; a redraw that changes nothing there leaves it alone
  let rowControls = new Map(); // 'remove:<id>' or 'clear:<id>' -> that row's button

  const count = h('span', { class: 'band-count', 'aria-live': 'polite' });
  const { el: notice, say } = noteBox('audience-notice');
  const toolsBox = h('div', { class: 'tools' });
  const listBox = h('div', {});
  const button = (label, onClick, extra = {}) => btn(label, onClick, { 'aria-describedby': 'audience-notice', ...extra });
  const putAudience = (ids) => call('PUT', `/api/surveys/${model.survey.id}/audience`, { personIds: ids });

  // ----- a draft: the roster with checkboxes -----

  // The ticked people as the model's audience (a draft has no answers yet).
  function applyTicks() {
    model.audience = model.roster.filter((p) => ticked.has(p.id)).map((p) => ({ id: p.id, name: p.name, email: p.email, answered: false, answeredAt: null }));
    ctx.changed();
  }

  // The ticked set goes in one write at a time. Ticks made while one is on its way wait for it,
  // then go together in one more write that carries the latest set.
  async function sendLoop() {
    do {
      again = false;
      const res = await putAudience(model.roster.filter((p) => ticked.has(p.id)).map((p) => p.id));
      if (!ctx.alive()) return;
      if (res.ok) say('');
      else {
        say(problemText(res), 'warning');
        ctx.reload();
      }
    } while (again && ticked);
  }

  function send() {
    if (sending) {
      again = true;
      return sending;
    }
    sending = sendLoop().finally(() => { sending = null; });
    return sending;
  }

  function setAll(on) {
    ticked = new Set(on ? model.roster.map((p) => p.id) : []);
    applyTicks();
    draw();
    return send();
  }

  function toggle(person, on) {
    if (on) ticked.add(person.id);
    else ticked.delete(person.id);
    applyTicks();
    drawCount();
    return send();
  }

  // ----- open: Add people, Remove and Clear answers; each ends by reading the survey again -----

  // A write, then the page reads the Worker again; a refusal says why in the panel's note.
  // `gone` (optional) is what a not_found refusal says, once the read shows the survey is still
  // there; when the survey itself is gone, the page's reload says so instead.
  async function change(write, gone) {
    say('');
    const res = await write();
    if (!ctx.alive()) return;
    const missing = gone && res.error === 'not_found';
    if (!res.ok && !missing) say(problemText(res), 'warning');
    const shown = await ctx.reload();
    if (missing && shown && ctx.alive()) say(gone, 'info');
  }

  // Every id in the audience is sent (the demo people and removed people included), so the
  // Worker keeps them as they are.
  const addPerson = (id) => change(() => putAudience([...model.audience.map((p) => p.id), id]));

  async function removePerson(person) {
    const yes = await confirmAction({
      title: `Take ${person.name} out of this survey's audience?`,
      message: 'They can no longer answer it. Add people puts them back.',
      confirmLabel: 'Remove',
    });
    if (!yes) return;
    await change(() => putAudience(model.audience.filter((p) => p.id !== person.id).map((p) => p.id)));
  }

  // A person removed from the roster cannot answer again (the Worker takes answers only from
  // current roster people), so their confirm makes no such promise.
  async function clearAnswers(person) {
    const yes = await confirmAction({
      title: `Clear the answers ${person.name} saved?`,
      message: person.removed
        ? 'Their answers are deleted. This cannot be undone.'
        : 'Their answers are deleted and they can answer again on any browser. This cannot be undone.',
      confirmLabel: 'Clear answers',
    });
    if (!yes) return;
    await change(() => call('DELETE', `/api/surveys/${model.survey.id}/responses/${person.id}`), 'Those answers are already gone.');
  }

  // ----- drawing -----

  function drawCount() {
    const draft = model.survey.state === 'draft';
    count.textContent = draft ? peopleCount(realAudience(model).length) : answeredWords(model);
  }

  const keep = (key, control) => {
    rowControls.set(key, control);
    return control;
  };

  // The key of the open list's control that has the keyboard ('pick', 'add' or a row's), or null.
  function focusedKey() {
    const active = document.activeElement;
    if (!active) return null;
    if (active === pick) return 'pick';
    if (active === addButton) return 'add';
    for (const [key, control] of rowControls) if (control === active) return key;
    return null;
  }

  // One row of the open or closed list: the name, Answered or Not yet, then the row's control.
  function row(p, open) {
    let when;
    let control = null;
    if (!p.answered) {
      when = h('span', { class: 'row-date' }, 'Not yet');
      if (open) control = keep(`remove:${p.id}`, button('Remove', () => removePerson(p), { 'aria-label': `Remove ${p.name}` }));
    } else if (model.survey.anonymous) {
      when = h('span', { class: 'row-date' }, 'Answered');
    } else {
      when = p.answeredAt
        ? h('time', { class: 'row-date', datetime: p.answeredAt }, `Answered ${shortDateTime(p.answeredAt)}`)
        : h('span', { class: 'row-date' }, 'Answered');
      if (open) control = keep(`clear:${p.id}`, button('Clear answers', () => clearAnswers(p), { 'aria-label': `Clear answers: ${p.name}` }));
    }
    return h('li', {}, h('span', { class: 'row-text' }, p.name), ' ', when, control && h('span', { class: 'row-actions' }, control));
  }

  function draw() {
    const s = model.survey;
    const people = realAudience(model);
    drawCount();
    if (s.state === 'draft') {
      if (!model.roster) {
        fill(toolsBox);
        return fill(listBox, h('p', { class: 'note warning' }, 'Could not load the roster.'));
      }
      if (!ticked) ticked = new Set(people.map((p) => p.id));
      toolsKey = null;
      fill(toolsBox, notice, button('Select all', () => setAll(true)), button('Select none', () => setAll(false)));
      return fill(listBox, model.roster.length
        ? h('ul', { class: 'audience-list' }, model.roster.map((p) => h('li', {},
          h('label', { class: 'check' },
            h('input', { type: 'checkbox', 'aria-label': p.name, checked: ticked.has(p.id), onChange: (event) => toggle(p, event.target.checked) }),
            h('span', { class: 'audience-name' }, p.name),
            p.email && h('span', { class: 'person-email' }, p.email)))))
        : h('p', { class: 'note' }, 'The roster is empty. Add people in the Roster tab.'));
    }
    ticked = null;
    const open = s.state === 'open';
    const inside = new Set(people.map((p) => p.id));
    const others = open && model.roster ? model.roster.filter((p) => !inside.has(p.id)) : [];
    const hadFocus = focusedKey();
    // The tools box is drawn again only when the people to add (or the roster warning) changed, so a
    // poll that only brings answers leaves an open dropdown open; a new box keeps the chosen person
    // while they are still offered.
    const key = JSON.stringify([open, !model.roster, others.map((p) => [p.id, p.name])]);
    if (key !== toolsKey) {
      toolsKey = key;
      const chosen = pick ? pick.value : null;
      pick = h('select', { class: 'field', 'aria-label': 'Person to add', 'aria-describedby': 'audience-notice' },
        others.map((p) => h('option', { value: p.id }, p.name)));
      if (others.some((p) => String(p.id) === chosen)) pick.value = chosen;
      addButton = button('Add people', () => addPerson(Number(pick.value)));
      fill(toolsBox,
        notice,
        open && !model.roster && h('span', { class: 'note warning' }, 'Could not load the roster.'),
        others.length > 0 && [pick, addButton]);
    }
    rowControls = new Map();
    fill(listBox, people.length
      ? h('ul', { class: 'row-list names audience-answers' }, people.map((p) => row(p, open)))
      : h('p', { class: 'note' }, 'Nobody is in the audience.'));
    // The control that had the keyboard gets it back when it is still there (its row may have changed).
    const refocus = hadFocus === 'pick' ? pick : hadFocus === 'add' ? addButton : rowControls.get(hadFocus);
    if (refocus && (toolsBox.contains(refocus) || listBox.contains(refocus)) && document.activeElement !== refocus) refocus.focus();
  }

  const el = panel('Audience', { count }, toolsBox, listBox);
  return {
    el,
    draw() {
      // A reload (after a refusal, or a state change) starts from what the Worker holds.
      ticked = null;
      draw();
    },
  };
}
