// The survey page's Invite panel (spec 6.4): the survey link with Copy link, its QR code, the
// subject and message texts (saved per survey on change), and the email buttons. Email everyone
// and Remind who has not answered are mailto: links with the people in Bcc, sent from the
// admin's own mail app; the app sends nothing. A link longer than MAILTO_MAX turns into a note,
// and Copy addresses and Copy message do the job instead. The boxes are built once; draw() only
// refreshes the buttons and notes, so a poll never disturbs what is being typed.
import { h, fill, panel, btn, noteBox, copyText } from './dom.js';
import { INVITE_SUBJECT_MAX, INVITE_MESSAGE_MAX } from './limits.js';
import { qrOrNote } from './qr.js';
import { mailtoFor, inviteText, mailtoTooLong } from './mailto.js';
import { problemText, realAudience, surveyLink } from './survey-common.js';

// A draft's link does not work yet, so its mail buttons wait.
const OPEN_FIRST = 'Open the survey first.';

export function invitePanel(ctx) {
  const { model, call } = ctx;
  const link = surveyLink(model.survey.code);

  const { el: notice, say } = noteBox('invite-notice');
  const linkNote = h('span', { class: 'note', id: 'link-note' });
  const mailBox = h('div', { class: 'tools' });

  async function copy(value, done) {
    const ok = await copyText(value);
    say(ok ? done : 'Could not copy. Select the text and copy it.', ok ? '' : 'warning');
  }

  const linkBox = h('input', { class: 'field', type: 'text', readonly: true, 'aria-label': 'Survey link', 'aria-describedby': 'link-note', value: link });

  async function save(field, box, value) {
    say('');
    const res = await call('PATCH', `/api/surveys/${model.survey.id}`, { [field]: value });
    if (!ctx.alive()) return;
    if (!res.ok) {
      box.value = model.survey[field];
      say(problemText(res), 'warning');
      draw();
      return;
    }
    model.survey[field] = value;
  }

  const subject = h('input', { class: 'field', type: 'text', 'aria-label': 'Email subject', placeholder: 'Email subject', maxlength: INVITE_SUBJECT_MAX, autocomplete: 'off', 'aria-describedby': 'invite-notice',
    value: model.survey.inviteSubject, onInput: () => draw(), onChange: () => {
      const value = subject.value.trim();
      if (!value) {
        subject.value = model.survey.inviteSubject;
        say('Type a subject for the email.', 'warning');
        draw();
        return;
      }
      save('inviteSubject', subject, value);
    } });
  const message = h('textarea', { class: 'field area', rows: 5, 'aria-label': 'Email message', placeholder: 'Email message', maxlength: INVITE_MESSAGE_MAX, 'aria-describedby': 'invite-notice',
    onInput: () => draw(), onChange: () => {
      const value = message.value.trim();
      if (!value) {
        message.value = model.survey.inviteMessage;
        say('Type a message for the email.', 'warning');
        draw();
        return;
      }
      save('inviteMessage', message, value);
    } }, model.survey.inviteMessage);
  message.value = model.survey.inviteMessage;

  // A mail button: a real link, or (nothing to send, or too long) a disabled one with no address.
  const mailButton = (label, href, disabled, describedby) => (disabled
    ? h('a', { class: 'btn', role: 'link', 'aria-disabled': 'true', 'aria-describedby': describedby }, label)
    : h('a', { class: 'btn', href, 'aria-describedby': describedby }, label));

  function draw() {
    const s = model.survey;
    linkNote.textContent = s.state === 'draft' ? 'The link works once the survey is open.' : '';
    // Removed people have no address and get no mail: they are not in these lists at all.
    const people = realAudience(model).filter((p) => !p.removed);
    const draft = s.state === 'draft';
    const withEmail = people.filter((p) => p.email);
    const waiting = withEmail.filter((p) => !p.answered);
    const noEmail = people.filter((p) => !p.email).map((p) => p.name);
    const body = inviteText(message.value, link);
    const hrefFor = (list) => mailtoFor({ bcc: list.map((p) => p.email), subject: subject.value, body });
    const everyoneHref = hrefFor(withEmail);
    const remindHref = hrefFor(waiting);
    const tooLong = (withEmail.length && mailtoTooLong(everyoneHref)) || (waiting.length && mailtoTooLong(remindHref));
    const notes = [];
    if (draft) notes.push(OPEN_FIRST);
    if (tooLong) notes.push('Too many addresses for one email link: use Copy addresses and Copy message.');
    else if (!withEmail.length) notes.push('Nobody in the audience has an email address.');
    else if (!waiting.length) notes.push('Everyone with an email address has answered.');
    if (noEmail.length) notes.push(`No email: ${noEmail.join(', ')}`);
    const ids = ['invite-notice', ...notes.map((_, i) => `mail-note-${i}`)].join(' ');
    fill(mailBox,
      notice,
      notes.map((words, i) => h('span', { class: 'note', id: `mail-note-${i}` }, words)),
      mailButton('Email everyone', everyoneHref, draft || !withEmail.length || mailtoTooLong(everyoneHref), ids),
      mailButton('Remind who has not answered', remindHref, draft || !waiting.length || mailtoTooLong(remindHref), ids),
      btn('Copy addresses', () => copy(withEmail.map((p) => p.email).join(', '), 'Copied the addresses.'), { 'aria-describedby': ids }),
      btn('Copy reminder addresses', () => copy(waiting.map((p) => p.email).join(', '), 'Copied the addresses of those who have not answered.'), { 'aria-describedby': ids }),
      btn('Copy message', () => copy(body, 'Copied the message.'), { 'aria-describedby': ids }));
  }

  const el = panel('Invite', {},
    h('div', { class: 'tools' }, linkBox, linkNote,
      btn('Copy link', () => copy(link, 'Copied the link.'), { 'aria-describedby': 'link-note' })),
    h('div', { class: 'qr-box' }, qrOrNote(link)),
    h('div', { class: 'tools' }, subject),
    h('div', { class: 'tools' }, message),
    mailBox);
  return { el, draw };
}
