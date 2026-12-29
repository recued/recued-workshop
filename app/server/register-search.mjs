/** Office queries run on the Workshop computer. The only data source is
 * the signed-in person's read recipe. Nothing here is saved to disk. */
import { officePages } from '../page/register-pages.js';
import { calendarRange, dateOf, dateRange, day, due, finished, prepare, selectRows } from '../page/blocks/register-model.js';
import { overview, report } from '../page/blocks/register-summary.js';
import { attention, changes, suggestedNext, touch } from '../page/blocks/register-work.js';
import { scheduleIssues } from '../page/blocks/register-schedule.js';
import { Refused } from './http.mjs';

const size = 60;
const invalid = () => { throw new Refused(400, { ok: false, why: 'page' }); };
const check = ok => { if (!ok) invalid(); };
const text = value => typeof value === 'string' && value.length <= 512;
const parts = ['mine', 'shared', 'clients', 'items', 'notes', 'files', 'links'];
const date = value => /^\d{4}-\d\d-\d\d$/.test(value) && isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const zones = new Set();
function zoneFor(zone) {
  if (!zones.has(zone)) {
    check(typeof zone === 'string' && zone.length <= 80);
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { invalid(); }
    if (zones.size > 500) zones.clear();
    zones.add(zone);
  }
  return zone;
}

function pageOf(body) {
  const { page, since } = body;
  check(page && text(page.tab) && (page.id === undefined || text(page.id)) &&
    (since == null || Number.isFinite(since)) &&
    (page.offset == null || Number.isSafeInteger(page.offset) && page.offset >= 0));
  const filters = page.filters ?? {};
  check(typeof filters === 'object' && !Array.isArray(filters));
  for (const [name, value] of Object.entries(filters)) {
    if (['reverse', 'overdue', 'archived'].includes(name)) check(typeof value === 'boolean');
    else check(text(value));
  }
  for (const v of [page.date, filters.from, filters.to]) if (v) check(date(v));
  return { ...page, filters };
}

function indexOf(source) {
  const db = prepare(source);
  const categories = new Set(), books = new Map();
  let latest = 0, active = 0;
  for (const row of db.clients.values()) {
    if (!row.archived) active++;
    if (row.category) categories.add(row.category);
    if (row.external_source && row.external_account_id) {
      const key = JSON.stringify([row.external_source, row.external_account_id]);
      books.set(key, (books.get(key) || 0) + 1);
    }
  }
  for (const name of ['clients', 'items', 'notes', 'files'])
    for (const row of source[name]) latest = Math.max(latest, touch(row));
  const summary = { latest, active, clients: source.clients.length, items: source.items.length, categories: [...categories].sort(),
    books: [...books].map(([key, n]) => [...JSON.parse(key), n]), fields: db.fields };
  return { db, source, summary };
}

const raw = ({ person, data, requests, onSite, ...row }) => row;
function project(index, body, now) {
  const { db, summary, source } = index;
  const page = pageOf(body), { tab, id, filters } = page;
  const inZone = zoneFor(db.zone || body.zone || 'UTC');
  const meta = { ...summary, offset: 0, size, total: 0 };
  const clients = new Set(), entries = new Set();
  const window = (rows) => {
    meta.total = rows.length;
    meta.offset = Math.min(page.offset || 0, Math.max(0, Math.floor((rows.length - 1) / size) * size));
    return rows.slice(meta.offset, meta.offset + size);
  };
  const notes = [], files = [], links = [];
  if (body.since != null && body.since < summary.latest) {
    const updates = changes(db, body.since);
    meta.updates = updates.length;
    if (tab === 'What changed' && !id) meta.recent = window(updates).map(({ row, ...other }) =>
      ({ ...other, row: { id: row.id, name: row.name, subject: row.subject, kind: row.kind } }));
  }
  if (id) {
    if (page.client && text(page.client)) clients.add(page.client);
    if (page.contact) {
      clients.add(id);
      const history = db.items.filter(row => !row.archived && row.client === id);
      const time = r => Date.parse(dateOf(r, 'Activity')) || r._record.created_at;
      history.sort((a, b) => time(b) - time(a));
      meta.openWork = history.some(r => !finished(r) && (r.kind !== 'log' || r.bell || r.data.awaiting));
      for (const r of window(history)) entries.add(r.id);
      const action = suggestedNext(db, { id });
      if (action && !entries.has(action.id)) meta.nextAction = raw(action);
    } else {
      entries.add(id);
      const item = db.entries.get(id);
      if (item) {
        if (item.data.from) entries.add(item.data.from);
        for (const r of db.items) if (r.data.from === id) entries.add(r.id);
        for (const link of source.links) if (link.id === id) links.push({ ...link });
      }
    }
  } else if (tab === 'Today') {
    const info = meta.today = overview(db, inZone, now, size);
    for (const id of info.birthdays) clients.add(id);
    for (const group of [info.planned.map(e => e.id), info.sales, info.upcoming, info.pending, info.late])
      for (const id of group) entries.add(id);
  } else if (tab === 'Team history' && body.things) {
    check(Array.isArray(body.things) && body.things.length <= 200 && body.things.every(text));
    const ids = new Set(body.things);
    for (const key of ids) {
      if (db.clients.has(key)) clients.add(key);
      if (db.entries.has(key)) entries.add(key);
    }
    for (const name of ['notes', 'files']) {
      for (const r of source[name]) if (ids.has(r.id)) {
        entries.add(r.entry);
        (name === 'notes' ? notes : files).push(r);
      }
    }
  } else if (!['What changed', 'Team history'].includes(tab)) {
    let rows = selectRows(db, page, { inZone, now, ordered: tab !== 'Reports' });
    if (tab === 'Reports') {
      meta.report = report(rows, db.people, now);
      meta.total = rows.length;
    } else {
      if (tab === 'Needs attention') rows = rows.filter(row => attention(row, now, inZone).length);
      if (tab === 'Gallery') {
        const ids = new Set(source.files.map(file => file.entry));
        rows = rows.filter(r => ids.has(r.id));
      }
      if (tab === 'Calendar') {
        const dates = calendarRange(page.date || day(now, inZone), page.format);
        const { start, end } = dateRange(dates[0], dates.at(-1), inZone);
        rows = rows.filter(r => [r.when_at, due(r)].some(v => v && (start == null ?
          dates.includes(day(v, inZone)) : Date.parse(v) >= start && Date.parse(v) < end)));
      }
      for (const row of window(rows)) (tab === 'Contacts' ? clients : entries).add(row.id);
    }
  }
  const items = [];
  for (const key of entries) {
    const row = db.entries.get(key);
    if (row) { clients.add(row.client); items.push(raw(row)); }
  }
  if (entries.size && (tab !== 'Team history' || id)) {
    for (const n of source.notes) if ((!page.contact && n.entry === id) || (n.event || n.reviewed) && entries.has(n.entry)) notes.push(n);
    for (const file of source.files) if ((!page.contact && file.entry === id) || tab === 'Gallery' && entries.has(file.entry)) files.push(file);
  }
  return { who: source.who, preferences: source.preferences, mine: source.mine, shared: source.shared,
    clients: [...clients].map(key => db.clients.get(key)).filter(Boolean).map(raw), items, files, notes, links, window: meta };
}

function scheduling(db, body) {
  const { jobs, exclude } = body;
  check(Array.isArray(jobs) && jobs.length <= size && Array.isArray(exclude) && exclude.length <= size && exclude.every(text));
  for (const r of jobs) check(r && typeof r.subject === 'string' && text(r.assignee) && text(r.when_at) && Number.isFinite(r.duration));
  const omit = new Set(exclude);
  return { issues: scheduleIssues({ ...db, items: db.items.filter(r => !omit.has(r.id)) }, jobs, null, zoneFor(db.zone || body.zone || 'UTC')) };
}

// One snapshot per staff key and layout. A slow first walk continues across
// HTTP polls. Publish only complete reads, never partial counts or results.
export function makeRegisterSearch({ changes = () => 0, now = Date.now, wait = 1250 } = {}) {
  const slots = new Map();
  function drop(key) {
    clearTimeout(slots.get(key)?.timer);
    slots.delete(key);
  }
  return async function search(key, body, read, people) {
    const time = now();
    let slot = slots.get(key);
    if (!slot) {
      if (slots.size >= 3) {
        const oldest = [...slots.keys()].find(k => !slots.get(k).work);
        if (!oldest) return { ok: false, why: 'busy' };
        drop(oldest);
      }
      slot = {};
    }
    drop(key);
    slots.set(key, slot);
    const expire = () => { slot.timer = setTimeout(() => drop(key), 30 * 60_000); slot.timer.unref(); };
    const revision = changes();
    if (!slot.work && !slot.error && (!slot.index || revision !== slot.revision ||
      (!body.poll && (body.fresh || time - slot.checked >= 30_000 || slot.small)))) {
      const full = !slot.index || time - slot.began >= 6 * 60 * 60_000;
      slot.count = 0;
      slot.work = officePages(read, { order: '-_record.updated_at',
        previous: !full && slot.index.source, progress: n => { slot.count += n; } }).then(result => {
        if (!result.ok) { slot.error = result; return; }
        const source = result.answer;
        if (!parts.every(name => Array.isArray(source[name]))) throw new Error('Missing register list');
        slot.index = indexOf(source);
        slot.small = parts.reduce((n, name) => n + source[name].length, 0) <= size;
        slot.checked = now();
        slot.revision = revision;
        if (full) slot.began = time;
      }).catch(() => { slot.error = { ok: false, why: 'offline' }; }).finally(() => {
        slot.work = null;
        expire();
      });
    }
    if (slot.work) {
      let timer;
      await Promise.race([slot.work, new Promise(resolve => { timer = setTimeout(resolve, wait); })]);
      clearTimeout(timer);
      if (slot.work) return { ok: true, pending: true, count: slot.count };
    } else expire();
    if (slot.error) { drop(key); return slot.error; }
    if (slot.revision !== changes()) return { ok: true, pending: true, count: slot.count };
    const { db, source } = slot.index;
    db.people = new Map(people.map(p => [p.id, p.name]));
    if (!db.people.has(db.who)) db.people.set(db.who, 'Me');
    if (body.action === 'schedule') return { ok: true, answer: scheduling(db, body) };
    const answer = slot.small || body.action === 'all' ? { ...source, links: source.links.map(link => ({ ...link })) } :
      project(slot.index, body, now());
    return { ok: true, answer: { ...answer, people } };
  };
}
