import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { candidates, defaults, dueAt, inHours, messageFor, validate } from '../app/page/automation.js';
import { prepare } from '../app/page/blocks/register-model.js';
import { makeAutomations } from '../app/server/automations.mjs';
import { automations } from '../industries/customer-desk/automations.mjs';

const { recipes, templates } = automations;
const people = [{ id: 'mgr', job: 'manager', name: 'Manager' }, { id: 'alex', job: 'field', name: 'Alex' }];
const rule = (more = {}) => ({ ...defaults('America/Toronto'), name: 'Parts', message: 'Ask {customer} about {subject}', stage: 'Waiting for parts', ...more });
const monday = Date.parse('2028-01-10T15:20Z');
const row = (id, props = {}) => ({ id, _record: { revision: 1 }, ...props });
const contact = () => row('c', { name: 'Sample Co', category: 'Regular' });
const job = (id = 'j', props = {}) => row(id, { kind: 'job', state: 'Waiting for parts', client: 'c', subject: 'Workshop task', assignee: 'alex', ...props });
const data = () => ({ clients: [contact()], items: [job()], notes: [], who: 'worker' });

it('templates use available stages, enforce review for new jobs and keep field-only work out of the office inbox assignment list', () => {
  const db = prepare(data());
  for (const t of templates) assert.equal(validate({ ...defaults('UTC'), ...t }, db, people), '', t.name);
  assert.match(validate(rule({ action: 'job' }), db, people), /review/);
  assert.match(validate(rule({ owner: 'alex' }), db, people), /staff/);
  assert.equal(validate(rule({ action: 'job', owner: 'alex', review: true }), db, people), '');
  assert.match(validate(rule({ action: 'delete' }), db, people), /action/);
  assert.match(validate(rule({ holidays: ['2028-02-31'] }), db, people), /holidays/);
  assert.match(validate(rule({ days: [] }), db, people), /working/);
});

it('keeps working days in the business time zone across holidays, daylight changes, lead times and month ends', () => {
  const r = rule({ wait: 1, holidays: ['2028-03-13'] });
  assert.equal(dueAt(r, Date.parse('2028-03-10T15:00Z')), Date.parse('2028-03-14T14:00Z'));
  assert.equal(dueAt(r, Date.parse('2028-03-14T14:00Z'), -1), Date.parse('2028-03-10T15:00Z'));
  assert.equal(dueAt(r, Date.parse('2028-03-10T21:30Z'), 2, 'hours'), Date.parse('2028-03-14T13:00Z'));
  assert.equal(dueAt(r, Date.parse('2028-01-31T15:00Z'), 1, 'months'), Date.parse('2028-02-29T15:00Z'));
  assert.equal(inHours(r, Date.parse('2028-03-14T21:00Z')), false);
  assert.equal(inHours(r, Date.parse('2028-03-14T13:00Z')), true);
  assert.equal(dueAt({ ...r, days: [0], start: '02:30' }, Date.parse('2028-03-11T06:00Z')), Date.parse('2028-03-12T07:00Z'));
});

it('matches a company job step, a migrated slot, customer data and a custom renewal date after a rename, stops on a hidden field', () => {
  const answer = data();
  answer.items[0].details = JSON.stringify({ step: 'parts', values: { s1: 'Blue', amount: '850' } });
  answer.clients[0].details = JSON.stringify({ values: { renewal: '2028-03-14' } });
  const db = prepare(answer);
  db.settings.jobSteps = [{ id: 'parts', state: 'Waiting for parts', label: 'Supplier call' }];
  db.fields.push({ id: 'renewal', label: 'Renewal', type: 'date', for: 'contact' }, { id: 'amount', label: 'Total hours', type: 'number', for: 'job' });
  const r = rule({ stage: 'step/parts', clock: 'client/renewal', conditions: [
    { field: 'work/s1', op: 'contains', value: 'blue' }, { field: 'category', op: 'is', value: 'regular' },
    { field: 'work/amount', op: 'gte', value: '800' }, { field: 'assignee', op: 'is', value: 'alex' },
  ] });
  db.fields[0].label = 'Colour';
  assert.equal(validate(r, db, people), '');
  const [match] = candidates(r, db);
  assert.equal(match.anchor, Date.parse('2028-03-14T13:00Z'));
  assert.equal(messageFor(r, match), 'Ask Sample Co about Workshop task');
  db.items[0].data.values.amount = '799';
  assert.equal(candidates(r, db).length, 0);
  db.fields[0].enabled = false;
  assert.match(validate(r, db, people), /hidden/);
});

it('excludes imported contact activity, archived work and machine-created records, including from inactivity dates', () => {
  const answer = data(), log = { kind: 'log', when_at: '2028-01-10T15:00Z' };
  answer.items = [job('archived', { archived: true }), job('auto', { details: '{"automatic":"abc"}' }), job('old', { external_id: '123' }),
    job('log', { ...log, details: '{"imported":{"batch":"batch"}}' })];
  const db = prepare(answer);
  assert.equal(candidates(rule(), db).length, 0);
  assert.deepEqual(candidates(rule({ imports: true }), db).map((m) => m.row.id), ['old']);
  const last = rule({ kind: 'contact', stage: '', clock: 'last' });
  assert.equal(candidates(last, db).length, 0);
  assert.equal(candidates({ ...last, imports: true }, db)[0].anchor, Date.parse(log.when_at));
});

function shop(t) {
  const folder = mkdtempSync(join(tmpdir(), 'workshop-rules-'));
  const config = { secret: 'private', recued: 'local', people: people.map(({ id, ...p }) => ({ ...p, contract_id: id })),
    automation_key: 'key-local-only', contracts: { automation: 'worker' } };
  let time = monday, engine;
  const answer = data(), writes = [], followed = [];
  const fixture = {
    answer, writes, followed, config, folder, time: (ms) => { time = ms; }, tick: () => engine.tick(),
    send: (action, fields = {}) => engine.handle({ action, ...fields }, 'manager-id', async () => prepare(answer)),
    restart: async () => { await engine.stop(); engine = start(); },
  };
  const door = {
    tools: async (key) => ({ ok: key === config.automation_key, tools: new Map(Object.values(recipes).map((id) => [id, id])) }),
    follow: async (_, ref) => {
      followed.push(ref);
      if (fixture.failure) return { ok: false, why: fixture.failure };
      return { ok: true, answer: { done: true } };
    },
    run: async (key, recipe, args) => {
      assert.equal(key, config.automation_key);
      if (recipe === recipes.read) return { ok: true, answer };
      if (recipe === recipes.identify) return { ok: true, answer: { id: answer.who } };
      writes.push({ recipe, args });
      if (fixture.asked) return { ok: false, asked: true, ref: 'approval' };
      if (fixture.failure) return { ok: false, why: fixture.failure };
      if (recipe === recipes.create) answer.items.push(row(args.id, args));
      else if (recipe === recipes.note) answer.notes.push(row(args.tap, { entry: args.id }));
      else throw new Error('Unexpected operation');
      if (fixture.lost) throw new Error('Disconnected after write');
      return { ok: true, answer: { done: true } };
    },
  };
  const start = () => makeAutomations({ kit: { automations, id: 'example', layout: 'example' }, folder, config, door,
    shop: { touched() {} }, now: () => time });
  engine = start();
  t.after(async () => { await engine.stop(); rmSync(folder, { recursive: true, force: true }); });
  return fixture;
}
const idOf = ({ id, version }) => ({ id, version });
const decision = (item) => ({ ...idOf(item), stamp: item.pending[0].stamp, tap: item.pending[0].tap });

it('holds due work over a restart, blocks manual checks and resumes once with the existing rule', async t => {
  const s = shop(t);
  const { rules: [saved] } = await s.send('enable', { rule: rule({ action: 'note', existing: true }) });
  s.config.automation_paused = true;
  await s.restart();
  await s.tick();
  assert.equal((await s.send('run')).ok, false);
  assert.equal((await s.send('enable', { rule: saved.rule })).ok, false);
  assert.equal(s.writes.length, 0);
  const current = await s.send('list');
  assert.ok(current.paused && !current.enabled && current.rules[0].on);
  s.config.automation_paused = false;
  await s.tick();
  await s.tick();
  assert.equal(s.writes.length, 1);
  assert.equal((await s.send('list')).rules[0].id, saved.id);
});

it('starts with new matches only, remembers a wait over restart, then stops escalation when a worker resolves the issue', async (t) => {
  const s = shop(t);
  const r = rule({ action: 'note', wait: 1, escalate: 1 });
  const saved = await s.send('enable', { rule: r });
  assert.equal(saved.rules[0].waiting, 0);
  s.answer.items.push(job('new'), job('fixed'));
  await s.tick();
  s.answer.items[2].state = 'Completed';
  await s.restart();
  s.time(monday + 86400000);
  await Promise.all([s.tick(), s.tick()]);
  assert.deepEqual(s.writes.map(({ recipe, args }) => [recipe, args.id]), [[recipes.note, 'new']]);
  s.answer.items[1].state = 'Completed';
  s.time(monday + 2 * 86400000);
  await s.tick();
  assert.equal(s.writes.length, 1);
  assert.equal((await s.send('list')).rules[0].waiting, 0);
});

it('delivers one escalation only while still matching and never triggers another rule from generated work', async (t) => {
  const s = shop(t);
  await s.send('enable', { rule: rule({ action: 'note', existing: true, escalate: 1 }) });
  await s.send('enable', { rule: rule({ kind: 'reminder', stage: 'Open', existing: true }) });
  await s.tick();
  s.time(monday + 86400000);
  await s.tick();
  await s.tick();
  assert.equal(s.writes.length, 2);
  assert.equal(s.writes[1].args.assignee, 'mgr');
  assert.equal(s.writes[1].args.kind, 'reminder');
});

it('drops the escalation when the office resolves its follow-up while the original job stays open', async (t) => {
  const s = shop(t);
  await s.send('enable', { rule: rule({ existing: true, escalate: 1, owner: 'assigned' }) });
  await s.tick();
  assert.equal(s.writes[0].args.assignee, '');
  s.answer.items.at(-1).state = 'Done';
  s.time(monday + 86400000);
  await s.tick();
  assert.equal(s.writes.length, 1);
  assert.equal((await s.send('list')).rules[0].waiting, 0);
});

it('rechecks the recipient after an out-of-hours approval and will not dispatch work to a different manager', async (t) => {
  const s = shop(t);
  await s.send('enable', { rule: rule({ existing: true, action: 'job', owner: 'manager', review: true }) });
  const queued = (await s.send('run')).rules[0];
  s.time(monday + 8 * 3600000);
  await s.send('approve', decision(queued));
  assert.equal(s.writes.length, 0);
  s.config.people.unshift({ contract_id: 'new', job: 'manager', name: 'New manager' });
  s.time(monday + 86400000);
  await s.tick();
  const [pending] = (await s.send('list')).rules[0].pending;
  assert.equal(pending.status, 'review');
  assert.equal(pending.assignee, 'new');
  assert.equal(s.writes.length, 0);
});

it('binds approval to the current record, rejects stale edits and pauses until the new owner grant is explicitly enabled', async (t) => {
  const s = shop(t), r = rule({ action: 'job', review: true, existing: true, owner: 'assigned' });
  const initial = await s.send('enable', { rule: r });
  const queued = (await s.send('run')).rules[0];
  assert.equal(queued.pending[0].status, 'review');
  s.config.automation_paused = true;
  assert.equal((await s.send('approve', decision(queued))).ok, false);
  assert.equal((await s.send('list')).rules[0].pending[0].status, 'review');
  assert.equal(s.writes.length, 0);
  s.config.automation_paused = false;
  s.answer.items[0]._record.revision++;
  assert.equal((await s.send('approve', decision(queued))).ok, false);
  assert.equal(s.writes.length, 0);
  const current = (await s.send('list')).rules[0];
  const paused = (await s.send('pause', idOf(current))).rules[0];
  assert.equal((await s.send('enable', { rule: r, ...idOf(initial.rules[0]) })).ok, false);
  await s.tick();
  assert.equal((await s.send('approve', decision(current))).ok, false);
  await s.send('enable', { rule: r, ...idOf(paused) });
  s.config.contracts.automation = s.answer.who = 'new-worker';
  await s.tick();
  assert.equal(s.writes.length, 0);
  const off = (await s.send('list')).rules[0];
  assert.equal(off.on, false);
  const live = (await s.send('enable', { rule: r, ...idOf(off) })).rules[0];
  await s.send('approve', decision(live));
  await s.tick();
  assert.equal(s.writes.length, 1);
  assert.equal(s.writes[0].args.assignee, 'alex');
});

it('reconciles a missing reply after restart without a second write or copying contact details to the journal', async (t) => {
  const s = shop(t);
  const r = rule({ existing: true });
  await s.send('enable', { rule: r });
  s.lost = true;
  await s.tick();
  assert.equal(s.writes.length, 1);
  assert.ok((await s.send('list')).problem);
  await s.restart();
  await s.tick();
  const state = await s.send('list');
  assert.equal(state.rules[0].waiting, 0);
  assert.equal(s.writes.length, 1);
  await s.send('enable', { rule: { ...r, name: 'Renamed' }, ...idOf(state.rules[0]) });
  await s.tick();
  assert.equal(s.writes.length, 1);
  assert.doesNotMatch(readFileSync(join(s.folder, readdirSync(s.folder)[0]), 'utf8'), /Sample Co|Workshop task|key-local-only/);
});

it('backs off during an outage and allows a failed delivery to be retried with its original id', async (t) => {
  const s = shop(t);
  await s.send('enable', { rule: rule({ existing: true }) });
  s.failure = 'busy';
  await s.tick();
  await s.tick();
  assert.equal(s.writes.length, 1);
  s.time(monday + 60000);
  s.failure = 'off';
  await s.tick();
  const failed = (await s.send('list')).rules[0];
  assert.equal(failed.pending[0].status, 'failed');
  delete s.failure;
  await s.send('retry', decision(failed));
  assert.equal(s.writes.length, 3);
  assert.equal(new Set(s.writes.map(({ args }) => args.tap)).size, 1);
});

it('replays a lost save response without enabling another copy or undoing a pause', async (t) => {
  const s = shop(t), draft = { draft: 'a'.repeat(24), rule: rule({ existing: true }) };
  const first = await s.send('enable', draft);
  await s.restart();
  const retry = await s.send('enable', draft);
  assert.deepEqual(retry.rules, first.rules);
  await s.tick();
  assert.equal(s.writes.length, 1);
  await s.send('pause', idOf(first.rules[0]));
  assert.equal((await s.send('enable', draft)).ok, false);
  assert.equal((await s.send('list')).rules[0].on, false);
});

it('keeps the original Recued approval reference after restart and a failed status check', async (t) => {
  const s = shop(t);
  await s.send('enable', { rule: rule({ existing: true }) });
  s.asked = true;
  await s.tick();
  await s.restart();
  s.failure = 'silent';
  await s.tick();
  delete s.failure;
  s.time(monday + 60000);
  await s.tick();
  assert.deepEqual(s.followed, ['approval', 'approval']);
  assert.equal(s.writes.length, 1);
  assert.equal((await s.send('list')).rules[0].waiting, 0);
});
