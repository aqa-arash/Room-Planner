import { $, h } from './dom.js';

let timer;
export function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($('toast').hidden = true), 3500);
}

/** Modal with optional body and text prompt. `onOk` receives the typed value. */
export function ask({ title, body, ok = 'OK', value, onOk = () => {}, cancel = true }) {
  const modal = $('modal');
  const input = value === undefined ? null : h('input', { maxLength: 60, value, required: true, 'aria-label': title });
  const form = h('form', {
    onsubmit: (e) => {
      e.preventDefault();
      if (input && !input.value.trim()) return;
      modal.close();
      onOk(input?.value.trim());
    },
  },
  h('h2', {}, title),
  typeof body === 'string' ? h('p', {}, body) : body,
  input,
  h('div', { class: 'row spaced pad' },
    cancel ? h('button', { type: 'button', onclick: () => modal.close() }, 'Cancel') : h('span'),
    h('button', { class: /^(Delete|Remove|Clear)/.test(ok) ? 'primary danger' : 'primary' }, ok)));
  modal.replaceChildren(form);
  modal.showModal();
  input?.select();
}
