// The survey page people open from a link (spec 5.2, 7, 9.1), #/s/<code>. Mostly used on a phone.
// One page, by what the Worker says: a draft (not open yet), an open survey (pick a name, then
// answer), a closed one (the results). It keeps no timers, so the router needs no stop().
import { h, fill, panel, btn, setNote } from '../dom.js';
import { request } from '../api.js';
import { setPersonToken, getAnswerSet, setAnswerSet } from '../store.js';
import { nameKey } from '../limits.js';
import { resultCard } from '../charts.js';
import { answerInput } from '../answer-inputs.js';
import { problemText, linkProblemText, peopleCount, NOT_OPEN_YET } from '../survey-common.js';

const FILTER_FROM = 16; // more names than this get a filter box
const CLOSED_BEFORE_SAVE = 'This survey closed before your answers were saved.';
const ANSWERED_ELSEWHERE = 'You already answered on another device.';
const SIGN_IN_GONE = 'Your sign-in no longer works for this survey. Pick your name again.';
const NOT_OPEN_NOW = 'This survey is not open right now.';

const lead = (title, hint, ...body) => panel(title, { tag: 'h1', hint }, ...body); // the page's first panel holds its one h1
const card = (title, ...body) => panel(title, {}, ...body);

// The anonymous answer set this browser holds for the person (a survey that keeps names has
// none), as the header the Worker reads it from on GET /mine and PUT /answers.
function answerSetHeaders(code, survey, me) {
  const key = survey.anonymous ? getAnswerSet(code, me.id) : null;
  return key ? { 'X-Answer-Set': key } : undefined;
}

const tools = (...children) => h('div', { class: 'tools back-row' }, children);

export function renderSurvey(params) {
  const code = params.code;
  const path = (rest = '') => `/api/s/${code}${rest}`;
  const root = h('div', { class: 'page' });
  const page = (...children) => fill(root, children);
  let loads = 0; // numbers each load, so a slow old answer cannot draw over a newer one
  let flash = ''; // a message the next draw shows (the survey closed before a save)

  const show = (title, ...body) => page(lead(title, '', ...body));
  const failure = (res) => show('Survey', tools(
    h('span', { class: 'note warning' }, linkProblemText(res)),
    res.error !== 'not_found' && btn('Try again', load)));

  async function load() {
    const mine = loads + 1;
    loads = mine;
    show('Survey', h('p', { class: 'note' }, 'Loading...'));
    const res = await request('GET', path(), undefined, { auth: 'person' });
    if (mine !== loads) return undefined;
    if (!res.ok) return failure(res);
    const { survey, me } = res.data;
    if (survey.state === 'draft') return show(survey.title, h('p', {}, NOT_OPEN_YET));
    if (survey.state === 'closed') return showResults(survey, mine);
    if (!me) return showNames(survey, mine);
    const saved = await request('GET', path('/mine'), undefined, { auth: 'person', headers: answerSetHeaders(code, survey, me) });
    if (mine !== loads) return undefined;
    // The remembered sign-in no longer works for this survey: pick a name again (the token is kept).
    if (saved.status === 401 || saved.status === 403) return showNames(survey, mine);
    if (!saved.ok) return failure(saved);
    return showForm(survey, me, saved.data);
  }

  // ----- not signed in: pick a name -----

  async function showNames(survey, mine) {
    const res = await request('GET', path('/names'));
    if (mine !== loads) return undefined;
    if (res.status === 409) return load(); // closed or draft since the first read
    if (!res.ok) return failure(res);
    const people = res.data.people;
    const list = h('div', { class: 'name-list' });
    const notice = h('span', { class: 'note', 'aria-live': 'polite' });
    let busy = false;

    async function pick(person) {
      if (busy) return;
      busy = true;
      setNote(notice, '');
      const picked = await request('POST', path('/pick'), { personId: person.id });
      busy = false;
      if (mine !== loads) return;
      if (picked.ok) {
        setPersonToken(picked.data.token);
        await load();
        return;
      }
      if (picked.error === 'conflict') {
        await load();
        return;
      }
      setNote(notice, problemText(picked), 'warning');
    }

    function drawList(filter) {
      const needle = nameKey(filter);
      const shown = people.filter((p) => nameKey(p.name).includes(needle));
      fill(list, shown.length
        ? shown.map((p) => h('button', { class: 'btn name-pick', type: 'button', onClick: () => pick(p) }, p.name))
        : h('p', { class: 'note' }, 'No name matches.'));
    }

    drawList('');
    return page(lead(survey.title, 'Pick your name',
      survey.intro && h('p', {}, survey.intro),
      people.length >= FILTER_FROM && h('div', { class: 'tools' },
        h('input', { class: 'field', type: 'text', 'aria-label': 'Find your name', placeholder: 'Find your name', onInput: (e) => drawList(e.target.value) }),
        notice),
      people.length < FILTER_FROM && h('div', { class: 'tools back-row' }, notice),
      list));
  }

  // ----- signed in: the form -----

  function showForm(survey, me, saved) {
    const head = lead(survey.title, survey.anonymous ? 'Anonymous' : 'Open',
      survey.intro && h('p', {}, survey.intro),
      tools(
        h('span', { class: 'answering' }, `Answering as ${me.name}`),
        btn('Not you?', notYou),
        survey.anonymous && h('span', { class: 'note' }, 'Anonymous: admins see that you answered, not what you said.')));
    if (saved.answeredElsewhere) return page(head, card('Already answered', h('p', {}, ANSWERED_ELSEWHERE)));

    const questions = survey.questions;
    const values = new Map(questions.map((q) => [q.id, saved.answers && saved.answers[q.id] !== undefined ? saved.answers[q.id] : null]));
    const blankNote = h('span', { class: 'note', id: 'blank-note', 'aria-live': 'polite' });
    const status = h('span', { class: 'note', id: 'save-status', 'aria-live': 'polite' });
    const saveButton = h('button', { class: 'btn primary', type: 'button', 'aria-describedby': 'blank-note save-status', onClick: save }, 'Save answers');
    const say = (message, kind) => setNote(status, message, kind);
    const countBlank = () => {
      const blank = [...values.values()].filter((v) => v === null).length;
      blankNote.textContent = blank ? `${blank} left blank` : 'All answered';
    };
    countBlank();

    async function save() {
      saveButton.disabled = true;
      say('Saving...');
      const answers = {};
      for (const q of questions) answers[q.id] = values.get(q.id);
      const res = await request('PUT', path('/answers'), { answers }, { auth: 'person', headers: answerSetHeaders(code, survey, me) });
      saveButton.disabled = false;
      if (res.ok) {
        if (res.data && res.data.answerSet) setAnswerSet(code, me.id, res.data.answerSet);
        say(`Thanks, ${me.name}. You can change your answers until the survey closes.`, 'info');
        return;
      }
      const reason = res.data && res.data.reason;
      if (res.error === 'conflict' && reason === 'closed') {
        flash = CLOSED_BEFORE_SAVE;
        await load();
        return;
      }
      if (res.error === 'conflict' && reason === 'answered_elsewhere') {
        page(head, card('Already answered', h('p', {}, ANSWERED_ELSEWHERE)));
        return;
      }
      // Refused for this person or this moment: say why beside Save and keep what was typed, so a
      // fresh pick or a reopened survey does not cost the answers.
      if (res.error === 'unauthorized' || res.error === 'forbidden') {
        say(SIGN_IN_GONE, 'warning');
        return;
      }
      if (res.error === 'conflict' && reason === 'not_open') {
        say(NOT_OPEN_NOW, 'warning');
        return;
      }
      say(problemText(res), 'warning');
    }

    const cards = questions.map((q, i) => card(`${i + 1} of ${questions.length}`,
      h('h3', { class: 'question-text' }, q.text),
      answerInput(q, values.get(q.id), (value) => {
        values.set(q.id, value);
        countBlank();
        say('');
      })));
    return page(head, cards, card('Ready to save?',
      h('div', { class: 'tools' }, status, blankNote, saveButton)));
  }

  async function notYou() {
    // Ends this browser's sign-in at the Worker as well; the token goes either way.
    await request('POST', '/api/person/sign-out', undefined, { auth: 'person' });
    setPersonToken(null);
    await load();
  }

  // ----- closed: the results -----

  async function showResults(survey, mine) {
    const res = await request('GET', path('/results'));
    if (mine !== loads) return undefined;
    if (!res.ok) return failure(res);
    const r = res.data;
    const message = flash;
    flash = '';
    const questionsById = new Map(survey.questions.map((q) => [q.id, q]));
    const list = h('div', { class: 'results' }, survey.questions.length
      ? r.tallies.map((tally) => {
        const q = questionsById.get(tally.questionId);
        return q ? resultCard(q, tally, { showAs: r.showAs }) : null;
      })
      : h('p', { class: 'note' }, 'No questions.'));
    return page(lead(survey.title, `${peopleCount(r.answered)} answered`,
      survey.intro && h('p', {}, survey.intro),
      h('div', { class: 'tools' },
        message && h('span', { class: 'note warning', role: 'status' }, message),
        h('a', { class: 'btn primary', href: `#/s/${code}/deck` }, 'Play results')),
      list));
  }

  load();
  return root;
}
