/** Civil time belongs to the viewer. An instant is always sent as UTC.
 * Work with calendar dates separately, including during daylight saving changes. */
const pad = (n) => String(n).padStart(2, '0');
let deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const clocks = new Map();
let preference = '';
export const zone = () => preference || deviceZone;
function clock(inZone) {
  if (!clocks.has(inZone)) clocks.set(inZone, new Intl.DateTimeFormat('en-CA', {
    timeZone: inZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }));
  return clocks.get(inZone);
}
export function useZone(choice) {
  deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  try { if (choice) clock(choice); preference = choice || ''; } catch { preference = ''; }
}
export function local(value = new Date(), inZone = zone()) {
  if (value === '' || value == null) return '';
  const d = new Date(value);
  if (!Number.isFinite(d.valueOf())) return '';
  const parts = Object.fromEntries(clock(inZone).formatToParts(d).map((x) => [x.type, x.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
export const day = (value, inZone) => local(value, inZone).slice(0, 10);
export const showDate = (value, inZone = zone()) => value && local(value, inZone) ? new Date(value).toLocaleString(undefined,
  { timeZone: inZone, dateStyle: 'medium', timeStyle: 'short' }) : '';
export const sqlUTC = (v) => /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d+)?$/.test(v) ? v.replace(' ', 'T') + 'Z' : v;
export function sourceDate(value) {
  if (!value || /^\d{4}-\d\d-\d\d$/.test(value)) return value;
  return showDate(sqlUTC(value)) || value;
}
/** Resolve a minute selected on the wall clock. Two possible offsets can apply during
 * a transition. Choose the earlier occurrence for new times. Never silently shift a gap. */
export function iso(value, inZone = zone()) {
  if (value === '' || value == null) return '';
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return new Date(value).toISOString();
  const target = Date.parse(value + ':00Z');
  const candidates = new Set();
  for (const delta of [-36, 0, 36]) {
    const sample = target + delta * 3_600_000;
    const offset = Date.parse(local(sample, inZone) + ':00Z') - sample;
    if (local(target - offset, inZone) === value) candidates.add(target - offset);
  }
  if (!candidates.size) throw new RangeError(`${value.replace('T', ' ')} does not exist in ${inZone}. Choose another time.`);
  return new Date(Math.min(...candidates)).toISOString();
}
export function move(date, days) {
  const d = new Date(date + 'T12:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** Anchor each repeat to the first date so Jan 31 → Feb 28 → Mar 31. */
export function repeatAt(value, frequency, index, inZone = zone()) {
  if (!value || !index) return value;
  const wall = local(value, inZone), date = wall.slice(0, 10);
  let next;
  if (frequency === 'weekly') next = move(date, 7 * index);
  else {
    const [year, month, n] = date.split('-').map(Number);
    const end = new Date(Date.UTC(year, month + index * (frequency === 'yearly' ? 12 : 1), 0));
    next = end.toISOString().slice(0, 8) + pad(Math.min(end.getUTCDate(), n));
  }
  return iso(next + wall.slice(10), inZone);
}
