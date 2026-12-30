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
