// Shows a one-time code (an admin's setup code) in a modal dialog drawn like the confirm
// (STYLE.md, Confirm), with Copy and Close. It is not a confirm: nothing is asked, so there is
// no warning button, and the code is only shown here, once.
//
//   await showCode({ title: 'Setup code for "Ann"', message: 'Give this code to Ann. ...', code: 'ABCD2345' });
import { h, btn, copyText } from './dom.js';
import { dialogBox, openDialog } from './confirm.js';

export function showCode({ title, message, code } = {}) {
  let copied;
  const close = h('button', { class: 'btn', type: 'button', autofocus: true, onClick: () => dialog.close() }, 'Close');
  const dialog = dialogBox('showCode', 'code', { title, message, code }, (n) => {
    copied = h('span', { class: 'note', id: `code-copied-${n}`, role: 'status' });
    return [
      h('p', { class: 'setup-code' }, code),
      h('div', { class: 'tools' },
        copied,
        btn('Copy', async () => {
          copied.textContent = (await copyText(code)) ? 'Copied.' : 'Could not copy. Select the code and copy it.';
        }),
        close),
    ];
  });
  return openDialog(dialog, close);
}
