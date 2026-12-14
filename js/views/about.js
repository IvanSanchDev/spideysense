// About: the app's name and version on the steel blue, the developer, and the patch notes
// from PATCH_NOTES.md (served beside index.html). It calls no API, so it always shows.
import { h, fill } from '../dom.js';
import { VERSION } from '../version.js';
import { parsePatchNotes } from '../patchnotes.js';

export const TAGLINE = 'Spin a query, catch every answer.';
// The Developer line, which the rename fills in from the kit's kit.json (developerName).
export const DEVELOPER = 'ManyHats Studios';

function renderNotes(sections) {
  if (!sections.length) return h('p', { class: 'note' }, 'No patch notes yet.');
  return sections.map((section) => h('section', { class: 'notes-version' },
    h('h3', {}, `Version ${section.version}`),
    section.groups.map((group) => [
      group.heading && h('p', { class: 'notes-heading' }, group.heading),
      group.items.length > 0 && h('ul', {}, group.items.map((item) => h('li', {}, item))),
    ])));
}

// no-cache: the browser asks again each time, so new notes show right after a publish.
async function loadNotes(box) {
  try {
    const res = await fetch('PATCH_NOTES.md', { cache: 'no-cache' });
    if (!res.ok) throw new Error(String(res.status));
    fill(box, renderNotes(parsePatchNotes(await res.text())));
  } catch {
    fill(box, h('p', { class: 'note warning' }, 'The patch notes could not be loaded.'));
  }
}

export function renderAbout() {
  const notes = h('div', { class: 'notes' },
    h('p', { class: 'note' }, 'Loading the patch notes...'));
  const root = h('div', { class: 'page' },
    h('section', { class: 'panel about', 'aria-labelledby': 'about-title' },
      // The app's icon at the header's right; the version shows here and nowhere else.
      h('div', { class: 'about-head' },
        h('div', { class: 'about-titles' },
          h('h1', { id: 'about-title' }, `SpideySense ${VERSION}`),
          h('p', { class: 'tagline' }, TAGLINE)),
        h('img', { class: 'about-icon', src: 'assets/icon.svg', alt: '', width: 64, height: 64 })),
      h('div', { class: 'panel-body' },
        // The developer's logo at the left of the Developer line: the master drawing, which the
        // brand folder says is for 48 px and up. Its alt is empty: the name follows as text,
        // so a screen reader does not say it twice.
        h('div', { class: 'developer' },
          h('img', { src: 'assets/manyhats-logo.svg', alt: '', width: 48, height: 48 }),
          h('div', {},
            h('span', { class: 'dev-label' }, 'Developer'),
            h('span', { class: 'dev-name' }, DEVELOPER))),
        h('h2', { class: 'notes-title' }, 'Patch notes'),
        notes)));
  loadNotes(notes);
  return root;
}
