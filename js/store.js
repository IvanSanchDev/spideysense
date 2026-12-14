// What this browser remembers between visits: the admin's token, the signed-in person's token
// and, for each survey and person, the key of the answer set being filled in (by person, so a
// browser passed around a meeting never offers one person's anonymous answers to the next).
// A localStorage that throws (private mode, blocked storage) is replaced by memory, so the site
// still works for that visit.
const ADMIN = 'spideysense.admin';
const PERSON = 'spideysense.person';
const ANSWER_SET = 'spideysense.answerSet.';

// Where nothing can be stored, this visit's values (gone when the page is closed).
const memory = new Map();

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return memory.has(key) ? memory.get(key) : null;
  }
}

function write(key, value) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, String(value));
  } catch {
    if (value === null || value === undefined) memory.delete(key);
    else memory.set(key, String(value));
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
