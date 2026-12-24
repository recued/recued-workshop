/** The list “To contact”, on the screens people use, against a real Recued. Who is on it, and when, is tested with the pack (`contact.test.ts` and
 *  `after-visit.test.ts`), and how a message is filled in with the app (`message.test.mjs`). Here: what leaves with a tap, that the tap is noted
 *  though the page goes away with it, and that everybody sees it. */
import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import { fits, makeDevice, makeNetwork, signIn } from '../../../test/helpers/browser.mjs';
import { makePerson, tap } from '../../../test/helpers/person.mjs';
import { REPAIR_SHOP, startShop } from '../../../test/helpers/shop.mjs';
import { customer, hands } from './hands.mjs';

const EVERY_DAY = '8:30, 16:00', plan = { ...REPAIR_SHOP, mailbox: 'taller', runs: [['set-repair-shop-rates', { ...REPAIR_SHOP.runs[0][1], mailbox: 'taller' }], ['set-booking-times', { weekdays: EVERY_DAY, saturday: EVERY_DAY, sunday: EVERY_DAY }]],
  people: { ...REPAIR_SHOP.people, Anna: [...REPAIR_SHOP.people.Anna, 'email-quotation', 'email-message'] } };
const LOLA = { plate: '4821 KDT', car: 'Seat Ibiza', customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222', wrong: 'Brakes squeal' }, PAU = { plate: '7130 LMB', car: 'VW Golf', customer_name: 'Pau Vidal', customer_phone: '600 333 444', wrong: 'Service' };
let shop, anna, desk, phone, network, devices, lola, pau, bill;
const waiting = async (at) => Number(await at.page.locator('.tabs [data-screen="contact"] .count').textContent()), cardIn = (stage, text) => desk.page.locator(`.column[data-stage="${stage}"] .card`, { hasText: text });
/** A car that waits to be collected: with nothing to agree to, or repaired after the driver said yes to one of two lines. Recued answers one address
 *  only so many times a second, so this asks for no more than it needs. */
const readyCar = async (who, quoted = false) => {
  if (!quoted) { const { id, revision } = await anna.run('receive-car', { tap: tap(), ...who }); await anna.run('move-car', { id, seen: revision, stage: 'ready' }); return id; }
  const { id } = await anna.run('receive-car', { tap: tap(), ...who }); for (const [what, price] of [['Front pads', 80], ['Rear pads', 60]]) await anna.run('save-line', { id, tap: tap(), kind: 'part', what, price, quantity: 1 });
  await anna.offer('quotation', 'send', { id, seen: (await anna.see(id)).revision, tap: tap(), pictures: [] }); const { lines, offers } = await anna.see(id);
  await anna.run('record-answer', { id, offer: offers[0].id, yes: true, chosen: [lines[0].id], total: Number(lines[0].total).toFixed(2), how: 'by phone' }); await anna.run('move-car', { id, seen: (await anna.see(id)).revision, stage: 'ready' }); return id;
};
before(async () => {
  shop = await startShop(plan); network = await makeNetwork(shop.app.ports.staff, { late: 300 }); for (const name of ['Anna', 'Board', 'Page']) await shop.floor.allowAhead(name); await shop.floor.owner('contract.grant.write', { contract_id: shop.floor.people.Anna.contract_id, entry_key: 'data.mail', granted: true }); anna = await makePerson(shop, 'Anna'); devices = { desk: makeDevice({ size: 'desk' }), phone: makeDevice({ engine: 'webkit' }), driver: makeDevice() };
  [desk, phone] = [hands(await signIn(devices.desk, shop.staff, shop.floor.people.Anna.key, { name: 'Anna' }), shop.staff), hands(await signIn(devices.phone, network.url, shop.floor.people.Anna.key, { name: 'Anna' }), network.url)]; for (const one of [desk, phone]) one.page.setDefaultTimeout(15_000); [lola, pau] = [await readyCar(LOLA, true), await readyCar(PAU)];
});
after(async () => { for (const one of Object.values(devices ?? {})) await one.end(); network?.stop(); await shop?.stop(); });

it('⛔ the message goes out as the person left it, and is noted for everybody although the page goes away with the tap', async () => {
  await desk.contact(); await phone.contact(); await phone.page.waitForFunction(() => document.querySelector('.tabs [data-screen="contact"] .count')?.textContent === '2'); await fits(phone.page, 'the list');
  await phone.message(`ready.${lola}`); const words = await phone.page.inputValue('#message-text'), { url: link } = await anna.offer('car', 'link', { id: lola }); for (const part of ['Hello Lola Ruiz.', '€96.80', link]) assert.ok(words.includes(part), `“${part}” is not in: ${words}`); await fits(phone.page, 'a message');
  await phone.page.fill('#message-text', `${words}\nWe close at 7 & open at 8.`); await phone.page.evaluate(() => { const push = (globalThis.wentTo = []).push; wentTo.push = (href) => { sessionStorage.setItem('went', href); return push.call(wentTo, href); }; globalThis.leaves = true; });
  await phone.page.click('.ways >> text=WhatsApp'); await phone.page.waitForURL('about:blank'); await cardIn('done', LOLA.plate).filter({ hasText: 'Anna: Wrote on WhatsApp' }).waitFor({ timeout: 10_000 }); assert.equal(await waiting(desk), 1);
  await phone.message(`ready.${lola}`); const went = new URL(await phone.page.evaluate(() => sessionStorage.getItem('went'))); assert.equal(went.origin + went.pathname, 'https://wa.me/34600111222'); assert.equal(went.searchParams.get('text'), `${words}\nWe close at 7 & open at 8.`);
});

it('says who did it and leads to the next one, and the car’s own story has it too', async () => {
  assert.match(await phone.page.textContent('.noted'), /Wrote on WhatsAppAnna, /); assert.equal(await phone.page.locator('.write').isVisible(), false); await phone.page.click(`text=Next: ${PAU.plate}`); await phone.page.waitForFunction((plate) => document.querySelector('.thing-title')?.textContent === plate, PAU.plate);
  assert.equal((await anna.see(lola)).story[0].what, 'Wrote on WhatsApp: Ready to collect');
});

it('⛔ an email goes out once, from the shop’s own mailbox, to an address that is one', async () => {
  await desk.message(`ready.${pau}`); const words = await desk.page.inputValue('#message-text'); await desk.page.click('.ways >> text=Email'); await desk.page.waitForSelector('dialog.sheet #email-to'); await fits(desk.page, 'the sheet for an email', 'dialog.sheet *');
  await desk.page.fill('#email-to', 'pau@'); await desk.page.click('dialog.sheet .main'); await desk.refused('“pau@” is not an email address'); await desk.page.fill('#email-to', 'pau@elsewhere.example'); await desk.page.click('dialog.sheet .main'); await desk.page.waitForSelector('.noted');
  const [email, ...more] = await shop.floor.emails(); assert.deepEqual([email.to, email.subject, more], [['pau@elsewhere.example'], `Taller Rueda: ${PAU.plate}`, []]); assert.ok(email.raw.includes(words.split('\n')[0])); await desk.page.waitForFunction(() => document.querySelector('.tabs [data-screen="contact"] .count').hidden); await desk.contact(); assert.match(await desk.page.textContent('.board .empty'), /Nobody to contact now/);
});

it('⛔ after the visit: the next service is on the list a month before, “No more offers” asks first, and then holds for all of that driver’s cars', async () => {
  const inDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10); bill = await readyCar({ ...PAU, plate: '9004 GTR', car: 'Fiat Panda' });
  await desk.action(pau, 'Hand over', { mileage: '81000', next_due: inDays(20) }); await anna.run('hand-over-car', { id: bill, seen: (await anna.see(bill)).revision, mileage: 40000, next_due: inDays(21) });
  await desk.contact(); await cardIn('due', PAU.plate).waitFor({ timeout: 20_000 }); await cardIn('due', '9004 GTR').waitFor(); await desk.message(`due.${pau}`); assert.ok((await desk.page.inputValue('#message-text')).includes(`${shop.customer}/book`));
  await desk.page.click('text=No more offers'); await desk.page.waitForSelector('dialog.sheet'); await desk.page.click('dialog.sheet >> text=Cancel'); await desk.page.waitForSelector('dialog.sheet', { state: 'detached' }); assert.equal(await desk.page.locator('.noted').count(), 0);
  await desk.page.click('text=No more offers'); await desk.page.click('dialog.sheet .main'); await desk.page.waitForSelector('.noted'); await cardIn('due', '9004 GTR').waitFor({ state: 'detached', timeout: 10_000 });
});

it('⛔ where only the front desk books, the driver’s page can cancel and not move, and the booking page says whom to call', async () => {
  const { days } = await anna.run('see-free-times', {}), day = days.find((one) => one.away >= 2).day, { id } = await anna.run('book-car', { tap: tap(), when: `${day} 08:30`, plate: '2210 HJP', customer_name: 'Noa', customer_phone: '600', wrong: 'Brakes' }), { url: link } = await anna.offer('booking', 'link', { id });
  await shop.floor.ownerRuns('set-booking-times', { online: 'no' }); const driver = customer(await devices.driver.open(link)); await driver.page.waitForSelector('.booked .when'); assert.equal(await driver.page.locator('text=Choose another time').count(), 0); assert.equal(await driver.page.locator('text=Cancel the booking').count(), 1);
  await driver.page.goto(`${shop.customer}/book`); await driver.page.waitForSelector('text=takes no bookings here now'); assert.equal(await driver.page.locator('.slot, .choice').count(), 0); assert.equal(await driver.page.locator('a[href^="tel:"]').count(), 1);
  for (const one of Object.values(devices)) assert.deepEqual(one.problems, []);
});
