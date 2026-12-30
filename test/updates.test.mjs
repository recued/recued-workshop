import { afterEach, it } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { endAll, MINUTE } from './helpers/setup.mjs';
import { forUpdates } from './helpers/updates.mjs';
import { workshopRelease } from '../app/server/updates.mjs';

afterEach(endAll);
const password = 'a sample unique passphrase';
const setup = async (apps) => {
  const { at, replies } = await forUpdates(apps);
  const page = await at.open();
  const act = (action, more = {}, headers) => page.ask('/maintenance', { action, ...more }, headers);
  const review = async () => (await act('review')).review;
  const apply = (confirmation, more) => act('apply', { confirmation, synced: true, records: true, rollout: true, ...more });
  return { at, replies, act, apply, review };
};

it('only counts checked copies of this installation and detects damaged files, expiry and another business', async () => {
  const { at, act } = await setup();
  const { root } = await act('health');
  await writeFile(join(at.folder, 'logo.png'), 'sample');
  const created = await act('create', { password });
  assert.equal(created.summary.count, 1);
  assert.equal((await act('health')).recentBackup, true);
  assert.equal((await act('reminder', { days: 0 })).ok, false);
  await act('reminder', { days: 1 });
  const { act: other } = await setup();
  const destination = join((await other('health')).root, created.file);
  await cp(join(root, created.file), destination, { recursive: true });
  const preview = { file: created.file, password };
  const foreign = await other('preview', preview);
  assert.equal(foreign.summary.same, false);
  assert.equal((await other('health')).recentBackup, false);
  const saved = await act('preview', preview);
  at.time += 15 * MINUTE;
  assert.equal((await act('restore', { ...preview, confirmed: saved.summary.fingerprint })).ok, false);
  at.time += 24 * 60 * MINUTE;
  const reopened = await at.open();
  assert.equal((await reopened.ask('/maintenance', { action: 'summary' })).due, true);
  assert.equal((await reopened.ask('/maintenance', { action: 'health' })).recentBackup, false);
  const data = join(root, created.file, '0.dat');
  await writeFile(data, Buffer.alloc(6));
  const live = (action) => reopened.ask('/maintenance', { action, ...preview });
  assert.equal((await live('health')).backup.changed, true);
  assert.equal((await live('preview')).ok, false);
  assert.equal((await live('review')).review.confirmation, undefined);
  assert.doesNotMatch(await readFile(join(at.folder, 'protection.json'), 'utf8'), /sample unique|private-key/);
});

it('limits checks to the setup computer, separates scheduled records from local backups and rejects unsupported releases', async () => {
  const { at, replies, act, review } = await setup();
  assert.equal((await act('review', {}, { 'x-forwarded-for': '127.0.0.1' })).why, 'here');
  assert.equal(replies.feeds.length, 0);
  const report = await review();
  assert.equal(report.needsBackup, true);
  assert.equal(report.available.status, 'newer');
  assert.deepEqual(replies.feeds[0], ['https://api.github.com/repos/recued/recued-workshop/releases/latest', 'error']);
  assert.equal(report.recued.backup.recovery, 'due');
  assert.doesNotMatch(JSON.stringify(report), /other\.invalid|private-|opaque-/);
  await act('create', { password });
  assert.ok((await review()).confirmation);
  replies.managed = false;
  assert.equal((await review()).confirmation, undefined);
  replies.managed = true;
  replies.server.available.is_major = true;
  assert.equal((await review()).confirmation, undefined);
  replies.server.available.is_major = false;
  replies.server.available.version = '26.11.30';
  assert.equal((await review()).confirmation, undefined);
  replies.server.available.version = '27.1.2';
  replies.packs[0].publisher = 'wrong';
  assert.equal((await review()).recued.packs[0].state, 'publisher');
  assert.equal((await review()).confirmation, undefined);
  assert.equal(replies.sent.some(([method]) => method === 'update.apply'), false);
  const remote = at.page();
  assert.equal((await remote.ask('/open', { code: 'approved' })).ok, true);
  assert.equal((await remote.ask('/maintenance', { action: 'review' })).why, 'here');
});

it('requires current backups for every app before reviewing and restarting their shared Recued', async () => {
  let state = { missing: ['Second app'], files: '[]' };
  const { act, review, apply, replies } = await setup({ copies: async () => state });
  await act('create', { password });
  const blocked = await review();
  assert.deepEqual(blocked.otherBackups, ['Second app']);
  assert.equal(blocked.confirmation, undefined);
  state = { missing: [], files: 'first set' };
  const approved = await review();
  assert.ok(approved.confirmation);
  state = { missing: [], files: 'different set' };
  assert.equal((await apply(approved.confirmation)).ok, false);
  assert.ok(!replies.sent.some(([name]) => name === 'update.apply'));
});

it('binds approval to one reviewed release and a fresh matching copy, then resolves the server receipt after reopening', async () => {
  const { at, replies, act, review, apply } = await setup();
  await act('create', { password });
  for (const key of ['records', 'synced', 'rollout']) {
    const approval = (await review()).confirmation;
    assert.equal((await apply(approval, { [key]: false })).ok, false);
    assert.equal((await apply(approval)).ok, false);
  }
  const stale = await review();
  replies.server.available.release_identity = 'different-id';
  assert.equal((await apply(stale.confirmation)).ok, false);
  const changed = await review();
  await writeFile(join(at.folder, 'logo.png'), 'new work');
  assert.equal((await apply(changed.confirmation)).ok, false);
  assert.equal((await review()).needsBackup, true);
  at.time += 1;
  await act('create', { password });
  const allowed = await review();
  const result = await apply(allowed.confirmation);
  assert.equal(result.update.status, 'applying');
  assert.equal((await apply(allowed.confirmation)).ok, false);
  const sent = replies.sent.filter(([method]) => method === 'update.apply');
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0][1], { strict: true, expected_release_identity: 'different-id', confirm_rollout: true, operation_id: sent[0][1].operation_id });
  assert.match(sent[0][1].operation_id, /^[a-f0-9-]{36}$/);
  const page = await at.open();
  const check = (action) => page.ask('/maintenance', { action });
  assert.equal((await check('review')).review.confirmation, undefined);
  assert.equal((await check('follow')).update.status, 'waiting_for_restart');
  assert.equal(replies.sent.at(-1)[1].operation_id, 'server-receipt');
  replies.follow.status = 'completed';
  assert.equal((await check('follow')).update.pending, false);
  assert.equal((await check('health')).update.status, 'completed');
});

it('a lost apply reply preserves the prewritten receipt and cannot cause a duplicate restart', async () => {
  const { at, replies, act, review, apply } = await setup();
  let saved;
  replies.apply = async () => {
    saved = JSON.parse(await readFile(join(at.folder, 'recued-update.json'), 'utf8'));
    throw new Error('interrupted');
  };
  await act('create', { password });
  const result = await apply((await review()).confirmation);
  assert.equal(saved.id, replies.sent.find(([name]) => name === 'update.apply')[1].operation_id);
  assert.equal(result.uncertain, true);
  assert.equal((await review()).confirmation, undefined);
  replies.follow = { status: 'unknown' };
  assert.equal((await act('follow')).update.pending, true);
  assert.equal(replies.sent.at(-1)[1].operation_id, saved.id);
  replies.follow = { operation: 'update', status: 'reverted' };
  assert.equal((await act('follow')).update.status, 'reverted');
  assert.equal(replies.sent.filter(([method]) => method === 'update.apply').length, 1);
});

it('only closes an explicitly reviewed unknown result when Recued agrees, and never reports success', async () => {
  const { replies, act, review, apply } = await setup();
  await act('create', { password });
  await apply((await review()).confirmation);
  const close = (confirmation) => act('close-update', { confirmed: true, confirmation });
  assert.equal((await close('not-reviewed')).ok, false);
  replies.follow = { status: 'unknown' };
  replies.close = { status: 'refused', reason: 'operation_in_flight' };
  const { unresolved } = await act('follow');
  assert.equal((await close(unresolved)).update.pending, true);
  assert.equal((await close(unresolved)).ok, false);
  replies.close = { operation: 'update', status: 'closed_unresolved' };
  const result = await close((await act('follow')).unresolved);
  assert.deepEqual(replies.sent.at(-1), ['update.operation_close', { operation_id: 'server-receipt', expected_operation: 'update' }]);
  assert.equal(result.update.status, 'closed_unresolved');
  assert.equal((await act('health')).update.pending, false);
});

it('treats invalid, oversized or unavailable release responses as unknown', async () => {
  for (const reply of [Response.json({ draft: false, prerelease: false, tag_name: 'not-a-release' }),
    new Response('x'.repeat(1024 ** 2 + 1)), new Response('', { status: 502 })]) {
    assert.deepEqual(await workshopRelease(async () => reply), { status: 'unknown' });
  }
});
