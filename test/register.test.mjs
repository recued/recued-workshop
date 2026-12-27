import assert from 'node:assert/strict';
import { it } from 'node:test';
import { preview } from '../app/page/blocks/register-import.js';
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

it('carries the contact location into a new job and uses the visit address when it differs', () => {
  const table = [['Source', 'User ID', 'Sync ID', 'First name', 'Last name', 'Address', 'Latitude', 'Longitude'],
    ['contacts', '002', 'abc', 'Jo', 'Lee', '10 Main Road', '45.4', '-75.7']];
  const db = prepare({ clients: preview(table, prepare({}), false).rows.map(stored) });
  const [job] = preview([[...records[0], 'Kind'], [...records[1], 'job']], db, true).rows;
  assert.equal(job.data.address, '10 Main Road');
  assert.deepEqual(position(job), { lat: 45.4, lon: -75.7 });
  assert.equal(position({ person: db.clients.get('native-0'), data: { address: 'Elsewhere' } }), null);
});
