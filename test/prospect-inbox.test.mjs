import assert from 'node:assert/strict';
import { it } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readKits } from '../app/server/kits.mjs';
import { makeInbox } from '../app/server/prospect-inbox.mjs';
import { makeExchange, makeProspects, offeredCompany } from '../app/server/prospects.mjs';
import { discovery, evidenceDay, recordEvent, planAction, prospectAttention } from '../app/page/blocks/prospect-model.js';
import { attention } from '../app/page/blocks/register-work.js';
import { iso } from '../app/page/blocks/register-clock.js';

const day = Date.parse('2026-12-31T21:00Z');
const one = { name: 'Birch Lane', domain: 'birchlane.example', id: 'agency-1', decision: 'keep', fit: 'unknown', evidence: [] };
const two = { ...one, name: 'Studio Hill', id: 'agency-2', domain: 'studiohill.example' };
const snapshot = { ok: true, at: day, revision: 11, access: 'decide', campaign: 'default', companies: [one, two] };
const selection = { campaign: 'default', revision: 11, id: one.id };
const taylor = { contract: 'manager-one', person: { id: 'first' }, authorized: () => true };
const other = { ...taylor, contract: 'manager-two', person: { id: 'second' } };
const kit = (await readKits()).find(k => k.prospects);
const tools = { read: {}, create: { fields: kit.variablesOf(kit.prospects.create) } };

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'prospect-inbox-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, 'private');
  const state = { at: day, sample: snapshot, reads: 0 };
  const source = { issuer: 'reviewer-hash', read: async () => {
    state.reads++;
    const sample = state.sample;
    return { ok: true, company: input => offeredCompany(sample, { ...input, id: input.row ?? input.id }) };
  } };
  const reopen = () => makeInbox({ file, identity: () => 'fixture secret', now: () => state.at,
    direct: () => ({ contract: taylor.contract, link: '/#prospect=' }) });
  return { state, file, source, reopen, inbox: reopen() };
}

it('lists one fresh sample for a team, binds personal reviews to the recipient and stops on stale data or expiry', async t => {
  const { state, source, inbox, file, reopen } = setup(t);
  const direct = await inbox.send(source, selection, true);
  const personal = direct.link.split('=')[1];
  assert.equal((await inbox.send(source, selection, true)).link, direct.link);
  await inbox.send(source, { ...selection, id: two.id }, false);
  state.reads = 0;
  const before = readFileSync(file);
  assert.deepEqual(inbox.summary(), { open: 2, reserved: 0, expiring: 0, approvals: 0 });
  assert.equal(reopen().summary(direct.until - 1000).expiring, 2);
  assert.equal(reopen().summary(direct.until).open, 0);
  assert.equal(state.reads, 0);
  assert.deepEqual(readFileSync(file), before);
  const rows = await inbox.list(taylor);
  assert.deepEqual(rows.map(x => x.name), [one.name, two.name]);
  assert.equal(state.reads, 1);
  assert.equal((await inbox.list(other)).length, 1);
  assert.equal(await inbox.claim(personal, other), undefined);
  const request = rows[1].id;
  const claims = await Promise.all([inbox.claim(request, taylor), inbox.claim(request, other)]);
  assert.equal(claims.filter(Boolean).length, 1);
  assert.equal(inbox.summary().reserved, 1);
  const winner = claims[0] ? taylor : other;
  assert.ok(inbox.close(request, winner, true).ok);
  assert.equal(claims.find(Boolean).valid(), false);
  state.sample = { ...snapshot, revision: 2 };
  assert.equal(await inbox.claim(request, taylor), undefined);
  assert.ok((await inbox.list(taylor)).every(x => !x.name && !x.domain));
  state.at = direct.until;
  assert.deepEqual(await inbox.list(taylor), []);
});

it('stops if the evidence changes during contact creation, even with the same sample revision', async t => {
  const { state, source, inbox } = setup(t);
  await inbox.send(source, selection, false);
  const [{ id: code }] = await inbox.list(taylor);
  const actor = { ...taylor, tools };
  const handle = makeProspects({
    async run(key, tool, args) {
      if (tool === tools.read) return { ok: true, answer: { clients: [], items: [] } };
      assert.equal(tool, tools.create);
      state.sample = { ...snapshot, companies: [{ ...one, fit: 'mismatch' }] };
      return { ok: true, answer: { done: true, id: args.id } };
    },
  }, makeExchange(() => true, Date.now, inbox), () => {});
  assert.ok((await handle(actor, { action: 'preview', code })).ok);
  const result = await handle(actor, { action: 'accept', code, create: true, confirm: true });
  assert.equal(result.ok, false);
  assert.match(result.message, /Company saved/);
  assert.equal((await inbox.list(taylor))[0].reserved, true);
});

it('retains an interrupted contact approval across a restart without persisting the staff session or replaying any write', async t => {
  const { source, file, reopen, inbox } = setup(t);
  await inbox.send(source, selection, false);
  const [{ id: code }] = await inbox.list(taylor);
  const actor = { ...taylor, tools, person: { id: 'first', key: 'never-store-this-staff-key' } };
  const writes = [], clients = [];
  const service = queue => makeProspects({
    async run(key, tool, args) {
      if (tool === tools.read) return { ok: true, answer: { clients, items: [] } };
      writes.push(args);
      return { asked: true, ref: 'approval-reference' };
    },
    async follow(key, ref) {
      assert.equal(ref, 'approval-reference');
      clients.push({ ...writes[0], _record: { revision: 6 } });
      return { ok: true, answer: { done: true, id: writes[0].id } };
    },
  }, makeExchange(() => true, Date.now, queue), () => {});
  const first = service(inbox);
  assert.ok((await first(actor, { action: 'preview', code })).ok);
  const create = { action: 'accept', code, create: true, confirm: true };
  assert.equal((await first(actor, create)).asked, true);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /Birch Lane|approval-reference|never-store-this-staff-key/);
  const reopened = reopen(), second = service(reopened);
  assert.equal((await second(actor, create)).asked, true);
  assert.ok((await second(actor, { action: 'status' })).ok);
  const after = await second(actor, { action: 'list' });
  assert.equal(after.unfinished[0].domain, one.domain);
  assert.equal(after.requests[0].name, undefined);
  assert.equal((await second(actor, { action: 'preview', code })).ok, false);
  reopened.connect(source.issuer, source.read);
  assert.equal((await second(actor, create)).ok, false);
  assert.equal((await second(actor, { action: 'preview', code })).matches[0].id, clients[0].id);
  assert.equal(writes.length, 1);
  reopened.clear();
  assert.deepEqual(await reopen().list(actor), []);
});

it('uses the office callback and civil trial dates, clearing attention after correction or conversion', () => {
  const zone = 'America/Los_Angeles';
  const plan = { assignee: 'alex', next: 'Review requirements', bell: iso('2026-12-31T12:00', zone) };
  assert.equal(plan.bell, '2026-12-31T20:00:00.000Z');
  assert.equal(planAction(plan, [{ id: 'different' }]), undefined);
  const follow = planAction(plan, [{ id: 'alex' }]);
  let track = discovery({ ...one, at: day }, 'Taylor', day);
  assert.deepEqual(prospectAttention(track, {}, day, zone), ['No owner', 'No next action']);
  const event = { stage: 'trial', day: '2026-12-31', fact: 'Trial account opened', ends: '2027-01-07' };
  assert.equal(recordEvent(track, { ...event, ends: '2026-11-01' }, 'Taylor', day), undefined);
  track = recordEvent(track, event, 'Taylor', day);
  const entry = () => ({ kind: 'log', ...follow, data: { action: follow.action, prospect: track } });
  assert.deepEqual(attention(entry(), day, zone), ['Overdue follow-up', 'Trial ends soon']);
  track = recordEvent(track, { ...event, reason: 'Extended', ends: '2027-02-14' }, 'Taylor', day);
  assert.deepEqual(attention(entry(), day, zone), ['Overdue follow-up']);
  assert.deepEqual(prospectAttention(track, follow, Date.parse('2027-02-15T05:00Z'), zone), ['Trial ends today']);
  track = recordEvent(track, { stage: 'conversion', day: '2026-12-31', fact: 'Order accepted' }, 'Taylor', day);
  assert.deepEqual(prospectAttention(track, {}, day, zone), []);
  assert.deepEqual(attention(entry(), day, zone), ['Overdue follow-up']);
});

it('shows a sample across local midnight and preserves an entered civil date when a manager travels', () => {
  const at = Date.parse('2027-01-01T02:00:00Z');
  const track = discovery({ ...one, at }, 'Taylor', at);
  const zone = 'America/Los_Angeles';
  assert.equal(evidenceDay(track.events[0], zone), '2026-12-31');
  assert.equal(evidenceDay(track.events[0], 'Asia/Tokyo'), '2027-01-01');
  const input = { stage: 'conversation', fact: 'Met in person', day: '2027-01-01', zone };
  assert.equal(recordEvent(track, input, 'Taylor', at), undefined);
  const met = recordEvent(track, { ...input, zone: 'Asia/Tokyo' }, 'Taylor', at);
  assert.equal(evidenceDay(met.events.at(-1), zone), '2027-01-01');
});
