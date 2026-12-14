// The presenter screen (#/s/<code>/present, spec 8), meant for the meeting room screen. It needs
// no admin sign-in: it shows what the link already gives plus the answer count, which it polls
// every 5 seconds (not while the page is hidden; "Reconnecting..." after two failed polls). Close
// survey and a Play results preview show only where an admin is signed in; otherwise a note says
// the screen follows a close made elsewhere. Once closed: Play results for everyone. A Full screen
// button asks the browser for full screen (hidden where there is none). The router calls
// stopPresent() when the page is left.
import { h, fill, panel, btn, noteBox } from '../dom.js';
import { request } from '../api.js';
import { getAdminToken, setAdminToken } from '../store.js';
import { qrOrNote } from '../qr.js';
import { confirmAction } from '../confirm.js';
import { problemText, linkProblemText, surveyLink, answeredText, NOT_OPEN_YET } from '../survey-common.js';

const POLL_MS = 5000;
const FAILS_BEFORE_NOTE = 2;

let active = null; // { alive, timer, onVisible } of the screen that shows

// Called by the router when the page is left.
export function stopPresent() {
  if (!active) return;
  active.alive = false;
  if (active.timer) clearInterval(active.timer);
  document.removeEventListener('visibilitychange', active.onVisible);
  active = null;
}

const countWords = (count) => answeredText(count.answered, count.audienceCount);

export function renderPresent(params, { pollMs = POLL_MS } = {}) {
  stopPresent();
  const session = { alive: true, timer: null, onVisible: () => {} };
  active = session;
  const code = params.code;
  const link = surveyLink(code);
  const root = h('div', { class: 'page' });
  // The survey (with its id where the Worker took this browser's admin sign-in) and the count.
  const model = { survey: null, count: null };
  const { el: notice, say } = noteBox('present-notice');
  // A room screen that lost its network says so quietly instead of showing a frozen count.
  const reconnecting = h('span', { class: 'note', 'aria-live': 'polite' });
  let fails = 0;
  let polling = false; // a count read is on its way: a slow network never stacks them up
  let qr = null; // the QR code, drawn once for the page

  // The page's one panel: the survey's title as the h1, the answer count beside it (read out
  // when it changes).
  const page = (title, countText, ...body) => panel(title, {
    tag: 'h1', count: countText && h('span', { class: 'band-count', 'aria-live': 'polite' }, countText),
  }, ...body);

  function stopPolling() {
    if (session.timer) clearInterval(session.timer);
    session.timer = null;
  }

  const fullScreenButton = () => document.fullscreenEnabled && btn('Full screen', async () => {
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      say('The browser did not go full screen.', 'warning');
    }
  });

  async function close() {
    const { survey } = model;
    const yes = await confirmAction({
      title: `Close "${survey.title}"?`,
      message: 'No more answers are taken. The results can be played, and open to everyone with the link. An admin can reopen it.',
      confirmLabel: 'Close survey',
    });
    if (!yes || !session.alive) return;
    say('');
    // No id: the Worker did not take the stored sign-in when the page read the survey.
    if (!survey.id) return say(problemText({ status: 401, error: 'unauthorized' }), 'warning');
    const res = await request('POST', `/api/surveys/${survey.id}/close`, undefined, { auth: 'admin' });
    if (!session.alive) return;
    if (!res.ok) return say(problemText(res), 'warning');
    model.survey.state = 'closed';
    model.count = { ...(model.count || { answered: 0, audienceCount: 0 }), state: 'closed' };
    stopPolling();
    draw();
    return undefined;
  }

  function draw() {
    const { survey, count } = model;
    const words = count ? countWords(count) : '';
    if (survey.state === 'draft') return fill(root, page(survey.title, '', h('p', {}, NOT_OPEN_YET)));
    const closed = survey.state === 'closed';
    const signedIn = Boolean(getAdminToken() && survey.id);
    if (!closed && !qr) qr = qrOrNote(link);
    return fill(root, page(survey.title, words,
      h('div', { class: 'present-body' },
        !closed && h('div', { class: 'present-qr' }, qr),
        h('div', { class: 'present-side' },
          !closed && h('p', { class: 'present-link' }, link),
          closed && h('p', { class: 'present-link' }, 'This survey is closed.'),
          h('div', { class: 'tools back-row' },
            reconnecting,
            notice,
            !closed && !signedIn && h('span', { class: 'note', id: 'present-note' }, 'Close it from the admin page or a phone; this screen follows.'),
            fullScreenButton(),
            signedIn && survey.id && h('a', { class: 'btn', href: `#/admin/survey/${survey.id}` }, 'Survey admin'),
            !closed && signedIn && h('button', { class: 'btn primary', type: 'button', onClick: close }, 'Close survey'),
            // Before closing, a preview for an admin (the deck sends this browser's admin token).
            (closed || signedIn) && h('a', { class: closed ? 'btn primary' : 'btn', href: `#/s/${code}/deck` }, 'Play results'))))));
  }

  async function poll() {
    if (document.hidden || polling) return;
    polling = true;
    const res = await request('GET', `/api/s/${code}/count`);
    polling = false;
    if (!session.alive) return;
    if (!res.ok) {
      fails += 1;
      if (fails >= FAILS_BEFORE_NOTE) reconnecting.textContent = 'Reconnecting...';
      return;
    }
    fails = 0;
    reconnecting.textContent = '';
    model.count = res.data;
    const turned = res.data.state === 'closed' && model.survey.state !== 'closed';
    if (turned) {
      model.survey.state = 'closed';
      stopPolling();
    }
    // Between changes only the count's words change, so a keyboard user's focus stays on a button.
    const shown = root.querySelector('.band-count');
    if (shown && !turned) shown.textContent = countWords(res.data);
    else draw();
  }

  async function load() {
    fill(root, page('Survey', '', h('p', { class: 'note' }, 'Loading...')));
    // With the admin sign-in, so the Worker adds the survey's id (Close survey and Survey admin use it).
    const res = await request('GET', `/api/s/${code}`, undefined, { auth: 'admin' });
    if (!session.alive) return;
    if (!res.ok) {
      fill(root, page('Survey', '', h('p', { class: 'note warning' }, linkProblemText(res))));
      return;
    }
    model.survey = res.data.survey;
    // A stored sign-in with no id back is one the Worker no longer takes: clear it, as a 401 does.
    if (getAdminToken() && !model.survey.id) setAdminToken(null);
    draw();
    if (model.survey.state === 'draft') return;
    await poll();
    if (session.alive && model.survey.state === 'open' && pollMs) session.timer = setInterval(poll, pollMs);
  }

  // Hidden: the ticks do nothing (see poll). Shown again: ask at once.
  session.onVisible = () => {
    if (session.alive && session.timer && !document.hidden) poll();
  };
  document.addEventListener('visibilitychange', session.onVisible);

  load();
  return root;
}
