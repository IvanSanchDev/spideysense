// The survey page people open from a link (spec 5.2, 7, 9.1), #/s/<code>. Mostly used on a phone.
// One page, by what the Worker says: a draft (not open yet), an open survey (pick a name, then
// answer), a closed one (the results). The survey's background (spec 5.2), when it has one, is the
// page's first child in every state, fixed behind the panels. It keeps no timers, so the router
// needs no stop().
import { h, fill, panel, btn, setNote } from '../dom.js';
import { request, imageUrl } from '../api.js';
import { setPersonToken, ownAnswerSet, setAnswerSet } from '../store.js';
import { nameKey, NAME_FILTER_FROM } from '../limits.js';
import { resultCard } from '../charts.js';
import { answerInput } from '../answer-inputs.js';
import { picture } from '../pictures.js';
import { showImage } from '../image-dialog.js';
import { backdrop } from '../backgrounds.js';
import { problemText, linkProblemText, peopleCount, NOT_OPEN_YET } from '../survey-common.js';
import { latest } from '../view-session.js';

const CLOSED_BEFORE_SAVE = 'This survey closed before your answers were saved.';
const ANSWERED_ELSEWHERE = 'You already answered on another device.';
// The next step, on a survey with names only: an admin can clear a person's answers there, never on
// an anonymous survey, whose answers carry no person.
const ASK_ADMIN = 'Ask an admin to clear your answers if you want to answer again.';
const SIGN_IN_GONE = 'Your sign-in no longer works for this survey. Pick your name again.';
const NOT_OPEN_NOW = 'This survey is not open right now.';
const pickGone = (number) => `Someone you picked in question ${number} can no longer be picked. Pick another name or leave it blank.`;

const lead = (title, hint, ...body) => panel(title, { tag: 'h1', hint }, ...body); // the page's first panel holds its one h1
const card = (title, ...body) => panel(title, {}, ...body);

// The answer set key this browser holds for the person, on every survey (spec 7.2: only the
// browser that saved the answers can read or change them), as the header the Worker reads it from
// on GET /mine and PUT /answers. The browser makes the key and stores it before the first request
// (store.js), so pressing Save answers again after a lost reply sends the same one.
const answerSetHeaders = (code, me) => ({ 'X-Answer-Set': ownAnswerSet(code, me.id) });

// A reply carries a key only when the Worker had to make one (the stored one was not in its shape):
// that one opens the answers from now on.
function keepAnswerSet(code, me, data) {
  if (data && data.answerSet) setAnswerSet(code, me.id, data.answerSet);
}

const tools = (...children) => h('div', { class: 'tools back-row' }, children);

// A question's picture (spec 4.4): a button holding it, which a tap opens full size.
function questionImage(q, number) {
  const label = `Picture for question ${number}`;
  return h('button', {
    class: 'question-image-button', type: 'button', 'aria-label': `Enlarge the picture for question ${number}`,
    onClick: () => showImage({ title: label, src: imageUrl(q.imageId), alt: label }),
  }, picture(q.imageId, { kind: 'answer', alt: label }));
}

// What a question's panel holds: its text and its answer, and with a picture, the picture at their
// left (spec 15). Where there is no room for both (a phone) the picture goes above them.
function questionBody(q, number, answer) {
  const main = [h('h3', { class: 'question-text' }, q.text), answer];
  return q.imageId ? h('div', { class: 'question-split' }, questionImage(q, number), h('div', { class: 'question-main' }, main)) : main;
}

export function renderSurvey(params) {
  const code = params.code;
  const path = (rest = '') => `/api/s/${code}${rest}`;
  const root = h('div', { class: 'page' });
  let background = { value: null, el: null }; // the survey's background and its img, made once per value
  const page = (...children) => fill(root, background.el, children);
  const begin = latest(); // numbers each load, so a slow old answer cannot draw over a newer one
  let flash = ''; // a message the next draw shows (the survey closed before a save)

  const show = (title, ...body) => page(lead(title, '', ...body));
  const failure = (res) => show('Survey', tools(
    h('span', { class: 'note warning' }, linkProblemText(res)),
    res.error !== 'not_found' && btn('Try again', load)));

  async function load() {
    const isNewest = begin();
    show('Survey', h('p', { class: 'note' }, 'Loading...'));
    const res = await request('GET', path(), undefined, { auth: 'person' });
    if (!isNewest()) return undefined;
    if (!res.ok) return failure(res);
    const { survey, me } = res.data;
    const value = survey.background ?? null;
    if (value !== background.value) background = { value, el: backdrop(value) };
    if (survey.state === 'draft') return show(survey.title, h('p', {}, NOT_OPEN_YET));
    if (survey.state === 'closed') return showResults(survey, isNewest);
    if (!me) return showNames(survey, isNewest);
    const saved = await request('GET', path('/mine'), undefined, { auth: 'person', headers: answerSetHeaders(code, me) });
    if (!isNewest()) return undefined;
    if (saved.ok) keepAnswerSet(code, me, saved.data);
    // The remembered sign-in no longer works for this survey: pick a name again (the token is kept).
    if (saved.status === 401 || saved.status === 403) return showNames(survey, isNewest);
    if (!saved.ok) return failure(saved);
    return showForm(survey, me, saved.data);
  }

  // ----- not signed in: pick a name -----

  async function showNames(survey, isNewest) {
    const res = await request('GET', path('/names'));
    if (!isNewest()) return undefined;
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
      if (!isNewest()) return;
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
      people.length >= NAME_FILTER_FROM && h('div', { class: 'tools' },
        h('input', { class: 'field', type: 'text', 'aria-label': 'Find your name', placeholder: 'Find your name', onInput: (e) => drawList(e.target.value) }),
        notice),
      people.length < NAME_FILTER_FROM && h('div', { class: 'tools back-row' }, notice),
      list));
  }

  // ----- signed in: the form -----

  // The card shown when this person's answers were saved on another browser.
  const answeredElsewhere = (survey) => card('Already answered',
    h('p', {}, survey.anonymous ? ANSWERED_ELSEWHERE : `${ANSWERED_ELSEWHERE} ${ASK_ADMIN}`));

  function showForm(survey, me, saved) {
    const head = lead(survey.title, survey.anonymous ? 'Anonymous' : 'Open',
      survey.intro && h('p', {}, survey.intro),
      tools(
        h('span', { class: 'answering' }, `Answering as ${me.name}`),
        btn('Not you?', notYou),
        survey.anonymous && h('span', { class: 'note' }, 'Anonymous: admins see that you answered, not what you said.')));
    if (saved.answeredElsewhere) return page(head, answeredElsewhere(survey));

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

    // The index of the Pick a person question an invalid `answers.<id>` field names, or -1.
    const pickRefused = (field) => questions.findIndex((q) => q.type === 'person' && field === `answers.${q.id}`);

    async function save() {
      saveButton.disabled = true;
      say('Saving...');
      const answers = {};
      for (const q of questions) answers[q.id] = values.get(q.id);
      const res = await request('PUT', path('/answers'), { answers }, { auth: 'person', headers: answerSetHeaders(code, me) });
      saveButton.disabled = false;
      if (res.ok) {
        keepAnswerSet(code, me, res.data);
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
        page(head, answeredElsewhere(survey));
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
      // A Pick a person answer naming someone who can no longer be picked (taken out of the
      // survey since): plain words and the question's number, never the raw field.
      const picked = res.error === 'invalid' ? pickRefused(res.data && res.data.field) : -1;
      if (picked !== -1) {
        say(pickGone(picked + 1), 'warning');
        return;
      }
      say(problemText(res), 'warning');
    }

    const cards = questions.map((q, i) => card(`${i + 1} of ${questions.length}`,
      questionBody(q, i + 1, answerInput(q, values.get(q.id), (value) => {
        values.set(q.id, value);
        countBlank();
        say('');
      }, { people: survey.people || [] }))));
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

  async function showResults(survey, isNewest) {
    const res = await request('GET', path('/results'));
    if (!isNewest()) return undefined;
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
