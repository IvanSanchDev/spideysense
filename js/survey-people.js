// The survey page's people panels: Audience (spec 6.3: the whole roster with checkboxes while a
// draft; a list, with Add people, once open) and Who has answered (spec 6.4: Answered with the
// time, or Not yet; an anonymous survey shows no time).
import { h, fill, panel, btn, noteBox } from './dom.js';
import { problemText, realAudience, peopleCount, answeredWords, shortDateTime } from './survey-common.js';

export function audiencePanel(ctx) {
  const { model, call } = ctx;
  let ticked = null; // a Set of person ids while a draft
  let sending = null; // the write on its way, if any
  let again = false; // ticks changed since it left

  const count = h('span', { class: 'band-count', 'aria-live': 'polite' });
  const { el: notice, say } = noteBox('audience-notice');
  const toolsBox = h('div', { class: 'tools' });
  const listBox = h('div', {});
  const button = (label, onClick) => btn(label, onClick, { 'aria-describedby': 'audience-notice' });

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
      const ids = model.roster.filter((p) => ticked.has(p.id)).map((p) => p.id);
      const res = await call('PUT', `/api/surveys/${model.survey.id}/audience`, { personIds: ids });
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

  async function addPerson(id) {
    say('');
    const ids = [...model.audience.map((p) => p.id), id];
    const res = await call('PUT', `/api/surveys/${model.survey.id}/audience`, { personIds: ids });
    if (!ctx.alive()) return;
    if (!res.ok) say(problemText(res), 'warning');
    await ctx.reload();
  }

  function drawCount() {
    const n = realAudience(model).length;
    const draft = model.survey.state === 'draft';
    count.textContent = draft && model.roster ? `${n} of ${model.roster.length} people` : peopleCount(n);
  }

  function draw() {
    const s = model.survey;
    const people = realAudience(model);
    if (!model.roster) {
      drawCount();
      fill(toolsBox);
      return fill(listBox, h('p', { class: 'note warning' }, 'Could not load the roster.'));
    }
    if (s.state === 'draft') {
      if (!ticked) ticked = new Set(people.map((p) => p.id));
      drawCount();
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
    drawCount();
    const inside = new Set(people.map((p) => p.id));
    const others = model.roster.filter((p) => !inside.has(p.id));
    const pick = h('select', { class: 'field', 'aria-label': 'Person to add', 'aria-describedby': 'audience-notice' },
      others.map((p) => h('option', { value: p.id }, p.name)));
    fill(toolsBox,
      notice,
      s.state === 'open' && others.length > 0 && [pick, button('Add people', () => addPerson(Number(pick.value)))]);
    return fill(listBox, h('ul', { class: 'audience-list' }, people.map((p) => h('li', {},
      h('span', { class: 'audience-name' }, p.name),
      p.email && [' ', h('span', { class: 'person-email' }, p.email)]))));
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

export function whoPanel(ctx) {
  const { model } = ctx;
  const count = h('span', { class: 'band-count', 'aria-live': 'polite' });
  const listBox = h('div', {});

  function draw() {
    const people = realAudience(model);
    const anonymous = model.survey.anonymous;
    count.textContent = answeredWords(model);
    fill(listBox, people.length
      ? h('ul', { class: 'row-list names' }, people.map((p) => {
        let when;
        if (!p.answered) when = h('span', { class: 'row-date' }, 'Not yet');
        else if (anonymous || !p.answeredAt) when = h('span', { class: 'row-date' }, 'Answered');
        else when = h('time', { class: 'row-date', datetime: p.answeredAt }, `Answered ${shortDateTime(p.answeredAt)}`);
        return h('li', {}, h('span', { class: 'row-text' }, p.name), ' ', when);
      }))
      : h('p', { class: 'note' }, 'Nobody is in the audience.'));
  }

  return { el: panel('Who has answered', { count }, listBox), draw };
}
