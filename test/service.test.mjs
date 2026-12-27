import assert from 'node:assert/strict';
import { it } from 'node:test';
import { fieldCopy, fieldPhone } from '../app/page/blocks/register-offline.js';
import { inMemory } from '../app/page/store.js';
import { prepare } from '../app/page/blocks/register-model.js';
import { attention } from '../app/page/blocks/register-work.js';
import { reportOf, visits } from '../app/page/blocks/visit.js';
import { serviceMessage } from '../app/server/service.mjs';
import { tables } from '../app/server/register-export.mjs';

const job = { id: 'visit', assignee: 'me', kind: 'job', client: 'person', state: 'Scheduled', _record: { revision: 3 } };
const assigned = { who: 'me', items: [job] };

it('remembers only active assignments and drops stale contact details independently of the refreshed list', () => {
  const data = { ...assigned, clients: ['unrelated'], items: [job, { ...job, id: 'done', state: 'Completed' }, { ...job, id: 'other', assignee: 'else' }] };
  const copy = fieldCopy(data, null, { item: job, name: 'Lee', notes: [], files: ['unused'] }, 10);
  assert.deepEqual(copy.data.items, [job]);
  assert.equal(copy.data.clients, undefined);
  assert.equal(copy.history.visit.name, 'Lee');
  assert.equal(copy.history.visit.files, undefined);
  assert.deepEqual(fieldCopy(data, copy, null, 86400011).history, {});
  assert.deepEqual(fieldCopy({ ...data, items: [{ ...job, client: 'merged' }] }, copy, null, 20).history, {});
});

async function device(post) {
  const store = { ...inMemory(), lasting: true };
  await store.put('kept', true, 'field/offline');
  const ctx = { app: { me: { id: 'me' }, store, post }, layoutId: 'desk', screen: { from: 'list', notes: 'add', progress: 'update' }, can: () => true };
  return fieldPhone(ctx, 'field/', () => {});
}

it('keeps a lost response for retry with the original tap, stopping on a changed assignment', async () => {
  const calls = [];
  let data = assigned;
  const phone = await device(async (_, body) => {
    if (body.reads) return { ok: true, answer: data };
    calls.push(body.args.tap);
    return calls.length === 1 ? { ok: false, why: 'offline' } : { ok: true, answer: { done: true } };
  });
  try {
    await phone.save('notes', { id: job.id, tap: '123', message: 'A note' }, 'me');
    await phone.load();
    assert.equal(phone.tasks.length, 1);
    await phone.load();
    assert.deepEqual(calls, ['123', '123']);
    assert.equal(phone.tasks.length, 0);
    await phone.save('progress', { id: job.id, tap: '456', seen: 3, state: 'Working' }, 'me');
    data = { ...assigned, items: [] };
    await phone.load();
    assert.match(phone.tasks[0].problem, /access/);
    assert.equal(calls.length, 2);
  } finally { phone.stop(); }
});

it('keeps a rejected edit and its dependent work while syncing another job independently', async () => {
  const calls = [];
  const phone = await device(async (_, body) => {
    if (body.reads) return { ok: true, answer: { ...assigned, items: [job, { ...job, id: 'next' }] } };
    calls.push(body.args.tap);
    return body.args.seen === 2 ? { ok: false, why: 'said', say: 'Changed in office' } : { ok: true };
  });
  try {
    await phone.save('progress', { id: job.id, tap: 'start', state: 'Working', seen: 2 }, 'me');
    await phone.save('progress', { id: job.id, tap: 'end', state: 'Completed', seen: 3 }, 'me');
    await phone.save('notes', { id: 'next', tap: 'other', message: 'Independent' }, 'me');
    const { data } = await phone.load();
    assert.deepEqual(calls, ['start', 'other']);
    assert.equal(phone.tasks.length, 2);
    assert.equal(data.items[0].state, 'Scheduled');
  } finally { phone.stop(); }
});

it('counts only time worked across visits and exports device and receipt times separately', () => {
  const notes = ['Working', 'Waiting for parts', 'Working', 'Completed'].map((event, i) => ({
    entry: job.id, event, message: event, occurred: [1000, 601000, 1201000, 2101000][i], _record: { created_at: 3600000 + i },
  })).reverse();
  assert.equal(visits(notes).minutes, 25);
  const data = tables({ items: [job], notes });
  assert.equal(data.Activities[1][data.Activities[0].indexOf('Minutes on site')], '25');
  assert.equal(data.Notes[1][data.Notes[0].indexOf('Time on device')], '1970-01-01T00:35:01.000Z');
  assert.equal(data.Notes[1][1], '1970-01-01T01:00:00.003Z');
});

it('keeps a customer request in Needs attention after completion until that exact reply is reviewed', () => {
  const data = { items: [{ ...job, state: 'Completed' }], notes: [{ event: 'customer', entry: job.id, id: 'r' }] };
  assert.deepEqual(attention(prepare(data).items[0]), ['Customer reply']);
  data.notes.push({ entry: 'unrelated', reviewed: 'r' });
  assert.deepEqual(attention(prepare(data).items[0]), ['Customer reply']);
  data.notes.push({ entry: job.id, reviewed: 'r' });
  assert.deepEqual(attention(prepare(data).items[0]), []);
});

it('uses only the offered work and price for decisions, and exposes only printable report fields', () => {
  const proposal = { ...job, stage: 'Scheduled', title: 'Routine work', currency: 'CAD', price: 6500 };
  const reply = { name: 'Pat', action: 'approve', price: 1, title: 'Other' };
  assert.equal(serviceMessage(proposal, reply), 'Work approved · Routine work · CAD 65.00 · Pat');
  assert.throws(() => serviceMessage({ ...proposal, price: null }, reply));
  assert.throws(() => serviceMessage({ ...proposal, stage: 'Completed' }, reply));
  const report = { summary: 'Done', completed: '2026-12-03T15:30:00Z', minutes: 20, name: 'Pat', ink: [[0, 0, 150, 51]] };
  assert.deepEqual(reportOf(JSON.stringify({ ...report, notes: 'Private' })), report);
  assert.equal(reportOf(JSON.stringify({ ...report, ink: [[0, 0, 777, 77]] })), null);
});
