import { overview, report } from './register-summary.js';
import { linkedWork } from './register-links.js';
import { acceptance } from './register-schedule.js';
import { finish, manageLink, replyInfo, visitHistory } from './register-visit.js';
import { when } from './visit.js';
import { attention, stageName, suggestedNext, waiting } from './register-work.js';
import { locationEditor } from './register-tools.js';
import { iso, sourceDate } from './register-clock.js';
import { button, group, h, icon, sheet } from '../ui.js';
import { activity, address, calendarRange, custom, dated, dateOf, day, due, events, finished, join, labels, local,
  move, overdue, personName, position, price, record, showDate, stages, who } from './register-model.js';
import { addNote, attachment, edit, line } from './register-editor.js';

const stack = (...children) => h('div', { class: 'rg-stack' }, children);
export const quiet = (...children) => h('p', { class: 'help' }, children);
const blank = (text) => h('p', { class: 'empty' }, text);
const stage = (d, row) => h('span', { class: 'chip ' + (finished(row) ? 'success' : row.state === 'Pending' ? 'warning' : 'info') }, row.archived ? 'Archived' : stageName(d.db, row) || row.category);
const small = (label, on) => button(label, on, { kind: 'quiet' });
const total = (rows) => {
  const priced = rows.filter((r) => price(r));
  return priced.length ? (priced.reduce((n, r) => n + r.amount, 0) / 100).toFixed(2) : '';
};
const duration = (row) => row.duration || row.data.timed ? row.duration + ' min' : '';
const directions = (row) => {
  const point = position(row);
  const to = point ? point.lat + ',' + point.lon : address(row);
  return to && h('a', { class: 'button', target: '_blank', rel: 'noreferrer', href: 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(to) }, 'Directions');
};
const reach = (person, row) => line(...[['Mobile', person?.mobile], ['Work', person?.data?.work], ['Home', person?.data?.home]].map(([key, number]) =>
  number && h('a', { class: 'button', href: 'tel:' + number.replace(/[^\d+]/g, '') }, (key === 'Mobile' ? 'Call' : key) + ' ' + number)),
  person?.email && h('a', { class: 'button', href: 'mailto:' + encodeURIComponent(person.email).replace('%40', '@') }, 'Email'), directions(row));

function card(d, row, at, alarm) {
  const detail = row.kind ? join(personName(row), activity(row), duration(row), row.assignee && who(d.db, row), price(row), row.kind === 'job' && address(row)) :
    join(row.data.company, row.mobile, row.email);
  const time = at ?? dateOf(row, d.page.tab);
  return h('button', { type: 'button', class: 'rg-card', onclick: () => d.open(row.id, !row.kind) },
    !row.kind && h('span', { class: 'rg-avatar' }, row.name.slice(0, 1).toUpperCase()),
    h('span', { class: 'rg-stack' }, h('strong', {}, row.subject || row.name), detail && quiet(detail),
      d.page.tab === 'Needs attention' && h('span', { class: 'late' }, join(...attention(row))),
      row.pending && quiet('Waiting to sync'),
      row.data.action && quiet(row.data.action),
      row.bell && time !== row.bell && !finished(row) && quiet('Follow up · ' + showDate(row.bell)),
      time && h('span', { class: due(row) === time && overdue(row) ? 'late' : 'help' },
        alarm && 'Follow up · ', showDate(time))), (row.state || row.category || row.archived) && stage(d, row), icon('next'));
}
const cards = (d, rows, empty = 'Nothing here yet.') => {
  const list = stack();
  let n = 0;
  const more = () => {
    if (list.lastElementChild?.classList.contains('rg-more')) list.lastElementChild.remove();
    list.append(...rows.slice(n, n + 60).map((r) => card(d, r)));
    n += 60;
    if (rows.length > n) list.append(h('div', { class: 'rg-more' }, small('Show more', more)));
  };
  if (!rows.length) return blank(empty);
  more();
  return list;
};
const facts = (pairs) => h('dl', { class: 'rg-facts' }, pairs.filter(([, v]) => v !== undefined && v !== null && v !== '')
  .map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, String(v)))));
const details = (d, row) => [
  row.data.notes && h('p', { class: 'rg-text' }, row.data.notes),
  d.prospects && !row.archived && row.data.prospect && small('Prospect history', () => d.prospects(row.id)),
  facts(custom(d.db, row.kind ?? 'contact').map((f) => [f.label, row.data.values?.[f.id]])),
  !d.field && row.external_id && h('details', {}, h('summary', {}, 'Source details'), facts([
    ['Source', row.external_source], ['Account', row.external_account_id], ['External ID', row.external_id], ['Original ID', row.data.sourceId],
    ['Created', sourceDate(row.data.sourceCreated)], ['Updated', sourceDate(row.data.sourceUpdated)], ['Category ID', row.data.categoryId], ['Client ID', row.data.sourceClient],
  ])),
  quiet(join(row.changed_by && 'Updated by ' + row.changed_by, showDate(row._record.updated_at))),
];
function options(d, row) {
  if (row.merged_into) return button('Open retained contact', () => d.open(row.merged_into, true));
  const type = row.kind || 'contact';
  if (d.field) return [];
  return [!row.archived && button('Edit ' + labels[type].toLowerCase(), () => edit(d, type, { row }), { icon: 'write' }),
    small(row.archived ? 'Restore' : 'Archive', () => {
      if (!row.archived && !confirm('Archive this ' + labels[type].toLowerCase() + '?')) return;
      return d.change(row, { archived: !row.archived });
    })];
}
function files(d, list, gallery = false) {
  return h('div', { class: 'rg-files' }, list.map((file) => {
    const row = d.db.entries.get(file.entry), url = './p/' + encodeURIComponent(d.ctx.layoutId) + '/' + encodeURIComponent(file.id);
    return h('div', { class: 'rg-stack' },
      h('a', { href: url, target: '_blank', rel: 'noreferrer' },
        file.kind === 'photo' ? h('img', { src: url + '/small', loading: 'lazy', alt: file.purpose || 'Photo' }) : icon('paper'),
        join(file.purpose, file.caption || file.kind)),
      quiet(join(file.changed_by, showDate(file._record.created_at))),
      gallery && row && small(row.subject, () => d.open(row.id)));
  }));
}
function locations(d, row, rows) {
  const sites = row.data.sites ?? [];
  const add = (siteId, equipmentId) => edit(d, 'job', { person: row, siteId, equipmentId });
  return group('Service locations', !row.archived && line(button('Add location', () => locationEditor(d, row), { icon: 'plus' })),
    sites.map((site) => h('details', { class: 'rg-site' },
      h('summary', {}, join(site.name, site.address)), !row.archived && line(small('Edit location', () => locationEditor(d, row, site)),
        small('New visit', () => add(site.id))),
      site.equipment.map((asset) => {
        const linked = rows.filter((r) => r.data.site === site.id && r.data.equipment === asset.id);
        return group(join(asset.name, asset.serial), asset.notes && quiet(asset.notes),
          !row.archived && small('Schedule service', () => add(site.id, asset.id)), cards(d, linked, 'No visits yet.'));
      }),
      cards(d, rows.filter((r) => r.data.site === site.id && !r.data.equipment), 'No other work at this location.'))));
}
// Suggestions open existing tools. No new reads or writes on render, no
// stored contact identifiers and no assumptions about an incomplete page.
function tip(d, key, text, label, run) {
  const box = h('div', { class: 'rg-tip' });
  d.hiddenTips ??= new Set();
  const refresh = () => {
    const hide = d.hiddenTips.has(key);
    const toggle = small(hide ? 'Show tip' : 'Hide tip', () => {
      if (hide) d.hiddenTips.delete(key);
      else d.hiddenTips.add(key);
      refresh();
    });
    if (hide) box.replaceChildren(toggle);
    else box.replaceChildren(quiet(text), line(button(label, run), toggle));
  };
  refresh();
  return box;
}
function contactTip(d, row, rows) {
  if (d.field || d.ctx.preview || row.archived || d.stale) return;
  if (!rows.length && !d.db.window?.total)
    return tip(d, 'new', 'Keep your first conversation with this contact. Add a short note about what you agreed.',
      'Record a conversation', () => edit(d, 'log', { person: row }));
  const jobs = new Set();
  if (d.canUseRules()) for (const r of rows) {
    if (r.kind !== 'job' || !r.subject || r.data.series) continue;
    if (jobs.has(r.subject)) return tip(d, 'repeat', 'Two jobs have the same title. Review your rules if you do this work regularly.',
      'Explore rules', d.rules);
    jobs.add(r.subject);
  }
}
function workTip(d, row, person, linked) {
  if (d.field || d.ctx.preview || row.archived || !person || person.archived || d.stale) return;
  if (row.kind === 'log' && !row.bell && !row.data.awaiting &&
      !linked.some(r => r.kind === 'reminder' && !r.archived))
    return tip(d, 'log', 'Promised to get back to them? Check for an existing reminder first.',
      'Plan a follow-up', () => edit(d, 'reminder', { person, from: row }));
  if (row.kind === 'sale' && row.state === 'Won' && d.ctx.app.me?.documents)
    return tip(d, 'won', 'Ready to bill? Check for an existing invoice. Choose an invoice design if your team has made one available.',
      'Review document options', () => d.ctx.app.openDocuments({ customer: person.name }));
}

export function profile(d, row) {
  const data = row.data, rows = d.db.items.filter((r) => !r.archived && r.client === row.id);
  rows.sort((a, b) => new Date(dated(b) || b._record.created_at) - new Date(dated(a) || a._record.created_at));
  const next = d.db.window?.nextAction;
  const action = next ? { ...record(next), person: row } : suggestedNext(d.db, row);
  const active = rows.filter((r) => !finished(r) && (r.kind !== 'log' || r.bell || r.data.awaiting));
  return h('div', { class: 'rg-columns' },
    stack(group(row.name, line(row.category && stage(d, row), data.company), reach(row, row),
      facts([['Email', row.email], ['Address', data.address], ['Birthday', data.birthday], ['Gender', data.gender], ['Fax', data.fax],
        ['First name', data.firstName], ['Last name', data.lastName]]), details(d, row), line(options(d, row),
          !row.archived && !d.ctx.preview && d.ctx.app.me?.documents &&
            small('Prepare document', () => d.ctx.app.openDocuments({ customer: row.name })))),
      contactTip(d, row, rows),
      action && group('Next action', card(d, action, due(action))),
      linkedWork(d, row),
      d.db.window?.total > d.db.window?.size && quiet('Open work and visits below are from this page of the timeline.'),
      (d.db.preset === 'service' || data.sites?.length) ? locations(d, row, rows) :
        !row.archived && line(small('Add location', () => locationEditor(d, row))),
      active.length > 0 && group('Open work', cards(d, active))),
    group('Timeline', !row.archived && line(button('Log activity', () => edit(d, 'log', { person: row }), { kind: 'main', icon: 'write' }),
      button('Add job', () => edit(d, 'job', { person: row })), button('Add follow-up', () => edit(d, 'reminder', { person: row })),
      button('Add sale', () => edit(d, 'sale', { person: row }))), cards(d, rows, 'Start with a call, a note or a visit.')));
}

export function resumeField(d, row, source, editor) {
  if (!editor || !d.phone.draft(row, editor)) return;
  if (editor === 'note') addNote(d, row);
  if (editor === 'report' && row.state === 'Working') finish(d, row, source.notes.filter((x) => x.entry === row.id));
}

export function work(d, row, source) {
  const person = d.field ? source : row.person, { db } = d;
  const notes = source.notes.filter((x) => x.entry === row.id), attached = source.files.filter((x) => x.entry === row.id);
  const linked = db.items.filter((x) => x.data.from === row.id || x.id === row.data.from);
  const job = row.kind === 'job';
  const next = (name, state) => button(name, () => d.change(row, { state }), { kind: 'main' });
  return h('div', { class: 'rg-columns' },
    stack(group(row.subject, line(stage(d, row), activity(row)), !row.archived && line(
      job && acceptance(d, row, notes),
      job && row.data.contract && quiet('Service contract · ' + row.data.contract),
      job && ['Pending', 'Scheduled'].includes(row.state) && next('Start job', 'Working'),
      job && waiting.includes(row.state) && next('Resume job', 'Working'),
      job && row.state === 'Working' && [button(d.phone?.draft(row, 'report') ? 'Resume report' : 'Complete job', () => finish(d, row, notes), { kind: 'main' }),
        button('Pause or return', async () => {
          const state = await sheet('Keep job open', (close) => stack(waiting.map((s) => button(s, () => close(s)))));
          if (state) await d.change(row, { state });
        })],
      job && !d.field && d.ctx.screen.shareJob && row.state !== 'Cancelled' && small('Customer link', () => manageLink(d, row)),
      !d.field && row.kind === 'sale' && !finished(row) && [next('Mark won', 'Won'), next('Mark lost', 'Lost')],
      !d.field && due(row) && [button('Follow-up done', () => d.change(row, row.kind === 'reminder' ? { state: 'Done' } : { bell: '', data: { ...row.data, action: '', awaiting: false } })),
        small('Tomorrow', () => d.change(row, { bell: iso(move(day(), 1) + 'T09:00') }))],
      !d.field && ['log', 'sale'].includes(row.kind) && button('Create job', () => edit(d, 'job', { person: row.person, from: row }), { icon: 'plus' })),
      facts([['Assigned to', job || row.assignee ? who(db, row) : ''], ['Date', showDate(row.when_at)], ['Follow up', showDate(row.bell)],
        ['Duration', duration(row)], ['Amount', price(row)], ['Location', address(row)], ['Site', row.data.siteName],
        ['Equipment', row.data.equipmentName], ['Next action', row.data.action], ['Response', row.data.awaiting ? 'Awaiting reply' : '']]),
      row.data.series && line(quiet(join(row.data.series.frequency, row.data.series.number + ' of ' + row.data.series.count, row.data.series.zone)),
        small('View series', () => d.go({ tab: d.field ? 'My jobs' : 'Activity', filters: { series: row.data.series.id } }))),
      details(d, row), line(options(d, row))),
      workTip(d, row, person, linked),
      person && group(person.name, reach(person, row), !d.field && line(small('Contact history', () => d.open(person.id, true)),
        small('Log activity', () => edit(d, 'log', { person })))),
      linked.length > 0 && group('Linked work', cards(d, linked))),
    stack(job && visitHistory(notes, row.state), group('Work notes', !row.archived && button(d.phone?.draft(row, 'note') ? 'Resume work note' : 'Add work note', () => addNote(d, row), { icon: 'write' }),
      notes.map((n) => h('div', {}, quiet(join(n.changed_by, showDate(when(n)), n.pending && 'Waiting to sync')), h('p', { class: 'rg-text' }, n.message), replyInfo(d, row, n)))),
    group('Photos and documents', !row.archived && button('Attach a file', () => attachment(d, row), { icon: 'camera' }), files(d, attached))));
}

export function today(d) {
  const { db } = d;
  const info = db.window?.today ?? overview(db), { counts } = info;
  const planned = info.planned.map(event => ({ ...event, row: db.entries.get(event.id) }));
  const birthdays = info.birthdays.map(id => db.clients.get(id));
  const entries = name => info[name].map(id => db.entries.get(id));
  const late = entries('late'), pending = entries('pending'), sales = entries('sales');
  const labor = db.preset === 'service' || d.field;
  const updates = db.window?.updates ?? d.updates.length;
  const title = (label, key) => counts[key] > info[key].length ? label + ' · First ' + info[key].length + ' of ' + counts[key] : label;
  const tile = (label, n, tab, filters = {}) => h('button', { class: 'rg-stat', onclick: () => d.go({ tab, filters }) },
    h('strong', {}, n), label, icon('next'));
  return stack(!d.field && !(db.window?.clients ?? db.clients.size) && group('Start with a customer',
    h('p', {}, d.importFile ? 'Add one person or bring in a list from your old app. You can check the file before saving.' :
      'Save a name and a way to reach them. Then record a call or schedule your next step.'),
    line(button('Add contact', () => edit(d, 'contact'), { kind: 'main', icon: 'plus' }),
      d.importFile ? button('Import from a file', d.importFile) : button('Import contacts', () => d.import(false)))),
  (counts.needs > 0 || updates > 0) && line(
    counts.needs > 0 && button('Needs attention · ' + counts.needs, () => d.go({ tab: 'Needs attention' }), { icon: 'waiting' }),
    updates > 0 && button('What changed · ' + updates, () => d.go({ tab: 'What changed' }), { icon: 'write' })),
  h('div', { class: 'rg-stats' }, tile('On calendar', counts.planned, 'Calendar'),
    labor ? tile('Open jobs', counts.jobs, d.field ? 'My jobs' : 'Jobs', { state: 'active' }) :
      tile('Contacts', db.window?.active ?? [...db.clients.values()].filter((c) => !c.archived).length, 'Contacts'),
    db.preset === 'sales' ? tile('Open sales', counts.sales, 'Sales', { state: 'active' }) :
      tile('Overdue', counts.late, 'Follow-ups', { state: 'active', overdue: true })),
  h('div', { class: 'rg-columns' },
    stack(group(title('On the schedule', 'planned'), planned.length ? planned.map((x) => card(d, x.row, x.at, x.alarm)) : quiet('Nothing scheduled today.')),
      birthdays.length > 0 && group(title('Birthdays', 'birthdays'), cards(d, birthdays))),
    stack(late.length > 0 && group(title('Overdue follow-ups', 'late'), cards(d, late)),
      (labor || pending.length > 0) && group(title(d.field ? 'Pending work' : 'Needs scheduling or assignment', 'pending'), cards(d, pending, 'All caught up.')),
      db.preset === 'sales' && group(title('Open sales', 'sales'), cards(d, sales)),
      group('Coming up', cards(d, entries('upcoming'), 'No upcoming work.')))));
}

function calendar(d, rows) {
  const { page } = d, date = page.date ?? day(), mode = page.format ?? 'Week', dates = calendarRange(date, mode);
  const byDay = new Map();
  for (const event of events(rows)) {
    const key = day(event.at);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(event);
  }
  const jump = (date, format = mode) => d.go({ ...page, date, format });
  const advance = (dir) => mode === 'Month' ? move(date.slice(0, 8) + '01', dir === 1 ? 32 : -1) : move(date, dir * dates.length);
  return stack(line(button('Previous', () => jump(advance(-1)), { icon: 'back' }),
    h('input', { type: 'date', value: date, 'aria-label': 'Calendar date', onchange: (e) => e.target.value && jump(e.target.value) }),
    button('Next', () => jump(advance(1)), { icon: 'next' }), small('Today', () => jump(day()))),
    h('div', { class: 'rg-calendar ' + mode }, dates.map((key) => {
      const items = byDay.get(key) ?? [];
      const title = new Date(key + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
      return h('section', { class: key === day() ? 'rg-now' : '' },
        h('button', { class: 'rg-day', onclick: () => jump(key, 'Day') }, title),
        mode === 'Day' ? items.map((x) => card(d, x.row, x.at, x.alarm)) : items.map(({ row, at, alarm }) =>
          h('button', { class: 'rg-event', onclick: () => d.open(row.id) }, local(at).slice(-5), ' ', alarm && 'Follow up · ', row.subject)),
        !items.length && quiet(d.db.window?.total > d.db.window?.size ? 'None on this page' : 'Free'));
    })));
}
function lanes(d, rows) {
  const dispatch = d.page.tab === 'Dispatch';
  const names = dispatch ? [['', 'Unassigned'], ...d.db.people] : stages[d.page.tab === 'Sales' ? 'sale' : 'job'].map((name) => [name, name]);
  if (!dispatch && d.page.tab !== 'Sales') for (const s of d.db.settings.jobSteps ?? []) names.push([s.label, s.label]);
  if (!dispatch) names.sort(([a], [b]) => Number(rows.some((r) => stageName(d.db, r) === b)) - Number(rows.some((r) => stageName(d.db, r) === a)));
  if (dispatch && rows.some((r) => r.assignee && !d.db.people.has(r.assignee))) names.push(['-', 'Former staff']);
  return h('div', { class: 'rg-board' }, names.map(([id, label]) => {
    const matches = rows.filter((r) => dispatch ? id === '-' ? r.assignee && !d.db.people.has(r.assignee) : (r.assignee || '') === id : stageName(d.db, r) === id);
    return group(join(label, String(matches.length), total(matches)), cards(d, matches, 'No items'));
  }));
}
function table(d, rows) {
  const contacts = d.page.tab === 'Contacts';
  const columns = [...contacts ? [['Company', (r) => r.data.company], ['Mobile', (r) => r.mobile], ['Email', (r) => r.email], ['Category', (r) => r.category]] :
    [['Contact', personName], ['Stage', (r) => stageName(d.db, r)], ['Assigned', (r) => who(d.db, r)], ['Date', (r) => showDate(dated(r))], ['Reminder', (r) => showDate(r.bell)], ['Amount', price]],
  ...d.db.fields.filter((x) => x.enabled !== false && (x.for === 'contact') === contacts).map((x) => [x.label, (r) => r.data.values?.[x.id]])];
  const body = h('tbody'), controls = line();
  const draw = (start) => {
    const end = Math.min(start + 100, rows.length);
    body.replaceChildren(...rows.slice(start, end).map((r) => h('tr', {}, h('td', {}, small(r.name || r.subject, () => d.open(r.id, contacts))),
      columns.map(([, get]) => h('td', {}, get(r) ?? '')))));
    if (rows.length > 100) controls.replaceChildren(...[
      start > 0 && small('Previous', () => draw(start - 100)), quiet((start + 1) + '–' + end + ' of ' + rows.length),
      end < rows.length && small('Next', () => draw(end)),
    ].filter(Boolean));
  };
  draw(0);
  return stack(controls, h('div', { class: 'rg-table' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, contacts ? 'Name' : 'Summary'), columns.map(([label]) => h('th', {}, label)))), body)));
}
function mapOfJobs(d, rows) {
  const pins = rows.map((r, i) => ({ row: r, point: position(r), i: i + 1 })).filter((p) => p.point);
  const grid = h('div', { class: 'rg-plot', 'aria-label': 'Job locations, north up' });
  if (pins.length) {
    const scale = (key) => {
      const values = pins.map((p) => p.point[key]), min = Math.min(...values), width = Math.max(...values) - min;
      return (value) => width ? 8 + 84 * (value - min) / width : 50;
    };
    const x = scale('lon'), y = scale('lat');
    for (const { row, point, i } of pins) {
      const pin = h('button', { title: row.subject, onclick: () => d.open(row.id) }, i);
      pin.style.left = x(point.lon) + '%'; pin.style.top = (100 - y(point.lat)) + '%'; grid.append(pin);
    }
  }
  return stack(quiet('Relative locations for jobs with coordinates. North is up. Directions open in Google Maps.'),
    pins.length > 0 && grid,
    rows.map((r, i) => group(join(String(i + 1), address(r) || 'No address'), card(d, r), directions(r))));
}
function reports(d, rows) {
  const info = d.db.window?.report ?? report(rows, d.db.people);
  return h('div', { class: 'rg-columns' },
    group('Work summary', facts([['Activities', info.activities], ['Minutes logged', info.minutes],
      ['Minutes on site', info.onSite], ['Overdue', info.overdue], ['Jobs', info.jobs],
      ['Completed', info.completed], ['Unassigned jobs', info.unassigned]])),
    group('Sales by stage', info.sales.map(([state, n, amount]) =>
      small(join(state, String(n), amount), () => d.go({ tab: 'Sales', filters: { ...d.page.filters, state } }))),
    quiet('Amounts include only priced work.')),
    group('Jobs by person', info.staff.map(([id, n]) =>
      small(join(d.db.people.get(id) ?? 'Unassigned', String(n)), () => d.go({ tab: 'Jobs', filters: { ...d.page.filters, assignee: id || '-' } })))));
}
export function results(d, rows) {
  const { page, db } = d;
  if (page.tab === 'Calendar') return calendar(d, rows);
  if (page.tab === 'Reports') return reports(d, rows);
  if (!rows.length) return blank('No matches. Try a different filter or add a record.');
  if (page.tab === 'Map') return mapOfJobs(d, rows);
  if (page.tab === 'Gallery') {
    const ids = new Set(rows.map((r) => r.id)), selected = db.files.filter((file) => ids.has(file.entry));
    return selected.length ? files(d, selected, true) : blank('Attach a photo or document to an activity to see it here.');
  }
  if (page.format === 'Table') return table(d, rows);
  if (page.format === 'Board' || page.tab === 'Dispatch') return lanes(d, rows);
  return cards(d, rows);
}
