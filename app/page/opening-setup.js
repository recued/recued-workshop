/** Setup owns this short-lived rehearsal. An invitation only tests the
 * selected address or hands over one turn to a browser with existing access. */
import { button, copyText, h, icon, note, working } from './ui.js';
import { launchSetup } from './launch-setup.js';
import { exercise } from './exercise.js';
import { troubleshoot } from './trouble-setup.js';

const help = (...text) => h('p', { class: 'help' }, text);
const row = (...items) => h('div', { class: 'row' }, items);
const time = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const route = { local: 'Staff device', remote: 'Remote staff', customer: 'Customer link' };
const personal = (url) => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);

export const openingSetup = ({ state, ask, asked, reason, refuse, reveal, visit, load, run }) => {
  const box = h('div', { class: 'opening' });
  const list = h('div', { class: 'opening-list' });
  const check = h('details', { class: 'day-fold' }, h('summary', {}, 'Opening checklist'), list);
  const task = h('div', { class: 'day-task', 'aria-live': 'polite' });
  const code = h('div', { class: 'day-code', 'aria-live': 'polite' });
  const training = h('div', { class: 'day-training' });
  const status = h('p', { class: 'help', role: 'status' });
  let day = state.opening, current = state, health, checks, checking, problem, timer, seq = 0, saving = false;
  const remoteOn = () => current.remote?.running === true;
  const localOnly = () => personal(current.staff_url);
  const change = async (body) => {
    if (saving || !box.isConnected) return;
    clearTimeout(timer);
    saving = !!body;
    const turn = ++seq;
    const got = body ? await ask('/opening', body) : await ask('/opening?by_itself');
    if (turn !== seq || !box.isConnected) return;
    saving = false;
    if (got.hint) { schedule(); return got; }
    if (!got.ok || !got.day) {
      if (got.why === 'closed') { refuse(got); return; }
      status.textContent = got.ok ? 'Reopen setup to check this app.' : reason(got);
      if (body) void change();
      else if (day.invite || day.results.length) timer = setTimeout(() => void change(), 5000);
      return;
    }
    if (body) status.textContent = '';
    const changed = JSON.stringify(day) !== JSON.stringify(got.day);
    const devicesChanged = changed && JSON.stringify(day.results) !== JSON.stringify(got.day.results);
    const was = day.invite, previous = day.results.at(-1), index = day.task?.index;
    day = got.day;
    if (changed) {
      draw();
      if (devicesChanged) launch?.refresh();
      if (body?.action === 'invite') code.scrollIntoView({ block: 'nearest' });
      if (body?.action === 'start' || body?.action === 'advance') task.scrollIntoView({ block: 'nearest' });
      if (was && !day.invite && !body) status.textContent = (was.handoff ? day.task?.index > index : day.results.at(-1)?.at > (previous?.at ?? 0))
        ? 'Device response received.' : 'This link ended. Create another check if needed.';
    }
    schedule();
  };
  const schedule = () => {
    clearTimeout(timer);
    if (!day.invite && !day.results.length) return;
    timer = setTimeout(() => {
      if (box.isConnected) void change();
    }, day.invite ? 2000 : 30_000);
  };
  const action = (text, body, kind = 'plain') => {
    const press = button(text, () => working(press, () => change(body)), { kind });
    return press;
  };
  const invite = (kind, handoff = false) => action(handoff ? (kind === 'remote' ? 'Hand off remotely' : 'Hand off to staff')
    : kind === 'customer' ? 'Test customer link' : kind === 'remote' ? 'Test remote access' : 'Test staff device',
  { action: 'invite', kind, handoff, id: day.task?.id, index: day.task?.index });
  const drawList = () => {
    let done = 0, total = 0;
    const line = (title, info, ready, control) => {
      total++;
      if (ready) done++;
      return h('div', { class: 'plan-line ' + (ready ? 'ok' : 'need') },
        icon(ready ? 'check' : 'waiting'), h('div', {}, h('strong', {}, title), help(info)), control && row(control));
    };
    const items = checks?.items ?? [], count = items.filter((item) => item.ready).length;
    const checked = !checking && !problem && current.goes === 'ok' && !checks?.problem && !checks?.dirty && !checks?.busy && items.length > 0;
    const settings = checked ? count + ' of ' + items.length + ' settings ready' :
      checking || checks?.busy ? 'Checking…' : checks?.dirty ? 'Save your changes first.' : 'Check your choices and Recued access.';
    const device = (kind) => {
      const verified = day.results.filter((r) => r.kind === kind);
      const recent = verified.at(-1);
      const checked = kind === 'remote' ? verified.some((r) => r.mobile) : kind === 'customer' ? !!recent?.other : !!recent;
      const message = kind === 'customer' ? 'Open the test page from another device.' :
        kind === 'remote' ? 'Turn off Wi-Fi on a paired phone to test mobile data.' :
        localOnly() ? 'Use this computer in a paired browser.' : 'Test a browser already paired under People and screens.';
      const summary = verified.map((r) => [r.label, r.name, r.role, r.screens && r.screens + (r.screens === 1 ? ' screen' : ' screens'),
        r.mobile && 'mobile data confirmed by tester',
        kind === 'customer' && (r.other ? 'Second device confirmed by tester' : 'Address opened'), time(r.at)].filter(Boolean).join(' · '));
      return line(route[kind], [!checked && message, ...summary].filter(Boolean).join('\n'), checked,
        !day.invite && (!recent ? invite(kind) : action('Retest ' + route[kind].toLowerCase(), { action: 'invite', kind })));
    };
    const rows = [
      line('Business settings', settings, checked && count === items.length,
        checking ? null : checks?.dirty ? button('Review preferences', () => visit('plan')) : button('Run readiness checks', run)),
      current.people.length > 0 && line('Staff permissions', 'Accounts confirmed on a device · ' + day.verified + ' of ' + current.people.length,
        day.verified === current.people.length, button('Check an account', () => trouble.choose('access'))),
      device('local'),
      remoteOn() && device('remote'),
      current.customer_url && device('customer'),
      state.maintenance && line('Workshop backup', health === undefined ? 'Check for a recent local copy.' :
        health === null ? 'Could not check backups.' : health ? 'A verified local copy is within your reminder interval.' : 'Make a new backup or preview an existing one.',
        !!health, button('Review backups', () => reveal('Business health and backups'))),
      help('Check results apply to this setup session. Device results last 15 minutes. A new browser or Home Screen app needs its own pairing.'),
    ].filter(Boolean);
    list.replaceChildren(h('div', { class: 'opening-progress' }, h('strong', {}, done + ' of ' + total + ' checks confirmed'),
      h('progress', { max: total, value: done, 'aria-label': 'Opening checks confirmed' })), ...rows);
  };
  const showInvite = (offer) => {
    const local = offer.kind === 'local' && localOnly();
    const hint = offer.kind === 'customer' ? 'Open this test from a second device. It contains no business records.' :
      local ? 'Open this check in the browser paired on this computer.' :
        (offer.kind === 'remote' ? 'Turn off Wi-Fi first. ' : '') + 'Scan with a paired browser. This code cannot sign anyone in.';
    const copy = async () => note(await copyText(offer.link) ? 'Test link copied.' : 'Could not copy the link.');
    return h('section', { class: 'day-invite' },
      h('h3', {}, offer.joined ? offer.joined + ' joined training' : route[offer.kind] + ' check'),
      offer.handoff && day.task?.step && h('p', {}, h('strong', {}, day.task.step.role), ' · ', day.task.step.title),
      offer.issue === 'role' && h('p', { class: 'banner warning' }, 'A paired account could not open this step. Check the role and permissions or try another paired browser.'),
      offer.issue === 'connection' && h('p', { class: 'banner warning' }, 'A device could not reach Recued. Check the connection and try again.'),
      offer.joined ? help('Waiting for your teammate. You can take this step back at any time.') : [
        help(hint), !local && h('img', { class: 'qr', alt: 'One-use test code', src: 'data:image/svg+xml,' + encodeURIComponent(offer.svg) }),
        row(h('a', { href: offer.link, rel: 'noopener noreferrer', target: '_blank', class: 'button plain' }, 'Open test link'), button('Copy test link', copy)),
      ],
      help('Valid once until ' + time(offer.until) + ' or until setup closes.'),
      row(action(offer.handoff ? 'Take back step' : 'Cancel device check', { action: 'cancel' }, 'quiet')));
  };
  const draw = () => {
    drawList();
    const one = day.task;
    training.replaceChildren(h('div', {}, h('strong', {}, 'Guided training'), help(day.title)),
      ...(!day.invite ? [one?.step ? action('End training', { action: 'stop', id: one.id }, 'quiet') :
        action(one ? 'Train again' : 'Start guided training', { action: 'start' })] : []));
    code.replaceChildren(...(day.invite ? [showInvite(day.invite)] : []));
    if (!one || day.invite?.handoff) task.replaceChildren();
    else task.replaceChildren(exercise(one, change, one.step?.share && !day.invite ? [
      invite('local', true), remoteOn() && invite('remote', true),
    ] : []));
  };
  check.addEventListener('toggle', () => { if (check.open) void change(); });
  const trouble = troubleshoot({ state, asked, reveal, visit, reason, refuse, load, test: (kind) => {
    check.open = true;
    if (!day.invite) void change({ action: 'invite', kind });
    else code.scrollIntoView({ block: 'nearest' });
  } });
  const launch = launchSetup({ state, ask, reason, refuse, accounts: () => reveal('People and screens'),
    review: () => { check.open = true; focus(check.querySelector('summary')); } });
  if (launch) box.append(launch.box);
  box.append(training, task, code, status, check, trouble.section);
  draw();
  schedule();
  const focus = element => {
    element.tabIndex = -1;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: 'center' });
  };
  return { box, practice: () => focus(training), fix: () => {
    trouble.section.open = true;
    focus(trouble.section.querySelector('summary'));
  }, update: (report) => {
    ({ checks, checking, problem } = report);
    if (current.goes !== report.latest.goes) launch?.refresh();
    current = report.latest;
    health = report.health;
    drawList();
  } };
};
