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
