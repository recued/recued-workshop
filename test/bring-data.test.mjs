import assert from 'node:assert/strict';
import { it } from 'node:test';
import { kits } from './helpers/setup.mjs';
import { makeOnboarding } from '../app/server/onboarding.mjs';
import { compareList } from '../app/page/spreadsheet.js';
import { possibleContacts } from '../app/page/blocks/register-work.js';
import { checkedPhotos, directoryResults, peopleSheet, staffChanges } from '../app/page/blocks/roster.js';

it('checks later pages and refuses a partial comparison when the result cursor loops', async () => {
  const kit = kits.find(k => k.id === 'queue-desk');
  const { api } = makeOnboarding({ kitNow: () => kit });
  const all = Array.from({ length: 200 }, (_, i) => ({ id: 'id' + i, name: 'Desk ' + i, status: 'open' }));
  let loop = false;
  const owner = () => ({ call: (method, { cursor }) => {
    assert.equal(method, 'records.search');
    if (!cursor) return { records: all, next_cursor: 'more' };
    assert.equal(cursor, 'more');
    return { records: [{ id: 'east', name: 'East', status: 'open' }], ...(loop && { next_cursor: 'more' }) };
  } });
  const review = () => api['POST /api/setup/start-preview']({ owner, body: { id: 'places', rows: [['East'], ['West'], ['Desk 1']] } });
  const { rows } = await review();
  assert.deepEqual(rows.map(r => r.kind), ['same', 'add', 'same']);
  assert.equal(rows[0].seen, undefined);
  loop = true;
  await assert.rejects(review, /whole list/);
});

it('keeps changes distinct from name, letter and duplicate collisions', async () => {
  const { api } = makeOnboarding({ kitNow: () => kits.find(k => k.id === 'queue-desk') });
  const owner = () => ({ call: () => ({ records: [
    { id: 'standard', name: 'Standard', status: 'open', code: 'A' },
    { id: 'east', name: 'East', status: 'closed', code: 'C' },
  ] }) });
  const compare = async (rows) => (await api['POST /api/setup/start-preview']({ owner, body: { id: 'lines', rows } })).rows.map(r => r.kind);
  assert.deepEqual(await compare([['Standard', 'B'], ['Pickup', 'A'], ['East', 'C']]), ['conflict', 'conflict', 'conflict']);
  assert.deepEqual(await compare([['Standard', 'a'], ['Other', 'E'], ['Other', ''], ['Works', 'Z']]), ['same', 'duplicate', 'duplicate', 'add']);
});

it('compares the entire device list and flags every side of a possible contact match', () => {
  const kept = [['Alex', '', '', '001', 'Van'], ['Old', '555', '', '', ''], ['Sam', '111', '', '', '']];
  const rows = [['Sam', '111', '', '', ''], ['Alex', '', '', '００１', 'Truck'], ['Robin', '', '', '1', 'Van']];
  assert.deepEqual(compareList(rows, kept), { kinds: ['same', 'update', 'add'], removed: [kept[1]] });
  const person = (name, email = '', mobile = '') => ({ name, email, mobile, data: {} });
  const matches = possibleContacts([person('A', 'one@example.com'), person('B', 'ONE@example.com', '1234567'), person('  rObIn  '), person('Other')],
    [person('Robin'), { ...person('Pat'), data: { work: '123-4567' } }, { ...person('Other'), archived: true }]);
  assert.deepEqual(matches, [['Email also in row 2'], ['Email also in row 1', 'Phone matches Pat'], ['Name matches Robin'], []]);
});

it('does not verify a different profile, changed contact, replaced picture or extra departure as a saved row', () => {
  const grid = [['ID', 'Name', 'Photo', 'Department', 'Ignored'], ['001', 'Sam', 'one.jpg', 'East', 'private']];
  const { rows, skipped } = peopleSheet(grid, true);
  assert.deepEqual(skipped, ['Photo', 'Ignored']);
  assert.deepEqual(peopleSheet(grid).skipped, ['Department', 'Ignored']);
  const [picked] = staffChanges(rows, []);
  const first = { ...picked, id: 'p1', since: '2026-01-10', photo: 'asset', digest: 'abc' };
  const other = { ...first, id: 'p2', code: '002' };
  const verify = row => directoryResults(staffChanges(rows, [row, other], [], true), rows.length, new Map([[0, picked]]));
  assert.deepEqual(verify(first), ['verified']);
  assert.deepEqual(verify({ ...first, email: 'another@example.com' }), ['uncertain']);
  assert.deepEqual(checkedPhotos([first, other], [first, { ...other, digest: 'new' }]), ['verified', 'uncertain']);
  assert.deepEqual(checkedPhotos([first], [{ ...first, id: 'p2' }]), ['uncertain']);
});
