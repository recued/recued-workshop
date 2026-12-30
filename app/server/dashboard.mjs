/** Owner setup gets counts and fixed labels. Work descriptions, people,
 * album identifiers and the records returned by Recued stay off this page. */
import { readFile } from 'node:fs/promises';
import { today } from '../page/format.js';
import { eventLimit, shiftFile } from './operations.mjs';
import { isId } from './pictures.mjs';
import { workList } from './shift-work.mjs';

function days(at) {
  const start = new Date(at);
  start.setHours(0, 0, 0, 0);
  const previous = new Date(start);
  previous.setDate(previous.getDate() - 1);
  return { date: today(start), zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    start: start.valueOf(), previous: previous.valueOf() };
}

const empty = () => ({ today: 0, yesterday: 0 });
const validCount = n => Number.isSafeInteger(n) && n >= 0;
const usable = object => object && typeof object === 'object' && !Array.isArray(object);
const check = ok => { if (!ok) throw new Error('Incomplete dashboard data'); };

// Only confirmed actions from the kit's vocabulary count as business activity.
// Handover and rule history also share the journal, including free text.
export function shiftSummary(book, kit, at) {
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
      if (e.at < previous || e.at > at || !known.has(e.what)) continue;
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
      handovers.open++;
      if (task.escalated) handovers.escalated++;
      if (task.until) handovers.snoozed++;
      if (!task.assigned) handovers.unassigned++;
    }
  }
  return { counts, limited, activity: Array.from(categories, ([name, days]) => ({ name, ...days }))
    .sort((a, b) => b.today - a.today || b.yesterday - a.yesterday || a.name.localeCompare(b.name)), handovers };
}

async function history(folder, config, kit, at) {
  try {
    const raw = await readFile(shiftFile(folder, config), 'utf8');
    return shiftSummary(JSON.parse(raw), kit, at);
  } catch (error) {
    return error.code === 'ENOENT' ? shiftSummary({}, kit, at) : null;
  }
}

// Records counts every matching row before paging. Never infer a total
// from the first page, or accept missing or truncated grouping information.
async function groupCounts(owner, kit, source, wait) {
  const { group_counts: result } = await owner.call('records.search', {
    owner: { publisher: kit.publisher, pack_slug: kit.pack.slug },
    entity: source.entity, filters: source.filters ?? {}, group_by: source.group, limit: 1,
  }, wait);
  check(result?.complete === true && result.group_by === source.group && Array.isArray(result.groups));
  const totals = new Map();
  for (const { key, count } of result.groups) {
    check(validCount(count) && !totals.has(key));
    totals.set(key, count);
  }
  return (...keys) => keys.reduce((n, key) => n + (totals.get(key) ?? 0), 0);
}

async function readList(source, { kit, shop, owner, at, connection, deadline }) {
  const { board, screen = board, label, tab, action } = source;
  const link = { screen, label, tab, action: action ?? 'Open ' + (tab ?? label) };
  if (connection !== 'ok') return { ...link, issue: 'offline' };
  if (!board && !owner) return { ...link, issue: 'connect' };
  let timer;
  try {
    // One slow live list must not hold up the local counts or every
    // other app. Don't start another read once the overview is due.
    const left = deadline - performance.now();
    if (left <= 0) return { ...link, issue: 'unavailable' };
    const spec = board && kit.operations.sources[board];
    const wait = Number.isFinite(left) ? Math.ceil(left / 1000) : undefined;
    const reading = board ? shop.readBoard(spec.read) : groupCounts(owner, kit, source, wait);
    const result = wait ? await Promise.race([reading, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Live count timed out')), left);
    })]) : await reading;
    const data = board ? spec.rows(result, at) : result;
    const metrics = source.metrics(data).map(([name, count, suggestion, priority]) => {
      check(validCount(count));
      return { name, count, ...(count && suggestion ? { suggestion, priority } : {}) };
    });
    return { ...link, metrics };
  } catch { return { ...link, issue: 'unavailable' }; }
  finally { clearTimeout(timer); }
}

export async function dashboard({ folder, config, kit, shop, owner, at, connection, team, health, liveMs = Infinity }) {
  const { date, zone } = days(at);
  const shifts = await history(folder, config, kit, at);
  const lists = [], deadline = performance.now() + liveMs;
  for (const source of kit.operations.dashboard)
    lists.push(await readList(source, { kit, shop, owner, at, connection, deadline }));
  let care = null, training = null;
  try {
    const { warnings, update, backup, recentBackup } = await health();
    care = { warnings, pending: !!update?.pending,
      ...(recentBackup === false && { backup: backup?.changed ? 'changed' : 'due' }) };
  } catch { /* The activity and live lists still stand on their own. */ }
  try {
    const { accounts } = team();
    training = { total: accounts.length, unfinished: accounts.filter(a => a.done < a.total).length };
  } catch { /* Missing team information is never a completed checklist. */ }
  return { at, date, zone, connection, layout: kit.layout, lists, shifts, care, training };
}
