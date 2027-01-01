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

function workNow(view, { open, review, history, visit, decide }) {
  const data = view.suggestions;
  if (!data) return note('Refresh to check suggestions.');
  const active = [], archived = [];
  for (const item of data.items) {
    const app = view.apps.find(a => a.id === item.app);
    const next = () => {
      if (item.document) return button(item.action, item.document === 'pending' ? review : () => history(item.document));
      if (item.staff) return staffLink(app);
      if (item.list != null) return staff(app.report, app.report.lists[item.list], app.port);
      return button(item.action, () => item.page === 'backups' ? visit('backups') : open(app, item.page));
    };
    const name = app?.name ?? 'Documents';
    const choose = (label, action) => button(label, () => decide({ id: item.id, evidence: item.evidence,
      version: item.version ?? '', action }), { kind: 'quiet' });
    const saved = item.until && (item.resolved ? 'Marked resolved · Check again ' : 'Postponed until ') +
      written.format(new Date(item.until));
    const more = !data.unavailable && h('details', { class: 'wm-choice' },
      h('summary', {}, saved || 'Postpone or resolve'),
      h('div', { class: 'row' }, saved ? choose('Reopen suggestion', 'reopen') :
        [choose('Until tomorrow', 'tomorrow'), choose('For one week', 'week'), choose('Mark resolved', 'resolve')]));
    (saved ? archived : active).push(h('div', { class: 'wm-task', role: 'group', 'aria-label': name + ' · ' + item.title },
      h('strong', {}, name), h('div', {}, h('strong', {}, item.title), note(item.detail), more), next()));
  }
  return [
    h('h3', {}, 'What could slip through'),
    note('Open work right now, including earlier weeks. Lists can overlap. Check the original app before acting.'),
    note('Your choices only affect this review. Changed counts return sooner. A resolved suggestion returns after a week if still relevant.'),
    data.notice && h('p', { role: 'status' }, data.notice),
    data.missing.length > 0 && note('Unavailable in this snapshot · ' + data.missing.join(', ')),
    active.length ? h('div', { class: 'wm-panel' }, active.slice(0, 4)) : note('No remaining suggestions from the available counts.'),
    active.length > 4 && h('details', { class: 'wm-more' }, h('summary', {}, 'Show all other suggestions'),
      h('div', { class: 'wm-panel' }, active.slice(4))),
    archived.length > 0 && h('details', { class: 'wm-more' }, h('summary', {}, 'Postponed and resolved · ' + archived.length),
      h('div', { class: 'wm-panel' }, archived)),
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
