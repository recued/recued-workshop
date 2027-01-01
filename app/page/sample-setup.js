/** Solo edits stay inside the sample. Starting a separate exercise sends
 * only two menu choices to the owner-only practice endpoint. */
import { h, button, sheet } from './ui.js';
import { readTable } from './blocks/roster.js';
import { day, move } from './blocks/register-clock.js';
import { calculatePrice } from './pricing.js';
import { explore } from '../../shared/sample/studio.js';

let send;
export function practiceChannel(call) { send = call; }

async function together(id, trade) {
  let room, cancel, timer, seen, busy = false, finished = false;
  const end = () => {
    finished = true;
    clearTimeout(timer);
    if (room) void send({ room, action: 'end' });
  };
  const body = h('div', { class: 'form', 'aria-live': 'polite' });
  const help = text => h('p', { class: 'help' }, text);
  const stop = button('End practice', () => cancel());
  async function turn(action, choice) {
    if (busy || finished) return;
    busy = true;
    clearTimeout(timer);
    if (action === 'start') body.replaceChildren(help('Preparing your invitation…'), stop);
    const data = await send(action === 'start' ? { action, id, trade } : { action, room, revision: seen, choice });
    busy = false;
    if (data.room) room = data.room;
    if (finished) { if (data.room) end(); return; }
    if (!data.ok || !data.view) {
      body.replaceChildren(help(room ? 'The exercise ended or the connection was lost. Close this window to start again.' :
        'Open Workshop on this computer and connect to a private Wi-Fi network. You can still practise alone.'), stop);
      return;
    }
    const v = data.view;
    if (!data.joined && data.link) body.replaceChildren(h('strong', {}, v.business),
      h('p', {}, 'Scan with a second device on the same Wi-Fi. Keep both screens open.'),
      h('img', { class: 'practice-pair-image', src: data.qr, alt: 'One-use practice code' }),
      h('a', { href: data.link, rel: 'noreferrer noopener', target: '_blank' }, 'Open practice link'),
      help('Waiting for one person. If they reload, end practice and make a new code.'), stop);
    if (data.joined && (seen !== v.revision || data.conflict)) {
      seen = v.revision;
      body.replaceChildren(help(v.business + ' · ' + v.role), h('h3', {}, v.title), h('p', {}, v.text));
      if (v.photo) body.append(h('img', { class: 'practice-pair-image', src: '/practice-portrait.jpg', alt: 'Practice portrait' }));
      if (data.conflict) body.append(help('The exercise changed. Review this step again.'));
      if (!v.choices.length) body.append(help('Next turn · ' + v.turn));
      for (const item of v.choices) body.append(button(item.label, () => turn('move', item.id), { kind: 'main' }));
      body.append(help('Practice only · Nothing saved to your business'), stop);
    }
    timer = setTimeout(() => turn('read'), 1100);
  }
  await sheet('Try together', close => {
    cancel = close;
    body.append(h('p', {}, 'Practise one handoff together using fresh fictional records. Your solo changes stay here.'),
      help('Use a trusted Wi-Fi network. The code opens an unencrypted practice page for one device for up to 15 minutes. It gives no access to your business. Closing this panel ends practice.'),
      button('Create practice code', () => turn('start'), { kind: 'main' }), button('Cancel', close));
    return body;
  });
  end();
}

export function sampleBusiness(initial, start) {
  const dialog = h('dialog', { class: 'lab-host', 'aria-label': 'Sample business' });
  document.body.append(dialog);
  const leave = explore(dialog, { h, tools: { readTable, calculatePrice, day, move }, initial, together: send && together,
    pictures: ['/practice-portrait.jpg', '/practice-wide.jpg'], exit: () => dialog.close(),
    start: start && (choice => { dialog.close(); start(choice); }) });
  dialog.addEventListener('close', () => { leave(); dialog.remove(); }, { once: true });
  dialog.showModal();
}
