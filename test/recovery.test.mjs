import assert from 'node:assert/strict';
import { it } from 'node:test';
import { background, canReopen } from '../app/page/background.js';
import { draftOf } from '../app/page/blocks/field-draft.js';
import { day, fieldCopy, registerKey } from '../app/page/blocks/field-sync.js';
import { fieldPhone } from '../app/page/blocks/register-offline.js';
import { inMemory, storageState } from '../app/page/store.js';

const screen = { block: 'register', view: 'field', from: 'list', progress: 'change', notes: 'note', opensJob: 'read' };
const me = { ok: true, id: 'device', layouts: [{ id: 'desk', layout: { screens: [screen] } }],
  tools: { list: {}, change: {}, note: {} } };
const job = { id: 'visit', assignee: 'worker', client: 'customer', kind: 'job', state: 'Working', _record: { revision: 2 } };
const data = { who: 'worker', items: [job] };
const prefix = registerKey('desk', me.id);

async function setup() {
  const store = { ...inMemory(), lasting: true };
  await store.put('kept', me, 'me');
  await store.put('kept', { id: me.id, at: 10 }, 'remoteAccess');
  await store.put('kept', true, prefix + 'offline');
  await store.put('kept', fieldCopy(data, null, { item: job, notes: [] }, 12), prefix + 'assigned');
  const post = async (_, { recipe }) => ({ ok: true, answer: recipe === 'list' ? data : { item: job, notes: [] } });
  const phone = () => fieldPhone({ app: { store, me, post }, screen, layoutId: 'desk', can: () => true }, prefix, () => {});
  return { store, phone };
}

it('only reopens the last verified remote session for one day and never during a change of person', async () => {
  const { store } = await setup();
  assert.equal(await canReopen(store, 10 + day - 1), true);
  assert.equal(await canReopen(store, 10 + day), false);
  await store.put('kept', '', 'was');
  assert.equal(await canReopen(store, 11), false);
  await store.remove('kept', 'was');
  await store.put('kept', { id: 'someone-else' }, 'me');
  assert.equal(await canReopen(store, 11), false);
});

it('keeps the wording alone after a job revision and shows nothing to a replacement worker or another customer', () => {
  const value = { summary: 'Fixed', name: 'Lee', ink: [[1, 2, 3, 4]] };
  const saved = { id: job.id, client: job.client, owner: 'worker', revision: 2, kind: 'report', value };
  assert.deepEqual(draftOf(saved, job, 'worker'), value);
  assert.deepEqual(draftOf(saved, { ...job, _record: { revision: 3 } }, 'worker'), { summary: 'Fixed', changed: true });
  assert.equal(draftOf(saved, { ...job, client: 'next' }, 'worker'), undefined);
  assert.equal(draftOf(saved, { ...job, assignee: 'next' }, 'next'), undefined);
});

it('recovers independent drafts on the same job, and submitting a note leaves the report untouched', async () => {
  const { phone, store } = await setup();
  const first = phone();
  await first.load(job.id);
  await first.keep(job, 'note', 'worker', { message: 'Draft' });
  await first.keep(job, 'report', 'worker', { summary: 'Still unfinished' });
  first.stop();
  const second = phone();
  await second.load(job.id);
  assert.equal(second.draft(job, 'note').message, 'Draft');
  await second.save('notes', { id: job.id, tap: 'once', message: 'Draft' }, 'worker');
  assert.equal(await store.get('kept', prefix + 'draft/note/visit'), undefined);
  assert.equal((await store.get('kept', prefix + 'outbox')).length, 1);
  const third = phone();
  await third.load(job.id);
  assert.equal(third.draft(job, 'report').summary, 'Still unfinished');
  assert.equal(third.draft(job, 'note'), undefined);
});

it('never sends with a replacement key or after the assignment or permission changed', async () => {
  for (const changed of ['key', 'assignment', 'permission']) {
    const { phone, store } = await setup();
    await phone().save('notes', { id: job.id, tap: 'first' }, 'worker');
    await background(store, async (path, body) => {
      if (path === '/api/me') return changed === 'key' ? { ...me, id: 'other' } : changed === 'permission' ? { ...me, tools: { list: {} } } : me;
      assert.equal(body.reads, true);
      return { ok: true, answer: changed === 'assignment' ? { ...data, items: [] } : data };
    });
    if (changed === 'assignment') assert.deepEqual((await store.get('kept', prefix + 'assigned')).data.items, []);
    if (changed === 'key') assert.equal(await canReopen(store, 12), false);
    else assert.match((await store.get('kept', prefix + 'outbox'))[0].problem, /access/);
  }
});

it('retries a lost reply, refreshes the offline job without extending its lifetime and never sends the draft', async () => {
  const { phone, store } = await setup();
  await store.put('kept', { message: 'private' }, prefix + 'draft/note/visit');
  await phone().save('progress', { id: job.id, tap: 'pause', seen: 2, state: 'Waiting for parts' }, 'worker');
  const attempts = [];
  const request = async (path, body, method, screen) => {
    if (path === '/api/me') return me;
    assert.equal(screen, 'sync-' + me.id);
    if (body.reads) return { ok: true, answer: data };
    attempts.push(body.args.tap);
    return attempts.length === 1 ? { ok: false, why: 'offline' } : { ok: true, answer: { done: true } };
  };
  assert.equal(await background(store, request), false);
  assert.equal(await background(store, request), true);
  assert.equal(await background(store, request), true);
  assert.deepEqual(attempts, ['pause', 'pause']);
  const saved = await store.get('kept', prefix + 'assigned');
  assert.equal(saved.at, 12);
  assert.equal(saved.data.items[0].state, 'Waiting for parts');
  assert.equal(saved.history.visit.notes.length, 1);
  assert.equal((await store.get('kept', prefix + 'draft/note/visit')).message, 'private');
});

it('sends shared checklist work and complete files in the background but leaves an unfinished form alone', async () => {
  const { store } = await setup();
  await store.put('checks', { key: 'point', layout: 'desk', runs: 'mark', state: 'waiting', stamp: 'mark-1', args: { note: 'Done' } });
  await store.put('pictures', { id: 'picture', layout: 'desk', thing: 'visit', state: 'waiting', parts: 1 });
  await store.put('pieces', new ArrayBuffer(5), ['picture', 0]);
  await store.put('pictures', { id: 'draft', layout: 'desk', form: 'tap', state: 'waiting', parts: 1 });
  const paths = [];
  await background(store, async (path) => {
    if (path === '/api/me') return me;
    paths.push(path);
    return { ok: true, answer: { done: true } };
  });
  assert.deepEqual(paths, ['/api/run', '/api/picture/picture/0', '/api/picture/picture']);
  assert.deepEqual(await store.keys('checks'), []);
  assert.deepEqual(await store.keys('pictures'), ['draft']);
});

it('reports unavailable, unprotected and low storage even when persistence is granted', async () => {
  const store = { lasting: true };
  assert.equal(await storageState(inMemory()), 'unavailable');
  assert.equal(await storageState(store, { persisted: async () => false }), 'temporary');
  const storage = { persist: async () => true, estimate: async () => ({ usage: 40e6, quota: 50e6 }) };
  assert.equal(await storageState(store, storage, true), 'low');
  assert.equal(await storageState(store, { persist: storage.persist }, true), 'protected');
});
