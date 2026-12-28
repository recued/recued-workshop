/** The same predicates power saved views, practice, previews and live checks. */
import { defaults, dueAt, matches, validateSchedule } from './automation.js';
import { local } from './blocks/register-clock.js';

export const ruleDefaults = (zone) => {
  const { holidays, days, start, end } = defaults(zone);
  return { name: '', stage: '', field: '', value: '', op: 'is', group: '', count: 0, times: 0,
    clock: 'match', wait: 0, unit: 'minutes', message: '', escalate: 0, zone, holidays, days, start, end,
    hours: false, daily: false, grouped: false, owner: '', existing: true };
};
export function problem(r, scope) {
  if (!r || !Object.entries(ruleDefaults('UTC')).every(([k, v]) =>
    Array.isArray(v) ? Array.isArray(r[k]) : typeof v === typeof r[k] && (typeof v !== 'string' || r[k].length <= 180)))
    return 'Check the rule settings.';
  if (!r.name.trim() || !r.message.trim()) return 'Name the rule and describe what to do.';
  if (r.stage && !Object.hasOwn(scope.stages, r.stage)) return 'Choose an available stage.';
  if (r.field && !scope.fields.some((f) => f.id === r.field && !f.hidden)) return 'This field is unavailable. Edit the rule.';
  if (!['is', 'not', 'contains', 'empty', 'has', 'gte', 'lte'].includes(r.op) ||
      (r.field && !['empty', 'has'].includes(r.op) && !r.value.trim())) return 'Check the field and comparison.';
  if (['gte', 'lte'].includes(r.op) && !Number.isFinite(Number(r.value))) return 'Use a number to compare.';
  if (![r.times, r.count, r.escalate, r.wait].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 10000) ||
      r.escalate > 365 || !['since', 'match'].includes(r.clock)) return 'Choose a valid threshold and delay.';
  if (r.daily && !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.start)) return 'Choose a report time.';
  return validateSchedule(r);
}

export const accepts = (r, item) => (!r.stage || item.stage === r.stage || item.flags?.includes(r.stage)) &&
  (!r.group || r.group === item.group) && (!r.field || matches(item.values?.[r.field] || item.computed?.[r.field], r)) &&
  (!r.times || item.times >= r.times);
export function targets(r, rows, now) {
  if (r.daily) {
    const date = local(now, r.zone).slice(0, 10);
    if (!r.days.includes(new Date(date + 'T12:00Z').getUTCDay()) || r.holidays.includes(date) ||
        local(now, r.zone).slice(11) < r.start) return [];
    return [{ key: 'report/' + date, count: rows.length, at: now }];
  }
  const chosen = rows.filter((row) => accepts(r, row));
  if (r.count) {
    const groups = new Map();
    for (const item of chosen) {
      const key = r.grouped ? item.group || '' : '';
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
    return [...groups].filter(([, count]) => count >= r.count).map(([group, count]) => ({ key: 'group/' + group, group, count, at: now }));
  }
  return chosen.filter((row) => r.clock !== 'since' || row.since > 0).map((row) => ({
    key: 'item/' + row.id + (r.clock === 'since' ? '/' + row.since : ''), row, count: 1, group: row.group,
    at: r.clock === 'since' ? row.since : now,
  }));
}
export function deadline(r, at, escalation = false) {
  const wait = escalation ? r.escalate : r.wait, unit = escalation ? 'business' : r.unit;
  if (!r.hours && !['business', 'months', 'days'].includes(unit)) return at + wait * (unit === 'hours' ? 3600000 : 60000);
  return dueAt(!r.hours && unit !== 'business' ? { ...r, days: [0, 1, 2, 3, 4, 5, 6], holidays: [], start: '00:00', end: '23:59' } : r, at, wait, unit);
}
export function describeAlert(r, m) {
  return r.message.replace(/\{(item|count|group)\}/g, (_, key) =>
    key === 'item' ? m.row?.title || 'this list' : key === 'count' ? String(m.count) : m.group || 'the team');
}
export function report(rows, events, from) {
  const activity = events.filter((e) => e.at >= from);
  const waits = activity.filter((e) => Number.isFinite(e.wait)).map((e) => e.wait);
  const totals = (items, field) => {
    const result = new Map();
    for (const item of items) result.set(item[field], (result.get(item[field]) ?? 0) + 1);
    return Object.fromEntries(result);
  };
  return { current: totals(rows, 'stage'), activity: totals(activity, 'what'), team: totals(activity, 'who'), finished: activity.filter((e) => e.type === 'finished').length,
    waits: waits.length, average: waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length / 60000) : null };
}
