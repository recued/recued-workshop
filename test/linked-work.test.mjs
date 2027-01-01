import assert from 'node:assert/strict';
import { it } from 'node:test';
import { linkedWork } from '../app/server/customers.mjs';
import { readKits } from '../app/server/kits.mjs';
import { resolvePacks } from '../app/server/install.mjs';
import { linkedPage } from '../app/page/blocks/register-links.js';
import { makeOwner } from './helpers/owner.mjs';

const kits = await readKits(), kit = kits.find(k => k.id === 'customer-desk');
const visits = kit.extras.find(extra => extra.work?.kind === 'visit');
const input = { id: 'existing', layout: kit.layout, source: 'visit' };
function manager(run) {
  const config = { extras: [visits.recipe] };
  const me = { as: 'phone', person: { tools: new Set([...visits.work.requires, visits.recipe]) } };
  const reader = linkedWork({ kit, config, run });
  return { config, me, reader };
}

it('checks the job, source, layout and active grant before reading and again before releasing the summary', async () => {
  const { config, me, reader } = manager(async () => {
    config.extras = [];
    return { ok: true, answer: { items: [] } };
  });
  assert.deepEqual(reader.sources(me), [{ kind: 'visit', app: 'Auto Repair' }]);
  const denied = async body => assert.rejects(reader.handle(me, body), { status: 403 });
  await denied({ ...input, source: 'guest' });
  await denied({ ...input, layout: 'another' });
  me.as = 'wall';
  await denied(input);
  me.as = 'phone';
  me.person.tools.delete('read-desk-history');
  await denied(input);
  me.person.tools.add('read-desk-history');
  config.halfway = [visits.recipe];
  await denied(input);
  config.halfway = [];
  await denied(input);
  assert.deepEqual(reader.sources(me), []);
});

it('selects the recipe server-side and limits each card to display data, including completed visits and civil appointment times', async () => {
  const at = '2026-12-30T02:00:00Z';
  const { me, reader } = manager(async (person, recipe, args) => {
    assert.equal(person, me.person);
    assert.equal(recipe, visits.recipe);
    assert.deepEqual(args, { customer: 'existing', cursor: 'next' });
    return { ok: true, answer: { items: [
      { at, stage: 'ready', closed: true, vehicle: 'Van', private: 'not for display' },
      { at, booked: 'Taxi', state: 'asked', day: '2027-01-01', time: '09:30', phone: 'private' },
    ] } };
  });
  const result = await reader.handle(me, { ...input, cursor: 'next', recipe: 'other', record: 'arbitrary' });
  assert.deepEqual(result.items, [
    { title: 'Van', state: 'Completed', at },
    { title: 'Taxi', state: 'Requested', localTime: '2027-01-01 09:30', at },
  ]);
});

it('skips unrelated pages, bounds automatic reads, stops loops and drops results after navigating away', async () => {
  const live = () => true, trail = new Set();
  const read = async token => token === 'xxx' ? { ok: true, items: [1], cursor: '' } : { ok: true, items: [], cursor: token + 'x' };
  const page = await linkedPage(read, live, '', trail);
  assert.equal(page.cursor, 'xxx');
  assert.deepEqual((await linkedPage(read, live, page.cursor, trail)).items, [1]);
  await assert.rejects(linkedPage(async cursor => ({ ok: true, items: [], cursor: cursor ? 'a' : 'b' }), live, 'a'), /Refresh/);
  await assert.rejects(linkedPage(async () => ({ ok: false, why: 'off' }), live), /no longer available/);
  let open = true;
  assert.equal(await linkedPage(async () => { open = false; return read(''); }, () => open), null);
});

it('requires an existing source and a verified Customer Records upgrade without approving an unrelated or older pack', async () => {
  const packs = { 'customer-records': { version: 1 }, 'customer-desk': { version: kit.pack.version }, 'shop-app': { version: 1 } };
  const market = { 'customer-records': { version: 2 }, [visits.pack]: { version: 1 } };
  const resolve = () => resolvePacks(makeOwner({ market, packs }), visits.packs);
  await assert.rejects(resolve(), { why: 'said' });
  packs['auto-repair'] = { version: 1 };
  assert.deepEqual((await resolve()).map(one => one.slug), ['customer-records', visits.pack]);
  market['customer-records'].version = 1;
  await assert.rejects(resolve(), { why: 'unpublished' });
  packs['customer-records'].publisher = 'another';
  await assert.rejects(resolve(), { why: 'other_pack' });
  packs['customer-records'] = { version: 0 };
  await assert.rejects(resolve(), { why: 'pack_older' });
  delete packs['customer-records'];
  await assert.rejects(resolve(), { why: 'said' });
});
