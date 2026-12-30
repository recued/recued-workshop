import { it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { traffic } from '../app/server/shift-work.mjs';
import { makeOperations } from '../app/server/operations.mjs';
import { makeBackgroundImport } from '../app/server/background-import.mjs';
import { ruleDefaults, targets } from '../app/page/operations-model.js';
import { operations as line } from '../industries/queue-desk/operations.mjs';
import { operations as photos } from '../industries/event-photos/operations.mjs';

const temp = async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'workshop-shift-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  return folder;
};
const grant = (tools) => ({ ok: true, tools: new Map(tools.map((k) => [k, k])) });
const success = (answer) => ({ ok: true, answer });
const shop = { touched() {} };

it('survives restart, honours existing matches and assignment, and expires a handled alert only after the condition clears', async (t) => {
  const folder = await temp(t);
  let at = Date.parse('2026-11-02T12:00Z');
  const initial = { id: 'item-101', stage: 'waiting', number: 'A1', since: at, queue: 'Desk' };
  let rows = [initial];
  const config = { contracts: { automation: 'grant' }, automation_key: 'key', people: [{ name: 'Kim', job: 'desk', contract_id: 'kim' }] };
  const kit = { id: 'kit', layout: 'office', operations: line, jobs: [{ id: 'desk', recipes: line.access }] };
  const call = async (recipe) => { assert.equal(recipe, line.access[0]); return success({ rows }); };
  const door = { tools: () => grant(line.access), run: (key, recipe) => { assert.equal(key, 'key'); return call(recipe); } };
  const make = () => makeOperations({ folder, kit, config, shop, door, now: () => at });
  let desk = make();
  t.after(() => desk.stop());
  const send = (action, extra = {}, id = 'lead') => desk.handle({ id, staff: { name: id, id },
    ...grant(['set-up-shop-phone', ...line.access, ...id === 'lead' ? [line.manage] : []]) }, { action, source: 'line', ...extra }, call);
  const rule = { ...ruleDefaults('UTC'), ...line.sources.line.templates[0], existing: false, owner: 'kim', escalate: 1 };
  assert.ok((await send('enable', { version: 0, rule })).ok);
  await send('handover', { assigned: 'kim', note: 'Please check this afternoon.' });
  await desk.stop();
  desk = make();
  at += 30 * 60000;
  rows.push({ ...initial, id: 'item-102', number: 'A2' });
  config.automation_paused = true;
  await desk.tick();
  const held = await send('list');
  assert.ok(held.paused && !held.enabled && held.rules[0].on);
  assert.equal(held.alerts.length, 0);
  assert.equal((await send('run', { version: held.version })).ok, false);
  config.automation_paused = false;
  await Promise.all([desk.tick(), desk.tick()]);
  const next = await send('list', {}, 'kim');
  assert.equal(next.notes[0].assigned, 'kim');
  assert.equal(next.alerts.length, 1);
  assert.equal(next.alerts[0].message, 'Check on A2');
  assert.equal(next.rules.length, 0);
  const task = next.tasks.find((t) => t.item === 'item-102');
  const action = { key: task.key, token: task.token, op: 'snooze', until: at + 120000 };
  assert.equal((await send('task', action, 'other')).ok, false);
  assert.equal((await send('task', { ...action, op: 'complete' }, 'kim')).ok, false);
  const later = await send('task', action, 'kim');
  assert.equal(later.tasks.find((t) => t.item === 'item-102').until, action.until);
  assert.equal((await send('task', action, 'kim')).ok, false);
  at = action.until;
  assert.equal((await send('list')).tasks.find((t) => t.key === task.key).until, 0);
  assert.equal((await send('ack', { id: next.alerts[0].id }, 'other')).ok, false);
  at += 86400000;
  await desk.tick();
  const late = await send('list');
  assert.equal(late.alerts[0].escalated, true);
  assert.equal(late.events.filter((e) => e.type === 'alert').length, 2);
  assert.equal((await send('ack', { id: next.alerts[0].id }, 'kim')).alerts.length, 0);
  await desk.tick();
  assert.equal((await send('list')).alerts.length, 0);
  rows = [];
  await desk.tick();
  rows = [initial];
  await desk.tick();
  assert.equal((await send('list')).alerts.length, 1);
  config.contracts.automation = 'replacement';
  assert.equal((await send('list')).alerts.length, 0);
  assert.equal((await send('list')).rules[0].on, false);
});

it('keeps daily and per-line checks separate at a local day boundary with a holiday', () => {
  const r = { ...ruleDefaults('America/Vancouver'), daily: true, start: '17:00', end: '23:59', holidays: ['2025-12-25'] };
  assert.deepEqual(targets(r, [], Date.parse('2025-12-25T00:59Z')), []);
  assert.equal(targets(r, [], Date.parse('2025-12-25T01:00Z'))[0].key, 'report/2025-12-24');
  assert.deepEqual(targets(r, [], Date.parse('2025-12-26T01:00Z')), []);
  const groups = targets({ ...r, daily: false, count: 2, grouped: true }, ['A', 'B', 'B'].map((group) => ({ group })), 123);
  assert.deepEqual(groups.map((g) => [g.group, g.count]), [['B', 2]]);
});

it('keeps an unfinished local scan across restart, never groups or shares and stops on folder replacement', async (t) => {
  const folder = await temp(t), album = 'spring-night', c = photos.camera;
  let home = 'drive-1', added = false, job, status = 'idle';
  const config = { contracts: { imports: 'owner' }, import_key: 'key', extras: [c.scan] };
  const calls = [];
  const door = {
    tools: () => grant(Object.values(c)),
    run: async (key, recipe, args) => {
      assert.equal(key, 'key');
      calls.push(recipe);
      if (recipe === c.identify) return success({ id: 'owner' });
      assert.equal(args.album, album);
      if (recipe === c.read) return success({ pictures: [], people: [], seen: 2 });
      if (recipe === c.add) { added = true; return success({ done: true, id: 'first-photo' }); }
      if (recipe === c.scan) return success({ seen: 2, people: ['first-person'], photos: ['first-photo'] });
      if (recipe === c.save) { assert.equal(args.seen, 2); return success({ done: true }); }
      throw new Error('Unexpected action');
    },
  };
  const scans = { camera: { identity: async () => ({ home }), stop() {}, snapshot() {},
    list: async (dir, owner, key) => key === 'start' ? { watch: 'watch' } : { count: added ? 0 : 1 },
    read: async () => ({ bytes: Buffer.from('photo'), add() {} }) },
    status: () => ({ stage: status }), start: (work) => { job = work; status = 'scanning'; return { ok: true }; } };
  const make = () => makeBackgroundImport({ shop, scans, kit: { layout: 'event', operations: photos }, folder, door, config,
    secrets: { thingFor: () => 'first-photo' }, pictures: { albumPhoto: async () => ({ fingerprint: 'photo' }) },
    matches: { blocked: () => false, read: async () => null, store: () => 'first-scan', drop: async () => {} },
    operations: { changed: async () => {} } });
  let camera = make();
  t.after(() => camera.stop());
  const start = { home, action: 'start', confirmed: true, scan: true };
  assert.equal((await camera.handle(album, start, true)).ok, false);
  assert.equal((await camera.handle(album, { ...start, consent: true }, true)).running, true);
  await camera.tick(); await camera.tick();
  assert.ok(added);
  await camera.stop();
  camera = make();
  await camera.tick(); await camera.tick();
  assert.equal(job.plan.group, false);
  assert.deepEqual(job.plan.people, ['first-person']);
  status = 'saving';
  await job.save({});
  status = 'complete';
  await camera.tick();
  assert.equal(calls.filter((v) => v === c.save).length, 1);
  assert.ok((await camera.handle(album, { action: 'status' }, true)).scanned);
  home = 'drive-2';
  await camera.tick();
  assert.equal(camera.running(album), false);
  await assert.rejects(job.save({}));
});

it('uses only recent calls on the same line, with no invented wait for a new service', () => {
  const minute = 60000, at = Date.now();
  const events = [2, 6, 10, 800].map((minutes) => ({ type: 'called', group: 'A', at: at - minutes * minute }));
  const rows = ['A', 'B', 'A'].map((paceGroup, i) => ({ id: i, stage: 'waiting', since: at, paceGroup, group: 'Service ' + paceGroup }));
  const { status } = traffic({ events }, rows, at);
  assert.deepEqual(status.map((r) => [r.ahead, r.minutes]), [[0, 4], [0, null], [1, 8]]);
});
