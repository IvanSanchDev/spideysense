// One survey's page in the admin center (spec 6.3, 6.4), #/admin/survey/<id>. This file is the
// page itself: it loads the survey, holds the model the panels share, lays them out (0.2 spec 8.1:
// Settings and Questions side by side, Audience and Invite side by side, Results full width; on a
// narrow window the right one of a pair wraps under the left), draws the Settings panel (Survey
// Name, Survey Intro, Anonymous, Show votes as, Background, Open / Close / Reopen, Present, Play results) and polls
// an open survey every 5 seconds: the small public count first, the audience and the results only
// when the count or the state changed (and every FULL_EVERY ticks, for answers changed in place),
// and nothing while the page is hidden. D1 bills the rows each read scans, so this keeps a tab
// left open for days well inside the free daily reads. The other panels are in js/survey-*.js:
// Questions, Audience (with who has answered), Invite, and Results. The router calls
// stopAdminSurvey() when the page is left.
import { h, fill, panel, sideBySide, btn, noteBox } from '../dom.js';
import { request } from '../api.js';
import { getAdminToken, onAdminChange } from '../store.js';
import { confirmAction } from '../confirm.js';
import { TITLE_MAX, INTRO_MAX } from '../limits.js';
import { STATE_WORDS, problemText, realAudience, peopleCount, answeredWords } from '../survey-common.js';
import { questionsPanel } from '../survey-questions.js';
import { audiencePanel } from '../survey-people.js';
import { invitePanel } from '../survey-invite.js';
import { resultsPanel } from '../survey-results.js';
import { backgroundRow } from '../survey-background.js';
import { viewSlot, latest } from '../view-session.js';

const POLL_MS = 5000;
const FULL_EVERY = 12; // with 5 s ticks, a full read at least once a minute
const SMALL_AUDIENCE = 5; // under this many people, an anonymous survey is easy to see through

const slot = viewSlot(); // the page that shows: its poll, the hidden-page pause, its cleanups (view-session.js)

// Called by the router when the page is left.
export function stopAdminSurvey() {
  slot.stop();
}

const STATE_ACTIONS = {
  draft: {
    path: 'open',
    label: 'Open survey',
    title: (s) => `Open "${s.title}"?`,
    message: 'The link starts to work and answers come in. The questions are locked once it is open. You can close it again.',
  },
  open: {
    path: 'close',
    label: 'Close survey',
    title: (s) => `Close "${s.title}"?`,
    message: 'No more answers are taken. The results and the deck open to everyone with the link. You can reopen it.',
  },
  closed: {
    path: 'reopen',
    label: 'Reopen',
    title: (s) => `Reopen "${s.title}"?`,
    message: 'Answers are taken again. The results and the deck go back to admins only until it closes again.',
  },
};

export function renderAdminSurvey(params, { pollMs = POLL_MS } = {}) {
  const session = slot.start();
  const id = params.id;
  const root = h('div', { class: 'page' });
  const model = { survey: null, questions: [], audience: [], roster: null, results: null };
  const begin = latest(); // numbers each read, so a slow old answer cannot draw over a newer one
  let parts = null; // the panels, built once the survey is first read
  let rows = null; // the two rows of panels side by side, built with them

  const heading = h('h1', { class: 'visually-hidden' }, 'Survey');
  const back = h('a', { class: 'btn', href: '#/admin' }, 'Back to surveys');
  const show = (...children) => fill(root, heading, h('div', { class: 'tools back-row' }, back), children);

  const call = (method, path, body) => request(method, path, body, { auth: 'admin' });
  const signInNote = () => show(panel('Survey', { hint: 'Not signed in' },
    h('p', { class: 'note' }, 'Your sign-in ended. ', h('a', { href: '#/admin' }, 'Sign in on the Admin page'), ' and open the survey again.')));

  // ----- the shared context the panels use -----

  const ctx = {
    model,
    call,
    alive: () => session.alive,
    reload: () => load(),
    changed: () => { if (parts) parts.settings.draw(); },
    refreshResults: async () => {
      if (model.survey.state === 'draft') return ctx.changed();
      const res = await call('GET', `/api/surveys/${id}/results`);
      if (!session.alive) return undefined;
      if (res.ok) model.results = res.data;
      if (parts) {
        parts.results.draw();
        parts.audience.draw();
        parts.settings.draw();
      }
      return undefined;
    },
  };

  // ----- loading -----

  // Reads the whole survey and draws the page. Answers true when the survey is drawn (false when
  // the read failed, or a newer read took over), so a panel knows whether the survey is still there.
  async function load() {
    const isNewest = begin();
    const [one, people] = await Promise.all([call('GET', `/api/surveys/${id}`), model.roster ? null : call('GET', '/api/people')]);
    if (!session.alive || !isNewest()) return false;
    if (!one.ok) {
      if (!getAdminToken()) signInNote();
      else {
        show(panel('Survey', {}, h('div', { class: 'tools' },
          h('span', { class: 'note warning' }, problemText(one)),
          btn('Try again', load))));
      }
      return false;
    }
    model.survey = one.data.survey;
    model.questions = one.data.questions;
    model.audience = one.data.audience;
    if (people && people.ok) model.roster = people.data.people;
    model.results = null;
    if (model.survey.state !== 'draft') {
      const results = await call('GET', `/api/surveys/${id}/results`);
      if (!session.alive || !isNewest()) return false;
      if (results.ok) model.results = results.data;
    }
    draw();
    return true;
  }

  function draw() {
    if (!parts) {
      parts = {
        settings: settingsPanel(ctx),
        questions: questionsPanel(ctx),
        audience: audiencePanel(ctx),
        invite: invitePanel(ctx),
        results: resultsPanel(ctx),
      };
      rows = [
        sideBySide('settings-row', parts.settings.el, parts.questions.el),
        sideBySide('people-row', parts.audience.el, parts.invite.el),
      ];
    }
    const started = model.survey.state !== 'draft';
    for (const part of Object.values(parts)) part.draw();
    show(rows, started && parts.results.el);
    startPoll();
  }

  // ----- the poll: an open survey asks again every pollMs; the typed boxes are never redrawn -----
  // The session runs the ticks: none while the page is hidden or the last one is still on its
  // way, and one at once when the page shows again.

  let sinceFull = 0; // ticks since the last full read
  const signature = (x) => JSON.stringify(x);

  // Nothing new when the count and the state are what the page already shows.
  const sameCount = (c) => Boolean(model.results) && c.state === model.survey.state
    && c.answered === model.results.answered && c.audienceCount === model.results.audienceCount;

  async function tick() {
    const isNewest = begin.current();
    sinceFull += 1;
    const counted = await request('GET', `/api/s/${model.survey.code}/count`);
    if (!session.alive || !isNewest()) return;
    if (counted.ok && sameCount(counted.data) && sinceFull < FULL_EVERY) return;
    sinceFull = 0;
    // The audience and the state only (the questions and settings do not change while open);
    // load() reads the whole survey.
    const [people, results] = await Promise.all([call('GET', `/api/surveys/${id}/audience`), call('GET', `/api/surveys/${id}/results`)]);
    if (!session.alive || !isNewest() || !people.ok) return;
    if (people.data.state !== model.survey.state) {
      load();
      return;
    }
    const newAudience = signature(people.data.audience) !== signature(model.audience);
    const newResults = results.ok && signature(results.data) !== signature(model.results);
    if (newAudience) model.audience = people.data.audience;
    if (newResults) model.results = results.data;
    if (!newAudience && !newResults) return;
    // Each panel at most once: Audience and Settings show both (the list, the counts).
    parts.audience.draw();
    if (newAudience) parts.invite.draw();
    if (newResults) parts.results.draw();
    parts.settings.draw();
  }

  function startPoll() {
    session.stopTimer();
    sinceFull = 0;
    if (pollMs && model.survey.state === 'open') session.every(pollMs, tick);
  }

  session.onStop(onAdminChange((token) => {
    if (session.alive && !token) {
      session.stopTimer();
      signInNote();
    }
  }));

  // ----- start -----

  if (!getAdminToken()) {
    signInNote();
    return root;
  }
  show(panel('Survey', { hint: 'Loading...' }));
  load();
  return root;
}

// ----- the Settings panel -----

function settingsPanel(ctx) {
  const { model, call } = ctx;
  const survey = () => model.survey;
  const count = h('span', { class: 'band-count', 'aria-live': 'polite' });
  const { el: notice, say } = noteBox('settings-notice'); // the controls column's
  // The Survey Name and Survey Intro boxes each have their own note, in the box's row after it.
  const { el: titleNotice, say: sayTitle } = noteBox('survey-name-notice');
  const { el: introNotice, say: sayIntro } = noteBox('survey-intro-notice');
  const sayFor = (field) => ({ title: sayTitle, intro: sayIntro }[field] || say);
  const { el: backgroundNotice, say: sayBackground } = noteBox('background-notice');

  // Sends one field; on success the page's survey takes the new value. Answers the result.
  async function send(field, value) {
    const res = await call('PATCH', `/api/surveys/${survey().id}`, { [field]: value });
    if (res.ok && ctx.alive()) survey()[field] = value;
    return res;
  }

  // A box that saves its own field when it changes; a refusal puts the old value back and says
  // why in that box's note.
  async function save(field, value, box, restore) {
    const sayHere = sayFor(field);
    sayHere('');
    const res = await send(field, value);
    if (!ctx.alive()) return;
    if (!res.ok) {
      box[restore] = field === 'anonymous' ? survey().anonymous : String(survey()[field] === undefined ? '' : survey()[field]);
      sayHere(problemText(res), 'warning');
      if (res.error === 'conflict') ctx.reload();
      return;
    }
    if (field === 'showAs') ctx.refreshResults();
    else draw();
  }

  const title = h('input', { class: 'field', type: 'text', id: 'survey-name', maxlength: TITLE_MAX, autocomplete: 'off', 'aria-describedby': 'survey-name-notice',
    value: survey().title, onChange: () => {
      const value = title.value.trim();
      if (!value) {
        title.value = survey().title;
        sayTitle('Type a title for the survey.', 'warning');
        return;
      }
      save('title', value, title, 'value');
    } });
  const intro = h('input', { class: 'field', type: 'text', id: 'survey-intro', placeholder: 'Optional', maxlength: INTRO_MAX, autocomplete: 'off', 'aria-describedby': 'survey-intro-notice',
    value: survey().intro || '', onChange: () => save('intro', intro.value.trim(), intro, 'value') });
  const showAs = h('select', { class: 'field field-narrow', 'aria-label': 'Show votes as', onChange: () => save('showAs', showAs.value, showAs, 'value') },
    h('option', { value: 'pct' }, '%'), h('option', { value: 'count' }, '#'));
  showAs.value = survey().showAs;
  const anonymous = h('input', { type: 'checkbox', 'aria-label': 'Anonymous', 'aria-describedby': 'anonymous-note',
    checked: survey().anonymous, onChange: () => save('anonymous', anonymous.checked, anonymous, 'checked') });
  const anonymousNote = h('span', { class: 'note caution', id: 'anonymous-note' });
  const actions = h('div', { class: 'tools' });

  async function changeState() {
    const action = STATE_ACTIONS[survey().state];
    const yes = await confirmAction({ title: action.title(survey()), message: action.message, confirmLabel: action.label });
    if (!yes) return;
    say('');
    const res = await call('POST', `/api/surveys/${survey().id}/${action.path}`);
    if (!ctx.alive()) return;
    if (!res.ok) say(problemText(res), 'warning');
    await ctx.reload();
  }

  function draw() {
    const s = survey();
    const people = realAudience(model);
    count.textContent = `${STATE_WORDS[s.state]}, ${s.state === 'draft' ? peopleCount(people.length) : answeredWords(model)}`;
    anonymous.disabled = s.state !== 'draft';
    anonymousNote.textContent = people.length < SMALL_AUDIENCE ? 'With so few people, answers may be easy to guess.' : '';
    const action = STATE_ACTIONS[s.state];
    const empty = s.state === 'draft' && (!model.questions.length || !people.length);
    fill(actions,
      empty && h('span', { class: 'note', id: 'state-note' }, 'Add a question and a person to open it.'),
      h('a', { class: 'btn', href: `#/s/${s.code}/present`, target: '_blank', rel: 'noopener' }, 'Present'),
      // A preview of the deck before closing (spec 9.2): the deck sends this browser's admin token.
      // In this tab, so the deck's Exit comes back to this page.
      s.state !== 'draft' && h('a', { class: 'btn', href: `#/s/${s.code}/deck` }, 'Play results'),
      h('button', { class: 'btn primary', type: 'button', disabled: empty, 'aria-describedby': empty ? 'state-note' : undefined, onClick: changeState }, action.label));
  }

  // Two columns (STYLE.md, Labeled boxes): the boxes with their labels at the left, kept narrow,
  // and beside them the short settings and the state buttons, which wrap under them when narrow.
  // Each box's note follows it in its row: beside it when the row has room, else just under it.
  const labeled = (words, box, note) => h('div', { class: 'labeled' }, h('label', { class: 'field-label', for: box.id }, words), box, note);
  const sides = h('div', { class: 'settings-sides' },
    h('div', { class: 'settings-texts' },
      labeled('Survey Name:', title, titleNotice),
      labeled('Survey Intro:', intro, introNotice)),
    h('div', { class: 'settings-controls' },
      h('div', { class: 'tools' },
        h('label', { class: 'check' }, anonymous, ' Anonymous'),
        anonymousNote,
        h('label', { class: 'check' }, 'Show votes as', showAs),
        notice),
      actions));
  const el = panel('Settings', { count }, sides);
  // The Background row (survey-background.js) runs under both columns, the panel's full width, and
  // holds its own note. It is added once the panel exists, since a paste anywhere in the panel
  // goes to its picker.
  const background = backgroundRow({
    survey,
    save: async (field, value) => {
      const res = await send(field, value);
      if (!res.ok && res.error === 'conflict' && ctx.alive()) ctx.reload();
      return res;
    },
    say: sayBackground,
    note: backgroundNotice,
    scope: el,
  });
  sides.parentNode.append(background.el);
  return {
    el,
    draw: () => {
      draw();
      background.draw();
    },
  };
}
