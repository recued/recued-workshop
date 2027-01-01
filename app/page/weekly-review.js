/** Business health in the local Manager. Historical activity and today's
 * outstanding work have different sources and must never be added up. */
import { h, button } from './ui.js';
import { staff } from './dashboard-setup.js';
import { staffLink } from './apps-setup.js';

const note = text => h('p', { class: 'help' }, text);
const number = value => value.toLocaleString();
const coverage = {
  limited: 'Older actions may have dropped out of the log.',
  new: 'The app was installed after this period began.',
  unknown: 'There is too little history to confirm the start of this period.',
};
const written = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const label = period => written.formatRange(new Date(period.from), new Date(period.to));
const recorded = period => number(period.total) + (period.coverage === 'recorded' ? '' : '+');
function comparison({ recent, previous, change, activity }) {
  const trend = change === null ? 'Partial history · No comparison' : change === 0 ? 'Same number of actions' :
    number(Math.abs(change)) + (change > 0 ? ' more' : ' fewer') + ' than the previous week';
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
  const peak = Math.max(...recent.days, 1);
  const bars = recent.coverage === 'recorded' && h('div', { class: 'wm-week-bars' },
    recent.days.map((count, i) => {
      const day = new Date(recent.from + 'T00:00:00Z');
      day.setUTCDate(day.getUTCDate() + i);
      const bar = h('i');
      bar.style.height = (count / peak * 100) + '%';
      return h('div', {}, h('b', {}, number(count)),
        h('span', { class: 'wm-week-column', 'aria-hidden': 'true' }, bar), h('span', {}, weekday.format(day)));
    }));
  const count = (n, period) => period.coverage === 'recorded' ? number(n) : n ? number(n) + '+' : '—';
  return [
    h('div', { class: 'wm-split' }, h('div', {}, h('strong', { class: 'wm-week-total' },
      recorded(recent) + (recent.total === 1 && recent.coverage === 'recorded' ? ' recorded action' : ' recorded actions')),
    note(label(recent))), h('div', {}, h('strong', {}, trend), note(label(previous) + ' · ' + recorded(previous) + ' recorded'))),
    bars,
    change === null && note([...new Set([coverage[recent.coverage], coverage[previous.coverage]])].filter(Boolean).join(' ') +
      ' A + marks a minimum. A dash means no confirmed count.'),
    activity.length > 0 && h('details', { class: 'wm-work' }, h('summary', {}, 'Activity by type'),
      h('table', { class: 'wm-week-table' },
        h('thead', {}, h('tr', {}, ['Actions', 'Last 7 days', 'Previous 7'].map(text => h('th', { scope: 'col' }, text)))),
        h('tbody', {}, activity.map(item => h('tr', {}, h('th', { scope: 'row' }, item.name),
          h('td', {}, count(item.recent, recent)), h('td', {}, count(item.previous, previous))))))),
  ];
}

function workNow(view, { open, review, history, visit }) {
  const tasks = [], missing = [];
  const add = (rank, name, title, detail, control) => tasks.push({ rank,
    row: h('div', { class: 'wm-task' }, h('strong', {}, name),
      h('div', {}, h('strong', {}, title), note(detail)), control) });
  const docs = view.register;
  if (!docs) missing.push('Document register');
  else for (const [key, name, suggestion, rank, action] of [
    ['overdue', 'Overdue invoices', 'Check for a payment before following up.', 1, 'View overdue invoices'],
    ['revise', 'Changes requested', 'Review the reply before preparing a revision.', 1, 'Review changes'],
    ['pending', 'Owner approvals', 'Read each request and decide whether to issue it.', 2, 'Review approvals'],
    ['bill', 'Approved and ready to invoice', 'Check that the work is ready to bill.', 2, 'View approved work'],
    ['expired', 'Expired review links', 'Check whether the customer still needs a copy.', 3, 'Review expired links'],
  ]) if (docs[key]) add(rank, 'Documents', name + ' · ' + number(docs[key]), suggestion,
    button(action, key === 'pending' ? review : () => history(key)));
  const inbox = view.handoffs, receiver = view.apps.find(item => item.id === inbox?.app);
  if (inbox?.open && receiver?.port) add(inbox.expiring ? 1 : 3, receiver.name, 'Pending prospects · ' + number(inbox.open),
    inbox.expiring ? number(inbox.expiring) + ' expire within two hours. Review those first.' : 'Check who should review each handoff.',
    staffLink(receiver));
  else if (view.marketing && !inbox) missing.push('Prospect inbox');
  for (const app of view.apps) {
    const { report, name } = app;
    if (!report) continue;
    const hand = report.shifts?.handovers;
    if (report.tracking && !hand) missing.push(name + ' handovers');
    if (hand?.open) add(hand.escalated ? 1 : 3, name, 'Open handovers · ' + number(hand.open),
      number(hand.escalated) + ' escalated · ' + number(hand.unassigned) + ' unassigned. Agree who will take the next step.',
      button('Check handovers', () => open(app, 'dashboard')));
    for (const list of report.lists) {
      if (list.issue) { missing.push(name + ' · ' + list.label); continue; }
      for (const metric of list.metrics) if (metric.count && metric.suggestion)
        add(metric.priority ?? 4, name, metric.name + ' · ' + number(metric.count), metric.suggestion, staff(report, list, app.port));
    }
    if (report.care?.backup) add(5, name, 'Backup needs attention',
      'Check your last verified copy before making changes.', button('Check backups', () => visit('backups')));
  }
  tasks.sort((a, b) => a.rank - b.rank);
  return [
    h('h3', {}, 'What could slip through'),
    note('Open work right now, including earlier weeks. Lists can overlap. Check the original app before acting.'),
    missing.length > 0 && note('Unavailable in this snapshot · ' + missing.join(', ')),
    tasks.length ? h('div', { class: 'wm-panel' }, tasks.slice(0, 4).map(t => t.row)) : note('No suggestions from the available counts.'),
    tasks.length > 4 && h('details', { class: 'wm-more' }, h('summary', {}, 'Show all other suggestions'),
      h('div', { class: 'wm-panel' }, tasks.slice(4).map(t => t.row))),
  ];
}

export function weeklyReview(view, actions) {
  const apps = view.apps.filter(app => app.report);
  return h('section', { class: 'wm-stack', 'aria-label': 'Business health' },
    h('div', {}, h('h3', {}, 'Last seven complete days'),
      note('Local time · ' + view.zone + '. Each action is a step recorded by Workshop. One job can have several steps.')),
    h('div', { class: 'wm-apps' }, apps.map(({ name, report }) => {
      const weekly = report.shifts?.weekly;
      return h('section', { class: 'wm-panel wm-week' }, h('h3', {}, name), weekly ? comparison(weekly) :
        note(!report.tracking ? 'This app has no local activity log.' :
          !report.shifts ? 'Activity unavailable. Check local storage.' : 'No activity log saved here yet.'));
    })),
    workNow(view, actions));
}
