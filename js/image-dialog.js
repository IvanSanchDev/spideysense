// Shows a question's picture full size (spec 4.4) in a modal dialog drawn like the confirm
// (STYLE.md, Confirm): the title in its band, the picture at its own size (never larger than
// --image-dialog-max-width by --image-dialog-max-height, keeping its shape), then Close. Nothing
// is asked, so there is no message and no warning button. The keyboard starts on Close; Escape,
// Close and closing the dialog any other way all close it, and the focus goes back to what opened it.
//
//   await showImage({ title: 'Picture for question 2', src: imageUrl(id), alt: 'Picture for question 2' });
import { h } from './dom.js';
import { dialogBox, openDialog } from './confirm.js';

export function showImage({ title, src, alt = '' } = {}) {
  const close = h('button', { class: 'btn', type: 'button', autofocus: true, onClick: () => dialog.close() }, 'Close');
  const dialog = dialogBox('showImage', 'image', { title, src }, () => [
    h('img', { class: 'image-dialog-picture', src, alt }),
    h('div', { class: 'tools' }, close),
  ]);
  dialog.classList.add('image-dialog');
  return openDialog(dialog, close);
}
