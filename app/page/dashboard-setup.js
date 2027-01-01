/** A point-in-time view for the owner. Links still open under the staff
 * browser's own identity. The report has no controls for changing work. */
import { button, h, sheet } from './ui.js';

const help = (...parts) => h('p', { class: 'help' }, parts);
const row = (...parts) => h('div', { class: 'row' }, parts);
const stack = (...parts) => h('div', { class: 'owner-stack' }, parts);
const section = (title, ...parts) => h('section', { class: 'owner-stack' }, h('h3', {}, title), parts);
const main = { kind: 'main' };

export function staff(report, list, port) {
  const path = '/#/' + [report.layout, list.screen].map(encodeURIComponent).join('/');
  const origin = port ? 'http://127.0.0.1:' + port : '';
  const href = origin + path + '?overview=' + encodeURIComponent(list.tab ?? '');
  return h('a', { class: 'button plain', href, target: '_blank', rel: 'noopener noreferrer' }, list.action);
}

function activity(shifts) {
  if (!shifts) return section('Daily activity', help('Unable to read shift history. Counts and handovers are unavailable.'));
  const { counts, activity, limited } = shifts;
  const count = (values, day) => values[day].toLocaleString() + (limited[day] ? '+' : '');
  const line = (name, values) => h('tr', {}, h('th', { scope: 'row' }, name),
    h('td', {}, count(values, 'today')), h('td', {}, count(values, 'yesterday')));
  return section('Daily activity',
    h('table', { class: 'owner-days', 'aria-label': 'Recorded activity' },
      h('thead', {}, h('tr', {}, ['Staff actions', 'Today', 'Yesterday'].map(name => h('th', { scope: 'col' }, name)))),
      h('tbody', {}, activity.map(item => line(item.name, item))), h('tfoot', {}, line('Total recorded', counts))),
    !activity.length && help('No tracked actions saved for today or yesterday.'),
    (limited.today || limited.yesterday) && help('A + marks a minimum. Older actions may have dropped out of the saved history.'),
    help('Counts include staff actions recorded by this copy of Workshop. One record may have several actions.'));
}

function snapshot(report, controls) {
  const { shifts, lists, training, care } = report;
  const notes = shifts?.handovers;
  const connect = lists.some(list => list.issue === 'connect');
  const unavailable = lists.some(list => list.issue === 'unavailable');
  const actions = [];
  const detail = (title, text) => h('div', {}, h('strong', {}, title), typeof text === 'string' ? help(text) : text);
  const add = (priority, title, text, link) => actions.push({ priority, details: detail(title, text), link });
  if (report.connection !== 'ok') add(0, 'Live work is unavailable', 'Check the connection, then refresh the dashboard.', controls.connection);
  if (connect) add(0, 'Connect to check live work', 'Use your Recued owner connection to read current counts.', controls.connect);
  if (unavailable) add(0, 'A list could not be checked', 'Refresh to try again. Check app access if this continues.', controls.access);
  if (!shifts) add(0, 'Shift history could not be read', 'Check local storage before restarting Workshop.', controls.health());
  if (notes?.open) {
    const links = notes.sources.map(source => staff(report, source));
    add(notes.escalated ? 1 : 3, notes.open + (notes.open === 1 ? ' open handover' : ' open handovers'),
      [notes.escalated && notes.escalated + ' escalated', notes.unassigned && notes.unassigned + ' without an owner',
        notes.snoozed && notes.snoozed + ' snoozed', 'Open Shift desk to review the notes.'].filter(Boolean).join(' · '), row(links));
  }
  for (const list of lists) {
    const items = list.metrics?.filter(m => m.suggestion).sort((a, b) => a.priority - b.priority);
    if (!items?.length) continue;
    actions.push({ priority: items[0].priority, link: staff(report, list),
      details: items.map(m => detail(m.name + ' · ' + m.count.toLocaleString(), m.suggestion)) });
  }
  if (!care || care.pending || care.warnings.length) add(5, 'Business health', !care ? 'Unable to check backups and background work.' :
    stack(care.pending && help('Check the last Recued update.'), care.warnings.map(w => help(w))), controls.health());
  if (training?.unfinished) add(6, 'Team training', training.unfinished + ' of ' + training.total + ' staff accounts have training left.', controls.team);
  if (!training) add(6, 'Team readiness unavailable', 'Review team access and training.', controls.team);
  actions.sort((a, b) => a.priority - b.priority);
  const total = (name, value, detail) => h('div', { class: 'owner-total' }, help(name), h('strong', {}, value ?? '—'), help(detail));
  const recorded = shifts && shifts.counts.today.toLocaleString() + (shifts.limited.today ? '+' : '');
  const checked = lists.filter(l => !l.issue).length;
  const when = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZone: report.zone, timeZoneName: 'short' }).format(report.at);
  return [
    h('div', { class: 'owner-head' }, stack(h('strong', {}, controls.name), help('Checked ', when)), controls.refresh),
    h('div', { class: 'owner-totals' },
      total('Today', recorded, 'Staff actions'),
      total('Handovers', notes?.open, 'Still open'),
      total('Live lists', checked + ' of ' + lists.length, 'Checked')),
    section('Suggested next steps', actions.length ? actions.map(({ details, link }) =>
      h('div', { class: 'owner-action' }, stack(details), link)) :
      help('No issues flagged by these checks. Review the current lists for other work.')),
    h('div', { class: 'owner-columns' }, section('Current work', lists.map(list =>
      h('div', { class: 'owner-list' }, h('strong', {}, list.label),
        list.issue ? help(list.issue === 'connect' ? 'Connect to see counts.' : 'Unavailable') :
          list.metrics.map(m => h('div', { class: 'owner-metric' }, h('span', {}, m.name), h('strong', {}, m.count.toLocaleString()))),
        staff(report, list))),
      help('Some counts overlap. Staff links use the permissions of the account paired in this browser.')),
    activity(shifts)),
    help('Refresh for changes. Counts are a snapshot. Opening a list leaves the work unchanged.'),
  ];
}

export async function ownerDashboard({ ask, asked, reason, refuse, reveal, visit, team, name }) {
  const next = await sheet('Owner dashboard', close => {
    const box = h('div', { class: 'owner-stack owner-report' });
    const status = h('p', { role: 'status', class: 'help' }), content = stack();
    let loading = false;
    const check = async (connect = false) => {
      if (loading) return;
      loading = true;
      status.textContent = 'Checking activity and current work…';
      content.replaceChildren();
      try {
        const got = await (connect ? asked : ask)('/dashboard', { connect });
        if (!box.isConnected) return;
        if (!got.ok) {
          if (got.why === 'closed') { close(); refuse(got); return; }
          status.textContent = got.why === 'left' ? 'Connection cancelled. Refresh for the local report.' : reason(got);
          content.append(refresh);
          return;
        }
        const go = (label, task) => button(label, () => close(task));
        status.textContent = '';
        content.replaceChildren(...snapshot(got.report, { name, refresh,
          connect: button('Connect to Recued', () => check(true), main),
          connection: go('Check connection', () => visit('status')),
          access: go('Manage access', () => reveal('People and screens')),
          health: () => go('Review business health', () => reveal('Business health and backups')),
          team: go('Team readiness', team),
        }));
      } finally { loading = false; }
    };
    const refresh = button('Refresh', () => check());
    box.append(status, content);
    void check();
    return box;
  }, { wide: true });
  if (next) await next();
}
