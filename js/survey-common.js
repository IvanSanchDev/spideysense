// Small helpers the admin tabs and the survey pages share: the words for a refused call, the
// short dates, and the survey states.
export const STATE_WORDS = { draft: 'Draft', open: 'Open', closed: 'Closed' };

const pad = (n) => String(n).padStart(2, '0');

// MM/DD/YY in the browser's time zone, from the ISO time the Worker stores.
export function shortDate(iso) {
  const d = new Date(iso);
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${pad(d.getFullYear() % 100)}`;
}

// MM/DD/YY h:mm AM or PM, in the browser's time zone.
export function shortDateTime(iso) {
  const d = new Date(iso);
  const hour = d.getHours() % 12 || 12;
  return `${shortDate(iso)} ${hour}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

const FIELD_WORDS = {
  title: 'The title is missing or too long.',
  intro: 'The intro is too long.',
  inviteSubject: 'The subject is missing or too long.',
  inviteMessage: 'The message is missing or too long.',
  showAs: 'The votes display is not right.',
  display: 'The display is not right.',
  personIds: 'The people changed. Try again.',
  bankId: 'That bank is no longer there.',
  // A question's picture the Worker no longer holds (a list's questions[i].imageId keeps "One of
  // the questions is not right.").
  imageId: 'That picture is no longer there. Add it again.',
  // A survey background that is not a built-in this Worker knows or a picture it still holds.
  background: 'That background is no longer there. Pick another.',
};

const CONFLICT_WORDS = {
  not_draft: 'The survey is not a draft any more.',
  not_open: 'The survey is not open.',
  not_closed: 'The survey is not closed.',
  closed: 'The survey is closed.',
  empty: 'Add a question and a person first.',
  answered: 'Someone who answered cannot be taken out.',
  confirm: 'The title typed did not match.',
  demo_exists: 'Demo answers are already there.',
  anonymous: 'Answers on an anonymous survey cannot be cleared.',
};

export const PICTURE_GONE = FIELD_WORDS.imageId;
// For a failure with no better words.
export const SOMETHING_WRONG = 'Something went wrong. Try again.';

// What a failed Worker answer says, in plain words. `words` gives one area its own wording (the
// Roster and the Question banks tabs): `forbidden`, `not_found` and `too_large` a text each,
// `fields` (with `invalid`, for a field it does not name) the words for an invalid field, and
// `reasons` the words for a conflict's reason. Each one given replaces the survey wording below.
export function problemText(res, words = {}) {
  if (res.status === 0) return 'Could not reach the server.';
  const field = res.data && res.data.field;
  const reason = res.data && res.data.reason;
  switch (res.error) {
    case 'unauthorized': return 'Your sign-in ended. Sign in again.';
    case 'forbidden': return words.forbidden || 'Only admins can do that.';
    case 'not_found': return words.not_found || 'That survey is no longer there.';
    case 'too_large': return words.too_large || 'That is too large.';
    case 'invalid':
      if (words.fields) return words.fields[field] || words.invalid || `The ${field || 'value'} is not right.`;
      if (String(field).startsWith('questions')) return 'One of the questions is not right.';
      return FIELD_WORDS[field] || `The ${field || 'value'} is not right.`;
    case 'conflict': return (words.reasons || CONFLICT_WORDS)[reason] || 'That could not be done right now.';
    default: return SOMETHING_WRONG;
  }
}

// The pages a survey link opens (the survey, the presenter screen, the deck) say so when the code
// is not a survey's.
export const LINK_NOT_RIGHT = 'This survey link is not right.';
export const NOT_OPEN_YET = 'This survey is not open yet.';
export const linkProblemText = (res) => (res.error === 'not_found' ? LINK_NOT_RIGHT : problemText(res));

// The audience as the page shows it: the made-up demo people (the Worker marks them demo) are
// left out, so lists, counts and email addresses are about real people. People removed from the
// roster while the survey was open show (as "Removed person") only when they answered, since
// their answers still count; the Worker keeps them in the audience either way.
export function realAudience(model) {
  return model.audience.filter((p) => !p.demo && (!p.removed || p.answered));
}

// The link people open to answer: this page's own address plus the survey's code.
export const surveyLink = (code) => `${location.origin}${location.pathname}#/s/${code}`;

// A stored answer as words: the option's text for a pick, the number for a rating, the text itself,
// and for Pick a person the picked name (the admin's results send the name, not the id).
export function answerWords(question, value) {
  if (question.type === 'one') return question.options[value] === undefined ? '' : question.options[value];
  if (question.type === 'many') return (Array.isArray(value) ? value : []).map((i) => question.options[i]).filter((o) => o !== undefined).join(', ');
  return String(value);
}

// "1 person", "5 people".
export const peopleCount = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;

// "12 of 30 answered", with ", including 4 demo" when demo answers count.
export const answeredText = (answered, of, demo = 0) => `${answered} of ${of} answered${demo > 0 ? `, including ${demo} demo` : ''}`;

// "12 of 30 answered": from the results when they are there (they count demo answers too, and
// say so), else from the audience list.
export function answeredWords(model) {
  const r = model.results;
  if (r) return answeredText(r.answered, r.audienceCount, r.demoCount);
  const people = realAudience(model);
  return answeredText(people.filter((p) => p.answered).length, people.length);
}
