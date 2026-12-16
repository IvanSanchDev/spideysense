// The Surveys tab (spec 6.3): New survey (a title and a bank to start from, or Empty), and the
// list newest first with its state, date and "12 of 30 answered". A row opens the survey's page
// (#/admin/survey/<id>); Duplicate and Delete sit on the row. Deleting a survey that has answers
// asks for its title typed. The two panels sit side by side (0.2 spec 8.2, STYLE.md Panels side by
// side): New survey narrow at the left, Surveys wide at the right; on a narrow window the list
// wraps under New survey.
import { h, fill, plural, panel, sideBySide, btn, noteBox } from '../dom.js';
import { request } from '../api.js';
import { confirmAction } from '../confirm.js';
import { TITLE_MAX } from '../limits.js';
import { STATE_WORDS, problemText, shortDate, answeredText } from '../survey-common.js';

export function renderSurveysTab(container) {
  let surveys = null; // null until the first answer
  let banks = [];
  let failed = false;

  const count = h('span', { class: 'band-count', 'aria-live': 'polite' }, 'Loading...');
  const { el: notice, say } = noteBox('surveys-notice');
  const listBox = h('div', {});

  // ----- New survey -----

  const titleBox = h('input', { class: 'field', type: 'text', 'aria-label': 'Survey title', placeholder: 'Survey title', maxlength: TITLE_MAX, autocomplete: 'off', 'aria-describedby': 'surveys-notice' });
  const bankBox = h('select', { class: 'field field-narrow', 'aria-label': 'Start from', 'aria-describedby': 'surveys-notice' });

  function drawBanks() {
    fill(bankBox, banks.map((b) => h('option', { value: b.id }, b.name)), h('option', { value: '' }, 'Empty'));
    bankBox.value = banks.length ? String(banks[0].id) : '';
  }

  async function create(event) {
    event.preventDefault();
    const title = titleBox.value.trim();
    if (!title) return say('Type a title for the survey.', 'warning');
    say('');
    const bankId = bankBox.value === '' ? null : Number(bankBox.value);
    const res = await request('POST', '/api/surveys', { title, bankId }, { auth: 'admin' });
    if (!res.ok) return say(problemText(res), 'warning');
    location.hash = `#/admin/survey/${res.data.survey.id}`;
    return undefined;
  }

  // ----- the list -----

  async function load() {
    const res = await request('GET', '/api/surveys', undefined, { auth: 'admin' });
    if (!res.ok || !res.data || !Array.isArray(res.data.surveys)) {
      if (!surveys) failed = true;
    } else {
      surveys = res.data.surveys;
      failed = false;
    }
    draw();
  }

  async function duplicate(survey) {
    say('');
    const res = await request('POST', `/api/surveys/${survey.id}/duplicate`, undefined, { auth: 'admin' });
    if (!res.ok) say(problemText(res), 'warning');
    await load();
  }

  async function remove(survey) {
    const answered = survey.answeredCount > 0;
    const yes = await confirmAction({
      title: `Delete "${survey.title}"?`,
      message: answered
        ? `The survey and its ${plural(survey.answeredCount, 'answer')} are deleted for good. Type its title to confirm. This cannot be undone.`
        : 'The survey is deleted. This cannot be undone.',
      confirmLabel: 'Delete',
      typed: answered ? survey.title : undefined,
    });
    if (!yes) return;
    say('');
    const res = await request('DELETE', `/api/surveys/${survey.id}`, answered ? { confirmTitle: survey.title } : undefined, { auth: 'admin' });
    if (!res.ok) say(problemText(res), 'warning');
    await load();
  }

  function rowOf(s) {
    return h('li', { class: 'survey-row' },
      h('a', { class: 'survey-title', href: `#/admin/survey/${s.id}` }, s.title),
      h('span', { class: 'tag' }, STATE_WORDS[s.state] || s.state),
      h('time', { class: 'row-date', datetime: s.created }, shortDate(s.created)),
      h('span', { class: 'survey-answered' }, answeredText(s.answeredCount, s.audienceCount)),
      h('span', { class: 'survey-actions' },
        btn('Duplicate', () => duplicate(s)),
        btn('Delete', () => remove(s))));
  }

  function draw() {
    if (failed) {
      count.textContent = '';
      return fill(listBox, h('span', { class: 'note warning' }, 'Could not load the surveys.'));
    }
    if (!surveys) return fill(listBox, h('span', { class: 'note' }, 'Loading...'));
    count.textContent = plural(surveys.length, 'survey');
    return fill(listBox, surveys.length
      ? h('ul', { class: 'survey-list' }, surveys.map(rowOf))
      : h('p', { class: 'note' }, 'No surveys yet.'));
  }

  const newPanel = panel('New survey', {},
    h('form', { class: 'tools', onSubmit: create }, titleBox, bankBox, notice,
      h('button', { class: 'btn primary', type: 'submit' }, 'Create')));
  const listPanel = panel('Surveys', { count }, listBox);
  fill(container, sideBySide('surveys-row', newPanel, listPanel));
  draw();
  load();
  request('GET', '/api/banks', undefined, { auth: 'admin' }).then((res) => {
    if (res.ok && res.data && Array.isArray(res.data.banks)) {
      banks = res.data.banks;
      drawBanks();
    }
  });
  drawBanks();
}
