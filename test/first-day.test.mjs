import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';
import { shiftFile } from '../app/server/operations.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { layoutFor } from '../app/server/layout.mjs';
import { KIT, MINUTE, endAll, kits, start } from './helpers/setup.mjs';

afterEach(endAll);

it('offers each staff turn only to roles that see its screen in the installed app', () => {
  for (const kit of kits) for (const step of kit.training.steps) for (const role of step.jobs) {
    const job = kit.jobs.find((j) => j.id === role);
    const screens = layoutFor(kit.pack.layout, new Set(job.recipes)).screens;
    assert.ok(screens.some((s) => s.id === step.screen), kit.id + ' · ' + role + ' needs ' + step.screen);
  }
});

const live = () => ({
  status: () => ({ recued: 'ok' }),
  layouts: () => new Map([[KIT.layout, { layout: KIT.pack.layout }]]),
  layoutsFor: () => [{ id: KIT.layout, layout: KIT.pack.layout }],
  recheck: () => undefined,
});

const invitation = (day) => {
  const [page, proof] = day.invite.link.split('#');
  return { page, proof, action: 'join' };
};

it('binds a handoff to one role, turn, signed-in browser and setup without calling a live recipe', async () => {
  const at = await start({ shop: live }), { page } = await at.installed();
  const { firstDay } = at.setup;
  const worker = KIT.jobs.find((j) => j.id === 'mechanic');
  await page.ask('/person', { job: worker.id, name: 'Kim' });
  const me = { as: 'phone', contract_id: at.owner.named('Kim').contract_id,
    person: { id: 'staff', tools: new Set(worker.recipes) } };
  const oldState = readFileSync(at.file);
  at.owner.calls.length = 0;
  const owner = (action, data = {}) => page.ask('/opening', { action, ...data });
  const { day: { task: { id } } } = await owner('start');
  const pass = async (index) => invitation((await owner('invite', { id, index, kind: 'local', handoff: true })).day);
  const use = (body, device = 'phone') => firstDay.staff(me, undefined, body, device);
  assert.equal(use(await pass(0)).why, 'role');
  assert.equal((await page.ask('/opening')).day.invite.issue, 'role');
  await owner('cancel');
  const { day } = await owner('advance', { id, index: 0 });
  assert.equal(day.task.index, 1);
  assert.equal((await owner('advance', { id, index: 0 })).ok, false);
  const link = await pass(1);
  assert.equal(firstDay.customer(link).ok, false);
  assert.equal(use({ ...link, page: 'https://wrong.invalid' }).ok, false);
  const joined = use(link);
  assert.ok(joined.seat);
  assert.equal(use(link).ok, false);
  assert.equal((await owner('advance', { id, index: 1, choice: 1 })).ok, false);
  const advance = { action: 'advance', seat: joined.seat, page: link.page, id, index: 1, choice: 1 };
  assert.equal(use(advance, 'another-browser').ok, false);
  me.person.tools.delete('save-check');
  assert.equal(use(advance).why, 'role');
  assert.equal((await page.ask('/opening')).day.verified, 0);
  me.person.tools.add('save-check');
  assert.ok(use(advance).result);
  assert.equal(use(advance).ok, false);
  assert.equal((await page.ask('/opening')).day.task.index, 2);
  assert.deepEqual(at.owner.calls, []);
  assert.deepEqual(readFileSync(at.file), oldState);
  const old = await pass(2);
  const next = await at.open();
  assert.equal(use(old).ok, false);
  assert.equal((await next.ask('/opening')).day.task, undefined);
});

it('expires links and confirmations and invalidates a changed customer address', async () => {
  const at = await start({ shop: live }), { page } = await at.installed();
  const send = (kind) => page.ask('/opening', { action: 'invite', kind });
  const confirm = at.setup.firstDay.customer;
  assert.equal((await send('customer')).ok, false);
  assert.equal((await send('remote')).ok, false);
  at.settings.current.customer_url = 'https://shop.example/reception/service';
  const first = invitation((await send('customer')).day);
  assert.equal(first.page, 'https://shop.example/reception/service/check.html');
  const other = invitation((await send('customer')).day);
  assert.equal(confirm(first).ok, false);
  assert.deepEqual(confirm(other), { ok: true });
  assert.equal(confirm(other).ok, false);
  assert.equal((await page.ask('/opening')).day.results.length, 1);
  at.time += 15 * MINUTE;
  assert.equal((await page.ask('/opening')).day.results.length, 0);
  const old = invitation((await send('customer')).day);
  at.settings.current.customer_url = 'https://changed.example';
  assert.equal(confirm(old).ok, false);
  const expired = invitation((await send('customer')).day);
  at.time += 15 * MINUTE;
  assert.equal(confirm(expired).ok, false);
});

it('diagnoses a disabled permission and inactive key without creating replacements or accepting a new address', async () => {
  const seen = [], at = await start({ shop: live, get: async (url) => { seen.push(url); return { json: async () => ({}) }; } });
  const { page } = await at.installed();
  at.settings.current.customer_url = 'https://shop.example';
  const person = at.owner.named('Owner');
  at.owner.calls.length = 0;
  const diagnose = (contract) => page.ask('/diagnose', { issue: 'access', contract });
  assert.equal((await diagnose('not-a-member')).ok, false);
  assert.deepEqual((await diagnose(person.contract_id)).result.missing, []);
  person.may.delete('recipe.recued-workshop/see-cars');
  assert.deepEqual((await diagnose(person.contract_id)).result.missing, [KIT.nameOf('see-cars')]);
  person.keys.clear();
  assert.equal((await diagnose(person.contract_id)).result.active, false);
  assert.ok(at.owner.calls.every(([name]) => ['chat.inbound_token.list', 'contract.grant.read'].includes(name)));
  const check = await page.ask('/diagnose', { issue: 'customer', url: 'https://other.invalid' });
  assert.equal(check.result.customer, 'other');
  assert.equal(seen.length, 1);
  assert.equal(new URL(seen[0]).hostname, 'shop.example');
});

it('checks device proof, reports only relevant activity and leaves confirmation to the owner', async () => {
  const at = await start({ shop: live }), { page } = await at.installed();
  const act = (action, version = '') => page.ask('/launch', { action, version, confirmed: true });
  assert.equal((await act('read')).progress.staffChecked, false);
  assert.equal((await act('begin')).ok, false);
  const { day } = await page.ask('/opening', { action: 'invite', kind: 'local' });
  const me = { as: 'phone', contract_id: at.settings.current.people[0].contract_id,
    person: { id: 'staff', tools: new Set(KIT.jobs[0].recipes) } };
  assert.ok(at.setup.firstDay.staff(me, null, invitation(day), 'browser').ok);
  assert.equal((await act('read')).progress.staffChecked, true);
  const { progress } = await act('begin');
  assert.equal(progress.stage, 'verify');
  assert.equal(progress.signal, 'none');
  const file = shiftFile(at.folder, at.settings.current);
  at.time += 100;
  const log = events => writeFileSync(file, JSON.stringify({ 'cars/': { source: 'cars', events, notes: [] } }));
  log([{ at: at.time, what: 'Private' }, { at: progress.started, what: 'Booking made' }]);
  assert.equal((await act('read')).progress.signal, 'none');
  log([{ at: at.time, what: 'Booking made', who: 'Private' }]);
  const result = await act('read');
  assert.equal(result.progress.signal, 'seen');
  assert.doesNotMatch(JSON.stringify(result), /Private/);
  writeFileSync(file, '{invalid');
  assert.equal((await act('read')).progress.signal, 'unavailable');
  assert.equal((await act('finish')).ok, false);
  const done = (await act('finish', progress.version)).progress;
  assert.equal(done.stage, 'done');
  assert.equal((await act('reset', done.version)).progress.stage, 'prepare');
  assert.equal((await act('finish', progress.version)).ok, false);
  at.time += 10 * MINUTE;
  assert.equal((await act('read')).progress.staffChecked, true);
  at.time += 6 * MINUTE;
  assert.equal((await act('read')).progress.staffChecked, false);
  assert.equal(readFileSync(file, 'utf8'), '{invalid');
});
