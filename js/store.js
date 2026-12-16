// What this browser remembers between visits: the admin's token, the signed-in person's token
// and, for each survey and person, the key of their answer set, which this browser makes (by person,
// so a browser passed around a meeting never offers one person's answers to the next).
// A localStorage that throws (private mode, blocked storage) is replaced by memory, so the site
// still works for that visit.
const ADMIN = 'spideysense.admin';
const PERSON = 'spideysense.person';
const ANSWER_SET = 'spideysense.answerSet.';

// Where nothing can be stored, this visit's values (gone when the page is closed). They come first
// in a read: a full localStorage refuses the write but still reads, and would answer null or an old value.
const memory = new Map();

function read(key) {
  if (memory.has(key)) return memory.get(key);
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  memory.delete(key);
  const clear = value === null || value === undefined;
  try {
    if (clear) localStorage.removeItem(key);
    else localStorage.setItem(key, String(value));
  } catch {
    if (!clear) memory.set(key, String(value));
  }
}

export const getAdminToken = () => read(ADMIN);

// Pages that follow the admin token (the Admin nav button, the Admin page) listen here, so a
// sign-in, a sign-out or a 401 that clears the token is seen at once. onAdminChange(fn) calls
// fn(token or null) after every setAdminToken and returns a function that stops listening.
const adminListeners = new Set();
export const onAdminChange = (fn) => {
  adminListeners.add(fn);
  return () => adminListeners.delete(fn);
};
export function setAdminToken(token) {
  write(ADMIN, token);
  for (const fn of [...adminListeners]) {
    try {
      fn(getAdminToken());
    } catch (err) {
      console.error(err);
    }
  }
}
export const getPersonToken = () => read(PERSON);
export const setPersonToken = (token) => write(PERSON, token);
export const getAnswerSet = (code, personId) => read(`${ANSWER_SET}${code}.${personId}`);
export const setAnswerSet = (code, personId, key) => write(`${ANSWER_SET}${code}.${personId}`, key);

// A new answer set key: 32 random bytes as base64url, the shape the Worker takes (its auth.js isToken).
function newAnswerSet() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// The key this browser holds for the person on the survey, made and stored here the first time. It
// is stored before any request sends it, so answers the Worker saved can always be opened again
// from this browser, even when the reply was lost.
export function ownAnswerSet(code, personId) {
  if (!getAnswerSet(code, personId)) setAnswerSet(code, personId, newAnswerSet());
  return getAnswerSet(code, personId);
}
