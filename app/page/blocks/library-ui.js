/** Controls shared by the event library and the staff directory. */
import { button, h, note, working } from '../ui.js';

export const help = (message) => h('p', { class: 'help' }, message);
export const row = (...items) => h('div', { class: 'row' }, items);
export const field = (label, input) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), input);
export const agree = (label, yes) => h('label', { class: 'field check' }, yes, h('span', {}, label));
export const check = () => h('input', { type: 'checkbox', required: true });
export const action = (label, task, kind = 'plain', props = {}) => {
  const el = button(label, () => working(el, async () => {
    try { await task(); } catch (err) { note(err.message, 'danger'); }
  }), { kind, ...props });
  return el;
};
