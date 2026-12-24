/** Whose device it is. One that is signed out by accident keeps what waited on it for the same person, who may come back with a
 *  new key; anyone else who signs in on it finds nothing of theirs, and nothing of theirs is sent under another name. */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { makeDevice, makeNetwork, signIn, untilTrue } from '../helpers/browser.mjs';
import { hands } from '../../industries/auto-repair/test/hands.mjs';
import { makePerson, tap } from '../helpers/person.mjs';
import { REPAIR_SHOP, startShop } from '../helpers/shop.mjs';

let shop, network, anna, phone, ben, bens, id;
/** A contract has one key at a time, so the owner turns the old one off and makes another. */
const newKey = async (name) => {
  const { contract_id, token_id } = shop.floor.people[name]; await shop.floor.owner('chat.inbound_token.revoke', { token_id });
  return (await shop.floor.owner('chat.inbound_token.issue', { label: name, contract_id, grants: {}, concurrency_tier: 5, chat_mode: null })).bearer_plaintext;
};
const waits = () => phone.page.evaluate(async () => [(await shopApp.store.all('checks')).length, (await shopApp.store.all('pictures')).length]);
const marks = async () => (await anna.see(id)).marks.map(({ point, mark, by }) => [point, mark, by]).sort();
/** The browser forgot who was signed in; the shop's computer hears of it at the next call. */
const forgets = async () => { await phone.context.clearCookies(); network.back(); await phone.page.waitForSelector('text=This device is signed out', { timeout: 30_000 }); };
before(async () => {
  shop = await startShop({ ...REPAIR_SHOP, people: { ...REPAIR_SHOP.people, Cara: REPAIR_SHOP.people.Ben } }); network = await makeNetwork(Number(new URL(shop.staff).port)); anna = await makePerson(shop, 'Anna');
  ({ id } = await anna.run('receive-car', { tap: tap(), plate: '4444 WHO', car: 'Seat Ibiza', customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222', wrong: 'Squeals.' }));
  phone = makeDevice(); ben = hands(await signIn(phone, network.url, shop.floor.people.Ben.key, { name: 'Ben' }), network.url);
});
after(async () => { await phone?.end(); network?.stop(); await shop?.stop(); });

describe('a device that is signed in again', () => {
  it('⛔ still has what the same person had not sent, and sends it, also with a new key', async () => {
    await ben.open(id); network.cut(); await ben.inspect(id, { 'Front pads': ['Now', '2 mm', 'Worn down'], 'Rear pads': ['OK'] }); await ben.photo('Front pads');
    assert.deepEqual(await waits(), [2, 1]); await forgets(); assert.ok(!/4444|Lola/.test(await phone.page.textContent('body'))); assert.deepEqual(await waits(), [2, 1]);
    // They type their name another way; the shop knows them by the first one.
    bens = await newKey('Ben'); await signIn(phone, network.url, bens, { name: 'Benito' }); assert.equal(await phone.page.evaluate(() => shopApp.name), 'Ben');
    await ben.sent(); assert.deepEqual(await marks(), [['Front pads', 'now', 'Ben'], ['Rear pads', 'ok', 'Ben']]); assert.equal((await anna.see(id)).pictures.length, 1);
  });
  it('⛔ has nothing of theirs for someone else, and sends nothing of theirs', async () => {
    await ben.open(id); network.cut(); await ben.inspect(id, { Handbrake: ['Soon', '', 'Loose'] }); await ben.photo('Handbrake'); assert.deepEqual(await waits(), [1, 1]); await forgets();
    await signIn(phone, network.url, shop.floor.people.Cara.key, { name: 'Cara' }); assert.equal(await phone.page.evaluate(() => shopApp.name), 'Cara'); assert.deepEqual(await waits(), [0, 0]);
    await ben.inspect(id, { 'Brake fluid': ['OK'] }); await ben.sent(); assert.deepEqual(await marks(), [['Brake fluid', 'ok', 'Cara'], ['Front pads', 'now', 'Ben'], ['Rear pads', 'ok', 'Ben']]); assert.equal((await anna.see(id)).pictures.length, 1);
  });
  it('⛔ belongs to whoever’s code was opened last, without being signed out first', async () => {
    await phone.page.goto(`${network.url}/#in=${encodeURIComponent(bens)}&as=phone`); await phone.page.waitForSelector('#your-name'); await phone.page.fill('#your-name', 'Ben'); await phone.page.click('text=Start');
    await untilTrue(phone.page, () => globalThis.shopApp?.name === 'Ben'); await ben.inspect(id, { Handbrake: ['OK'] }); await ben.sent(); assert.deepEqual((await marks()).find(([point]) => point === 'Handbrake'), ['Handbrake', 'ok', 'Ben']);
  });
  it('nothing went wrong in the page', () => assert.deepEqual(phone.problems, []));
});
