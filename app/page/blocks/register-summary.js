import { dateRange, day, due, finished, overdue, price, stages } from './register-model.js';
import { attention } from './register-work.js';

export function report(rows, people, now = Date.now()) {
  const jobs = rows.filter(r => r.kind === 'job'), sales = rows.filter(r => r.kind === 'sale');
  const sum = (list, key) => list.reduce((n, r) => n + (r[key] || 0), 0);
  return {
    activities: rows.length, minutes: sum(rows, 'duration'), onSite: sum(jobs, 'onSite'), jobs: jobs.length,
    overdue: rows.filter(r => overdue(r, now)).length, completed: jobs.filter(r => r.state === 'Completed').length,
    unassigned: jobs.filter(r => !r.assignee && !finished(r)).length,
    sales: stages.sale.map(state => {
      const matches = sales.filter(r => r.state === state), priced = matches.filter(price);
      return [state, matches.length, priced.length ? (sum(priced, 'amount') / 100).toFixed(2) : ''];
    }),
    staff: ['', ...people.keys()].map(id => [id, jobs.filter(r => (r.assignee || '') === id).length]),
  };
}

// Compute exact counts before bounding the cards. A callback may also be a
// scheduled visit. Keep both events but include the row only once.
export function overview(db, inZone, now = Date.now(), size = Infinity) {
  const current = day(now, inZone), birthday = current.slice(5);
  const { start, end } = dateRange(current, current, inZone);
  const planned = [], late = [], pending = [], sales = [], later = [], birthdays = [];
  let needs = 0, jobs = 0;
  for (const row of db.clients.values()) if (!row.archived && row.data.birthday?.slice(5) === birthday) birthdays.push(row);
  for (const row of db.items) {
    if (row.archived) continue;
    if (attention(row, now, inZone).length) needs++;
    if (finished(row)) continue;
    if (row.kind === 'job') {
      jobs++;
      if (!row.when_at || !row.assignee || row.state === 'Pending') pending.push(row);
    }
    if (row.kind === 'sale') sales.push(row);
    if (overdue(row, now)) late.push(row);
    let next = Infinity;
    for (const time of new Set([row.when_at, due(row)])) {
      if (!time) continue;
      const at = Date.parse(time);
      if (start == null ? day(time, inZone) === current : at >= start && at < end) planned.push({ id: row.id, at: time, alarm: time !== row.when_at });
      if (at < next && (end == null ? day(time, inZone) > current : at >= end)) next = at;
    }
    if (next < Infinity) later.push({ row, next });
  }
  planned.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  late.sort((a, b) => Date.parse(due(a)) - Date.parse(due(b)));
  const upcoming = later.sort((a, b) => a.next - b.next).slice(0, 5).map(x => x.row);
  const groups = { birthdays, late, pending, sales, upcoming };
  return {
    counts: { planned: planned.length, jobs, needs, ...Object.fromEntries(Object.entries(groups).map(([k, rows]) => [k, rows.length])) },
    planned: planned.slice(0, size),
    ...Object.fromEntries(Object.entries(groups).map(([k, rows]) => [k, rows.slice(0, size).map(r => r.id)])),
  };
}
