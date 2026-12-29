/** Kept separate from the staff work screen, its offline store and sender. */
import { button, h, wear, working } from './ui.js';
import { request } from './staff-request.js';
import { exercise } from './exercise.js';

const root = document.querySelector('main'), proof = location.hash.slice(1);
addEventListener('hashchange', () => { if (location.hash) location.reload(); });
history.replaceState(null, '', location.pathname);
const page = location.href;
const away = location.pathname.startsWith('/staff/');
const say = (heading, message) => root.replaceChildren(h('h1', {}, heading), h('p', {}, message));
const retry = (why) => {
  const reason = {
    expired: 'This link expired or has been used. Ask the owner to create a fresh check.',
    role: 'This role cannot take this step. Check your permissions and the screen required for this task with the owner.',
    out: 'Use the browser where you paired this device. If you haven’t paired it yet, ask the owner for a personal code.',
  };
  say('Device check incomplete', reason[why] ?? 'Check your connection to Workshop and Recued. Ask the owner to start a new check.');
};
const begin = async () => {
  wear({});
  if (!proof) return retry('expired');
  const me = await request('/api/me', undefined, 'GET');
  if (!me.ok) return retry(me.why);
  const layout = me.layouts[0]?.layout;
  wear(layout?.look ?? {});
  const mobile = h('input', { type: 'checkbox' });
  const label = h('input', { id: 'device-label', type: 'text', maxlength: 40, autocomplete: 'off', placeholder: 'Front desk tablet' });
  const join = button('Confirm this device', () => working(join, async () => {
    const response = await request('/api/training', { action: 'join', proof, page, label: label.value, mobile: mobile.checked });
    if (!response.ok) return retry(response.why);
    const turn = (task) => {
      const advance = async (body) => {
        const next = await request('/api/training', { ...body, page, seat: response.seat });
        if (!next.ok) return retry(next.why);
        if (next.hint) return next;
        if (next.task) turn(next.task);
        else say('Training step complete', next.result + '. The owner can continue in setup.');
      };
      root.replaceChildren(h('h1', {}, 'Training · ' + response.role), exercise(task, advance));
    };
    if (response.task) turn(response.task);
    else {
      say('Device confirmed', response.role + ' · ' + response.screens.join(' · '));
      root.append(h('p', {}, 'The owner can see this result in setup. You can close this tab.'));
    }
  }), { kind: 'main' });
  root.replaceChildren(h('h1', {}, layout?.name ?? 'Staff device check'),
    h('p', {}, 'Confirm that this paired browser can reach your staff screens. The owner will see your account, role, device label, connection and check time.'),
    h('div', { class: 'field' }, h('label', { for: label.id }, 'Device label (optional)'), label),
    h('p', { class: 'help' }, 'A training step uses only samples. No work will be changed.'));
  if (away) root.append(h('label', { class: 'field check' }, mobile, h('span', {}, 'I switched off Wi-Fi and am using mobile data')));
  root.append(join);
};
await begin();
