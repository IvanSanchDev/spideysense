// Home: where a visitor lands without a survey link. People answering come through the link
// they were sent; admins sign in from here.
import { h, panel } from '../dom.js';

export function renderHome() {
  // The page's heading for screen readers (the eye has the nav's marked button).
  return h('div', { class: 'page' },
    h('h1', { class: 'visually-hidden' }, 'Home'),
    panel('Answering a survey?', {},
      h('p', {}, 'Open the survey link you were sent (in Teams or your email).')),
    panel('Admins', {},
      h('div', { class: 'tools' },
        h('a', { class: 'btn primary', href: '#/admin' }, 'Admin sign-in'),
        h('span', { class: 'note' }, 'Build and send surveys, and see the results.'))));
}
