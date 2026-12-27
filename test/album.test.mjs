import assert from 'node:assert/strict';
import { it } from 'node:test';
import { collection, guestSection } from '../app/page/blocks/collection.js';

const people = [{ id: 'a', name: 'Jo' }, { id: 'b', name: 'Jo' }, { id: 'c', name: 'Lee' }];
const photo = { id: 'shot', suggestion: 'a', state: 'new', updated: 20, seen: 0 };
const scan = { photos: [{ file: 'shot.jpg', ref: 'photo/1', caption: 'By the lake' }], matches: ['a', 'b', 'unknown'].map((person) => ({ ref: 'photo/1', person })) };

it('a rescan never puts a corrected name or a deliberately cleared caption back on a picture', () => {
  const before = collection({ people, pictures: [photo] }, scan);
  assert.deepEqual(before.shots[0].names, ['a', 'b']);
  assert.deepEqual(before.people.map((p) => p.status), ['pending', 'pending', 'missing']);
  assert.equal(before.shots[0].caption, 'By the lake');
  const approved = { ...photo, recipients: '|b|c|', caption: '', state: 'approved', seen: 1 };
  const after = collection({ people, pictures: [approved] }, scan);
  assert.deepEqual(after.people.map((p) => p.preview), ['', 'shot-r1', 'shot-r1']);
  assert.equal(after.shots[0].caption, '');
  const blocked = collection({ people, pictures: [{ ...approved, blocked: true }] }, scan);
  assert.deepEqual(blocked.people.map((p) => p.preview), ['', '', '']);
  assert.equal(blocked.shots[0].state, 'held');
});

it('only one strong, unambiguous face can join a guest selection, even after rejecting another name', () => {
  const a = { box: [0.25, 0.25, 0.3, 0.4], people: ['a'], check: false };
  const b = { ...a, people: ['b'] };
  const scanned = (faces, matches = ['a'], dismissed = '') => collection({ people, pictures: [{ ...photo, dismissed }],
    scan: JSON.stringify({ matches: { shot: matches }, regions: { shot: faces } }) }, scan);
  const section = (...args) => guestSection(scanned(...args).shots[0], 'a');
  assert.equal(section([a]), 'portrait');
  assert.equal(section([{ ...a, check: true }]), 'check');
  assert.equal(section(undefined), 'check');
  assert.equal(section([a, { ...b, people: [] }]), 'group');
  assert.equal(section([{ ...a, people: ['a', 'b'] }], ['a', 'b'], '|b|'), 'check');
  const group = scanned([a, b], ['a', 'b'], '|a|');
  assert.deepEqual(group.shots[0].names, ['b']);
  assert.equal(guestSection(group.shots[0], 'b'), 'group');
  assert.equal(group.roster.get('a').pending.length, 0);
  assert.equal(group.roster.get('b').pending.length, 1);
});

it('a new shot resolves an import reminder, while a retake needs a new approval', () => {
  const status = (notice, marked, shot) => collection({ people: [{ ...people[0], notice, marked }], pictures: [shot] }).people[0].status;
  const approved = { ...photo, state: 'approved', recipients: '|a|' };
  assert.equal(status('taken', 10, photo), 'pending');
  assert.equal(status('taken', 30, photo), 'taken');
  assert.equal(status('Group only', 10, photo), 'again');
  assert.equal(status('Group only', 30, approved), 'again');
  assert.equal(status('Group only', 10, approved), 'covered');
});

it('distinguishes an unfinished mail attempt from an email that covered an older selection', () => {
  const person = { ...people[0], email: 'jo@example.org', release: 'one', selection: 'shot-r1' };
  const picture = { ...photo, recipients: '|a|', state: 'approved', seen: 1 };
  const status = (contact, shot = picture) => collection({ people: [{ ...person, ...contact }], pictures: [shot] }).people[0].delivery;
  assert.equal(status({ attempting: true }), 'check');
  assert.equal(status({ sent: 123 }), 'sent');
  assert.equal(status({ sent: 123 }, { ...picture, seen: 2 }), 'ready');
});

it('uses the latest local result for each scanned photo including a zero match, never restoring a withdrawn or reviewed name', () => {
  const local = JSON.stringify({ matches: { shot: [], group: ['c', 'absent', 'b'], after: ['a'] }, excluded: ['b'], unknown: ['group'], blank: ['shot'] });
  const pictures = [photo, { ...photo, id: 'group' }, { ...photo, id: 'new' }, { ...photo, id: 'after', state: 'held', recipients: '|b|' }].map((one) => ({ ...one, suggestion: '' }));
  const data = collection({ people, pictures, scan: local, scanned: 123 }, scan);
  assert.deepEqual(data.shots.map((one) => one.names), [[], ['c'], [], ['b']]);
  assert.deepEqual(data.people.map((p) => p.status), ['missing', 'missing', 'pending']);
  assert.equal(data.shots[0].warning, 'No face detected');
  assert.equal(data.shots[1].warning, 'Unrecognised face');
  assert.equal(data.people[1].unusable, true);
  assert.deepEqual(data.result, { at: 123, total: 3, matched: 2, unscanned: 1 });
});
