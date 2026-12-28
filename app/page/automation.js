/** The same rules calculate examples, live previews and work on the shop's
 * computer. No executable expressions, recipe names or arbitrary destinations. */
import { iso, local, move, repeatAt } from './blocks/register-clock.js';
import { custom, labels, stages } from './blocks/register-model.js';
import { reportOf } from './blocks/visit.js';

export const kinds = labels;
export const units = { minutes: 'minutes', hours: 'hours', days: 'calendar days', business: 'business days', months: 'months' };
export const actions = { follow: 'Create office follow-up', job: 'Create pending job', note: 'Add internal work note' };
export const operators = { is: 'equals', not: 'does not equal', contains: 'contains', empty: 'is empty', has: 'is filled in',
  gt: 'is greater than', gte: 'is at least', lt: 'is less than', lte: 'is at most' };
const weekdays = [1, 2, 3, 4, 5];
export const defaults = (zone) => ({ name: '', kind: 'job', stage: '', conditions: [], clock: 'match', wait: 0, unit: 'business',
  zone, days: weekdays, start: '09:00', end: '17:00', holidays: [], action: 'follow', owner: 'office',
  message: '', escalate: 0, review: false, imports: false, existing: false });
export const stagesFor = (db, kind) => [...(stages[kind] ?? []).map((s) => [s, s]),
  ...kind === 'job' ? (db.settings.jobSteps ?? []).map((s) => ['step/' + s.id, s.label]) : []];
const extra = (db, kind) => custom(db, kind).map((f) => [(kind === 'contact' ? 'client/' : 'work/') + f.id, f.label || f.name, f.type]);
export const fieldsFor = (db, kind) => [
  ['category', 'Customer category'], ['company', 'Company'], ['email', 'Customer email'], ...extra(db, 'contact'),
  ...kind !== 'contact' ? [['subject', 'Summary'], ['assignee', 'Assigned to'], ['awaiting', 'Awaiting reply'], ...extra(db, kind)] : [],
  ...kind === 'log' ? [['channel', 'Activity type']] : [],
  ...['job', 'sale'].includes(kind) ? [['amount', 'Amount', 'number']] : [],
  ...kind === 'job' ? [['signed', 'Signed report'], ['equipmentName', 'Equipment'], ['siteName', 'Location']] : [],
];
export const clocksFor = (db, kind) => [
  ['match', 'When the conditions first match'],
  ...kind === 'contact' ? [['last', 'Last recorded contact']] : [['bell', 'Follow-up time'], ...kind === 'reminder' ? [] : [['when', 'Date and time']]],
  ...fieldsFor(db, kind).filter(([, , type]) => type === 'date').map(([id, name]) => [id, name]),
];
const ymd = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && move(v, 0) === v;
const validTime = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const short = (text, n) => typeof text === 'string' && text.trim() && text.length <= n;
const has = (rows, id) => rows.some(([key]) => key === id);
export function validate(r, db, people) {
  if (!short(r?.name, 80) || !short(r.message, 240)) return 'Give the rule a name and describe the work to create.';
  if (![r.kind, r.stage, r.clock, r.unit, r.action, r.owner].every((v) => typeof v === 'string')) return 'Check the rule settings.';
  if (!Object.hasOwn(kinds, r.kind) || (r.stage !== '' && !has(stagesFor(db, r.kind), r.stage))) return 'Choose an available record and stage.';
  if (!has(clocksFor(db, r.kind), r.clock)) return 'Choose an available date or time.';
  const schedule = validateSchedule(r);
  if (schedule) return schedule;
  if (!Object.hasOwn(actions, r.action) || (r.action === 'note' && r.kind === 'contact')) return 'Choose an action for this record.';
  if (r.action === 'job' && !r.review) return 'A manager must review new jobs.';
  if (r.kind === 'contact' && r.owner === 'assigned') return 'Choose who should get this work.';
  if (!['office', 'manager', 'assigned'].includes(r.owner) && !people.some((p) => p.id === r.owner && (r.action === 'job' || p.job !== 'field')))
    return 'Choose an available member of staff.';
  if (!Number.isInteger(r.escalate) || r.escalate < 0 || r.escalate > 365) return 'Check the escalation delay.';
  if (!['review', 'existing', 'imports'].every((k) => typeof r[k] === 'boolean')) return 'Check the rule settings.';
  if (!Array.isArray(r.conditions) || r.conditions.length > 8) return 'Use up to eight conditions.';
  for (const c of r.conditions) {
    const field = fieldsFor(db, r.kind).find(([id]) => id === c?.field);
    if (!field || typeof c.op !== 'string' || !Object.hasOwn(operators, c.op)) return 'A field is missing or hidden. Update the conditions.';
    if (!['empty', 'has'].includes(c.op) && !short(c.value, 160)) return 'Enter a value for each condition.';
    if (['gt', 'gte', 'lt', 'lte'].includes(c.op) && (field[2] !== 'number' || !Number.isFinite(Number(c.value)))) return 'Use a number for this comparison.';
    if (c.field === 'assignee' && !['empty', 'has'].includes(c.op) && !people.some((p) => p.id === c.value)) return 'Choose a current staff member for the condition.';
  }
  return '';
}

function working(r, date) {
  return r.days.includes(new Date(date + 'T12:00Z').getUTCDay()) && !r.holidays.includes(date);
}
function openAt(r, date, time) {
  // Local minutes in a spring-forward gap move to the first real minute.
  for (let i = 0; i <= 180; i++) {
    const wall = new Date(Date.parse(date + 'T' + time + 'Z') + i * 60000).toISOString().slice(0, 16);
    try { return Date.parse(iso(wall, r.zone)); } catch { /* Try the next minute. */ }
  }
  throw new RangeError('Check the working hours in this time zone.');
}
export function dueAt(r, anchor, wait = r.wait, unit = r.unit) {
  const elapsed = unit === 'minutes' || unit === 'hours';
  const start = anchor + (elapsed ? wait * (unit === 'hours' ? 3600000 : 60000) : 0);
  const wall = local(start, r.zone);
  let date = wall.slice(0, 10), time = wall.slice(11);
  if (unit === 'business') {
    for (let left = Math.abs(wait); left;) {
      date = move(date, Math.sign(wait));
      if (working(r, date)) left--;
    }
  } else if (unit === 'days') date = move(date, wait);
  else if (unit === 'months') date = repeatAt(date + 'T12:00Z', 'monthly', wait, 'UTC').slice(0, 10);
  if (time >= r.end) { date = move(date, 1); time = r.start; }
  if (!working(r, date) || time < r.start) {
    while (!working(r, date)) date = move(date, 1);
    time = r.start;
  }
  return date + 'T' + time === wall ? start : openAt(r, date, time);
}
export function inHours(r, now) {
  const wall = local(now, r.zone);
  return working(r, wall.slice(0, 10)) && wall.slice(11) >= r.start && wall.slice(11) < r.end;
}
export function matches(raw, { op, value }) {
  const actual = String(raw ?? '').trim().toLowerCase(), desired = String(value ?? '').trim().toLowerCase();
  if (op === 'empty') return !actual;
  if (op === 'has') return !!actual;
  if (op === 'is') return actual === desired;
  if (op === 'not') return actual !== desired;
  if (op === 'contains') return actual.includes(desired);
  if (!actual || !Number.isFinite(Number(actual))) return false;
  const a = Number(actual), b = Number(desired);
  return { gt: a > b, gte: a >= b, lt: a < b, lte: a <= b }[op];
}
function fieldValue(field, row, client, signed) {
  if (field.startsWith('client/')) return client.data.values?.[field.slice(7)];
  if (field.startsWith('work/')) return row.data.values?.[field.slice(5)];
  switch (field) {
    case 'company': return client.data.company;
    case 'email': case 'category': return client[field];
    case 'amount': return row.amount || row.data.priced ? row.amount / 100 : '';
    case 'signed': return signed.has(row.id) ? 'yes' : 'no';
    case 'awaiting': return row.data.awaiting ? 'yes' : 'no';
    case 'subject': case 'assignee': return row[field];
    default: return row.data[field];
  }
}

export function candidates(r, db) {
  const signed = new Set(db.notes.filter((n) => n.event === 'Completed' && reportOf(n.report)?.name).map((n) => n.entry));
  const latest = new Map();
  if (r.clock === 'last') for (const item of db.items) {
    if (item.archived || item.data.automatic || item.kind !== 'log' || (!r.imports && imported(item))) continue;
    const at = Date.parse(item.when_at);
    if (Number.isFinite(at)) latest.set(item.client, Math.max(latest.get(item.client) ?? 0, at));
  }
  const rows = r.kind === 'contact' ? [...db.clients.values()] : db.items.filter((row) => row.kind === r.kind);
  const result = [];
  for (const row of rows) {
    const client = r.kind === 'contact' ? row : db.clients.get(row.client);
    if (!client || client.archived || row.archived || client.merged_into || row.data.automatic) continue;
    if (!r.imports && imported(row)) continue;
    if (r.stage && r.stage !== row.state && !db.settings.jobSteps?.some((s) =>
      r.stage === 'step/' + s.id && s.id === row.data.step && s.state === row.state)) continue;
    const value = (field) => fieldValue(field, row, client, signed);
    if (!r.conditions.every((c) => matches(value(c.field), c))) continue;
    let anchor;
    if (r.clock === 'last') anchor = latest.get(client.id);
    else if (r.clock === 'when' || r.clock === 'bell') anchor = Date.parse(r.clock === 'when' ? row.when_at : row.bell);
    else if (r.clock !== 'match') {
      const date = value(r.clock);
      if (ymd(date)) anchor = openAt(r, date, r.start);
    }
    if (r.clock !== 'match' && !Number.isFinite(anchor)) continue;
    result.push({ row, client, anchor });
  }
  return result;
}

export function messageFor(r, { row, client }) {
  return r.message.replace(/\{(subject|customer)\}/g, (_, token) => token === 'customer' ? client.name : row.subject || client.name);
}
// A field worker can see a job and its notes. A follow-up belongs to the
// office, even when the original job belongs to a field worker.
export function recipient(r, row, people, escalation) {
  const action = escalation ? 'follow' : r.action;
  const owner = escalation ? 'manager' : r.owner;
  if (action === 'note') return '';
  if (owner === 'office') return '';
  if (owner === 'manager') return people.find((p) => p.job === 'manager')?.id ?? null;
  if (owner === 'assigned' && !row.assignee) return '';
  const person = people.find((p) => p.id === (owner === 'assigned' ? row.assignee : owner));
  if (!person) return null;
  return action === 'follow' && person.job === 'field' ? '' : person.id;
}
const imported = (row) => row.external_id || row.external_source || row.data.imported;

export function validateSchedule(r) {
  if (!Number.isInteger(r.wait) || !Object.hasOwn(units, r.unit) || Math.abs(r.wait) > (r.unit === 'months' ? 60 : 730) ||
      (r.wait < 0 && ['match', 'last'].includes(r.clock))) return 'Check the delay. Only a scheduled date can have a lead time.';
  if (!short(r.zone, 80)) return 'Choose a time zone.';
  try { local(0, r.zone); } catch { return 'Choose a valid time zone.'; }
  if (!Array.isArray(r.days) || !r.days.length || r.days.length > 7 || !r.days.every((n) => Number.isInteger(n) && n >= 0 && n < 7) ||
      !validTime(r.start) || !validTime(r.end) || r.start >= r.end) return 'Choose working days and an end time later than the start.';
  if (!Array.isArray(r.holidays) || r.holidays.length > 100 || !r.holidays.every(ymd)) return 'Enter up to 100 holidays as YYYY-MM-DD.';
  return '';
}
