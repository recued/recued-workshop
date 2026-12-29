import assert from 'node:assert/strict';
import { it } from 'node:test';
import { kits, start } from './helpers/setup.mjs';
import { parseCsv } from '../app/page/blocks/roster.js';
import { mappedRows, referenceRows } from '../app/page/spreadsheet.js';
import { attention } from '../app/page/blocks/board.js';

const repair = kits.find((k) => k.id === 'auto-repair'), desk = kits.find((k) => k.id === 'queue-desk');
const installed = async (t, kit) => {
  const at = await start({ config: { industry: kit.id, people: [] } });
  t.after(() => at.end());
  const page = await at.open();
  const review = async (id, rows) => (await page.ask('/start-preview', { id, rows })).rows;
  const save = (id, cells, { seen }) => page.ask('/start-save', { id, cells, seen });
  return { at, page, review, save };
};

it('checks actual booking choices, with optional email and links isolated from the default checks', async (t) => {
  const { at, page } = await installed(t, repair);
  Object.assign(at.owner.records, {
    'auto-repair/hours/shop': { weekdays: '8:00', online: false },
    'auto-repair/service/first': { name: 'First' },
    'auto-repair/rates/shop': { hourly_rate: 60, currency: 'EUR' },
  });
  const result = async () => (await page.ask('/start-check', {})).checks.map((c) => c.ready);
  assert.deepEqual(await result(), [true, true, true]);
  assert.equal((await page.ask('/start-plan', { preset: 'online', options: ['mail'] })).ok, true);
  assert.deepEqual(await result(), [true, false, true, false, false, false]);
  assert.equal((await page.ask('/start-plan', { preset: 'other', options: [] })).ok, false);
  assert.deepEqual(at.owner.calls.filter(([method]) => method === 'execute'), []);
});

it('reviews exact prices, refuses stale and unauthorised edits, and keeps existing service details', async (t) => {
  const { at, page, review, save } = await installed(t, repair);
  const cells = ['check', '45.50'];
  assert.ok((await review('prices', [cells]))[0].error);
  at.owner.records['auto-repair/rates/shop'] = { currency: 'USD', _record: { revision: 3 } };
  const old = at.owner.records['auto-repair/service/one'] = { name: 'Check', price: 38, asks_first: true, _record: { revision: 1 } };
  const [before, wrong] = await review('prices', [cells, ['oil', '1,000']]);
  assert.ok(before.seen && wrong.error);
  assert.equal((await at.page().ask('/start-save', { id: 'prices', cells, seen: before.seen })).ok, false);
  assert.equal((await save('prices', ['check', '999'], before)).ok, false);
  old._record.revision++;
  assert.equal((await save('prices', cells, before)).ok, false);
  assert.equal((await page.ask('/start-preview', { id: 'places', rows: [['other']] })).ok, false);
  assert.equal((await save('prices', cells, (await review('prices', [cells]))[0])).ok, true);
  assert.deepEqual(at.owner.calls.filter(([method]) => method === 'execute').map(([, { recipe_id, config }]) => [recipe_id, config]),
    [['save-booking-service', { service: 'one', name: 'Check', price: 45.50 }]]);
});

it('keeps existing lines and number prefixes, rejects duplicate targets and applies only the reviewed new service', async (t) => {
  const { at, review, save } = await installed(t, desk);
  at.owner.records['queue-desk/queue/general'] = { name: 'General', code: 'A', status: 'open' };
  const cells = ['取件', 'c'];
  const rows = await review('lines', [['General', 'Z'], ['Second', 'a'], ['Pickup', 'B'], ['Papers', 'b'], cells]);
  assert.deepEqual(rows.map((r) => !!r.seen), [false, false, false, false, true]);
  assert.deepEqual((await review('places', [['Side Desk'], ['Side-desk']])).map((r) => !!r.error), [true, true]);
  assert.equal((await save('lines', cells, rows[4])).ok, true);
  const [[, { recipe_id, config }]] = at.owner.calls.filter(([method]) => method === 'execute');
  assert.equal(recipe_id, 'add-queue-service'); assert.equal(config.code, 'C');
  assert.equal(config.endpoint_ref, 'none'); assert.ok(config.queue_id);
});

it('checks the permission behind a live staff key again after the owner changes it in Recued', async (t) => {
  const { at, page } = await installed(t, desk);
  await page.ask('/person', { name: 'Ann', job: 'front-desk' });
  const person = at.owner.named('Ann');
  const ready = async () => (await page.ask('/start-check', {})).checks.find((c) => c.name === 'Front desk access').ready;
  assert.equal(await ready(), true);
  person.may.delete('recipe.recued-workshop/give-queue-number');
  assert.equal(await ready(), false);
  assert.equal(person.keys.size, 1);
});

it('separates staff changes from grants and only records a departure after the linked key is off', async (t) => {
  const { at, page, review, save } = await installed(t, desk);
  const cells = ['001', 'Kim', 'Counter'];
  assert.deepEqual((await review('team', [cells, ['００１', 'Other', 'Front desk'], ['02', 'Pat', 'Wall']])).map((r) => !!r.error), [true, true, true]);
  const [row] = await review('team', [cells]);
  assert.equal((await save('team', cells, row)).ok, true);
  assert.deepEqual(at.owner.alive(), []);
  const member = { code: '001', revision: 1 }, account = { name: 'Kim', job: 'counter', member };
  assert.equal((await page.ask('/person', { ...account, job: 'front-desk' })).ok, false);
  assert.equal((await page.ask('/person', account)).ok, true);
  const { contract_id } = at.owner.named('Kim');
  const leave = { ...member, action: 'leave', confirmed: true, contract_id };
  assert.equal((await page.ask('/team', { ...leave, contract_id: null })).ok, false);
  assert.equal((await page.ask('/team', { ...leave, confirmed: false })).ok, false);
  at.owner.failOn(1);
  assert.equal((await page.ask('/team', leave)).ok, false);
  assert.ok(at.owner.named('Kim')); assert.equal((await page.ask('')).team[0].left, undefined);
  assert.equal((await page.ask('/team', leave)).ok, true);
  assert.equal(at.owner.named('Kim'), undefined);
  assert.ok((await page.ask('')).team[0].left);
  assert.equal((await page.ask('/team', { ...leave, revision: 2, action: 'return' })).ok, true);
  assert.equal((await page.ask('/person', account)).ok, false);
  assert.deepEqual((await page.ask('')).people, []);
});

it('maps optional columns, preserves leading zeroes and refuses ambiguous reference rows', () => {
  const spec = repair.staffTools.reference;
  assert.deepEqual(referenceRows(parseCsv('Driver,Phone,Other\nSam,01234,not imported'), spec), [['Sam', '01234', '', '', '']]);
  assert.deepEqual(referenceRows(parseCsv('Plate,Vehicle\n0001,Blue van'), spec), [['', '', '', '0001', 'Blue van']]);
  assert.throws(() => referenceRows(parseCsv('Plate,Customer\nAB,Jo\nab,Kim'), spec), /Duplicate/);
  assert.throws(() => mappedRows(parseCsv('Name,Customer\nSam,Pat'), spec), /one/);
});

it('filters the current board, excluding collected work from overdue jobs and called numbers from longest wait', () => {
  const [pending, late, ready] = repair.staffTools.summary.items;
  const jobs = [{ stage: 'ready', promised: 'past' }, { stage: 'working', waiting: true, promised: 'past' }, { promised: 'future' }];
  assert.deepEqual(attention(jobs, late, { isLate: (value) => value === 'past' }), [jobs[1]]);
  assert.deepEqual(attention(jobs, pending), [jobs[1]]);
  assert.deepEqual(attention(jobs, ready), [jobs[0]]);
  const numbers = [{ stage: 'called', since: 1 }, { stage: 'waiting', since: 4 }, { stage: 'waiting', since: 3 }, { stage: 'skipped', since: 2 }];
  assert.deepEqual(desk.staffTools.summary.items.map((item) => attention(numbers, item)), [[numbers[1], numbers[2]], [numbers[2]], [numbers[3]]]);
});

it('only reverses an unchanged unlinked staff import, and keeps a later edit and any attached access intact', async (t) => {
  const { page, review, save, at } = await installed(t, desk);
  const add = async (name) => {
    const cells = ['001', name, 'Counter'], [row] = await review('team', [cells]);
    assert.equal((await save('team', cells, row)).ok, true);
    return (await page.ask('/start-imports', {})).imports[0].key;
  };
  const undo = (key) => page.ask('/start-undo', { key, confirmed: true });
  const first = await add('Kim'), second = await add('Kim Lee');
  const recheck = key => page.ask('/start-recheck', { key });
  assert.equal((await recheck(first)).rows[0].status, 'changed');
  assert.equal((await recheck(second)).rows[0].status, 'verified');
  assert.equal((await undo(first)).ok, false);
  assert.equal((await undo(second)).ok, true);
  assert.equal((await recheck(second)).rows[0].status, 'undone');
  assert.equal((await undo(second)).ok, false);
  assert.equal((await page.ask('')).team[0].name, 'Kim');
  const third = await add('Lee');
  const { code, revision } = (await page.ask('')).team[0];
  assert.equal((await page.ask('/person', { name: 'Lee', job: 'counter', member: { code, revision } })).ok, true);
  assert.equal((await undo(third)).ok, false);
  assert.ok(at.owner.named('Lee'));
});

it('issues separate owner access for internal alerts and unattended imports with no approval or delivery grants', async (t) => {
  const kit = kits.find((k) => k.id === 'event-photos');
  const { at, page } = await installed(t, kit);
  const allow = (on, importing) => page.ask('/automation', { on, importing });
  assert.ok((await allow(true, false)).ok);
  assert.ok((await allow(true, true)).ok);
  const names = (role) => [...at.owner.named(kit.name + ' ' + role).may].map((k) => k.split('/').pop()).sort();
  const c = kit.operations.camera;
  assert.deepEqual(names('automations'), [c.read]);
  assert.deepEqual(names('background imports'), [c.identify, c.add, c.read].sort());
  assert.ok((await allow(false, true)).ok);
  assert.equal(at.owner.named(kit.name + ' background imports'), undefined);
  assert.ok(at.owner.named(kit.name + ' automations'));
  assert.equal((await page.ask('')).backgroundImport.on, false);
});
