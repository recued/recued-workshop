import { journey } from '../../shared/sample/welcome.js';
import { button, h, icon } from './ui.js';
import { launchGuide } from '../../shared/sample/launch.js';

const help = text => h('p', { class: 'help' }, text);
const row = (...parts) => h('div', { class: 'row' }, parts);
const signals = {
  seen: 'A matching action appeared in the local log. It might be someone else’s work.',
  none: 'No matching action is visible since you started. Check the original before trying again.',
  limited: 'Only part of the activity log is available. Check the original.',
  unavailable: 'Could not read local activity. Check the original before trying again.',
  manual: 'Confirm this task directly in the app. There is no matching activity log.',
};

export function launchSetup({ state, ask, reason, refuse, review, accounts }) {
  const guide = launchGuide(state.kit.id);
  if (!guide || !state.firstAction) return;
  const title = h('summary'), body = h('div', { class: 'day-help' }), status = h('p', { role: 'status' });
  const box = h('details', { class: 'day-fold launch-guide' }, title, body, status);
  const update = stage => { title.textContent = 'Go live · ' + (stage === 'done' ? 'First task confirmed' :
    stage === 'verify' ? 'Check your first result' : 'Your first real task'); };
  update(state.firstAction);
  let busy = false, snapshot;
  const read = () => request('read');
  const refresh = () => button('Refresh guide', read);
  const confirm = (label, choice, action) => {
    const tick = h('input', { type: 'checkbox' });
    const next = button(choice, () => { if (tick.checked) void request(action); }, { kind: 'main', disabled: true });
    tick.onchange = () => { next.disabled = !tick.checked; };
    return h('div', { class: 'form' }, h('label', { class: 'field check' }, tick, h('span', {}, label)), row(next));
  };
  async function request(action) {
    if (busy) return;
    busy = true;
    status.textContent = 'Checking…';
    const got = await ask('/launch', { action, version: snapshot?.version, confirmed: action !== 'read' });
    busy = false;
    if (!box.isConnected) return;
    if (!got.ok || !got.progress) {
      if (got.why === 'closed') return refuse(got);
      status.textContent = reason(got);
      body.replaceChildren(row(button('Open device checks', review), refresh()));
      return;
    }
    status.textContent = '';
    snapshot = got.progress;
    draw();
  }
  function draw() {
    const { stage, signal, connected, completed, staffChecked } = snapshot;
    update(stage);
    const restart = h('details', {}, h('summary', {}, 'Start the guide again'),
      confirm('Reset guidance only. All real work stays in the app.', 'Reset guide', 'reset'));
    const intro = [journey(h, 'Go live'), h('strong', { class: 'launch-name' }, state.kit.name + ' · ' + guide.title)];
    const disconnected = !connected && h('p', { class: 'banner warning' }, icon('warn'),
      'Reconnect to Recued and refresh the guide before continuing.');
    const step = (number, heading, ...items) => h('section', { class: 'launch-step' },
      h('span', { class: 'launch-number' }, number), h('div', { class: 'part' }, h('h3', {}, heading), items));
    if (stage === 'prepare') {
      const checks = h('ul', { class: 'launch-checks' },
        [[connected, connected ? 'Recued connected' : 'Check the Recued connection'],
          [staffChecked, staffChecked ? 'Paired staff device tested' : 'Test a paired staff device']].map(([ok, label]) =>
          h('li', { class: ok ? 'ok' : 'need' }, icon(ok ? 'check' : 'waiting'), label)));
      body.replaceChildren(...intro, step('1', 'Check the setup', checks,
        help('Run readiness checks and test a paired staff browser. Results last 15 minutes. Check other devices and customer links you plan to use.'),
        row(button('Open device checks', review, { kind: staffChecked ? 'plain' : 'main', icon: 'devices' }),
          button('Review people and roles', accounts)),
        help('Confirm you have access to do this work. This guide never changes permissions.'),
        disconnected || (staffChecked && confirm('I checked readiness, permissions and the devices I need.', 'Begin first task', 'begin'))),
        row(refresh(), help('Next, complete one real task and check the result.')));
    } else if (stage === 'verify') {
      body.replaceChildren(...intro,
        step('2', 'Work in your staff app', h('p', { class: 'banner warning' }, icon('warn'),
          'This is real work. Use your paired device. Save once and check any pending approvals.'), h('p', {}, guide.work),
          connected && row(h('a', { href: state.staff_url, rel: 'noopener noreferrer', target: '_blank', class: 'button main' }, 'Open staff app'))),
        step('3', 'Check the result', h('p', {}, guide.verify), help(signals[signal]), row(refresh()),
          disconnected || confirm('I checked the result in the app.', 'Confirm first result', 'finish')), restart);
    } else {
      body.replaceChildren(...intro, h('p', { class: 'launch-done' }, icon('check'),
        'Confirmed by you on ' + new Date(completed).toLocaleString() + '.'),
        help('You can check devices again any time. Workshop Manager shows activity in the weekly review.'), restart);
    }
  }
  box.ontoggle = () => { if (box.open) void read(); };
  return { box, refresh: () => { if (box.open && snapshot?.stage === 'prepare') void read(); } };
}
