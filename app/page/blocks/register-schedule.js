import { day, local, move, showDate, zone } from './register-clock.js';
import { finished, prepare, valuesOf } from './register-model.js';
import { newTap } from '../fields.js';
import { button, group, h, note, sheet, working } from '../ui.js';

const label = (name, control) => h('label', { class: 'field' }, h('span', { class: 'label' }, name), control);
const help = (value) => h('p', { class: 'help' }, value);
const stack = (...parts) => h('div', { class: 'rg-form rg-stack' }, parts);
const line = (...parts) => h('div', { class: 'row' }, parts);
const main = { kind: 'main' };
const active = (r) => r.kind === 'job' && !r.archived && !finished(r) && r.assignee && r.when_at;
const finish = (r) => Date.parse(r.when_at) + (r.duration || 60) * 60000;

export function scheduleIssues(db, jobs, editing, inZone) {
  const existing = db.items.filter((r) => active(r) && r.id !== editing), issues = new Set();
  for (const r of jobs.filter(active)) {
    const name = db.people.get(r.assignee) || 'Assigned worker';
    const hours = db.settings.availability?.find((h) => h.id === r.assignee);
    if (hours) {
      const start = local(r.when_at, hours.zone), end = local(finish(r), hours.zone);
      const date = start.slice(0, 10);
      if (hours.closed.includes(date) || !hours.days.includes(new Date(date + 'T12:00Z').getUTCDay()) ||
          start.slice(11) < hours.start || end.slice(11) > hours.end || end.slice(0, 10) !== date)
        issues.add(name + ' is unavailable at ' + start.replace('T', ' ') + ' ' + hours.zone);
    }
    for (const other of existing) if (r.assignee === other.assignee && Date.parse(r.when_at) < finish(other) && Date.parse(other.when_at) < finish(r))
      issues.add(name + ' has an overlap with ' + other.subject + ' · ' + showDate(other.when_at, inZone));
    existing.push(r);
  }
  return [...issues];
}

// Overlaps can be outside the visible day, list or page. Only send the
// scheduling fields of a proposed visit for the check.
export async function checkSchedule(d, jobs, exclude = []) {
  if (!d.db.window) {
    const omit = new Set(exclude);
    return scheduleIssues({ ...d.db, items: d.db.items.filter(r => !omit.has(r.id)) }, jobs);
  }
  const proposed = jobs.filter(active).map(({ kind, state, subject, assignee, when_at, duration }) =>
    ({ kind, state, subject: subject.slice(0, 256), assignee, when_at, duration: duration || 0 }));
  if (!proposed.length) return [];
  const answer = await d.query({ action: 'schedule', jobs: proposed, exclude });
  return answer?.issues;
}

// Follow the same record revision and scheduling checks as an office edit.
// A shift claim never creates a second assignee in Workshop.
export function dispatcher(d) {
  if (!d.ctx.can(d.ctx.screen.changes)) return;
  return {
    people: [...d.db.people],
    async assign(row, assignee) {
      const current = d.db.window && await d.query({ page: { tab: 'Jobs', id: row.id } });
      const entry = d.db.window ? current && prepare(current).entries.get(row.id) : d.db.entries.get(row.id);
      if (!entry || entry.archived || finished(entry) || entry._record.revision !== row.revision ||
        (assignee && !d.db.people.has(assignee))) {
        await d.load();
        note('This assignment changed. Refresh the shift desk.', 'danger');
        return false;
      }
      const next = { ...entry, assignee };
      const issues = await checkSchedule(d, [next], [entry.id]);
      if (!issues) return false;
      if (issues.length && !confirm(issues.slice(0, 6).join('\n') + '\nAssign despite scheduling warnings?')) return false;
      const saved = await d.write('changes', { ...valuesOf(next), id: entry.id, seen: row.revision, tap: newTap() }, 'Assign work');
      await d.load();
      return saved;
    },
  };
}

export function availability(d) {
  const db = d.db;
  return sheet('Worker availability', (close) => {
    const person = h('select', {}, [...db.people].map(([id, name]) => h('option', { value: id }, name)));
    const form = stack();
    const draw = () => {
      const id = person.value, prior = db.settings.availability || [];
      const hours = prior.find((v) => v.id === id) || { start: '09:00', end: '17:00', days: [1, 2, 3, 4, 5], closed: [], zone: zone() };
      const days = Array.from({ length: 7 }, (_, i) => h('input', { type: 'checkbox', checked: hours.days.includes(i) }));
      const start = h('input', { type: 'time', value: hours.start }), end = h('input', { type: 'time', value: hours.end });
      const closed = h('input', { value: hours.closed.join(', '), placeholder: '2027-01-01, 2027-01-02' });
      const save = (clear) => async (event) => working(event.currentTarget, async () => {
        const next = prior.filter((v) => v.id !== id);
        if (!clear) {
          const dates = closed.value.split(',').map((s) => s.trim()).filter(Boolean);
          const weekdays = days.flatMap((v, i) => v.checked ? [i] : []);
          if (!start.value || !end.value || start.value >= end.value || !weekdays.length ||
            dates.some((v) => !/^\d{4}-\d\d-\d\d$/.test(v) || !Number.isFinite(Date.parse(v)) || move(v, 0) !== v))
            return note('Check weekdays, times and days off.', 'danger');
          next.push({ id, days: weekdays, start: start.value, end: end.value, closed: dates, zone: hours.zone });
        }
        const details = JSON.stringify({ ...db.settings, availability: next });
        if (await d.write('settings', { id: 'settings', seen: db.preferences?._record.revision ?? 0, tap: newTap(), details }, 'Worker availability')) {
          close(); await d.load();
        }
      });
      form.replaceChildren(help((prior.some((v) => v.id === id) ? 'Saved hours' : 'No limits saved yet') + ' · ' + hours.zone),
        line(days.map((box, i) => label(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i], box))),
        line(label('Available from', start), label('Available until', end)), label('Days off (YYYY-MM-DD, separated by commas)', closed),
        help('Each visit uses its duration, or 60 minutes if blank. Check conflicts before saving.'),
        line(button('Save availability', save(false), main), button('Clear hours', save(true))));
    };
    person.onchange = draw; draw();
    return stack(label('Worker', person), form);
  });
}

const wording = (r) => 'Accepted assignment · revision ' + r._record.revision;
export const accepted = (r, notes) => notes.find((n) => n.entry === r.id && n.changed_by_id === r.assignee && n.message === wording(r));
export function acceptance(d, row, notes) {
  if (row.archived || !row.assignee || !['Pending','Scheduled'].includes(row.state)) return null;
  const yes = accepted(row, notes);
  if (yes) return help(yes.pending ? 'Acceptance waiting to sync' : 'Accepted by ' + yes.changed_by);
  if (row.assignee !== d.db.who) return help('Awaiting worker acceptance');
  return button('Accept job', (e) => working(e.currentTarget, async () => {
    if (await d.write('notes', { id: row.id, tap: newTap(), message: wording(row), occurred: new Date().toISOString() }, 'Accept job')) await d.load();
  }));
}

export function contracts(d) {
  return sheet('Service contracts', (close) => {
    const groups = new Map();
    for (const r of d.db.items) if (r.kind === 'job' && !r.archived && r.data.contract && r.data.series) {
      const id = r.data.series.id;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(r);
    }
    return stack(help('Set a contract name on a new repeating job. Each visit stays on the calendar. Review renewal at the last scheduled visit.'),
      !groups.size && help('No contracts yet.'),
      [...groups].map(([id, rows]) => {
        rows.sort((a, b) => Date.parse(a.when_at) - Date.parse(b.when_at));
        const first = rows[0], last = rows.at(-1), open = rows.filter((r) => !finished(r));
        const terms = first.data.series, near = day(last.when_at) <= move(day(), 30);
        return group(first.data.contract, help([first.person?.name, terms.frequency, rows.length + ' of ' + terms.count + ' visits',
          open.length + ' open', near && 'Review renewal', 'Through ' + showDate(last.when_at)].filter(Boolean).join(' · ')),
          line(open.length > 0 && button('Next visit', () => { close(); d.open(open[0].id); }),
            button('View visits', () => { close(); d.go({ tab: 'Activity', filters: { series: id } }); })));
      }));
  });
}
