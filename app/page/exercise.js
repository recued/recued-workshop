/** Sample turns are shared by the setup computer and a paired browser.
 * Only a step number and an option index can be submitted. */
import { button, h, icon, working } from './ui.js';

export const exercise = (task, submit, secondary = [], finish = 'You can repeat the exercise or return to your opening checklist.') => {
  const { step, index, completed, total, title } = task;
  const hint = h('p', { class: 'exercise-hint', role: 'status' });
  const history = h('ol', { class: 'exercise-history' }, completed.map((text) => h('li', {}, icon('check'), text)));
  const frame = h('section', { class: 'exercise', 'aria-label': 'Guided training' },
    h('div', { class: 'row' }, h('strong', { class: 'chip accent' }, 'Training only'), h('span', { class: 'help' }, 'Sample data · Nothing sent or saved to your business')),
    h('h3', {}, title), h('progress', { max: total, value: index, 'aria-label': 'Training progress' }), history);
  if (!step) {
    frame.append(h('strong', {}, 'Training complete'), h('p', { class: 'help' }, finish));
    return frame;
  }
  const choices = step.options?.map((text) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'sample-option' }), text));
  const advance = button(step.action, () => working(advance, async () => {
    const choice = choices?.findIndex((option) => option.firstChild.checked);
    if (choice === -1) { hint.textContent = 'Choose an answer to continue.'; return; }
    const result = await submit({ action: 'advance', id: task.id, index, choice });
    if (result?.hint) hint.textContent = result.hint;
  }), { kind: 'main' });
  frame.append(h('div', { class: 'exercise-turn' },
    h('span', { class: 'chip' }, (index + 1) + ' of ' + total),
    h('strong', {}, step.role), step.screen && h('span', { class: 'help' }, '· ' + step.screen)),
  h('h3', {}, step.title), h('p', {}, step.detail));
  if (step.photos) frame.append(h('div', { class: 'sample-images' }, step.photos.map((i) => h('img', {
    src: i ? './practice-wide.jpg' : './practice-portrait.jpg', alt: i ? 'Sample wider photo' : 'Sample portrait' }))));
  if (choices) frame.append(h('div', { class: 'sample-options', role: 'radiogroup', 'aria-label': step.title }, choices));
  frame.append(hint, h('div', { class: 'row' }, advance, secondary));
  return frame;
};
