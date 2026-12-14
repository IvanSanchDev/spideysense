// The shell: a hash router that draws one view into main#view and marks the nav button of the
// view that shows. Hash routes need no server rules, so the site works as plain files on
// GitHub Pages.
import { getAdminToken, onAdminChange } from './store.js';
import { renderHome } from './views/home.js';
import { renderAbout } from './views/about.js';
import { renderAdmin, stopAdmin } from './views/admin.js';
import { renderAdminSurvey, stopAdminSurvey } from './views/admin-survey.js';
import { renderSurvey } from './views/survey.js';
import { renderPresent, stopPresent } from './views/present.js';
import { renderDeck, stopDeck } from './views/deck.js';

// Views are render<Name>(params) -> Element. A view module may also export stop(), which the
// router calls when the view is left (for a view that polls); register it as { render, stop }.
const VIEWS = {
  home: renderHome,
  about: renderAbout,
  admin: { render: renderAdmin, stop: stopAdmin },
  adminSurvey: { render: renderAdminSurvey, stop: stopAdminSurvey },
  survey: renderSurvey,
  present: { render: renderPresent, stop: stopPresent },
  deck: { render: renderDeck, stop: stopDeck },
};

// A survey code: 10 characters of the alphabet the Worker makes them from (no 0, O, 1, I, l).
const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const HOME = Object.freeze({ name: 'home', params: Object.freeze({}) });
const codeOk = (code) => code.length >= 1 && [...code].every((c) => CODE.includes(c));

// The view a hash shows, with its parameters. Anything unknown (none, '#/', an old link, a
// code with a bad character) is Home.
export function route(hash) {
  const parts = String(hash || '').split('/');
  if (parts[0] !== '#') return HOME;
  const [, a, b, c] = parts;
  const n = parts.length;
  if (n === 2 && a === 'about') return { name: 'about', params: {} };
  if (n === 2 && a === 'admin') return { name: 'admin', params: {} };
  if (n === 4 && a === 'admin' && b === 'survey' && /^[1-9]\d{0,14}$/.test(c)) return { name: 'adminSurvey', params: { id: Number(c) } };
  if (a === 's' && b !== undefined && codeOk(b)) {
    if (n === 3) return { name: 'survey', params: { code: b } };
    if (n === 4 && (c === 'present' || c === 'deck')) return { name: c, params: { code: b } };
  }
  return HOME;
}

// Starts the router on a page holding main#view and nav links with data-view. `views` is the
// table of views (VIEWS; a test passes its own). Returns a function that stops it (for tests).
export function start(doc, views = VIEWS) {
  const view = doc.getElementById('view');
  const buttons = doc.querySelectorAll('nav [data-view]');
  const adminButton = doc.getElementById('admin-button');
  let leave = null;

  // The Admin link shows only for a browser that holds an admin token.
  function showAdminButton() {
    if (adminButton) adminButton.hidden = !getAdminToken();
  }

  // A view's stop() that throws must not block the next render.
  function leaveView() {
    const stopView = leave;
    leave = null;
    if (!stopView) return;
    try {
      stopView();
    } catch (err) {
      console.error(err);
    }
  }

  function render() {
    const { name, params } = route(location.hash);
    leaveView();
    const entry = views[name];
    const draw = typeof entry === 'function' ? entry : entry.render;
    leave = typeof entry === 'function' ? null : entry.stop || null;
    // The survey editor is a page of the Admin area, so the Admin button stays marked.
    const section = name === 'adminSurvey' ? 'admin' : name;
    for (const button of buttons) {
      if (button.getAttribute('data-view') === section) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    showAdminButton();
    view.replaceChildren(draw(params));
  }

  // Each history entry says whether the entry before it is a page of this app, in its state's
  // `app` (the deck's Exit goes back only then). A brand new entry has no mark yet: the tab's
  // first page (a fresh tab, a pasted link) gets false, one reached by a hash change true. Back,
  // Forward and a reload find the mark already there and keep it.
  function mark(app) {
    const state = window.history.state;
    if (state && typeof state === 'object' && 'app' in state) return;
    window.history.replaceState({ ...(state && typeof state === 'object' ? state : {}), app }, '');
  }

  // On navigation the focus moves to the new view, so a keyboard or screen reader user starts
  // there instead of on the nav link they used. (Not on the first draw: the page just opened.)
  function navigate() {
    mark(true);
    render();
    window.scrollTo(0, 0);
    view.focus();
  }

  mark(false);
  render();
  window.addEventListener('hashchange', navigate);
  // Sign-in, sign-out and a 401 that clears the token change the button without a navigation.
  const unfollow = onAdminChange(showAdminButton);
  return () => {
    window.removeEventListener('hashchange', navigate);
    unfollow();
    leaveView();
  };
}

// In the browser the page starts itself. Node tests import this file before they make a fake
// document, so there it only exports.
if (typeof document !== 'undefined') start(document);
