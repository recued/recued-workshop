import assert from 'node:assert/strict';
import { it } from 'node:test';
import { logId, makeExchange, offeredCompany, makeProspects, prospectRole } from '../app/server/prospects.mjs';
import { currentStage, discovery, recordEvent, validTrack } from '../app/page/blocks/prospect-model.js';
import { readKits } from '../app/server/kits.mjs';

const kit = (await readKits()).find(k => k.prospects);
const when = Date.parse('2026-12-29T12:00:00Z');
const company = { name: 'Birch Lane', domain: 'birchlane.example', fit: 'unknown', at: when };
const held = { ...company, id: 'abc', decision: 'keep', evidence: [], notes: 'private' };
const sample = { ok: true, access: 'decide', campaign: 'default', revision: 3, at: when, companies: [held] };
const input = { id: held.id, campaign: sample.campaign, revision: sample.revision };

it('gates the offered company on decision access, exact sample, Keep and separate manager permission', () => {
  assert.deepEqual(offeredCompany(sample, input), { ...company, url: undefined });
  for (const override of [{ access: 'read' }, { revision: 4 }, { campaign: 'new' }, { companies: [] },
    { companies: [{ ...held, decision: 'dismiss' }] }, { companies: [{ ...held, decision: undefined }] }]) {
    assert.equal(offeredCompany({ ...sample, ...override }, input), undefined);
  }
  const manager = kit.jobs[0], person = { tools: new Map(manager.recipes.map(name => [name, { name: kit.publisher + '/' + name }])) };
  const config = { extras: [kit.prospects.permission] };
  assert.ok(prospectRole(kit, config, manager, person));
  assert.equal(prospectRole(kit, {}, manager, person), undefined);
  for (const other of kit.jobs.slice(1)) assert.equal(prospectRole(kit, config, other, person), undefined);
  person.tools.get(kit.prospects.edit).name = 'other/' + kit.prospects.edit;
  assert.equal(prospectRole(kit, config, manager, person), undefined);
});

it('expires handoffs, binds them to one receiving key and invalidates preview on withdrawal', async () => {
  let time = when, allowed = true;
  const exchange = makeExchange(() => true, () => time);
  const { code } = await exchange.offer(async () => allowed && company);
  assert.ok(await exchange.claim(code, 'one'));
  assert.equal(await exchange.claim(code, 'two'), undefined);
  allowed = false;
  assert.equal(await exchange.claim(code, 'one'), undefined);
  allowed = true;
  assert.equal(await exchange.claim(code, 'one'), undefined);
  const next = await exchange.offer(async () => company);
  time = next.until;
  assert.equal(await exchange.claim(next.code, 'one'), undefined);
  const inProgress = exchange.offer(async () => company);
  exchange.clear();
  assert.equal((await inProgress).ok, false);
});

it('requires a reviewed choice, reuses an existing company and checks pending writes without replay', async () => {
  const exchange = makeExchange(() => true);
  const { code } = await exchange.offer(async () => company);
  const client = { id: 'old', name: 'Rae', details: JSON.stringify({ company: 'Birch Lane' }), _record: { revision: 8 } };
  const calls = [], tools = { read: {}, add: { fields: {} } };
  tools.add.fields = kit.variablesOf(kit.prospects.add);
  const handle = makeProspects({
    async run(key, tool, args) {
      if (tool === tools.read) return { ok: true, answer: { clients: [client], items: [] } };
      calls.push(args);
      return { asked: true, ref: 'ref' };
    },
    async follow(key, ref) { assert.equal(ref, 'ref'); return { ok: true, answer: { done: true, id: calls[0].id } }; },
  }, exchange, () => {});
  const ask = body => handle({ by: 'Manager', tools, person: { id: 'manager' }, authorized: () => true }, { code, ...body });
  const accept = { action: 'accept', confirm: true, client: 'old', seen: 8 };
  assert.equal((await ask(accept)).ok, false);
  const { matches } = await ask({ action: 'preview' });
  assert.equal(matches[0].id, 'old');
  assert.equal((await ask({ action: 'accept', confirm: true, create: true })).ok, false);
  assert.equal((await ask({ ...accept, seen: 5 })).ok, false);
  assert.equal((await ask(accept)).asked, true);
  assert.equal((await ask(accept)).asked, true);
  assert.equal((await ask({ action: 'status' })).ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].client, 'old');
  exchange.clear();
});

it('stops between creating the company and logging discovery when the sample share ends', async () => {
  let shared = true;
  const exchange = makeExchange(() => true);
  const { code } = await exchange.offer(async () => shared && company);
  const tools = { read: {}, create: { fields: kit.variablesOf(kit.prospects.create) },
    add: { fields: kit.variablesOf(kit.prospects.add) } };
  const calls = [];
  const handle = makeProspects({
    async run(key, tool, args) {
      if (tool === tools.read) return { ok: true, answer: { clients: [], items: [] } };
      calls.push(tool);
      shared = false;
      return { ok: true, answer: { done: true, id: args.id } };
    },
  }, exchange, () => {});
  const ask = body => handle({ by: 'Manager', person: { id: 'manager' }, tools, authorized: () => true }, { code, ...body });
  assert.deepEqual((await ask({ action: 'preview' })).matches, []);
  const attempt = await ask({ action: 'accept', confirm: true, create: true });
  assert.equal(attempt.ok, false);
  assert.match(attempt.message, /Company saved/);
  shared = true;
  assert.equal((await ask({ action: 'preview' })).ok, false);
  assert.deepEqual(calls, [tools.create]);
});

it('requires independent dated evidence for trial and conversion, and keeps correction history', () => {
  let track = discovery(company, 'Manager', when);
  const save = patch => recordEvent(track, { day: '2026-12-29', ...patch }, 'Rae', when);
  assert.equal(currentStage(track), 'discovery');
  assert.equal(validTrack({ ...track, events: [{ ...track.events[0], stage: 'unexpected' }] }), false);
  assert.equal(save({ stage: 'trial', day: '2026-12-30', fact: 'Scheduled for tomorrow' }), undefined);
  assert.equal(save({ stage: 'trial', fact: '' }), undefined);
  assert.equal(save({ stage: 'conversion', day: '2026-02-30', fact: 'No such date' }), undefined);
  track = save({ stage: 'conversation', fact: 'Meeting held' });
  assert.equal(currentStage(track), 'conversation');
  track = save({ stage: 'trial', fact: 'Evaluation started' });
  assert.equal(currentStage(track), 'trial');
  track = save({ stage: 'conversion', fact: 'Purchase order 42' });
  assert.equal(currentStage(track), 'conversion');
  assert.equal(save({ stage: 'conversion', withdraw: true }), undefined);
  track = save({ stage: 'conversion', withdraw: true, reason: 'Wrong account' });
  assert.equal(currentStage(track), 'trial');
  assert.equal(track.events.at(-2).fact, 'Purchase order 42');
  assert.equal(track.events.at(-1).reason, 'Wrong account');
  assert.equal(validTrack(track), true);
});

it('revalidates both records before a prospect quotation and never forwards campaign data or a client-selected link', async () => {
  const track = discovery(company, 'Rae', when);
  const client = { id: 'existing', name: 'Rae', _record: { revision: 8 } };
  const log = { id: logId(company.domain), kind: 'log', client: client.id, _record: { revision: 4 },
    details: JSON.stringify({ prospect: { ...track, attribution: 'hidden' } }) };
  const answer = { clients: [client], items: [log] };
  const handle = makeProspects({ run: () => assert.fail('Unexpected separate read') });
  const calls = [];
  const actor = { person: { id: 'manager' }, tools: {}, authorized: () => true, read: async () => ({ ok: true, answer }),
    documents(body, context) { calls.push(context); return { ok: true }; } };
  const input = { action: 'documents', id: log.id, seen: 4, client: client.id, customerSeen: 8, document: { action: 'list' } };
  for (const invalid of [{ seen: 3 }, { client: 'other' }, { customerSeen: 7 }, { document: { action: 'void' } },
    { document: { action: 'issue', source: { entry: 1 } } }]) assert.equal((await handle(actor, { ...input, ...invalid })).ok, false);
  assert.equal(calls.length, 0);
  assert.ok((await handle(actor, { ...input, prospect: 'forged' })).ok);
  assert.deepEqual(calls[0], { id: calls[0].id, customer: 'Rae' });
  assert.match(calls[0].id, /^[a-f0-9]+$/);
  client.archived = true;
  assert.equal((await handle(actor, input)).ok, false);
  assert.equal(calls.length, 1);
});
