// A stored picture as an img (spec 4.4), one class per place it shows: 'thumb' (a small square in
// the admin lists and the picker), 'answer' (beside the question on the answer page), 'deck' (a
// deck slide) and 'result' (beside a question in the live results). app.css sizes each class. A
// deck slide's picture loads at once, since the slide shows it now; the others wait until they are
// near the screen.
import { h } from './dom.js';
import { imageUrl } from './api.js';

const CLASSES = { thumb: 'thumb', answer: 'question-image', deck: 'deck-image', result: 'result-thumb' };

// `alt` is '' where the question's text follows as text (a list row), so it is not read twice.
export function picture(imageId, { kind, alt = '' } = {}) {
  const className = CLASSES[kind];
  if (!className) throw new Error(`picture(): unknown kind "${kind}"`);
  const lazy = kind !== 'deck' && { loading: 'lazy', decoding: 'async' };
  return h('img', { class: className, ...lazy, src: imageUrl(imageId), alt });
}
