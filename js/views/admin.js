// The Admin page (spec 5.3, 6): sign-in with a name and PIN, the setup step for a new PIN (a
// setup code an admin hands out), then the tab bar (Surveys, Question banks, Roster) under a
// band that holds Sign out. The page follows the stored admin token: a sign-out or a 401 on any
// admin call (api.js clears the token) brings the sign-in panel back. The chosen tab is kept in
// sessionStorage, so coming back to Admin opens the same tab.
import { h, fill, plural, panel, btn, setNote } from '../dom.js';
import { request } from '../api.js';
import { getAdminToken, setAdminToken, onAdminChange } from '../store.js';
import { PIN_MIN, PIN_MAX, EMAIL_MAX } from '../limits.js';
import { renderRosterTab } from './admin-roster.js';
import { renderBanksTab } from './admin-banks.js';
import { renderSurveysTab } from './admin-surveys.js';

export const ADMIN_TABS = ['surveys', 'banks', 'roster'];
const TAB_KEY = 'spideysense.adminTab';
const PIN_PATTERN = new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`);

const TABS = {
  surveys: { label: 'Surveys', render: renderSurveysTab },
  banks: { label: 'Question banks', render: renderBanksTab },
  roster: { label: 'Roster', render: renderRosterTab },
};

function savedTab() {
  try {
    const tab = sessionStorage.getItem(TAB_KEY);
    return ADMIN_TABS.includes(tab) ? tab : ADMIN_TABS[0];
  } catch {
    return ADMIN_TABS[0];
  }
}

function saveTab(tab) {
  try {
    sessionStorage.setItem(TAB_KEY, tab);
  } catch {
    // Nothing to remember it in: the tab is only forgotten.
  }
}

const lockedText = (minutes) => `Too many tries. Try again in ${plural(minutes, 'minute')}.`;

// The sign-in or setup answer as the note to show, or null when it needs no note.
function problemNote(res, wrong) {
  if (res.error === 'locked') return lockedText(res.data && res.data.minutes ? res.data.minutes : 1);
  if (res.error === 'unauthorized') return wrong;
  if (res.status === 0) return 'Could not reach the server.';
  if (res.error === 'invalid') return `The PIN must be ${PIN_MIN} to ${PIN_MAX} digits.`;
  return 'Something went wrong. Try again.';
}

let active = null; // { alive, unfollow } of the page that shows

// Called by the router when the Admin page is left.
export function stopAdmin() {
  if (!active) return;
  active.alive = false;
  active.unfollow();
  active = null;
}

export function renderAdmin() {
  stopAdmin();
  const session = { alive: true, unfollow: () => {} };
  active = session;
  const root = h('div', { class: 'page' });
  const show = (...children) => fill(root, h('h1', { class: 'visually-hidden' }, 'Admin'), children);

  // ----- sign-in -----

  function showSignIn(prefill = '') {
    const name = h('input', { class: 'field', type: 'text', 'aria-label': 'Name or email', placeholder: 'Name or email', maxlength: EMAIL_MAX, autocomplete: 'username', value: prefill, 'aria-describedby': 'signin-note' });
    const pin = h('input', { class: 'field', type: 'password', 'aria-label': 'PIN', placeholder: 'PIN', inputmode: 'numeric', autocomplete: 'current-password', maxlength: PIN_MAX });
    const note = h('span', { class: 'note', id: 'signin-note', 'aria-live': 'polite' });
    const go = h('button', { class: 'btn primary', type: 'submit' }, 'Sign in');
    const say = (message) => setNote(note, message, message && 'warning');
    show(panel('Admin sign-in', { hint: 'Admins only' },
      h('form', { class: 'tools', onSubmit: async (event) => {
        event.preventDefault();
        if (!name.value.trim()) return say('Type your name or email.');
        say('');
        go.disabled = true;
        const res = await request('POST', '/api/admin/sign-in', { name: name.value.trim(), pin: pin.value });
        go.disabled = false;
        if (!session.alive) return undefined;
        if (res.ok) return signedIn(res.data);
        if (res.status === 409 && res.data && res.data.reason === 'needs_setup') return showSetup(name.value.trim());
        return say(problemNote(res, 'That name and PIN do not match.'));
      } }, name, pin, note, go)));
    name.focus();
  }

  // ----- setup: a code from another admin and a new PIN -----

  function showSetup(who) {
    const code = h('input', { class: 'field', type: 'text', 'aria-label': 'Setup code', placeholder: 'Setup code', autocomplete: 'off', 'aria-describedby': 'setup-note' });
    const first = h('input', { class: 'field', type: 'password', 'aria-label': 'New PIN', placeholder: 'New PIN', inputmode: 'numeric', autocomplete: 'new-password', maxlength: PIN_MAX });
    const again = h('input', { class: 'field', type: 'password', 'aria-label': 'Repeat PIN', placeholder: 'Repeat PIN', inputmode: 'numeric', autocomplete: 'new-password', maxlength: PIN_MAX });
    const note = h('span', { class: 'note', id: 'setup-note', 'aria-live': 'polite' });
    const go = h('button', { class: 'btn primary', type: 'submit' }, 'Set PIN');
    const say = (message) => setNote(note, message, message && 'warning');
    show(panel('Set your PIN', { hint: who },
      h('form', { class: 'tools', onSubmit: async (event) => {
        event.preventDefault();
        if (!code.value.trim()) return say('Type the setup code you were given.');
        if (!PIN_PATTERN.test(first.value)) return say(`The PIN must be ${PIN_MIN} to ${PIN_MAX} digits.`);
        if (first.value !== again.value) return say('The PINs do not match.');
        say('');
        go.disabled = true;
        const res = await request('POST', '/api/admin/setup', { name: who, code: code.value.trim(), pin: first.value });
        go.disabled = false;
        if (!session.alive) return undefined;
        if (res.ok) return signedIn(res.data);
        return say(problemNote(res, 'That setup code does not work.'));
      } }, code, first, again, note, go,
      btn('Back', () => showSignIn(who)))));
    code.focus();
  }

  function signedIn(data) {
    setAdminToken(data.token);
    showAdmin(data.person);
  }

  // ----- the admin page -----

  function showAdmin(person) {
    const bar = h('nav', { class: 'tabs', 'aria-label': 'Admin sections' });
    const body = h('div', { class: 'stack' });
    let current = null;

    function choose(tab) {
      current = tab;
      saveTab(tab);
      for (const b of bar.querySelectorAll('button')) {
        if (b.getAttribute('data-tab') === tab) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      }
      // A fresh box for each choice, so a tab still loading when it is left cannot draw into the next.
      const box = h('div', { class: 'stack' });
      fill(body, box);
      TABS[tab].render(box, { me: person });
    }

    fill(bar, ADMIN_TABS.map((tab) => btn(TABS[tab].label, () => { if (tab !== current) choose(tab); }, { 'data-tab': tab })));
    show(
      panel('Admin', { hint: `Signed in as ${person.name}`, count: h('span', { class: 'band-state' }, btn('Sign out', signOut)) }, bar),
      body);
    choose(savedTab());
  }

  async function signOut() {
    await request('POST', '/api/admin/sign-out', undefined, { auth: 'admin' });
    // The token goes whether or not the Worker answered; the listener below shows the sign-in.
    setAdminToken(null);
  }

  // ----- start -----

  async function boot() {
    if (!getAdminToken()) return showSignIn();
    show(panel('Admin', { hint: 'Checking your sign-in...' }));
    const res = await request('GET', '/api/admin/me', undefined, { auth: 'admin' });
    if (!session.alive) return undefined;
    if (res.ok) return showAdmin(res.data.person);
    if (res.status === 401 || !getAdminToken()) return showSignIn();
    return show(panel('Admin', { hint: 'Not signed in yet' },
      h('div', { class: 'tools' },
        h('span', { class: 'note warning' }, 'Could not reach the server.'),
        btn('Try again', boot))));
  }

  // A sign-out, or a 401 that clears the token, returns to the sign-in panel.
  session.unfollow = onAdminChange((token) => {
    if (session.alive && !token) showSignIn();
  });
  boot();
  return root;
}
