/** What one press puts in Recued: the packs, and a contract and a key for each screen and person with exactly what the page said. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { contractName, install, letRun, makeKey, newKey, prepare, turnOff } from '../app/server/install.mjs';
import { readKits } from '../app/server/kits.mjs';
import { recipesOf } from '../app/server/layout.mjs';
import { HOMES, ROOT } from '../shared/build.mjs';
import { makeOwner } from './helpers/owner.mjs';

const kits = await readKits(), REPAIR = kits.find((kit) => kit.id === 'auto-repair'), QUEUE = kits.find((kit) => kit.id === 'queue-desk');
/** Our packs by name, each with the version its own folder has. */
const VERSIONS = Object.fromEntries(HOMES.map((home) => JSON.parse(readFileSync(join(ROOT, home, 'pack.json'), 'utf8'))).map(({ slug, version }) => [slug, version]));
const marketOf = (kit) => ({ ...Object.fromEntries(kit.brings.map(({ slug, version = 5, publisher }) => [slug, { version, publisher }])), [kit.pack.slug]: { version: kit.pack.version, publisher: kit.publisher, brings: kit.brings.map(({ slug }) => slug) } });
/** `told`: the contracts it was told of, in the order they were made. */
const run = async (kit, owner, told = []) => { const steps = []; return { keys: await install(owner, kit, (step) => steps.push(step), (id) => told.push(id)), steps, told }; };
const ready = (kit) => Object.fromEntries(kit.brings.filter(p => p.missing).map(p =>
  [p.slug, { version: p.oldest, publisher: p.publisher, access: 'read' }]));
const marketOwner = (kit) => makeOwner({ market: marketOf(kit), packs: ready(kit) });
const grants = (kit, ids, also = []) => new Set([...ids.map(id => 'recipe.' + kit.publisher + '/' + id), ...also]);

describe('what an industry says about itself', () => {
  it('there is more than one to choose from', () => { assert.deepEqual(kits.map((kit) => kit.id), ['auto-repair', 'customer-desk', 'event-photos', 'marketing-desk', 'queue-desk']); });
  for (const kit of kits) {
    it(`${kit.name}: every recipe it names has a name of its own, so the page can say what a key may do`, () => {
      for (const id of [...kit.keys.screens, ...kit.keys.customers, ...kit.jobs.flatMap((job) => job.recipes)]) assert.notEqual(kit.nameOf(id), id, id);
    });
    it(`${kit.name}: every pack it brings has a name, and a maker it is known by`, () => { for (const one of [kit.pack, ...kit.brings]) { assert.ok(one.name && one.name !== one.slug, one.slug); assert.match(one.publisher ?? '', /^recued-(workshop|core)$/, one.slug); assert.ok(Array.isArray(one.needs)); } });
    it(`${kit.name}: each of our packs that it or an extra installs is asked for at the version it has here, or Recued’s is taken for too new`, () => {
      const ours = [kit.pack, ...kit.brings, ...kit.extras.flatMap(({ packs }) => (packs ? [packs.pack, ...packs.brings] : []))].filter((one) => one.ours);
      assert.deepEqual(ours.map(({ slug, version }) => [slug, version]), ours.map(({ slug }) => [slug, VERSIONS[slug]]));
    });
    it(`${kit.name}: every button of its layout can be pressed by someone, and the first job can do all the others can`, () => {
      const [first, ...others] = kit.jobs, has = new Set([...kit.keys.screens, ...kit.keys.customers, ...kit.jobs.flatMap((job) => job.recipes), ...kit.extras.flatMap((extra) => extra.recipes)]);
      assert.deepEqual([...recipesOf(kit.pack.layout)].filter((id) => !has.has(id)), []);
      for (const extra of kit.extras) { for (const recipe of extra.recipes) assert.notEqual(kit.nameOf(recipe), recipe); assert.deepEqual(extra.jobs.filter((id) => !kit.jobs.some((job) => job.id === id)), []); }
      for (const job of others.filter((one) => one.as !== 'wall')) assert.deepEqual(job.recipes.filter((id) => !first.recipes.includes(id)), [], job.name);
    });
    it(`${kit.name}: a wall screen can do no more than the key that reads the boards`, () => {
      const walls = kit.jobs.filter((job) => job.as === 'wall');
      if (kit.shortlist) assert.deepEqual(walls, []); else assert.ok(walls.length > 0);
      for (const wall of walls) assert.deepEqual(wall.recipes.filter((id) => !kit.keys.screens.includes(id)), []);
    });
    it(`${kit.name}: whoever has a phone can say who they are, and no key may change a layout or the rates`, () => {
      for (const job of kit.jobs) { assert.equal(job.recipes.includes('set-up-shop-phone'), job.as !== 'wall', job.name); assert.ok(!job.recipes.some((id) => id === 'change-shop-layout' || id.startsWith('set-repair')), job.name); }
    });
  }
});

const refusal = async (kit, owner, told) => run(kit, owner, told).then(() => assert.fail('it went through'), (error) => error);
describe('the install', () => {
  for (const kit of kits) it(`${kit.name}: each key gets exactly the listed grants and only Workshop recipes receive advance approval`, async () => {
    const owner = marketOwner(kit), { keys, steps, told } = await run(kit, owner);
    assert.deepEqual([...new Set(steps)], ['recued', 'packs', 'screens', ...(kit.keys.customers.length > 0 ? ['customers'] : []), 'you', ...(kit.first.length > 0 ? ['first'] : [])]);
    const [screens, customers] = [owner.named(`${kit.name}: screens`), owner.named(`${kit.name}: customers’ page`)], you = owner.named(contractName(kit, 'Owner'));
    assert.deepEqual(screens.may, grants(kit, kit.keys.screens));
    assert.deepEqual(you.may, grants(kit, kit.jobs[0].recipes, kit.jobs[0].also));
    if (kit.keys.customers.length > 0) assert.deepEqual(customers.may, grants(kit, kit.keys.customers)); else assert.equal(customers, undefined);
    assert.deepEqual(owner.alive().map((one) => one.contract_id), told); assert.deepEqual(Object.values(keys).map((one) => one.contract_id), told);
    for (const one of owner.alive()) {
      const { recipes } = await owner.call('collection.contract.approvalsAhead', { contract_id: one.contract_id });
      const expected = one === you ? (kit.jobs[0].also ?? []).map(k => k.split('/').at(-1)) : [];
      assert.deepEqual(recipes.map(r => r.recipe_id), expected, one.name);
      assert.equal(one.keys.size, 1);
    }
    assert.equal([...you.keys.values()][0], keys.you.key);
  });
  it('does not install or replace the owner’s campaign pack when v5 is missing or too old', async () => {
    const kit = kits.find(k => k.id === 'marketing-desk');
    const slug = 'marketing-audience-growth';
    for (const version of [0, 4]) {
      const packs = version ? { [slug]: { version, publisher: 'recued-core', access: 'read' } } : {};
      const owner = makeOwner({ market: marketOf(kit), packs: structuredClone(packs) });
      const error = await refusal(kit, owner);
      assert.equal(error.why, version ? 'pack_older' : 'said');
      if (!version) assert.match(error.message, /Marketing & Audience Growth v5/);
      assert.deepEqual([owner.packs, owner.contracts.size], [packs, 0]);
    }
  });
  it('makes no key before what it is for is in place', async () => {
    const owner = makeOwner({ market: marketOf(REPAIR) }); await run(REPAIR, owner);
    const order = owner.calls.map(([method]) => method), first = order.indexOf('collection.contract.mintContract'), key = order.indexOf('chat.inbound_token.issue');
    assert.ok(order.indexOf('packs.installBySlug') < first); assert.ok(order.slice(first, key).includes('collection.contract.allowAhead')); assert.ok(!order.slice(key + 1, order.indexOf('collection.contract.mintContract', key)).some((method) => method.startsWith('contract.grant')));
  });
  for (const kit of kits) it(`⛔ ${kit.name}: gives new packs write access, preserves required existing packs and never grants deletion`, async () => {
    const owner = marketOwner(kit); await run(kit, owner); assert.ok(kit.brings.length > 0);
    assert.deepEqual(owner.packs, Object.fromEntries([...kit.brings, kit.pack].map(({ slug, publisher }) => [slug, { version: owner.packs[slug].version, publisher, access: ready(kit)[slug] ? 'read' : 'write' }])));
  });
  for (const kit of kits) it(`⛔ ${kit.name}: a pack by somebody else that has the name of one it needs is neither installed nor used, and then nothing is`, async () => {
    for (const { slug, name, missing } of [...kit.brings, kit.pack]) {
      const theirs = { ...marketOf(kit)[slug], publisher: 'somebody-else' }, sold = makeOwner({ market: { ...marketOf(kit), [slug]: theirs }, packs: ready(kit) }), there = makeOwner({ market: marketOf(kit), packs: { ...ready(kit), [slug]: { ...theirs, access: 'write' } } });
      for (const owner of missing ? [there] : [sold, there]) { const before = structuredClone(owner.packs), error = await refusal(kit, owner); assert.deepEqual([error.why, error.message], ['other_pack', name]); assert.deepEqual([owner.packs, owner.contracts.size], [before, 0], slug); }
    }
  });
  it('⛔ installs exactly the pack it looked at, and none that was changed in between', async () => {
    const market = marketOf(REPAIR), owner = makeOwner({ market }); owner.after = (method, { slug }) => { if (method === 'packs.resolveBySlug' && slug === 'auto-repair') market[slug] = { ...market[slug], now: 'another' }; };
    assert.equal((await refusal(REPAIR, owner)).why, 'pack'); assert.equal(owner.packs['auto-repair'], undefined); assert.deepEqual(owner.alive(), []);
    const calls = owner.calls.map(([method]) => method); assert.ok(calls.lastIndexOf('packs.resolveBySlug') < calls.indexOf('packs.installBySlug'), 'all are looked at before one is installed');
  });
  it('asks Recued for what each pack needs and for no more', async () => {
    const owner = makeOwner({ market: marketOf(REPAIR) }); await run(REPAIR, owner); const asked = Object.fromEntries(owner.calls.filter(([method]) => method === 'packs.installBySlug').map(([, { slug, granted_permissions }]) => [slug, granted_permissions]));
    assert.deepEqual(asked, { 'shop-app': ['install_bulk_pack'], 'auto-repair': ['install_bulk_pack', 'mail_send', 'notification_send'] });
  });
  it('a pack of ours that is there may write afterwards, and somebody else’s stays as the owner has it', async () => {
    const there = (slugs) => Object.fromEntries(slugs.map((slug) => [slug, { ...marketOf(QUEUE)[slug], access: 'read' }])), levels = (owner) => Object.fromEntries(Object.entries(owner.packs).map(([slug, { access }]) => [slug, access]));
    const some = makeOwner({ market: marketOf(QUEUE), packs: there(['shop-app', 'queue-desk']) }); await run(QUEUE, some); assert.deepEqual(levels(some), { 'shop-app': 'write', 'queue-desk': 'read', 'queue-desk-staff': 'write' });
    const all = makeOwner({ market: marketOf(QUEUE), packs: there(Object.keys(marketOf(QUEUE))) }); await run(QUEUE, all); assert.deepEqual(levels(all), { 'shop-app': 'write', 'queue-desk': 'read', 'queue-desk-staff': 'write' });
  });
  it('says which pack may only read, by its name', async () => {
    const owner = makeOwner({ market: marketOf(QUEUE) }); owner.onRun = () => ({ success: false, errors: [{ code: 'NOT_AUTHORIZED', message: "'recued-core.queue-desk.queue.create' is not allowed for this run, so it did not run. (operation_not_granted)" }] });
    const error = await run(QUEUE, owner).then(() => assert.fail('it went through'), (one) => one); assert.deepEqual([error.why, error.message], ['level', 'Queue Desk']);
  });
  it('prepares the first day once, and leaves alone what the shop has', async () => {
    const ran = [], owner = makeOwner({ market: marketOf(QUEUE) }); owner.onRun = (id, config) => { ran.push([id, config]); }; await run(QUEUE, owner);
    assert.deepEqual(ran, [['add-queue-service', { name: 'General', code: 'A', queue_id: 'general', pick_value: 'General', endpoint_ref: 'none' }], ['add-service-counter', { name: 'Counter 1', counter_id: 'counter-1' }]]);
    ran.length = 0; const again = makeOwner({ market: marketOf(QUEUE), records: { 'queue-desk/queue/general': { name: 'Papers' }, 'queue-desk/counter/counter-1': { name: 'Window' } } }); again.onRun = owner.onRun; await run(QUEUE, again); assert.deepEqual(ran, []);
  });

  it('says what is wrong with a Recued that cannot take it, and leaves nothing there', async () => {
    const market = marketOf(REPAIR), sold = (slug, by) => ({ market: { ...market, [slug]: { ...market[slug], version: market[slug].version + by } } }), there = (slug, by) => ({ market, packs: { [slug]: { ...market[slug], version: market[slug].version + by } } });
    const all = [['old', { old: true, market }], ['unpublished', {}], ['unpublished', { market: { 'shop-app': market['shop-app'] } }]];
    for (const slug of ['shop-app', 'auto-repair']) all.push(['app_older', sold(slug, 1)], ['unpublished', sold(slug, -1)], ['app_older', there(slug, 1)], ['pack_older', there(slug, -1)]);
    for (const [why, options] of all) { const owner = makeOwner(options), before = structuredClone(owner.packs), error = await refusal(REPAIR, owner); assert.equal(error.why, why); assert.equal(owner.contracts.size, 0, why); assert.deepEqual(owner.packs, before, `${why}: nothing is installed`); }
  });
  it('⛔ wherever it stops, it has told of every contract it made', async () => {
    const whole = makeOwner({ market: marketOf(QUEUE) }); await run(QUEUE, whole); const all = whole.calls.length; let some = 0;
    for (let nth = 1; nth <= all; nth += 1) {
      const owner = makeOwner({ market: marketOf(QUEUE) }), told = []; owner.failOn(nth); const error = await refusal(QUEUE, owner, told);
      assert.equal(error.why, 'silent', `call ${nth}`); assert.deepEqual(told, [...owner.contracts.keys()], `call ${nth}, ${owner.calls[nth - 1][0]}`); if (told.length > 0) some += 1;
    }
    assert.ok(all > 20 && some > 10, `${all} calls, ${some} of them after something was made`);
  });
  it('a recipe that refuses stops it in its own words', async () => {
    const owner = makeOwner({ market: marketOf(QUEUE) }); owner.onRun = () => ({ success: false, errors: [{ message: 'The code A is taken.' }] });
    const error = await refusal(QUEUE, owner); assert.deepEqual([error.why, error.message], ['said', 'The code A is taken.']);
  });
});

describe('a pack whose service has to allow something', () => {
  const DESK = kits.find((kit) => kit.id === 'customer-desk'), HUBSPOT = DESK.extras.find((one) => one.packs?.pack.slug === 'customer-desk-hubspot'), { slug, version, name } = HUBSPOT.packs.pack;
  const sells = (wants, more) => ({ [slug]: { version, wants, ...more } }), connections = { [slug]: { slot: 'hubspot', on: ['hubspot'] } };
  const turnOn = (owner, agreed) => prepare(owner, DESK, HUBSPOT, undefined, agreed).then(() => 'on', ({ why, message, pack, wants }) => ({ why, message, pack, wants }));
  const installs = (owner) => owner.calls.filter(([method]) => method === 'packs.installBySlug').length;
  it('⛔ is not installed before the owner has read what, nor with a yes to anything else', async () => {
    const wants = ['crm.objects.contacts.read', 'crm.objects.notes.read'], owner = makeOwner({ market: sells(wants), connections });
    for (const agreed of [undefined, [], wants.slice(1), ['crm.objects.contacts']]) assert.deepEqual(await turnOn(owner, agreed), { why: 'allow', message: 'HubSpot', pack: name, wants }, String(agreed));
    assert.equal(installs(owner), 0); assert.deepEqual(owner.packs, {});
    assert.equal(await turnOn(owner, wants), 'on'); assert.equal(installs(owner), 1);
  });
  it('asks nothing twice, and asks again as soon as a newer one wants more', async () => {
    const market = sells(['contacts']), owner = makeOwner({ market, connections }); await turnOn(owner, ['contacts']);
    // Ours is installed again each time it is turned on.
    assert.equal(await turnOn(owner), 'on'); assert.equal(installs(owner), 2);
    market[slug] = { version, wants: ['contacts', 'deals'] }; assert.deepEqual((await turnOn(owner)).wants, ['deals'], 'only what is new'); assert.equal(installs(owner), 2);
    assert.equal(await turnOn(owner, ['deals']), 'on');
  });
  it('⛔ is not installed when Recued cannot tell, and says so', async () => {
    const owner = makeOwner({ market: sells(['contacts'], { unsure: true }), connections }), got = await turnOn(owner, ['contacts']);
    assert.equal(got.why, 'pack'); assert.match(got.message, /HubSpot/); assert.equal(installs(owner), 0);
  });
});
it('⛔ “Always” is said for what the owner agreed to just now, and a recipe they want to be asked about goes on asking', async () => {
  const owner = makeOwner(), { contract_id } = await makeKey(owner, { name: 'Ben', recipes: ['move-car', 'save-line'], publisher: 'recued-workshop' }, () => undefined), ben = owner.named('Ben'); assert.deepEqual([...ben.always], ['move-car', 'save-line']);
  // In Recued, the owner took one back.
  ben.always.delete('save-line'); await letRun(owner, contract_id, { recipes: ['email-quotation'], also: ['data.mail'], publisher: 'recued-workshop' }); assert.deepEqual([...ben.always], ['move-car', 'email-quotation']);
});
it('a new code for a phone ends the old one, and turning someone off ends all they had', async () => {
  const owner = makeOwner(), ben = await makeKey(owner, { name: 'Ben', recipes: ['see-cars'], publisher: 'recued-workshop' }, () => undefined), cara = await makeKey(owner, { name: 'Cara', recipes: ['see-cars'], publisher: 'recued-workshop' }, () => undefined), keysOf = (name) => [...owner.named(name).keys.values()];
  const again = await newKey(owner, { contract_id: ben.contract_id, name: 'Ben' }); assert.deepEqual(keysOf('Ben'), [again]); assert.notEqual(again, ben.key);
  // Recued made one, and its answer never came: the next try still works.
  owner.after = (method) => { if (method === 'chat.inbound_token.issue') { owner.after = null; throw new Error('the line is cut'); } }; await assert.rejects(newKey(owner, { contract_id: ben.contract_id, name: 'Ben' })); assert.equal(keysOf('Ben').length, 1);
  assert.deepEqual([await newKey(owner, { contract_id: ben.contract_id, name: 'Ben' })], keysOf('Ben')); assert.deepEqual(keysOf('Cara'), [cara.key], 'nobody else’s is touched');
  await turnOff(owner, ben.contract_id); assert.equal(owner.named('Ben'), undefined); assert.equal(owner.contracts.get(ben.contract_id).keys.size, 0);
});
