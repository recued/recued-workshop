/** Owner setup gets counts and fixed labels. Work descriptions, people,
 * album identifiers and the records returned by Recued stay off this page. */
import { readFile } from 'node:fs/promises';
import { today } from '../page/format.js';
import { eventLimit, shiftFile } from './operations.mjs';
import { isId } from './pictures.mjs';
import { readGroup } from './record-pages.mjs';
import { workList } from './shift-work.mjs';

function days(at) {
  const start = new Date(at);
  start.setHours(0, 0, 0, 0);
  const previous = new Date(start);
  previous.setDate(previous.getDate() - 1);
  return { date: today(start), zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    start: start.valueOf(), previous: previous.valueOf() };
}

// Calendar days on this computer. A daylight-saving change can put the
// same hour on successive days 23 or 25 hours apart.
function civil(at) {
  const d = new Date(at);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
}

function firstWeek(installedAt, at) {
  if (!Number.isSafeInteger(installedAt) || installedAt <= 0 || installedAt > at) return;
  const day = 1 + civil(at) - civil(installedAt);
  if (day >= 1 && day <= 7) return { day, activeDays: null };
}

const empty = () => ({ today: 0, yesterday: 0 });
const validCount = n => Number.isSafeInteger(n) && n >= 0;
const usable = object => object && typeof object === 'object' && !Array.isArray(object);
const check = ok => { if (!ok) throw new Error('Incomplete dashboard data'); };

// Only confirmed actions from the kit's vocabulary count as business activity.
// Handover and rule history also share the journal, including free text.
export function shiftSummary(book, kit, at, observe, record) {
  const { start, previous } = days(at);
  const categories = new Map(), counts = empty(), limited = { today: false, yesterday: false };
  const handovers = { open: 0, escalated: 0, snoozed: 0, unassigned: 0, sources: [] };
  const { events, sources } = kit.operations;
  check(usable(book));
  for (const [key, list] of Object.entries(book)) {
    check(usable(list) && typeof list.source === 'string' && Object.hasOwn(sources, list.source));
    check(Array.isArray(list.events) && Array.isArray(list.notes) && (!list.work || usable(list.work)));
    const spec = sources[list.source];
    const album = list.album ?? '';
    check((spec.album ? isId(album) : album === '') && key === list.source + '/' + album);
    const known = new Set(Object.values(events).filter(([id]) => id === list.source).map(([, name]) => name));
    let oldest = Infinity;
    for (const e of list.events) {
      check(usable(e) && validCount(e.at) && typeof e.what === 'string');
      oldest = Math.min(oldest, e.at);
      if (e.at > at || !known.has(e.what)) continue;
      record?.(e);
      if (e.at < previous) continue;
      const day = e.at >= start ? 'today' : 'yesterday';
      const category = categories.get(e.what) ?? empty();
      category[day]++; counts[day]++;
      categories.set(e.what, category);
    }
    if (list.events.length >= eventLimit) {
      if (oldest >= start) limited.today = true;
      if (oldest >= previous) limited.yesterday = true;
    }
    // Only notes have their authoritative completion status here. In
    // particular, assignments and old alerts can outlive their business row.
    const ids = new Set();
    for (const n of list.notes) {
      check(usable(n) && typeof n.id === 'string' && n.id && !ids.has(n.id) && validCount(n.at));
      ids.add(n.id);
    }
    const tasks = workList(list, [], [], at);
    if (tasks.length && !handovers.sources.some(s => s.screen === list.source))
      handovers.sources.push({ screen: list.source, action: spec.label });
    for (const task of tasks) {
      observe?.(task.assigned);
      handovers.open++;
      if (task.escalated) handovers.escalated++;
      if (task.until) handovers.snoozed++;
      if (!task.assigned) handovers.unassigned++;
    }
  }
  return { counts, limited, activity: Array.from(categories, ([name, days]) => ({ name, ...days }))
    .sort((a, b) => b.today - a.today || b.yesterday - a.yesterday || a.name.localeCompare(b.name)), handovers };
}

// Keep assignment keys inside the report builder. A role can have several
// active accounts and an assignment can outlive the account that held it.
function workload(counts, config, kit) {
  const jobs = new Map(kit.jobs.filter(j => j.id !== 'wall').map(j => [j.id,
    { name: j.name, open: 0, active: 0, peak: 0 }]));
  const roles = new Map((config.people ?? []).map(p => [p.contract_id, jobs.get(p.job)]));
  let open = 0, unassigned = 0, unknown = 0;
  for (const [id, n] of counts) {
    check(id == null || typeof id === 'string');
    open += n;
    const job = roles.get(id);
    if (!id) unassigned += n;
    else if (!job) unknown += n;
    else if (n) {
      job.active++;
      job.open += n;
      job.peak = Math.max(job.peak, n);
    }
  }
  return { open, unassigned, unknown, roles: [...jobs.values()].filter(job => job.active) };
}

const increment = (map, key) => map.set(key, 1 + (map.get(key) ?? 0));
async function history(folder, config, kit, at, manager, week) {
  try {
    const raw = await readFile(shiftFile(folder, config), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return '{}';
      throw error;
    });
    const book = JSON.parse(raw), counts = new Map();
    const active = new Set();
    const shifts = shiftSummary(book, kit, at, manager ? id => increment(counts, id) : undefined,
      week ? e => { if (e.at >= config.installedAt) active.add(civil(e.at)); } : undefined);
    if (manager) {
      shifts.workload = workload(counts, config, kit);
      if (week) week.activeDays = active.size;
    }
    return { shifts, book };
  } catch { return { shifts: null }; }
}

// Records counts every matching row before paging. Never infer a total
// from the first page, or accept missing or truncated grouping information.
async function groupCounts(owner, kit, { entity, filters, group }, wait, at) {
  const { group_counts: result } = await owner.call('records.search', {
    owner: { publisher: kit.publisher, pack_slug: kit.pack.slug },
    entity, filters: typeof filters === 'function' ? filters(at) : filters ?? {}, group_by: group, limit: 1,
  }, wait);
  check(result?.complete === true && result.group_by === group && Array.isArray(result.groups));
  const totals = new Map();
  for (const { key, count } of result.groups) {
    check(validCount(count) && !totals.has(key));
    totals.set(key, count);
  }
  return totals;
}

// Share one deadline across the live lists and their optional breakdowns.
async function within(deadline, read) {
  const left = deadline - performance.now();
  check(left > 0);
  if (!Number.isFinite(left)) return read();
  let timer;
  try {
    return await Promise.race([read(Math.ceil(left / 1000)), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Live count timed out')), left);
    })]);
  } finally { clearTimeout(timer); }
}

async function readList(source, { kit, shop, owner, at, connection, deadline, manager, config, book }) {
  const { board, screen = board, label, tab, action } = source;
  const link = { screen, label, tab, action: action ?? 'Open ' + (tab ?? label) };
  if (manager && source.sales) link.sales = true;
  if (manager && (board || source.workload)) link.workload = null;
  if (connection !== 'ok') return { ...link, issue: 'offline' };
  if (!board && !owner) return { ...link, issue: 'connect' };
  try {
    const spec = board && kit.operations.sources[board];
    const result = await within(deadline, wait => board ? shop.readBoard(spec.read) : groupCounts(owner, kit, source, wait, at));
    const data = board ? spec.rows(result, at) : (...keys) => keys.reduce((n, key) => n + (result.get(key) ?? 0), 0);
    const metrics = source.metrics(data).map(([name, count, suggestion, priority]) => {
      check(validCount(count));
      return { name, count, ...(count && suggestion ? { suggestion, priority } : {}) };
    });
    try {
      if (manager && board && book) {
        const counts = new Map(), details = book[board + '/']?.details;
        for (const row of data) if (row.work && !row.closed) increment(counts, details?.['/' + row.id]?.assigned);
        link.workload = workload(counts, config, kit);
      }
    } catch { /* Preserve the independently confirmed totals. */ }
    return { ...link, metrics };
  } catch { return { ...link, issue: 'unavailable' }; }
}

export async function dashboard({ folder, config, kit, shop, owner, at, connection, team, health, manager, liveMs = Infinity }) {
  const { date, zone } = days(at);
  const week = manager && firstWeek(config.installedAt, at);
  const { shifts, book } = kit.operations ? await history(folder, config, kit, at, manager, week) : { shifts: null };
  const lists = [], deadline = performance.now() + liveMs;
  const sources = [...(kit.operations?.dashboard ?? []), ...(manager ? kit.operations?.managerLists ?? [] : [])];
  for (const source of sources)
    lists.push(await readList(source, { kit, shop, owner, at, connection, deadline, manager, config, book }));
  // Private assignment fields cannot be grouped by Records. Only after
  // the headline counts, tally the matching open rows in memory. Discard
  // the split on a deadline, lost pairing, or any change in the total.
  if (manager && owner) for (const [i, source] of sources.entries()) {
    const spec = source.workload, result = lists[i];
    if (!spec || !result.metrics) continue;
    const counts = new Map(), expected = result.metrics[0].count;
    try {
      if (expected) await readGroup({ kit, entity: source.entity, ...spec,
        read: query => within(deadline, wait => owner.call('records.search', query, wait)),
        live: () => !owner.open || owner.open(), visit: row => increment(counts, spec.assigned(row)) });
      const load = workload(counts, config, kit);
      if (load.open === expected) result.workload = load;
    } catch { /* Preserve the independently confirmed totals. */ }
  }
  let care = null, training = null, automation = null;
  try {
    const { warnings, update, backup, recentBackup, rules } = await health();
    care = { warnings, pending: !!update?.pending,
      ...(recentBackup === false && { backup: backup?.changed ? 'changed' : 'due' }) };
    if (manager && rules) automation = rules;
  } catch { /* The activity and live lists still stand on their own. */ }
  try {
    const { accounts } = team();
    training = { total: accounts.length, unfinished: accounts.filter(a => a.done < a.total).length };
  } catch { /* Missing team information is never a completed checklist. */ }
  // Opening tasks may include private instructions. Only counts belong on the overview.
  const list = manager && config.setupChecklist;
  const opening = Array.isArray(list?.tasks) && Array.isArray(list.done) && list.tasks.length ?
    { total: list.tasks.length, done: list.tasks.filter((_, i) => list.done.includes(i)).length } : null;
  return { at, date, zone, connection, layout: kit.layout, lists, shifts, care, training, ...(week && { week }),
    ...(manager && { tracking: !!kit.operations, automation }), ...(opening && { opening }) };
}
