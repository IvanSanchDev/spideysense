// Asks before anything that cannot be undone (STYLE.md, Confirm), as the Tk kit's confirm
// window does: a modal <dialog> drawn as a panel, the question in its band (naming what it acts
// on, never a bare "Confirm"), what will happen under it, then the action's button (red, a
// warning) and Cancel at the right end. The keyboard starts on Cancel, so a stray Enter answers
// Cancel; Escape, Cancel and closing the dialog any other way answer false. Only the action's
// button answers true.
//
//   const yes = await confirmAction({
//     title: 'Delete "Weekly notes"?',
//     message: 'The note is deleted for everyone. This cannot be undone.',
//     confirmLabel: 'Delete',
//   });
//   if (yes) ...
import { h } from './dom.js';

let opened = 0; // numbers each dialog's ids, so two never share one

// The scaffold the dialogs share (this one, code-dialog.js and image-dialog.js). dialogBox checks
// the texts of the function `name` (each a non-empty string), then builds a <dialog> drawn as a
// panel: the title in its band, the message under it (left out when `texts` has no message), then
// what parts(n) builds (n numbers this dialog's ids, which start with `prefix`). openDialog shows
// it as a modal with the focus on `start` and resolves with answer() once it closes, however it
// closed; the browser gives the focus back to what had it before.
export function dialogBox(name, prefix, texts, parts) {
  for (const [key, value] of Object.entries(texts)) {
    if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${name}(): ${key} is required`);
  }
  opened += 1;
  const titleId = `${prefix}-title-${opened}`;
  const messageId = 'message' in texts ? `${prefix}-message-${opened}` : null;
  return h('dialog', { class: 'confirm', 'aria-labelledby': titleId, 'aria-describedby': messageId },
    h('div', { class: 'band' }, h('h2', { class: 'band-title', id: titleId }, texts.title)),
    h('div', { class: 'panel-body' },
      messageId && h('p', { class: 'confirm-message', id: messageId }, texts.message),
      parts(opened)));
}

export function openDialog(dialog, start, answer = () => undefined) {
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(answer());
    });
    document.body.append(dialog);
    dialog.showModal();
    start.focus();
  });
}

// `typed` (optional) is a text the person must type before the action's button works, for what
// is hard to take back (deleting a survey that has answers). The box is trimmed and compared exactly.
export function confirmAction({ title, message, confirmLabel, typed } = {}) {
  let answer = false;
  const close = (value) => {
    answer = value;
    dialog.close();
  };

  // Buttons of type "button": nothing here submits, so Enter only presses the focused button.
  const action = h('button', { class: 'btn warning', type: 'button', disabled: Boolean(typed), onClick: () => close(true) }, confirmLabel);
  const typedBox = typed && h('input', { class: 'field', type: 'text', 'aria-label': 'Type the title to confirm', placeholder: typed, autocomplete: 'off',
    onInput: (event) => { action.disabled = event.target.value.trim() !== typed; } });
  const cancel = h('button', { class: 'btn', type: 'button', autofocus: true, onClick: () => close(false) }, 'Cancel');
  const dialog = dialogBox('confirmAction', 'confirm', { title, message, confirmLabel }, () => [typedBox, h('div', { class: 'tools' }, action, cancel)]);
  return openDialog(dialog, cancel, () => answer);
}
