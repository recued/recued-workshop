/** The guide hands the practice window no API client, setup session or
 * business information. A new window always starts with fresh examples. */
import { h } from './ui.js';
import { day, move } from './blocks/register-clock.js';
import { calculatePrice } from './pricing.js';
import { explore } from '../../shared/sample/studio.js';

export function sampleBusiness(initial, start) {
  const dialog = h('dialog', { class: 'lab-host', 'aria-label': 'Sample business' });
  document.body.append(dialog);
  const leave = explore(dialog, { h, tools: { calculatePrice, day, move }, initial,
    pictures: ['/practice-portrait.jpg', '/practice-wide.jpg'], exit: () => dialog.close(),
    start: start && (choice => { dialog.close(); start(choice); }) });
  dialog.addEventListener('close', () => { leave(); dialog.remove(); }, { once: true });
  dialog.showModal();
}
