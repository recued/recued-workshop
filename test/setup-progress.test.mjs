import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, it } from 'node:test';
import { endAll, HERE, MARKET, NEW, start, THERE } from './helpers/setup.mjs';
import { makeOwner } from './helpers/owner.mjs';

afterEach(endAll);
const appearance = { name: 'West End', accent: '#5555ee', font: 'rounded', spacing: 'roomy', corners: 'square' };
const plan = { preset: 'full', options: ['mail'] };
const setup = { start: false, network: null, recued: HERE, plan, appearance };
const path = (at) => join(at.folder, 'setup-progress.json');

it('resumes only validated preferences from a private file across a restart, without reusing access', async () => {
  const at = await start(), page = await at.open();
  const draft = { ...NEW, ...setup, recued: THERE, code: 'SECRET', network: 'http://staff', token: 'OWNER',
    appearance: { ...appearance, extra: 'drop' }, plan: { ...plan, extra: 'drop' } };
  assert.equal((await page.ask('/progress', { draft }, { 'x-forwarded-for': '127.0.0.1' })).why, 'here');
  assert.equal(existsSync(path(at)), false);
  assert.ok((await page.ask('/progress', { draft })).ok);
  const saved = { kit: NEW.kit, plan, start: false, appearance, saved: at.time };
  assert.deepEqual(JSON.parse(readFileSync(path(at))), saved);
  if (process.platform !== 'win32') assert.equal(statSync(path(at)).mode & 0o077, 0);
  assert.equal((await page.ask('/progress', { draft: { ...draft, appearance: { ...appearance, accent: 'wrong' } } })).ok, false);
  await at.stop();
  const next = await start({ folder: at.folder }), other = await next.open();
  const got = await other.ask('');
  assert.equal(got.recued.connected, false);
  assert.equal(next.asked, 0);
  assert.deepEqual(got.recued.resume, saved);
  assert.ok((await other.ask('/progress', { draft: null })).ok);
  assert.equal(existsSync(path(at)), false);
});

it('discards expired progress, ignores incompatible choices and never treats a broken draft as installed', async () => {
  const at = await start(), page = await at.open();
  await page.ask('/progress', { draft: { ...NEW, ...setup } });
  at.time += 31 * 86400000;
  const fresh = await at.open();
  assert.equal((await fresh.ask('')).recued.resume, undefined);
  assert.equal(existsSync(path(at)), false);
  for (const text of ['{', JSON.stringify({ ...NEW, ...setup, saved: at.time, plan: { preset: 'obsolete', options: [] } })]) {
    writeFileSync(path(at), text);
    const state = await fresh.ask('');
    assert.equal(state.recued.resume, undefined);
    assert.equal(state.installed, undefined);
  }
  assert.equal(at.asked, 0);
});

it('checks without granting anything and refuses consent for different settings or changed marketplace content', async () => {
  const owner = makeOwner({ market: { ...MARKET } }), at = await start({ owner }), page = await at.open();
  const request = { ...NEW, setup };
  assert.equal((await page.ask('/review-install', request)).blocked, 'connection');
  assert.equal(at.asked, 0);
  await page.ask('/check-recued', {});
  owner.calls.length = 0;
  const { review } = await page.ask('/review-install', request);
  assert.ok(review);
  assert.ok(owner.calls.length && owner.calls.every(([method]) => ['packs.list', 'packs.resolveBySlug'].includes(method)));
  assert.deepEqual(at.names(), []);
  assert.equal((await page.ask('/install', { ...request, setup: { ...setup, appearance: { ...appearance, name: 'Other' } }, review })).ok, false);
  owner.market['auto-repair'] = { ...MARKET['auto-repair'], changed: true };
  assert.ok((await page.ask('/install', { ...request, review })).ok);
  const result = await at.done(page);
  assert.match(result.work.failed.say, /packs changed/);
  assert.deepEqual(owner.packs, {});
  assert.deepEqual(at.names(), []);
  assert.equal(existsSync(at.file), false);
});

it('blocks an unavailable folder, changed staff network or missing pack and allows a fresh review once fixed', async () => {
  let network = '192.168.10.2';
  const at = await start({ address: async () => network, owner: makeOwner() }), page = await at.open();
  const { network: url, pictures } = await page.ask('/check-recued', {});
  const review = (network) => page.ask('/review-install', { ...NEW, setup: { ...setup, network } });
  writeFileSync(pictures, 'existing');
  assert.equal((await review(url)).blocked, 'computer');
  assert.equal(readFileSync(pictures, 'utf8'), 'existing');
  rmSync(pictures);
  network = '192.168.10.3';
  assert.equal((await review(url)).blocked, 'network');
  const missing = await review(null);
  assert.equal(missing.blocked, 'packs');
  assert.equal(missing.problem.why, 'unpublished');
  Object.assign(at.owner.market, MARKET);
  assert.ok((await review(null)).review);
  assert.equal(existsSync(pictures), false);
  assert.deepEqual(at.names(), []);
});

it('starts only a Workshop-managed local server, with the computer pass and an explicit press', async () => {
  let managed = true, starts = 0;
  const installer = { status: () => ({}), managed: () => managed, stop: () => {}, ensureRunning: async () => { starts++; return true; } };
  const at = await start({ config: { industry: NEW.kit, people: [] }, more: { installer } }), page = await at.open();
  const turn = (confirmed = true, headers) => page.ask('/recued-start', { confirmed }, headers);
  assert.equal((await turn(false)).ok, false);
  assert.equal((await turn(true, { forwarded: 'for=127.0.0.1' })).ok, false);
  managed = false; assert.equal((await turn()).ok, false);
  managed = true; at.settings.current.recued = THERE;
  assert.equal((await turn()).ok, false);
  at.settings.current.recued = HERE;
  assert.equal(starts, 0);
  assert.ok((await turn()).ok);
  assert.equal(starts, 1);
  assert.equal(at.asked, 0);
});
