import assert from 'node:assert/strict';
import { it } from 'node:test';
import { buffer } from 'node:stream/consumers';
import readExcel from 'read-excel-file/node';
import { csv, tables, workbook } from '../app/server/register-export.mjs';
import { iso, local, repeatAt, sourceDate, useZone } from '../app/page/blocks/register-clock.js';
import { attention, changes, duplicatePairs, importBatches, mergeValues, occurrences, undoValues } from '../app/page/blocks/register-work.js';
import { migrationJob, migrationPlan } from '../app/page/blocks/register-migration.js';
import { accepted, scheduleIssues } from '../app/page/blocks/register-schedule.js';
import { checkCapacity, preview, readSettings } from '../app/page/blocks/register-import.js';
import { calendarRange, day, due, events, position, prepare, selectRows, valuesOf } from '../app/page/blocks/register-model.js';

const contacts = [
  ['Source', 'UserID', 'SyncID', 'ID', 'FirstName', 'LastName', 'Birthday', 'CreateDate', 'Mobile', 'CategoryID', 'DateUpdate'],
  ['contacts', '001', 'abc', '0400', 'Pat', 'Green', '0000-00-00', '0000-00-00 00:00:00', '00440000', 'group-01', '2026-06-15'],
  ['contacts', '002', 'abc', '0400', 'Pat', 'Green', '2000-02-29', '2003-06-10', '00330000', 'group-02', '2026-07-15'],
];
const records = [
  ['Source', 'UserID', 'SyncID', 'ClientID', 'Description', 'Date', 'Duration', 's1', 's10', 'BellTime', 'isDeleted'],
  ['contacts', '002', 'xy', 'abc', 'Call back', '2026-12-27T10:30:00-08:00', '5', 'front', 'A-02', '2026-12-28T10:30:00-08:00', '0'],
];
const stored = (row, i) => ({ id: 'native-' + i, ...valuesOf(row) });
it('stops older registers before a contact or history import could exceed the complete read', () => {
  const fields = {}, d = { ctx: { screen: {}, tool: () => ({ fields }) } };
  const db = { clients: { size: 999 }, items: { length: 999 } };
  checkCapacity(d, db, 1, 1);
  assert.throws(() => checkCapacity(d, db, 2, 0), /Update/);
  fields.register_part = {};
  assert.throws(() => checkCapacity(d, db, 0, 2), /Update/);
  fields.register_cursor = {};
  checkCapacity(d, db, 5000, 10000);
});
it('matches external links within one source account, preserves the ten fields and skips repeats', () => {
  const { rows } = preview(contacts, prepare({}), false);
  const db = prepare({ clients: rows.map(stored) });
  assert.equal(db.clients.get('native-0').data.birthday, '');
  assert.equal(db.clients.get('native-0').mobile, '00440000');
  assert.equal(db.clients.get('native-1').data.categoryId, 'group-02');
  assert.deepEqual(preview(contacts, db, false), { rows: [], skipped: 2 });
  const [log] = preview(records, db, true).rows;
  assert.equal(log.client, 'native-1');
  assert.equal(log.when_at, '2026-12-27T18:30:00.000Z');
  assert.equal(log.duration, 5);
  const edited = prepare({ items: [stored(log, 5)], preferences: { details: JSON.stringify({ fields: [{ id: 's10', label: 'Route', enabled: false }] }) } });
  assert.equal(edited.fields.find((f) => f.id === 's10').enabled, false);
  assert.deepEqual(JSON.parse(valuesOf({ ...edited.items[0], subject: 'Called' }).details).values, { s1: 'front', s10: 'A-02' });
  assert.equal(selectRows(edited, { tab: 'Activity', filters: { field: 's1', value: 'FRONT' } }).length, 1);
});
it('flags incomplete, duplicate and orphaned references before making any writes', () => {
  const db = prepare({});
  assert.throws(() => preview([contacts[0], contacts[1], contacts[1]], db, false), /repeats/);
  assert.throws(() => preview([contacts[0], ['', ...contacts[1].slice(1)]], db, false), /Source/);
  assert.throws(() => preview(records, db, true), /ClientID/);
  db.clients.set('x', { id: 'x', ...preview(contacts, db, false).rows[0] });
  assert.throws(() => preview(records, db, true), /ClientID/);
  const bad = [...records[1]]; bad[1] = '001'; bad[5] = '2026-12-27 12:00:00';
  assert.throws(() => preview([records[0], bad], db, true), /time zone/);
  bad[5] = '2026-02-30T12:00:00Z';
  assert.throws(() => preview([records[0], bad], db, true), /date and time/);
  bad[5] = records[1][5]; bad[9] = '';
  assert.throws(() => preview([[...records[0], 'NextAction'], [...bad, 'Call']], db, true), /follow-up time/);
});
it('separates the visit from its callback and stops reminders on completion, even through a saved filter', () => {
  const item = { id: 'job', client: 'id', kind: 'job', assignee: 'sam', state: 'Working', when_at: '2026-03-08T11:00:00Z', bell: '2026-03-09T13:00:00Z' };
  const db = prepare({ who: 'sam', items: [item, { ...item, id: 'finished', state: 'Completed' }, { ...item, id: 'past', archived: true }] });
  const active = selectRows(db, { tab: 'My jobs', filters: { state: 'active' } });
  assert.deepEqual(events(active).map((x) => x.at), [item.when_at, item.bell]);
  assert.equal(due(db.items[1]), '');
  assert.deepEqual(selectRows(db, { tab: 'Follow-ups' }).map((r) => r.id), ['job']);
  assert.deepEqual(selectRows({ ...db, who: 'other' }, { tab: 'My jobs' }), []);
  assert.ok(calendarRange(day(item.when_at), 'Week').includes(day(item.when_at)));
  assert.equal(calendarRange('2026-11-01', 'Month').at(-1), '2026-12-06');
});

it('uses the actual follow-up deadline for the attention list and a saved overdue view', () => {
  const item = { kind: 'reminder', state: 'Open', bell: Date.now() - 60_000 };
  const db = prepare({ items: [
    { ...item, id: 'late' }, { ...item, id: 'next', bell: Date.now() + 60_000 },
    { ...item, id: 'done', state: 'Done' }, { ...item, id: 'hidden', archived: true },
  ] });
  assert.deepEqual(db.items.filter((r) => attention(r).length).map((r) => r.id), ['late']);
  assert.deepEqual(selectRows(db, { tab: 'Follow-ups', filters: { overdue: true } }).map((r) => r.id), ['late']);
});

it('carries the contact location into a new job and uses the visit address when it differs', () => {
  const table = [['Source', 'User ID', 'Sync ID', 'First name', 'Last name', 'Address', 'Latitude', 'Longitude'],
    ['contacts', '002', 'abc', 'Jo', 'Lee', '10 Main Road', '45.4', '-75.7']];
  const db = prepare({ clients: preview(table, prepare({}), false).rows.map(stored) });
  const [job] = preview([[...records[0], 'Kind'], [...records[1], 'job']], db, true).rows;
  assert.equal(job.data.address, '10 Main Road');
  assert.deepEqual(position(job), { lat: 45.4, lon: -75.7 });
  assert.equal(position({ person: db.clients.get('native-0'), data: { address: 'Elsewhere' } }), null);
});

it('preserves an instant through a zone change, resolves SQL UTC explicitly and rejects missing local minutes', () => {
  try {
    useZone('America/Toronto');
    assert.equal(local('2026-01-15T02:00:00Z'), '2026-01-14T21:00');
    assert.equal(sourceDate('2026-01-15 02:00:00'), sourceDate('2026-01-15T02:00:00Z'));
    const db = prepare({ clients: preview(contacts, prepare({}), false).rows.map(stored) });
    const legacy = [...records[1]]; legacy[4] = 'Call'; legacy[5] = '2026-07-15 16:00:00'; legacy[9] = '0000-00-00 00:00:00';
    const { rows: [saved] } = preview([records[0], legacy], db, true, true);
    assert.equal(saved.bell, '');
    assert.equal(local(saved.when_at), '2026-07-15T12:00');
    assert.throws(() => iso('2026-03-08T02:15'), /does not exist/);
    useZone('Asia/Hong_Kong');
    assert.equal(local(saved.when_at), '2026-07-16T00:00');
    assert.equal(db.clients.get(saved.client).data.birthday, '2000-02-29');
  } finally { useZone(''); }
});
it('repeats by calendar in the chosen zone without accumulating short months or drifting after DST', () => {
  const zone = 'America/Toronto', first = { kind: 'job', state: 'Pending', when_at: '2026-01-31T14:30:00.000Z', data: {} };
  const series = occurrences(first, 'monthly', 3, 'id', zone);
  assert.deepEqual(series.map((x) => x.when_at), [first.when_at, '2026-02-28T14:30:00.000Z', '2026-03-31T13:30:00.000Z']);
  assert.equal(repeatAt('2024-02-29T16:00:00Z', 'yearly', 1, zone), '2025-02-28T16:00:00.000Z');
  assert.throws(() => occurrences({ ...first, when_at: '2026-03-01T07:30:00Z' }, 'weekly', 2, 'id', zone), /does not exist/);
  assert.throws(() => occurrences(first, 'weekly', 999, 'id', zone), /52/);
});
it('previews duplicate candidates, preserves conflicting originals and protects used or edited imports on undo', () => {
  const meta = { id: 'import', total: 5, tap: 'a', skipped: 1 };
  const rows = Array.from({ length: 4 }, (_, i) => ({ id: String(i), name: 'Pat', last_tap: i === 2 ? 'edit' : 'a',
    mobile: i === 1 ? '0001' : '', _record: { revision: 8 }, details: JSON.stringify({ imported: meta, notes: 'Line ' + i }) }));
  const db = prepare({ clients: rows, items: [{ id: 'used', client: '0', kind: 'job', state: 'Pending' }] });
  const { first, second } = duplicatePairs(db.clients.values())[0];
  const kept = mergeValues(first, second);
  assert.equal(kept.mobile, '0001');
  assert.equal(JSON.parse(kept.details).notes, 'Line 0\nLine 1');
  const [batch] = importBatches(db);
  assert.deepEqual(batch.protected.map((r) => r.id), ['0', '2']);
  assert.equal(batch.expected, batch.total + batch.skipped);
  const undo = undoValues(batch.safe[0], 'undo');
  assert.equal(undo.archived, true);
  assert.equal(JSON.parse(undo.details).imported.undone, true);
});
it('protects an imported call that became a job even though the call itself was never edited', () => {
  const call = { id: 'call', kind: 'log', last_tap: 'add',
    details: JSON.stringify({ imported: { id: 'first', tap: 'add', total: 1, skipped: 0 } }) };
  const job = { id: 'visit', kind: 'job', details: JSON.stringify({ from: call.id }) };
  const [batch] = importBatches(prepare({ items: [call, job] }));
  assert.equal(batch.safe.length, 0);
  assert.equal(batch.protected[0].id, call.id);
});
it('reimports an undone key in place, keeps the earlier batch and leaves a later manual archive alone', () => {
  const grid = contacts.slice(0, 2), [row] = preview(grid, prepare({}), false).rows;
  row.data.imported = { id: 'first', total: 1, skipped: 0, tap: 'add' };
  const archived = { ...undoValues(row, 'undo'), id: 'key', last_tap: 'undo', _record: { revision: 2 } };
  const [again] = preview(grid, prepare({ clients: [archived] }), false).rows;
  assert.deepEqual(again.replace, { id: 'key', seen: 2 });
  again.data.imported = { id: 'second', total: 1, skipped: 0, tap: 'again' };
  const history = importBatches(prepare({ clients: [{ ...stored(again, 1), last_tap: 'again' }] }));
  assert.equal(history.find((batch) => batch.id === 'first').undone.length, 1);
  assert.equal(history.find((batch) => batch.id === 'second').safe.length, 1);
  const edited = prepare({ clients: [{ ...archived, last_tap: 're-archived', name: 'User edit' }] });
  assert.deepEqual(preview(grid, edited, false), { rows: [], skipped: 1 });
});
it('shows colleague updates and outstanding work without resurfacing completed or personal changes', () => {
  const db = prepare({ who: 'mine', items: [
    { id: 'job', kind: 'job', state: 'Waiting for parts', changed_by_id: 'mine', _record: { updated_at: 41 } },
    { id: 'done', kind: 'reminder', state: 'Done', bell: 1, _record: { updated_at: 30 } },
  ], notes: [{ entry: 'job', changed_by: 'Lee', message: 'Part delayed', _record: { created_at: 46 } }] });
  assert.deepEqual(attention(db.items[0]), ['Unassigned', 'Waiting for parts']);
  assert.deepEqual(attention(db.items[1]), []);
  assert.deepEqual(changes(db, 35).map((x) => x.text), ['Part delayed']);
});
it('reads legacy labels and visibility, exports a real Excel workbook and keeps text IDs, notes and hidden values', async () => {
  const settings = readSettings([['UserID', 's1', 's10', 'sn1', 'sn10'], ['002', '1', '0', 'Route', 'Hidden field']], prepare({}));
  const clients = preview(contacts, prepare({}), false).rows.map(stored);
  const items = preview(records, prepare({ clients }), true).rows.map(stored);
  for (const r of [...clients, ...items]) r._record = { created_at: 1, updated_at: 2 };
  const data = tables({ clients, items, preferences: { details: JSON.stringify(settings) } });
  const book = await readExcel(await buffer(workbook(data)));
  const sheet = (name) => book.find((x) => x.sheet === name).data;
  assert.equal(sheet('Contacts')[1][1], '001');
  assert.equal(sheet('Activities')[1][sheet('Activities')[0].indexOf('s10')], 'A-02');
  const restored = readSettings(sheet('Settings'), prepare({}));
  assert.equal(restored.fields[9].enabled, false);
  assert.equal(restored.fields[0].label, 'Route');
  assert.match(csv([['=1+2', 'A "name"']]), /"'=1\+2","A ""name"""/);
});

it('resumes one source account across linked files and reports edited fields without rewriting them', () => {
  const data = { id: 'migrate-001', at: Date.now(), contacts: [contacts[0], contacts[2]], activities: records,
    settings: [['Source', 'UserID', 's10', 'sn10'], ['contacts', '002', '0', 'Route']],
    categories: [['Source', 'UserID', 'SyncID', 'Name'], ['contacts', '002', 'group-02', 'Business']] };
  assert.throws(() => migrationPlan({ ...data, contacts }, prepare({})), /one source|another source/);
  assert.throws(() => migrationPlan({ ...data, contacts: [contacts[0], [...contacts[2].slice(0, 2), 'other', ...contacts[2].slice(3)]] }, prepare({})), /ClientID/);
  const first = migrationPlan(data, prepare({}));
  data.counts = first.info.counts;
  const client = migrationJob(data, first.jobs[0]).args;
  const partial = { clients: [client], preferences: { details: JSON.stringify(first.settings) } };
  const resumed = migrationPlan(data, prepare(partial));
  assert.equal(resumed.jobs.length, 1);
  assert.equal(resumed.updateFields, false);
  const log = migrationJob(data, resumed.jobs[0]).args;
  assert.equal(log.client, client.id);
  assert.deepEqual(log, migrationJob(data, first.jobs[1]).args);
  const saved = { ...partial, items: [log] };
  const done = migrationPlan(data, prepare(saved));
  assert.equal(done.jobs.length, 0);
  assert.deepEqual(done.info.changes, []);
  assert.ok(done.info.counts.every((r) => r.saved === 1 && r.matched === 1));
  const edited = JSON.parse(log.details);
  edited.values.s10 = 'Private change';
  log.details = JSON.stringify(edited);
  const again = migrationPlan({ ...data, id: 'new-run' }, prepare(saved));
  assert.equal(again.jobs.length, 0);
  assert.deepEqual(again.info.changes, [{ type: 'Activities', id: 'xy', fields: ['s10'] }]);
  const larger = [contacts[0], ...Array.from({ length: 240 }, (_, i) => [...contacts[2].slice(0, 2), String(i), ...contacts[2].slice(3)])];
  assert.equal(migrationPlan({ ...data, contacts: larger, activities: null }, prepare({})).jobs.length, 240);
});

it('checks working hours in the saved zone, collisions within a series and acceptance of the same assignment revision', () => {
  const hours = { id: 'alex', days: [1], start: '09:00', end: '17:00', zone: 'America/Toronto', closed: ['2027-01-11'] };
  const job = { id: 'first', assignee: 'alex', subject: 'Visit', kind: 'job', state: 'Scheduled', when_at: '2027-01-04T14:00:00Z', _record: { revision: 5 } };
  const db = { items: [job], settings: { availability: [hours] }, people: new Map([['alex', 'Alex']]) };
  const next = { ...job, id: 'second', when_at: '2027-01-04T15:00:00Z' };
  assert.deepEqual(scheduleIssues(db, [next]), []);
  assert.match(scheduleIssues(db, [next, next]).join(' '), /overlap/);
  assert.match(scheduleIssues(db, [{ ...job, when_at: '2027-01-11T14:00:00Z' }]).join(' '), /unavailable/);
  assert.match(scheduleIssues(db, [{ ...job, when_at: '2027-01-04T21:30:00Z' }]).join(' '), /unavailable/);
  const notes = [{ entry: 'first', changed_by_id: 'alex', message: 'Accepted assignment · revision 5' }];
  assert.equal(accepted(job, notes), notes[0]);
  assert.equal(accepted({ ...job, assignee: 'other' }, notes), undefined);
  assert.equal(accepted({ ...job, _record: { revision: 6 } }, notes), undefined);
});

it('warns about unmapped columns before saving legacy files and recognizes aliases', () => {
  const plan = migrationPlan({ id: 'from-old', contacts: [['Source', 'User ID', 'Sync ID', 'First name', 'Rating'], ['book', 'a', '01', 'Sam', '5']] }, prepare({}));
  assert.deepEqual(plan.info.omitted, [['Contacts', ['Rating']]]);
});
