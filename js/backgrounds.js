// A survey's background (spec 5.2) as a picture: null for none, 'builtin:<name>' for one of the
// drawings in assets/backgrounds (BUILTIN_BACKGROUNDS), 'image:<id>' for a stored upload.
// backdrop() is the img the survey pages and the deck put first, fixed behind everything
// (app.css .backdrop); it only decorates, so screen readers skip it.
import { h } from './dom.js';
import { imageUrl } from './api.js';
import { backgroundBuiltin, backgroundImageId } from './limits.js';

// A built-in's drawing, by its name (a key of BUILTIN_BACKGROUNDS).
export const builtinSrc = (name) => `assets/backgrounds/${name}.svg`;

// The picture's address, or null for no background or one this site does not know.
export function backgroundSrc(background) {
  const builtin = backgroundBuiltin(background);
  if (builtin !== null) return builtinSrc(builtin);
  const id = backgroundImageId(background);
  return id === null ? null : imageUrl(id);
}

// The img.backdrop for a background, or null when there is none to show.
export function backdrop(background) {
  const src = backgroundSrc(background);
  return src ? h('img', { class: 'backdrop', src, alt: '', 'aria-hidden': 'true' }) : null;
}
