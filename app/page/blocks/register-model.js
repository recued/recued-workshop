import { unreviewed, visits } from './visit.js';
import { day, iso, move } from './register-clock.js';
export { day, iso, local, move, showDate } from './register-clock.js';

/** Keep the stable keys of custom fields separate from their editable display names. */
export const stages = {
  log: ['Recorded'], reminder: ['Open', 'Done'], job: ['Pending', 'Scheduled', 'Working', 'Waiting for parts', 'Waiting for customer', 'Waiting for approval', 'Return visit', 'Completed', 'Cancelled'],
  sale: ['Enquiry', 'Quoted', 'Won', 'Lost'],
};
export const labels = { contact: 'Contact', log: 'Activity', reminder: 'Follow-up', sale: 'Sale', job: 'Job' };
export const finished = (row) => ['Done', 'Completed', 'Cancelled', 'Won', 'Lost'].includes(row.state);
export const due = (row) => finished(row) ? '' : row.bell || (row.kind === 'reminder' ? row.when_at : '') || '';
export function overdue(row, now = Date.now()) {
  const at = due(row);
  return !row.archived && Boolean(at) && new Date(at).valueOf() < now;
}
export const dated = (row) => row.when_at || row.bell || '';
export const price = (row) => row.data?.priced || row.amount ? (row.amount / 100).toFixed(2) : '';
export const parse = (value) => {
  try { const obj = JSON.parse(value); if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj; } catch { /* Empty extra fields. */ }
  return {};
};
export const record = (row) => ({ ...row, data: parse(row.details) });
export function prepare(answer) {
  const clients = new Map((answer.clients ?? []).map((item) => [item.id, record(item)]));
  const items = (answer.items ?? []).map((item) => ({ ...record(item), person: clients.get(item.client) }));
  const entries = new Map(items.map((item) => [item.id, item]));
  const history = new Map();
  for (const n of answer.notes ?? []) if (n.event || n.reviewed) {
    if (!history.has(n.entry)) history.set(n.entry, []);
    history.get(n.entry).push(n);
  }
  for (const [id, notes] of history) {
    const row = entries.get(id);
    if (!row) continue;
    row.requests = unreviewed(notes);
    const { minutes, segments } = visits(notes);
    if (segments.length) row.onSite = minutes;
  }
  const settings = parse(answer.preferences?.details);
  const fields = Array.isArray(settings.fields) ? settings.fields.filter((x) => x?.id && x.label) : [];
  for (let i = 1; i <= 10; i++) {
    const id = 's' + i;
    if (!fields.some((x) => x.id === id) && items.some((x) => x.data.values?.[id] !== undefined)) fields.push({ id, label: 'Field ' + i, for: 'entry', type: 'text' });
  }
  const categories = Array.isArray(settings.categories) ? settings.categories : [];
  const people = new Map((answer.people ?? []).map((p) => [p.id, p.name]));
  if (!people.has(answer.who)) people.set(answer.who, 'Me');
  const zone = (answer.mine ?? []).map(record).find((v) => typeof v.data.zone === 'string')?.data.zone ?? '';
  const views = [...(answer.mine ?? []), ...(answer.shared ?? [])].map(record).filter((v) => v.data.name && v.data.page);
  return { ...answer, views, zone, people, clients, entries, items, settings, fields: answer.window?.fields ?? fields, categories, files: answer.files ?? [], notes: answer.notes ?? [] };
}
export const custom = (db, type, includeHidden = false) => db.fields.filter((x) =>
  (includeHidden || x.enabled !== false) && (x.for === 'contact' ? type === 'contact' : type !== 'contact' && (!x.for || x.for === 'entry' || x.for === type)));
export function calendarRange(date, mode) {
  const start = mode === 'Month' ? date.slice(0, 8) + '01' : date;
  if (mode === 'Day') return [start];
  const first = move(start, -(new Date(start + 'T12:00').getDay() + 6) % 7);
  const n = mode === 'Week' ? 7 : new Date(start + 'T12:00').getMonth() === new Date(move(first, 35) + 'T12:00').getMonth() ? 42 : 35;
  return Array.from({ length: n }, (_, i) => move(first, i));
}
export function events(rows) {
  return rows.flatMap((row) => {
    const alarm = due(row);
    return [...(row.when_at ? [{ at: row.when_at, row }] : []),
      ...(alarm && alarm !== row.when_at ? [{ at: alarm, alarm: true, row }] : [])];
  }).sort((a, b) => new Date(a.at) - new Date(b.at));
}
export const address = (row) => row.data.address ?? row.person?.data.address ?? '';
export const position = (row) => {
  // A different work address must never send someone to the contact's old coordinates.
  const data = row.data.lat || row.data.lon || row.data.address ? row.data : row.person?.data;
  if (!data || !String(data.lat ?? '').trim() || !String(data.lon ?? '').trim()) return null;
  const lat = Number(data.lat), lon = Number(data.lon);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
};
export const join = (...pieces) => pieces.filter(Boolean).join(' · ');
export const personName = (row) => row.name ?? row.person?.name ?? '';
export const who = (db, row) => row.assignee ? db.people.get(row.assignee) ?? 'Former staff' : 'Unassigned';
export const activity = (row) => row.data.channel || labels[row.kind];
export const dateOf = (row, tab) => tab === 'Follow-ups' ? due(row) : dated(row);
const contains = (str, search) => String(str ?? '').toLowerCase().includes(search.toLowerCase());

// Inclusive civil dates can contain 23 or 25 hours. Fall back to comparing
// local dates if a transition removed midnight itself.
export function dateRange(from, to, inZone) {
  try {
    return { start: from ? Date.parse(iso(from + 'T00:00', inZone)) : -Infinity,
      end: to ? Date.parse(iso(move(to, 1) + 'T00:00', inZone)) : Infinity };
  } catch { return { civil: true }; }
}

/** Views hold a query, never a snapshot of records or permission to see them. */
export function selectRows(db, page, { inZone, now = Date.now(), ordered = true } = {}) {
  const { tab, filters: f = {} } = page;
  const contacts = tab === 'Contacts';
  const rows = contacts ? [...db.clients.values()] : db.items;
  const { start, end, civil } = dateRange(f.from, f.to, inZone);
  const query = f.q?.toLowerCase();
  const found = rows.filter((row) => {
    if (Boolean(row.archived) !== Boolean(f.archived)) return false;
    if (['Jobs', 'My jobs', 'Dispatch'].includes(tab) && row.kind !== 'job') return false;
    if (tab === 'My jobs' && row.assignee !== db.who) return false;
    if (tab === 'Sales' && row.kind !== 'sale') return false;
    if (tab === 'Follow-ups' && !due(row) && row.kind !== 'reminder') return false;
    if (tab === 'Map' && row.kind !== 'job') return false;
    const person = contacts ? row : row.person;
    if (f.category && person?.category !== f.category) return false;
    if (f.overdue && !overdue(row, now)) return false;
    if (f.series && row.data.series?.id !== f.series) return false;
    if (f.step && (row.data.step !== f.step || db.settings.jobSteps?.find((s) => s.id === f.step)?.state !== row.state)) return false;
    if (f.kind && f.kind !== row.kind) return false;
    if (f.state === 'active' ? finished(row) : f.state && row.state !== f.state) return false;
    if (f.assignee && (row.assignee || '-') !== (f.assignee === 'me' ? db.who : f.assignee)) return false;
    if (f.from || f.to) {
      const time = dateOf(row, tab);
      if (!time) return false;
      if (civil) {
        const date = day(time, inZone);
        if ((f.from && date < f.from) || (f.to && date > f.to)) return false;
      } else {
        const at = Date.parse(time);
        if (!Number.isFinite(at) || at < start || at >= end) return false;
      }
    }
    if (f.field && !contains(row.data.values?.[f.field], f.value ?? '')) return false;
    if (!query) return true;
    return [person?.name, person?.category, person?.email, person?.mobile, person?.data.company, person?.data.work, person?.data.home,
      person?.data.fax, person?.data.notes, row.external_id, row.subject, row.state, row.data.notes, row.data.action, row.data.equipmentName, row.data.siteName, address(row), activity(row),
      ...Object.values(row.data.values ?? {})].some((v) => v != null && String(v).toLowerCase().includes(query));
  });
  if (!ordered) return found;
  const value = (row) => {
    if (f.sort === 'name' || (contacts && !f.sort)) return personName(row);
    if (f.sort === 'amount') return row.amount ?? 0;
    if (f.sort === 'stage') return row.state ?? '';
    if (f.sort?.startsWith('field-')) return row.data.values?.[f.sort.slice(6)] ?? '';
    return new Date(dateOf(row, tab) || row._record?.created_at || 0).valueOf();
  };
  const numeric = db.fields.some((x) => x.type === 'number' && 'field-' + x.id === f.sort);
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const keys = new Map(found.map(r => [r, value(r)]));
  return found.sort((a, b) => {
    const x = keys.get(a), y = keys.get(b);
    const order = (typeof x === 'number' && typeof y === 'number') || (numeric && x !== '' && y !== '') ? Number(x) - Number(y) : collator.compare(x, y);
    return order * (f.reverse ? -1 : 1);
  });
}

/** Writes carry the whole original extra-fields object so extensions survive staff edits. */
export function valuesOf(row) {
  const data = { details: JSON.stringify(row.data), archived: Boolean(row.archived) };
  const fields = row.kind ? ['client', 'kind', 'state', 'subject', 'assignee', 'when_at', 'bell'] : ['name', 'category', 'mobile', 'email'];
  for (const field of [...fields, 'external_source', 'external_account_id', 'external_id']) data[field] = row[field] ?? '';
  if (row.kind) for (const name of ['when_at', 'bell']) data[name] = iso(data[name]);
  if (row.kind) Object.assign(data, { duration: row.duration ?? 0, amount: row.amount ?? 0 });
  return data;
}
