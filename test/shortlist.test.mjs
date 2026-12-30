import assert from 'node:assert/strict';
import { it } from 'node:test';
import { makeShortlist } from '../app/server/shortlist.mjs';
import kit from '../industries/marketing-desk/kit.mjs';

const [reviewer, reader] = kit.jobs;
const { read, decide } = kit.shortlist;
const review = { action: 'review', campaign: 'default' };
const choice = { ...review, action: 'decide', id: 'A', revision: Number.MAX_SAFE_INTEGER, decision: 'keep' };
const person = id => ({ key: 'staff-' + id, id, tools: new Map([
  [read.split('/')[1], { name: read, fields: { campaign: {} } }],
  [decide.split('/')[1], { name: decide, fields: { campaign: {}, revision: {}, id: {}, decision: {} } }],
]) });
const snapshot = {
  campaign: 'default', name: 'Hotels', access: 'decide', revision: choice.revision, private: 'secret',
  finds: [
    { id: 'A', group: ['B', 'A'], source: 'hn', title: 'Question', excerpt: '', url: 'https://example.org/news', notes: 'secret' },
    { id: 'B', group: ['A', 'B'], source: 'feed', title: 'Discussion', excerpt: 'Reply', url: 'https://localhost/secret' },
  ],
};

it('shows only whole public groups, strips private fields and withholds unsafe originals', async () => {
  const p = person(1);
  const get = (finds, other = {}) => makeShortlist({
    run: async () => ({ ok: true, answer: { ...snapshot, finds, ...other } }),
  })(kit, reader, p, review);
  const [a, b] = snapshot.finds;
  const shown = await get([a, b]);
  assert.equal(shown.access, 'read');
  assert.equal(shown.revision, choice.revision);
  assert.deepEqual(shown.groups.map(g => g.map(f => f.id)), [['B', 'A']]);
  assert.doesNotMatch(JSON.stringify(shown), /secret/);
  assert.equal(shown.groups[0][1].url, a.url);
  for (const url of ['javascript:alert(1)', 'https://user@example.org/', 'https://127.1/hidden', 'https://example.org/?token=private']) {
    assert.equal((await get([{ ...a, url }, b])).groups[0][1].url, undefined);
  }
  for (const finds of [[a], [a, a], [a, { ...b, group: ['B'] }], [a, { ...b, source: 'owner' }]]) {
    assert.equal((await get(finds)).ok, false);
  }
  assert.equal((await get([a, b], { campaign: 'unrelated' })).ok, false);
});

it('refuses a different publisher, a reader with an extra tool, and malformed decisions before any recipe call', async () => {
  const call = makeShortlist({ run: async () => assert.fail('unexpected recipe call') });
  const p = person(1);
  assert.equal((await call(kit, reader, p, choice)).ok, false);
  for (const bad of [{ campaign: 'list' }, { decision: 'send' }, { id: '' }, { revision: '5' },
    { revision: 0 }, { revision: 1.25 }, { revision: Number.MAX_SAFE_INTEGER + 1 }]) {
    assert.equal((await call(kit, reviewer, p, { ...choice, ...bad })).ok, false);
  }
  p.tools.get(decide.split('/')[1]).name = 'unrelated/decide-audience-find';
  assert.equal((await call(kit, reviewer, p, choice)).ok, false);
  p.tools.get(read.split('/')[1]).name = 'unrelated/read-audience-review';
  assert.equal((await call(kit, reviewer, p, review)).ok, false);
});

it('checks a pending decision only with the originating key and never replays it or forwards extra arguments', async () => {
  const p = person(1), status = { action: 'status' };
  const calls = [];
  const call = makeShortlist({
    run: async (key, tool, args) => {
      calls.push([key, tool.name, args]);
      return { asked: true, ref: 'private-action' };
    },
    follow: async (key, ref) => {
      calls.push([key, ref]);
      return { ok: true, answer: { accepted: true, revision: 2 } };
    },
  });
  const waiting = { ok: false, asked: true };
  assert.deepEqual(await call(kit, reviewer, p, { ...choice, extra: 'ignore' }), waiting);
  assert.deepEqual(await call(kit, reviewer, p, choice), waiting);
  assert.equal((await call(kit, reviewer, person(2), { ...status, ref: 'private-action' })).why, 'gone');
  assert.deepEqual(await call(kit, reviewer, p, status), { ok: true, accepted: true, revision: 2 });
  assert.equal((await call(kit, reviewer, p, status)).why, 'gone');
  assert.deepEqual(calls, [
    [p.key, decide, { campaign: 'default', id: 'A', revision: choice.revision, decision: 'keep' }],
    [p.key, 'private-action'],
  ]);
});
