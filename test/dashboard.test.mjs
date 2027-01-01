import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';
import { writeFile } from 'node:fs/promises';
import { dashboard, shiftSummary } from '../app/server/dashboard.mjs';
import { shiftFile } from '../app/server/operations.mjs';
import { changeTask, workList } from '../app/server/shift-work.mjs';
import { endAll, kits, start } from './helpers/setup.mjs';

afterEach(endAll);
const kit = id => kits.find(k => k.id === id);
const read = (id, more) => dashboard({ folder: more.folder, config: { industry: id }, kit: kit(id),
  at: Date.now(), connection: 'ok', team: () => ({ accounts: [] }), health: async () => ({ warnings: [] }), ...more });

it('counts confirmed work by calendar day, excludes private text and treats saved assignments as history', () => {
  // The preceding Sunday has only 23 hours on a Pacific computer.
  const at = new Date(2026, 2, 9, 12).getTime();
  const action = (date, what = 'Gave a number') => ({ what, at: date.getTime(), who: 'Sensitive name', item: 'private' });
  const s = { source: 'line', events: [
    action(new Date(at + 1)), action(new Date(at)), action(new Date(2026, 2, 9)), action(new Date(2026, 2, 8, 23, 59)),
    action(new Date(2026, 2, 8)), action(new Date(2026, 2, 7, 23, 59)), action(new Date(at), 'Delegated to Sensitive name'),
  ], notes: [{ id: 'n', at, note: 'Confidential handover' }, { id: 'done', at, done: 'Someone' }],
    details: { '/old': { assigned: 'private' } }, work: { 'row/old': { escalated: true } } };
  const [task] = workList(s, [], [], at);
  changeTask({ s, rows: [], alerts: [], at, actor: 'Someone', me: 'a', manager: true, staff: [],
    body: { key: task.key, token: task.token, op: 'escalate' }, check: assert.ok, record: () => {} });
  const result = shiftSummary({ 'line/': s }, kit('queue-desk'), at);
  assert.deepEqual(result.counts, { today: 2, yesterday: 2 });
  assert.equal(result.handovers.open, 1);
  assert.equal(result.handovers.escalated, 1);
  assert.doesNotMatch(JSON.stringify(result), /Sensitive|Confidential|private/);
});

it('combines events without leaking event IDs and warns when history can only give a lower bound', () => {
  const at = Date.now(), event = { at, what: 'Photo imported' };
  const result = shiftSummary({
    'people/secret-one': { source: 'people', album: 'secret-one', events: Array(2000).fill(event), notes: [] },
    'people/secret-two': { source: 'people', album: 'secret-two', events: [event], notes: [] },
  }, kit('event-photos'), at);
  assert.equal(result.activity[0].today, 2001);
  assert.deepEqual(result.limited, { today: true, yesterday: true });
  assert.doesNotMatch(JSON.stringify(result), /secret/);
});

it('uses full filtered group counts, ignores the page of records and reports partial or broken sources', async () => {
  const at = await start({ config: { industry: 'customer-desk', people: [] } });
  const queries = [];
  const owner = { call: async (method, args) => {
    queries.push([method, args]);
    if (args.filters.kind === 'sale') throw new Error('private error');
    return { records: [{ subject: 'private work', state: 'Pending' }], next_cursor: 'more',
      group_counts: { group_by: 'state', complete: args.filters.kind === 'job',
        groups: [{ key: 'Pending', count: 401 }, { key: 'Completed', count: 2 }, { key: 'Waiting for parts', count: 3 }] } };
  } };
  const got = await read('customer-desk', { folder: at.folder, owner });
  assert.deepEqual(got.lists[0].metrics.map(m => m.count), [404, 401, 3, 0]);
  assert.ok(got.lists.slice(1).every(l => l.issue === 'unavailable' && !l.metrics));
  for (const [method, args] of queries) {
    assert.equal(method, 'records.search');
    assert.equal(args.limit, 1);
    assert.deepEqual(args.filters.archived, { op: 'ne', value: true });
    assert.equal(args.owner.pack_slug, 'customer-desk');
  }
  assert.doesNotMatch(JSON.stringify(got), /private/);
});

it('keeps local counts and drops a late live result when an overview reaches its time limit', { timeout: 3000 }, async () => {
  const at = await start();
  const board = Promise.withResolvers();
  const report = await read('queue-desk', { folder: at.folder, liveMs: 20, shop: { readBoard: () => board.promise } });
  board.resolve({ rows: [] });
  assert.equal(report.lists[0].issue, 'unavailable');
  assert.equal(report.shifts.counts.today, 0);
  assert.equal(report.care.warnings.length, 0);
});

it('binds the report to local owner setup and the installed app, never reusing stale board counts', async () => {
  const k = kit('auto-repair'), reads = [];
  let status = 'ok';
  const at = await start({ config: { industry: k.id, people: [] }, shop: () => ({
    status: () => ({ recued: status }), layouts: () => new Map([[k.layout, { layout: k.pack.layout }]]),
    readBoard: async name => {
      reads.push(name);
      return name === 'see-cars' ? { rows: [{ plate: 'PRIVATE', stage: 'received', promised: '2002-10-10', waiting: true }] } : undefined;
    },
    board: () => ({ data: { rows: [] } }),
  }) });
  assert.equal((await at.page().ask('/dashboard', {})).ok, false);
  const page = await at.open();
  assert.equal((await page.ask('/dashboard', {}, { 'x-forwarded-for': '127.0.0.1' })).why, 'here');
  const result = await page.ask('/dashboard', { industry: 'queue-desk', read: 'arbitrary', connect: true });
  assert.equal(result.ok, true, JSON.stringify(result));
  const { report } = result;
  assert.deepEqual(report.lists[0].metrics.map(m => m.count), [1, 1, 1, 0]);
  assert.equal(report.lists[1].issue, 'unavailable');
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE/);
  assert.equal(at.asked, 0);
  status = 'silent';
  await writeFile(shiftFile(at.folder, at.settings.current), '{bad data');
  const off = (await page.ask('/dashboard', {})).report;
  assert.equal(off.shifts, null);
  await writeFile(shiftFile(at.folder, at.settings.current), JSON.stringify({ 'cars/': { source: 'cars', events: [], notes: [{}] } }));
  assert.equal((await page.ask('/dashboard', {})).report.shifts, null);
  assert.ok(off.lists.every(l => l.issue === 'offline' && !l.metrics));
  assert.deepEqual(reads, ['see-cars', 'see-who-to-contact']);
});

it('pairs for aggregate access only on an explicit request and keeps the local summary available before then', async () => {
  const k = kit('event-photos');
  const at = await start({ config: { industry: k.id, people: [] }, shop: () => ({
    status: () => ({ recued: 'ok' }), layouts: () => new Map([[k.layout, { layout: k.pack.layout }]]),
  }) });
  const page = await at.open();
  const local = (await page.ask('/dashboard', {})).report;
  assert.equal(at.asked, 0);
  assert.equal(local.shifts.counts.today, 0);
  assert.ok(local.lists.every(l => l.issue === 'connect'));
  // This test double represents an older Recued without group counts.
  const connected = (await page.ask('/dashboard', { connect: true })).report;
  assert.equal(at.asked, 1);
  assert.ok(connected.lists.every(l => l.issue === 'unavailable'));
});

it('counts only live assignments and open notes by role without exposing staff or joining unrelated lists', async () => {
  const { folder } = await start();
  const industry = 'queue-desk', job = kit(industry).jobs[0];
  const config = { industry, people: ['first', 'second'].map(id => ({ contract_id: 'private-' + id, job: job.id, name: 'Sensitive' })) };
  const details = Object.fromEntries(['first', 'first', 'second', 'gone', '', 'first'].map((v, i) =>
    ['/' + i, { assigned: v && 'private-' + v, values: { private: 'Sensitive' } }]));
  await writeFile(shiftFile(folder, config), JSON.stringify({ 'line/': {
    source: 'line', events: [], details, notes: [
      { id: 'a', assigned: 'private-first', note: 'Sensitive', at: 10 },
      { id: 'b', assigned: 'private-first', note: 'Sensitive', at: 11, done: true }],
  } }));
  const shop = { readBoard: async () => ({ rows: Array.from({ length: 5 }, (_, i) =>
    ({ id: String(i), number: 'Sensitive-' + i, stage: 'waiting', since: Date.now() })) }) };
  const report = await read(industry, { folder, config, shop, manager: true });
  assert.deepEqual(report.lists[0].workload, { open: 5, unassigned: 1, unknown: 1,
    roles: [{ name: job.name, open: 3, active: 2, peak: 2 }] });
  assert.equal(report.shifts.workload.open, 1);
  assert.doesNotMatch(JSON.stringify(report), /Sensitive|private/);
  await writeFile(shiftFile(folder, config), '{');
  const bad = await read(industry, { folder, config, shop, manager: true });
  assert.equal(bad.lists[0].workload, null);
  assert.equal(bad.lists[0].metrics[0].count, 5);
  assert.equal(bad.shifts, null);
});

it('withholds incomplete or changing job assignments and uses the snapshot time for overdue promises', async () => {
  const { folder } = await start();
  const at = Date.parse('2026-12-31T07:00:00Z');
  const industry = 'customer-desk', job = kit(industry).jobs[0];
  const config = { industry, people: [{ job: job.id, contract_id: 'private' }] };
  let complete = true, assigned = 2;
  const owner = { call: async (_, { filters, group_by, cursor }) => {
    if (filters.kind === 'job' && filters.state) {
      assert.equal(filters.kind, 'job');
      assert.equal(filters.state.value.includes('Completed'), false);
      const row = { kind: 'job', state: 'Working' };
      if (cursor) return { records: [{ ...row, id: 'private-id', assignee: null }] };
      return { group_counts: { complete, group_by, groups: [{ key: 'job', count: assigned + 1 }] },
        records: Array.from({ length: assigned }, (_, n) => ({ ...row, id: String(n), assignee: 'private' })),
        next_cursor: 'more' };
    }
    if (filters.bell) assert.deepEqual(filters.bell, { op: 'lt', value: new Date(at).toISOString() });
    return { group_counts: { complete: true, group_by, groups:
      [{ key: filters.bell ? 'Recorded' : 'Working', count: filters.bell ? 7 : 3 }] } };
  } };
  const readLists = async () => (await read(industry, { folder, at, config, owner, manager: true })).lists;
  const lists = await readLists();
  assert.equal(lists.at(-1).metrics[0].count, 7);
  assert.deepEqual(lists[0].workload, { open: 3, unassigned: 1, unknown: 0,
    roles: [{ name: job.name, open: 2, active: 1, peak: 2 }] });
  assert.doesNotMatch(JSON.stringify(lists), /private/);
  complete = false;
  assert.equal((await readLists())[0].workload, null);
  complete = true;
  assigned = 1;
  const changed = (await readLists())[0];
  assert.equal(changed.workload, null);
  assert.equal(changed.metrics[0].count, 3);
});

it('counts first-week activity by local dates since installation and retires the guide on day eight', async () => {
  const installedAt = new Date(2026, 2, 7, 23, 55).valueOf(), industry = 'queue-desk';
  const app = await start({ config: { industry, installedAt, people: [] } });
  const { folder, settings: { current: config } } = app;
  const file = shiftFile(folder, config);
  const at = new Date(2026, 2, 9, 0, 4).valueOf();
  const events = [installedAt - 1, installedAt, installedAt + 1, at, at + 1].map(time =>
    ({ at: time, what: 'Gave a number', who: 'Private name' }));
  events.push({ at: new Date(2026, 2, 8, 9).valueOf(), what: 'Private note' });
  await writeFile(file, JSON.stringify({ 'line/': { source: 'line', notes: [], events } }));
  const get = changes => read(industry, { folder, config, at, manager: true, ...changes });
  const result = await get();
  assert.deepEqual(result.week, { day: 3, activeDays: 2 });
  assert.doesNotMatch(JSON.stringify(result), /Private/);
  assert.equal((await get({ manager: false })).week, undefined);
  assert.equal((await get({ config: { industry } })).week, undefined);
  assert.equal((await get({ at: installedAt - 1 })).week, undefined);
  assert.equal((await get({ at: new Date(2026, 2, 13, 23).getTime() })).week.day, 7);
  assert.equal((await get({ at: new Date(2026, 2, 14).getTime() })).week, undefined);
  await writeFile(file, '{');
  assert.equal((await get()).week.activeDays, null);
});

it('compares two complete weeks of confirmed local actions, keeping today and private events out', async () => {
  const at = new Date(2026, 10, 2, 12).getTime(), industry = 'queue-desk';
  const app = await start({ config: { industry, installedAt: new Date(2026, 8, 1).getTime(), people: [] } });
  const { folder, settings: { current: config } } = app;
  const file = shiftFile(folder, config);
  const event = (date, hour = 0, what = 'Gave a number') =>
    ({ at: new Date(2026, 9, date, hour).getTime(), what, who: 'Private name', item: 'Sensitive' });
  const log = events => writeFile(file, JSON.stringify({ 'line/': { source: 'line', notes: [], events } }));
  const report = changes => read(industry, { folder, config, at, manager: true, connection: 'silent', ...changes });
  assert.equal((await report()).shifts.weekly, null);
  await log([event(18, 23), event(19), event(25, 23), event(26), event(27, 12, 'Private event'),
    event(32), event(32, 23), event(33), event(34)]);
  const view = await report(), { recent, previous, activity, change } = view.shifts.weekly;
  assert.equal(view.shifts.counts.today, 1);
  assert.deepEqual(previous.days, [1, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(recent.days, [1, 0, 0, 0, 0, 0, 2]);
  assert.deepEqual([previous.from, previous.to, recent.from, recent.to], ['2026-10-19', '2026-10-25', '2026-10-26', '2026-11-01']);
  assert.deepEqual(activity, [{ name: 'Gave a number', recent: 3, previous: 2 }]);
  assert.equal(change, 1);
  assert.doesNotMatch(JSON.stringify(view), /Private|Sensitive/);
  assert.equal((await report({ manager: false })).shifts.weekly, undefined);
  // A release with no installation timestamp can still show a comparison
  // if the saved history reaches back far enough.
  const prior = { ...config };
  delete prior.installedAt;
  assert.equal((await report({ config: prior })).shifts.weekly.change, 1);
  await log([event(32)]);
  assert.equal((await report({ config: prior })).shifts.weekly.change, null);
  const news = await report({ config: { ...config, installedAt: event(26, 1).at } });
  assert.equal(news.shifts.weekly.recent.coverage, 'new');
  assert.equal(news.shifts.weekly.change, null);
  await log(Array(2000).fill(event(25)));
  const capped = (await report()).shifts.weekly;
  assert.equal(capped.recent.coverage, 'recorded');
  assert.equal(capped.previous.coverage, 'limited');
  assert.equal(capped.change, null);
  await log(Array(2000).fill(event(26)));
  assert.equal((await report()).shifts.weekly.recent.coverage, 'limited');
});
