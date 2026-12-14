// The invite and reminder emails (spec 6.4): the admin sends them from their own mail app, so
// each is one mailto link with the recipients in Bcc. No DOM, so Node tests can import it.
// Adapted from Secret Substation's reminders.js.

// Past about this many characters a mailto link gets unreliable, so the button turns into a note
// and the admin copies the addresses and the message instead.
export const MAILTO_MAX = 2000;

// A mail link with the recipients in Bcc; every part is encoded (the commas between addresses stay).
export function mailtoFor({ bcc, subject, body }) {
  const to = (bcc || []).map(encodeURIComponent).join(',');
  return `mailto:?bcc=${to}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// The saved message with each {link} replaced by the survey's link.
export const inviteText = (template, link) => String(template).split('{link}').join(String(link));

export const mailtoTooLong = (href) => href.length > MAILTO_MAX;
