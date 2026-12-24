/** Approval ahead, on a Recued as it runs: "Always" given on the page of a person's contract, what ends it, and the one
 *  question after an update. A whole day with it is in `day.test.mjs`; what each question says is tested in Recued. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, it } from 'node:test';
import { makePerson, tap } from '../helpers/person.mjs';
import { named } from '../helpers/packs.mjs';
import { RECUED } from '../helpers/recued.mjs';
import { REPAIR_SHOP, startShop } from '../helpers/shop.mjs';

/** Claude is an AI app of the owner's, with a recipe of the mail window, which comes with Recued and is updated when it starts. */
const plan = { ...REPAIR_SHOP, always: false, people: { ...REPAIR_SHOP.people, Claude: ['send-composed-mail'] } };
let shop, anna, ben, id;
before(async () => { shop = await startShop(plan); });
after(async () => { await shop?.stop(); });

const names = async (person) => (await shop.floor.ahead(person)).map((one) => one.question.recipe_name);
const turn = (person, recipe, granted) => shop.floor.owner('contract.grant.write', { contract_id: shop.floor.people[person].contract_id, entry_key: `recipe.${named(recipe)}`, granted });
const answer = (ask, option_id) => shop.floor.owner('notification.submitAnswer', { ask_id: ask.ask_id, option_id });
const move = async (who, stage) => who.run('move-car', { id, seen: (await anna.see(id)).revision, stage }, { fine: true });
/** What the app hears at once, without waiting for the owner. */
const first = async (who, recipe, args) => who.post('/api/run', { layout: 'auto-repair', recipe, args });
const once = async (happened, what) => { for (const end = Date.now() + 20_000; !(await happened());) { if (Date.now() > end) throw new Error(`never: ${what}`); await new Promise((done) => { setTimeout(done, 200); }); } };

it('⛔ allowed on the page of their contract, people’s first tap of each kind asks the owner nothing', async () => {
  assert.deepEqual(await names('Ben'), ['Add a picture of a car', 'Move a car', 'Save a check', 'Save a line of work or parts', 'Set up this phone']); assert.deepEqual(await names('Board'), []);
  for (const person of ['Anna', 'Ben', 'Page', 'Claude']) { await shop.floor.allowAhead(person); assert.deepEqual(await names(person), [], person); }
  anna = await makePerson(shop, 'Anna'); ben = await makePerson(shop, 'Ben');
  id = (await anna.run('receive-car', { tap: tap(), plate: '1111 AHD', car: 'Seat Ibiza', customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222', wrong: 'Squeals.' })).id;
  await ben.run('save-check', { id, point: 'Front pads', mark: 'now' }); await ben.run('save-line', { id, tap: tap(), kind: 'work', what: 'Fit front pads', hours: 1 }); assert.equal((await move(ben, 'inspected')).ok, true); assert.deepEqual(await shop.floor.asks(), []);
});

it('⛔ turned off, a recipe is refused; turned on again, it asks the first time', async () => {
  await turn('Ben', 'move-car', false); assert.equal((await move(ben, 'received')).ok, false); assert.equal((await anna.see(id)).stage, 'inspected');
  await turn('Ben', 'move-car', true); assert.deepEqual(await names('Ben'), ['Move a car']); const held = await first(ben, 'move-car', { id, seen: (await anna.see(id)).revision, stage: 'received' }); assert.equal(held.asked, true);
  // Allowed on the page while that tap waits: it goes on, and its question is gone.
  await shop.floor.allowAhead('Ben'); await once(async () => (await anna.see(id)).stage === 'received', 'the tap that waited is done'); assert.deepEqual(await shop.floor.asks(), []);
});

it('⛔ an update asks once for everyone, and the question outlives a restart', async () => {
  await shop.floor.update('auto-repair'); const [ask, ...more] = await shop.floor.asks(); assert.deepEqual(more, []); assert.match(ask.text, /^Anna, Page and Ben run these \d+ recipes without asking you\. The Auto Repair update changes them\./); assert.ok((await names('Ben')).includes('Move a car'));
  await shop.floor.restart(); const [same, ...others] = await shop.floor.asks(); assert.deepEqual([same.ask_id, others.length], [ask.ask_id, 0]);
  await answer(same, 'keep'); for (const person of ['Anna', 'Ben', 'Page']) assert.deepEqual(await names(person), [], person); assert.equal((await move(ben, 'inspected')).ok, true); assert.deepEqual(await shop.floor.asks(), []);
});

it('⛔ after “Ask me again”, each of them asks the next time', async () => {
  await shop.floor.update('auto-repair'); await answer((await shop.floor.asks())[0], 'ask_again'); assert.ok((await names('Anna')).includes('Move a car')); assert.ok((await names('Ben')).includes('Move a car'));
  assert.equal((await first(ben, 'move-car', { id, seen: (await anna.see(id)).revision, stage: 'received' })).asked, true); const [ask] = await shop.floor.asks(); await answer(ask, 'run_no'); assert.equal((await anna.see(id)).stage, 'inspected');
});

it('⛔ what Recued updates by itself when it starts asks the same way', async () => {
  const recipe = JSON.parse(readFileSync(join(RECUED, 'community/recipes/send-composed-mail.json'), 'utf8'));
  await shop.floor.update('recued-core/mail-compose-foundation', { 'send-composed-mail': { ...recipe, metadata: { ...recipe.metadata, description: `${recipe.metadata.description} It is sent once.` } } });
  await once(async () => (await shop.floor.asks()).length > 0, 'the owner is asked'); const [ask, ...more] = await shop.floor.asks(); assert.deepEqual(more, []);
  assert.equal(ask.title, 'The Recued update changes “Send a composed email”'); assert.match(ask.text, /^Claude runs “Send a composed email” without asking you\. The Recued update changes it\./); await answer(ask, 'keep'); assert.deepEqual(await names('Claude'), []);
});
