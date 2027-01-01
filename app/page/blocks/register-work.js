import { finished, due, day, move, overdue, valuesOf } from './register-model.js';
import { repeatAt, zone } from './register-clock.js';
import { prospectAttention } from './prospect-model.js';

export const waiting = ['Waiting for parts', 'Waiting for customer', 'Waiting for approval', 'Return visit'];
export function attention(row, now = Date.now(), inZone) {
  if (row.archived) return [];
  const why = row.requests?.length ? ['Customer reply'] : [];
  if (finished(row)) return why;
  if (overdue(row, now)) why.push('Overdue follow-up');
  if (row.kind === 'log' && row.data?.prospect) why.push(...prospectAttention(row.data.prospect,
    { action: row.data.action, assignee: row.assignee, bell: row.bell }, now, inZone));
  if (row.kind === 'job') {
    if (!row.assignee) why.push('Unassigned');
    if (waiting.includes(row.state)) why.push(row.state);
    else if (!row.when_at) why.push('Unscheduled');
    else if (row.state !== 'Working' && day(row.when_at, inZone) < day(now, inZone)) why.push('Missed visit');
  }
  if (row.kind === 'sale' && !row.bell) why.push('Needs a next action');
  if (row.data?.awaiting) why.push('Awaiting reply');
  return why;
}
export function occurrences(first, frequency, count, key, inZone = zone()) {
  if (!frequency) return [first];
  if (!['weekly', 'monthly', 'yearly'].includes(frequency) || !Number.isInteger(count) || count < 2 || count > 52)
    throw new RangeError('Choose 2 to 52 occurrences.');
  if (!['job', 'reminder'].includes(first.kind) || finished(first) || !(first.kind === 'job' ? first.when_at : first.bell))
    throw new RangeError('Add a date and keep the job or follow-up open before repeating it.');
  return Array.from({ length: count }, (_, i) => ({ ...first,
    when_at: repeatAt(first.when_at, frequency, i, inZone), bell: repeatAt(first.bell, frequency, i, inZone),
    data: { ...first.data, series: { id: key, number: i + 1, count, frequency, zone: inZone } },
  }));
}
export const touch = (r) => Number(r._record?.updated_at || r._record?.created_at || 0);
export function changes(db, since) {
  const entries = new Map();
  for (const row of [...db.clients.values(), ...db.items]) {
    if (touch(row) > since && row.changed_by_id !== db.who) entries.set(row.id, { row, by: row.changed_by, at: touch(row), text: row.state || 'Contact' });
  }
  for (const extra of [...db.files, ...db.notes]) {
    const row = db.entries.get(extra.entry), at = touch(extra);
    if (!row || at <= since || at <= (entries.get(row.id)?.at ?? 0) || extra.changed_by_id === db.who) continue;
    entries.set(row.id, { row, by: extra.changed_by, at, text: extra.message || 'Attachment added' });
  }
  return [...entries.values()].sort((a, b) => b.at - a.at);
}
function matchKeys(row) {
  const norm = (s) => s?.trim().normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
  const numbers = [row.mobile, row.data.work, row.data.home].map((x) => x?.replace(/\D/g, '')).filter((x) => x?.length >= 7);
  return [['Email', norm(row.email)], ...numbers.map((x) => ['Phone', x]), ['Name', norm(row.name)]].filter(([, v]) => v);
}

// Each match is a prompt for a person. Never link, merge or overwrite by
// name, phone or email. Include both sides of repeats inside the new list.
export function possibleContacts(rows, clients) {
  const stored = new Map(), incoming = new Map();
  for (const person of clients) {
    if (person.archived) continue;
    for (const [label, value] of matchKeys(person)) {
      const key = label + '/' + value;
      if (!stored.has(key)) stored.set(key, []);
      stored.get(key).push(person);
    }
  }
  const matches = rows.map(() => new Set());
  for (const [i, row] of rows.entries()) {
    for (const [label, value] of matchKeys(row)) {
      const key = label + '/' + value, other = incoming.get(key);
      if (other !== undefined && other !== i) {
        matches[i].add(label + ' also in row ' + (other + 1));
        matches[other].add(label + ' also in row ' + (i + 1));
      } else incoming.set(key, i);
      const list = stored.get(key);
      if (list) matches[i].add(label + ' matches ' + list[0].name + (list.length > 1 ? ' and ' + (list.length - 1) + ' more' : ''));
    }
  }
  return matches.map((set) => [...set]);
}
export function duplicatePairs(clients) {
  const seen = new Map(), found = new Map();
  for (const row of clients) {
    if (row.archived) continue;
    for (const [label, value] of matchKeys(row)) {
      const key = label + '/' + value, other = seen.get(key);
      if (!other) seen.set(key, row);
      else if (other.id !== row.id) {
        const pair = JSON.stringify([other.id, row.id]);
        if (!found.has(pair)) found.set(pair, { first: other, second: row, matches: [] });
        const labels = found.get(pair).matches;
        if (!labels.includes(label)) labels.push(label);
      }
    }
  }
  return [...found.values()];
}
export function mergeValues(keep, other) {
  const fill = (a, b) => Object.fromEntries(Object.entries({ ...b, ...a }).map(([k, v]) => [k, v === '' || v == null ? b?.[k] ?? v : v]));
  const data = fill(keep.data, other.data);
  data.values = fill(keep.data.values, other.data.values);
  data.sites = [...keep.data.sites ?? [], ...other.data.sites ?? []];
  data.notes = [...new Set([keep.data.notes, other.data.notes].filter(Boolean))].join('\n');
  // The surviving source reference stays with its own account. The archive holds the other original.
  for (const k of ['categoryId', 'sourceCreated', 'sourceUpdated', 'syncId', 'sourceId', 'imported', 'previousImports']) data[k] = keep.data[k];
  if (keep.data.address) for (const k of ['lat', 'lon']) data[k] = keep.data[k];
  return { id: keep.id, seen: keep._record.revision, other: other.id, revision: other._record.revision,
    name: keep.name, mobile: keep.mobile || other.mobile || '', category: keep.category || other.category || '',
    email: keep.email || other.email || '', details: JSON.stringify(data) };
}
export function importBatches(db) {
  const result = new Map();
  const occupied = new Set(db.items.filter((row) => !row.archived).map((r) => r.client));
  const attached = new Set([...db.notes, ...db.files].map((r) => r.entry));
  for (const item of db.items) if (!item.archived && item.data.from) attached.add(item.data.from);
  for (const row of [...db.clients.values(), ...db.items]) {
    for (const meta of [...(row.data.previousImports ?? []), row.data.imported]) {
      if (!meta?.id) continue;
      if (!result.has(meta.id)) result.set(meta.id, { ...meta, expected: meta.total, safe: [], protected: [], undone: [], total: 0 });
      const batch = result.get(meta.id);
      batch.total++;
      if (meta.undone) batch.undone.push(row);
      else if (row.last_tap !== meta.tap || row.merged_into || attached.has(row.id) || occupied.has(row.id)) batch.protected.push(row);
      else batch.safe.push(row);
    }
  }
  return [...result.values()].sort((a, b) => b.at - a.at);
}
export const undoValues = (row, undoTap) => valuesOf({ ...row, archived: true,
  data: { ...row.data, imported: { ...row.data.imported, undone: true, undoTap } } });
export function suggestedNext(db, person) {
  return db.items.filter((r) => r.client === person.id && !r.archived && due(r))
    .sort((a, b) => new Date(due(a)) - new Date(due(b)))[0];
}
export const terms = (db, name) => db.settings.words?.[name] || name;
export const stageName = (db, row) => db.settings.jobSteps?.find((step) => step.id === row.data?.step && step.state === row.state)?.label ?? row.state;
export const nextDay = () => move(day(), 1) + 'T09:00';
