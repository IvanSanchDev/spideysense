// The results deck (#/s/<code>/deck, spec 9.2): the closed survey's results as one slide at a
// time on a dark stage. Right, Space and a click on the slide go on, Left goes back, Home and End
// jump; Back, Next and "4 / 10" sit at the bottom right with a % / # switch that changes the deck
// for this viewing only. Each slide re-runs its animation when it is shown (the play class is
// removed and added), and the top answers count up. Escape is left to the browser (it leaves full
// screen). The key listener lives on the document while the deck shows; the router calls
// stopDeck() when the page is left. A survey with a background (spec 5.2) shows it under the
// stage, behind a dark wash that keeps the white text readable; without one the stage shows the
// site's grid and web, faintly (app.css .deck::before and ::after).
import { h, fill, panel, btn } from '../dom.js';
import { request } from '../api.js';
import { problemText, linkProblemText, NOT_OPEN_YET } from '../survey-common.js';
import { valueWords, chartCache } from '../charts.js';
import { buildSlides, drawSlide } from '../deck-slides.js';
import { backdrop } from '../backgrounds.js';
import { viewSlot } from '../view-session.js';

const STEP_MS = 50; // the count-up's tick
const COUNT_AFTER_MS = 1600; // the bars (about 1.5 s) grow first
const COUNT_MS = 800;

const slot = viewSlot(); // the deck that shows: its count-up and its key listener (view-session.js)

// Called by the router when the page is left; a new deck stops the one before as it starts.
export function stopDeck() {
  slot.stop();
}

// Whether the history entry before this one is a page of this app: app.js marks every entry.
const cameFromApp = () => Boolean(window.history.state && window.history.state.app);

const reducedMotion = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

export function renderDeck(params) {
  const session = slot.start();
  const code = params.code;
  const root = h('div', { class: 'page' });

  let slides = [];
  let index = 0;
  let showAs = 'pct';

  const chart = chartCache(); // each question's chart, kept while it shows the same
  const slideBox = h('div', { class: 'deck-slide' });
  const stage = h('div', { class: 'deck-stage', onClick: () => go(index + 1) }, slideBox);
  const counter = h('span', { class: 'deck-counter', 'aria-live': 'polite' });
  const back = btn('Back', () => go(index - 1));
  const next = btn('Next', () => go(index + 1));
  const pctButton = btn('%', () => setShowAs('pct'));
  const countButton = btn('#', () => setShowAs('count'));
  const switchBox = h('div', { class: 'deck-switch', role: 'group', 'aria-label': 'Show votes as' }, pctButton, countButton);
  const bar = h('div', { class: 'deck-bar' },
    // Back to the page that opened the deck when it was in this app; otherwise the link's
    // own target, the presenter screen.
    h('a', { class: 'btn', href: `#/s/${code}/present`,
      onClick: (event) => {
        if (!cameFromApp()) return;
        event.preventDefault();
        window.history.back();
      } }, 'Exit'),
    h('div', { class: 'deck-controls' }, switchBox, back, next, counter));

  // The count-up's timer. Its own setInterval, not the session's every(): the session's timer
  // pauses while the page is hidden, and the count-up has always run on (no behavior change).
  let counting = null;
  function stopCounting() {
    if (counting) clearInterval(counting);
    counting = null;
  }
  session.onStop(stopCounting);

  // The top answers' numbers climb from 0 once the bars have grown. With one timer for the slide
  // that shows; leaving the slide (or the page) clears it.
  function countUp(slide) {
    const values = [...slideBox.querySelectorAll('.deck-value')];
    if (!values.length) return;
    const set = (fraction) => values.forEach((el, i) => { el.textContent = valueWords(slide.top[i], showAs, fraction); });
    set(0);
    let elapsed = 0;
    counting = setInterval(() => {
      elapsed += STEP_MS;
      const fraction = Math.min(1, Math.max(0, (elapsed - COUNT_AFTER_MS) / COUNT_MS));
      set(fraction);
      if (fraction >= 1) stopCounting();
    }, STEP_MS);
  }

  // Draws the slide at `index`. `replay` re-runs its animation (a new slide); without it (the
  // switch) the slide just redraws in its finished state.
  function draw(replay) {
    stopCounting();
    const slide = slides[index];
    const calm = reducedMotion();
    fill(slideBox, drawSlide(slide, { showAs, animate: replay && !calm, chart }));
    slideBox.classList.remove('play');
    if (replay) {
      void slideBox.offsetWidth; // a reflow between, so the animations start again
      slideBox.classList.add('play');
      if (!calm && slide.kind === 'question' && !slide.empty) countUp(slide);
    }
    counter.textContent = `${index + 1} / ${slides.length}`;
    back.disabled = index === 0;
    next.disabled = index === slides.length - 1;
  }

  function go(to) {
    if (!slides.length) return;
    const clamped = Math.min(slides.length - 1, Math.max(0, to));
    if (clamped === index) return;
    index = clamped;
    draw(true);
  }

  // The switch shows which unit is on.
  function markSwitch() {
    pctButton.setAttribute('aria-pressed', String(showAs === 'pct'));
    countButton.setAttribute('aria-pressed', String(showAs === 'count'));
  }

  function setShowAs(value) {
    showAs = value;
    markSwitch();
    if (slides.length) draw(false);
  }

  // Keys do nothing while a confirm is open or something is being typed. Space on a focused
  // button or link is that control's own press, so it is left alone.
  function onKey(event) {
    if (!slides.length || event.ctrlKey || event.altKey || event.metaKey) return;
    if (document.querySelector('dialog[open]')) return;
    const focus = document.activeElement;
    const tag = focus && focus.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (focus && focus.isContentEditable)) return;
    let target;
    switch (event.key) {
      case 'ArrowRight': target = index + 1; break;
      case ' ':
        if (tag === 'BUTTON' || tag === 'A') return;
        target = index + 1;
        break;
      case 'ArrowLeft': target = index - 1; break;
      case 'Home': target = 0; break;
      case 'End': target = slides.length - 1; break;
      default: return;
    }
    event.preventDefault();
    go(target);
  }
  document.addEventListener('keydown', onKey);
  session.onStop(() => document.removeEventListener('keydown', onKey));

  // A message in place of the deck (it has the page's own look, not the stage's).
  const note = (message, kind) => {
    root.className = 'page';
    fill(root, panel('Results', { tag: 'h1' }, h('div', { class: 'tools back-row' },
      h('span', { class: `note${kind ? ` ${kind}` : ''}` }, message),
      h('a', { class: 'btn', href: `#/s/${code}/present` }, 'Back'))));
  };

  async function load() {
    note('Loading...');
    const found = await request('GET', `/api/s/${code}`);
    if (!session.alive) return;
    if (!found.ok) return note(linkProblemText(found), 'warning');
    const { survey } = found.data;
    if (survey.state === 'draft') return note(NOT_OPEN_YET);
    const res = await request('GET', `/api/s/${code}/results`, undefined, { auth: 'admin' });
    if (!session.alive) return;
    if (!res.ok) return note(res.error === 'forbidden' ? 'The results play once the survey is closed.' : problemText(res), 'warning');
    slides = buildSlides(survey, res.data);
    showAs = survey.showAs === 'count' ? 'count' : 'pct';
    markSwitch();
    index = 0;
    root.className = 'deck';
    const picture = backdrop(survey.background);
    fill(root, picture, picture && h('div', { class: 'deck-wash' }),
      h('h1', { class: 'visually-hidden' }, `Results: ${survey.title}`), stage, bar);
    return draw(true);
  }

  load();
  return root;
}
