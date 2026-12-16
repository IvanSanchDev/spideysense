// The limits and the text cleaners, in one place: the site checks with them and the Worker imports
// the same file, so the two always agree.
export const MAX_PEOPLE = 500;
export const MAX_QUESTIONS = 50;
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 12;
export const OPTION_MAX = 100;
export const QUESTION_MAX = 300;
export const ANSWER_MAX = 200;
// A rating answer is a whole number from 1 to MAX_RATING.
export const MAX_RATING = 5;
export const NAME_MAX = 60;
export const EMAIL_MAX = 254;
export const TITLE_MAX = 120;
export const INTRO_MAX = 500;
export const BANK_NAME_MAX = 60;
export const INVITE_SUBJECT_MAX = 200;
export const INVITE_MESSAGE_MAX = 2000;
export const PIN_MIN = 4;
export const PIN_MAX = 8;
// The name pick page shows a search box from this many names.
export const NAME_FILTER_FROM = 16;

// Pictures (0.2): the browser shrinks every picture to a JPEG of at most these sides before it is
// uploaded, and the Worker stores at most IMAGE_MAX_BYTES of it (a D1 row holds at most 2 MB).
// An image's id is IMAGE_ID_LENGTH random letters and digits, so its address cannot be guessed.
export const IMAGE_MAX_BYTES = 1048576;
export const IMAGE_ID_LENGTH = 22;
export const QUESTION_IMAGE_SIDE = 1600;
export const BACKGROUND_MAX_WIDTH = 2400;
export const BACKGROUND_MAX_HEIGHT = 1600;
// The built-in survey backgrounds (spec 5.1): each key names site/assets/backgrounds/<key>.svg and
// is stored as BUILTIN_PREFIX and the key; the value is what its swatch says.
export const BUILTIN_BACKGROUNDS = Object.freeze({
  confetti: 'Confetti',
  trophies: 'Stars and trophies',
  winter: 'Winter',
  waves: 'Soft waves',
  'night-sky': 'Night sky',
});
// A survey's background as it is stored: null for none, 'builtin:<name>' for a built-in, or
// 'image:<id>' for an uploaded picture. Everything that writes or reads one goes through these.
export const BUILTIN_PREFIX = 'builtin:';
export const IMAGE_PREFIX = 'image:';
export const builtinBackground = (name) => `${BUILTIN_PREFIX}${name}`;
export const imageBackground = (id) => `${IMAGE_PREFIX}${id}`;
const afterPrefix = (background, prefix) => (typeof background === 'string' && background.startsWith(prefix)
  ? background.slice(prefix.length) || null : null);
// The built-in's name (a key of BUILTIN_BACKGROUNDS), or null for anything else.
export function backgroundBuiltin(background) {
  const name = afterPrefix(background, BUILTIN_PREFIX);
  return name !== null && Object.hasOwn(BUILTIN_BACKGROUNDS, name) ? name : null;
}
// The uploaded picture's id, or null for anything else.
export const backgroundImageId = (background) => afterPrefix(background, IMAGE_PREFIX);
export const JPEG_QUALITY = 0.85;
// How a picture is saved as a JPEG, in order, until one is at most IMAGE_MAX_BYTES: as it should be,
// then at lower qualities, then smaller (`scale` times the fitted sides). After the last try the
// picture is refused as too large.
export const JPEG_TRIES = Object.freeze([
  { scale: 1, quality: JPEG_QUALITY },
  { scale: 1, quality: 0.75 },
  { scale: 1, quality: 0.6 },
  { scale: 0.75, quality: 0.75 },
  { scale: 0.75 ** 2, quality: 0.75 },
  { scale: 0.75 ** 3, quality: 0.75 },
]);
export const IMAGE_TYPE = 'image/jpeg';
// A bank import carries its pictures in base64 (about 1.4 times their size): a larger body, and a cap on their number.
export const IMPORT_MAX_BYTES = 20971520;
export const IMPORT_MAX_IMAGES = 50;
// An import stores its pictures a batch at a time (a batch is one D1 query, and Workers Free allows
// 50 a request), each batch holding at most this many bytes of pictures. The cap is our own caution,
// not a D1 limit.
export const IMPORT_IMAGE_BATCH_BYTES = 5 * 1048576;
// An uploaded picture nothing refers to after this long (24 hours) was abandoned (a picture added
// to a question that was then cancelled): the next upload sweeps it away.
export const ABANDONED_MS = 24 * 3600000;

// Characters that show nothing: zero-width space, non-joiner and joiner, word joiner, and the BOM.
const INVISIBLE = /[\u200B\u200C\u200D\u2060\uFEFF]/g;

// The trimmed text, or null when it is not a string, shows nothing, or is longer than `max`.
export function cleanText(value, max) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text.replace(INVISIBLE, '').trim() || text.length > max) return null;
  return text;
}

// A name is stored with inner runs of white space collapsed to one space, as nameKey compares it.
export const cleanName = (value) => cleanText(typeof value === 'string' ? value.replace(/\s+/g, ' ') : value, NAME_MAX);

// '' for a blank address (an email is optional), null for one that is not valid or too long.
export function cleanEmail(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const email = value.trim();
  if (!email) return '';
  if (email.length > EMAIL_MAX || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

// What makes two names the same person: invisible characters dropped, lower case, inner spaces collapsed.
export const nameKey = (name) => String(name).replace(INVISIBLE, '').trim().replace(/\s+/g, ' ').toLowerCase();
