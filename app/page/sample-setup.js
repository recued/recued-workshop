/** Solo edits stay inside the sample. Starting a separate exercise
 * sends only fixed choices or the explicitly reviewed blank template. */
import { h, button, sheet, icon } from './ui.js';
import { readTable } from './blocks/roster.js';
import { day, move } from './blocks/register-clock.js';
import { calculatePrice } from './pricing.js';
import { rehearsalChoice, rehearsalDetails } from '../../shared/sample/rehearsal.js';
import { explore } from '../../shared/sample/studio.js';

let send;
export function practiceChannel(call) { send = call; }

async function together(id, trade, style) {
  let custom;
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
    const data = await send(action === 'start' ? { action, id, trade, custom } : { action, room, revision: seen, choice });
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
    const preview = h('div', { class: 'form' });
    const use = h('input', { type: 'checkbox' });
    const service = h('select', { 'aria-label': 'Service to share' },
      style.menu?.services.map((item, i) => h('option', { value: String(i) }, item.name)),
      style.form && h('option', { value: 'form' }, 'Form price · ' + style.form.service));
    const draw = () => {
      custom = undefined;
      preview.replaceChildren();
      if (!use.checked) return;
      custom = rehearsalChoice(style, id, trade, service.value);
      const details = rehearsalDetails(custom, calculatePrice);
      if (style.menu) preview.append(service);
      preview.append(h('strong', {}, 'Shared with the practice device'), help(details.business), help(details.title),
        help(details.question), help(details.summary), help('Only use fictional or non-sensitive information. Answers and other services stay here.'));
    };
    use.onchange = service.onchange = draw;
    body.append(h('p', {}, 'Practise a handoff with fictional records. Use the standard exercise or rehearse a service request.'),
      h('label', { class: 'field check' }, use, h('span', {}, 'Use my sample business and form')), preview,
      help('Use a trusted Wi-Fi network. The code opens an unencrypted practice page for one device for up to 15 minutes. It gives no access to your business. Closing this panel ends practice.'),
      button('Create practice code', () => turn('start'), { kind: 'main' }), button('Cancel', close));
    return body;
  });
  end();
}

export function sampleBusiness(initial, start) {
  const dialog = h('dialog', { class: 'lab-host', 'aria-label': 'Sample business' });
  document.body.append(dialog);
  const leave = explore(dialog, { h, icon, tools: { readTable, calculatePrice, day, move }, initial, together: send && together,
    pictures: ['/practice-portrait.jpg', '/practice-wide.jpg'], exit: () => dialog.close(),
    start: start && (choice => { dialog.close(); start(choice); }) });
  dialog.addEventListener('close', () => { leave(); dialog.remove(); }, { once: true });
  dialog.showModal();
}
