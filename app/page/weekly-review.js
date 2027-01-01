/** Business health in the local Manager. Historical activity and today's
 * outstanding work have different sources and must never be added up. */
import { journey } from '../../shared/sample/welcome.js';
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
  const comparable = recent.coverage === 'recorded' && previous.coverage === 'recorded' && change !== null;
  const peak = Math.max(...recent.days, ...(comparable ? previous.days : []), 1);
  const bar = value => {
    const mark = h('i');
    mark.style.height = (value / peak * 100) + '%';
    return mark;
  };
  const detail = h('p', { role: 'status', class: 'help' },
    comparable ? 'Choose a day to compare both weeks.' : 'Choose a day for the exact count.');
  const bars = recent.coverage === 'recorded' && h('figure', { class: 'wm-compare' },
    h('figcaption', {}, h('span', {}, 'Last 7 days'), comparable && h('span', {}, 'Previous 7')),
    h('div', { class: 'wm-week-bars' }, recent.days.map((value, i) => {
      const day = new Date(recent.from + 'T00:00:00Z');
      day.setUTCDate(day.getUTCDate() + i);
      const name = weekday.format(day);
      const description = name + ' · ' + number(value) + (comparable ? ' vs ' + number(previous.days[i]) + ' the week before' : '');
      const select = ({ currentTarget: target }) => {
        for (const cell of target.parentElement.children) cell.setAttribute('aria-pressed', String(cell === target));
        const earlier = new Date(day);
        earlier.setUTCDate(earlier.getUTCDate() - 7);
        detail.textContent = written.format(day) + ' · ' + number(value) + (value === 1 ? ' action' : ' actions') +
          (comparable ? ' vs ' + number(previous.days[i]) + ' on ' + written.format(earlier) : '');
      };
      return h('button', { type: 'button', 'aria-label': description, 'aria-pressed': 'false', onclick: select },
        h('b', {}, number(value)), h('span', { class: 'wm-week-column', 'aria-hidden': 'true' },
          bar(value), comparable && bar(previous.days[i])), h('span', {}, name));
    })), detail);
  const count = (n, period) => period.coverage === 'recorded' ? number(n) : n ? number(n) + '+' : '—';
  return [
    h('div', { class: 'wm-split' }, h('div', {}, h('strong', { class: 'wm-week-total' },
      recorded(recent) + (recent.total === 1 && recent.coverage === 'recorded' ? ' recorded action' : ' recorded actions')),
    note(label(recent))), h('div', {}, h('strong', { class: 'wm-week-change' }, trend), note(label(previous) + ' · ' + recorded(previous) + ' recorded'))),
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
  const sources = new Map();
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
        [choose('Until tomorrow', 'tomorrow'), choose('For one week', 'week'), choose('Mark resolved', 'resolve'), note('Resolved suggestions return in a week if still relevant.')]));
    const rank = item.rank <= 2 ? 'Review first' : item.rank <= 4 ? 'Follow up' : item.rank <= 6 ? 'Maintenance' : 'Planning';
    const group = h('div', { class: 'wm-insight', role: 'group', 'aria-label': name + ' · ' + item.title },
      h('div', { class: 'row' }, h('strong', {}, name),
        !saved && h('span', { class: 'chip ' + (item.rank <= 2 ? 'warning' : 'accent') }, rank)),
      h('h4', {}, item.title), note(item.detail), h('div', { class: 'row' }, next(), more));
    if (saved) archived.push(group);
    else {
      const source = item.app || 'documents';
      sources.set(source, name);
      active.push({ source, group });
    }
  }
  const panel = h('div', { class: 'wm-panel' });
  const overflow = h('div', { class: 'wm-panel' });
  const more = h('details', { class: 'wm-more' }, h('summary', {}, 'Show all other suggestions'), overflow);
  const filter = h('select', { class: 'switch', 'aria-label': 'Filter suggestions' },
    h('option', { value: '' }, 'All sources'),
    [...sources].map(([key, label]) => h('option', { value: key }, label)));
  const result = h('span', { class: 'chip', role: 'status' });
  function draw() {
    const rows = active.filter(r => !filter.value || r.source === filter.value).map(r => r.group);
    result.textContent = rows.length + (rows.length === 1 ? ' suggestion' : ' suggestions');
    more.hidden = rows.length <= 4;
    more.open = false;
    panel.replaceChildren(...rows.slice(0, 4));
    overflow.replaceChildren(...rows.slice(4));
  }
  filter.onchange = draw;
  draw();
  return [
    h('div', { class: 'wm-split' }, h('h3', {}, 'What could slip through'), sources.size > 1 && filter),
    h('div', { class: 'row' }, result, note('Open work now. Lists can overlap.')),
    note('Check the original app before acting. Postponing or resolving only changes this review. A changed count can bring a suggestion back sooner.'),
    data.notice && h('p', { role: 'status', class: 'banner ' + (data.unavailable ? 'warning' : 'info') }, data.notice),
    data.missing.length > 0 && note('Unavailable in this snapshot · ' + data.missing.join(', ')),
    active.length ? panel : note('No remaining suggestions from the available counts.'), more,
    archived.length > 0 && h('details', { class: 'wm-more' }, h('summary', {}, 'Postponed and resolved · ' + archived.length),
      h('div', { class: 'wm-panel' }, archived)),
  ];
}

export function weeklyReview(view, actions) {
  const apps = view.apps.filter(app => app.report);
  const history = h('section', { class: 'wm-stack', tabindex: '-1', 'aria-label': 'Recorded activity' },
    h('h3', {}, 'Last seven complete days'),
    note('Local time · ' + view.zone + '. Each action is a step recorded by Workshop. One job can have several steps.'),
    apps.map(({ name, report }) => {
      const weekly = report.shifts?.weekly;
      return h('section', { class: 'wm-panel wm-week' }, h('h3', {}, name), weekly ? comparison(weekly) :
        note(!report.tracking ? 'This app has no local activity log.' :
          !report.shifts ? 'Activity unavailable. Check local storage.' : 'No activity log saved here yet.'));
    }), !apps.length && note('No app reports available. Check the connection and refresh.'));
  return h('section', { class: 'wm-stack wm-weekly', 'aria-label': 'Business health', tabindex: '-1' },
    journey(h, 'Improve'),
    button('See weekly activity', () => { history.focus(); history.scrollIntoView({ block: 'start' }); },
      { class: 'button quiet wm-jump', icon: 'trend' }),
    h('div', { class: 'wm-week-columns' },
      h('section', { class: 'wm-stack' }, workNow(view, actions)), history));
}
