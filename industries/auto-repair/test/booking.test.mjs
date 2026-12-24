/** Booking a car in, on the screens people use, against a real Recued: drivers on their phones and the front desk at its computer want the same
 *  times, and one link goes with a car from its booking to the driver's yes. */
import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { customer, hands } from './hands.mjs';
import { makePerson } from '../../../test/helpers/person.mjs';
import { REPAIR_SHOP, startShop } from '../../../test/helpers/shop.mjs';

const plan = { ...REPAIR_SHOP, runs: [...REPAIR_SHOP.runs, ['set-booking-times', { weekdays: '8:30, 16:00', saturday: 'closed', sunday: 'closed', at_once: 1, a_day: 2, note: 'Bring the service book.' }], ['save-booking-service', { name: 'Oil and filter', help: 'With a look at the brakes.', price: 89 }]] };
const LOLA = { plate: '1234 klm', customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222' }, PAU = { plate: '8830 jtr', customer_name: 'Pau Vidal', customer_phone: '+34 600 333 444' };
let shop, anna, desk, lola, pau, devices, days, lolas;
const cardOf = (stage, text) => desk.page.locator(`.column[data-stage="${stage}"] .card`, { hasText: text });
before(async () => {
  // As the setup does it, except for the customers' page: there the first of each has to wait for the owner's word.
  shop = await startShop(plan); for (const name of ['Anna', 'Board']) await shop.floor.allowAhead(name); anna = await makePerson(shop, 'Anna'); days = (await anna.run('see-free-times', {})).days.filter((day) => day.away > 2 && day.times.length === 2).map((day) => day.day);
  devices = { desk: makeDevice({ size: 'desk' }), lola: makeDevice({ engine: 'webkit' }), pau: makeDevice() };
  desk = hands(await signIn(devices.desk, shop.staff, shop.floor.people.Anna.key, { name: 'Anna' }), shop.staff); [lola, pau] = [customer(await devices.lola.open(`${shop.customer}/`)), customer(await devices.pau.open(`${shop.customer}/`))];
  await shop.floor.always(false); await lola.page.clock.install();
});
after(async () => { for (const one of Object.values(devices ?? {})) await one.end(); await shop?.stop(); });

it('⛔ a driver books on their phone: first the page says what is missing, and nothing is chosen for them', async () => {
  await lola.page.waitForSelector('.offers .choice'); assert.equal(await lola.page.locator('.choice :checked, .slot :checked').count(), 0); assert.match(await lola.page.textContent('.offer-note'), /service book/); await fits(lola.page, 'the booking page');
  await lola.book(); await lola.refused('What for, In your own words'); await lola.book({ service: 'Oil and filter' }); await lola.refused('Day and time');
  // Nobody has allowed the recipe yet, as after an update, so this very first one waits for the owner's word. Its link is there at once and says so.
  await lola.book({ when: `${days[0]} 08:30`, ...LOLA, wrong: 'It squeals when braking.' }); const asked = await lola.booked(); assert.match(asked.told, /confirms it soon/); assert.match(asked.when, /8:30/); assert.equal(await lola.page.locator('.booked .actions').count(), 0); await fits(lola.page, 'a booking that waits');
  // An app that was started anew meanwhile knows nothing of it. The page stays, and goes on by itself once the owner has said yes.
  await lola.page.route('**/offer', (route) => route.fulfill({ json: { ok: false, why: 'link' } }), { times: 1 }); await shop.floor.answer('run_always'); await lola.later('You are booked.');
  lolas = await lola.booked(); assert.match(lolas.when, /8:30/); assert.match(await lola.page.textContent('.booked'), /Oil and filter.*It squeals/s);
});

it('⛔ somebody else had that time meanwhile: it is said, what was typed stays, and the next one works', async () => {
  // This page was opened before Lola booked, so it still shows the time as free.
  await pau.book({ service: 'Brakes', when: `${days[0]} 08:30`, ...PAU }); await pau.refused('not free any more'); await pau.page.waitForSelector(`.days .slot input[value="${days[0]}"]:not(:checked)`); assert.equal(await pau.page.inputValue('#field-plate'), PAU.plate);
  await pau.page.locator(`.slot input[value="${days[0]}"]`).check(); assert.equal(await pau.page.locator('.slot input[value="08:30"]').isDisabled(), true); await pau.book({ when: `${days[0]} 16:00` }); assert.match((await pau.booked()).when, /4:00/);
  // Two a day, so now this day is full for everybody.
  const eva = customer(pau.page); await eva.page.goto(`${shop.customer}/book`); await eva.page.waitForSelector('.days .slot'); assert.equal(await eva.page.locator(`.slot input[value="${days[0]}"]`).isDisabled(), true); assert.match(await eva.page.locator('.slot', { has: eva.page.locator(`input[value="${days[0]}"]`) }).textContent(), /full/);
});

it('⛔ the driver moves it on their own page: until the owner has said yes the old time stands, a no is told, and the front desk sees the new one until it has taken note', async () => {
  await lola.page.click('text=Choose another time'); await lola.page.waitForSelector('dialog.sheet .days .slot'); await fits(lola.page, 'the sheet to move a booking'); await lola.page.click('dialog.sheet [aria-label="Close"]');
  const when = () => lola.page.textContent('.booked .when'), buttons = () => lola.page.locator('.booked .actions button').count();
  await lola.move(`${days[1]} 16:00`); assert.match(await lola.told('You asked for'), /4:00.*confirms it soon/); assert.match(await when(), /8:30/); assert.equal(await buttons(), 0, 'nothing can be sent twice');
  await shop.floor.answer('run_no'); await lola.later('did not confirm this'); assert.match(await when(), /8:30/); assert.equal(await buttons(), 2);
  // The owner says yes while the driver's finger is down: nothing is drawn anew under it, and the new time shows once it is up.
  const { page } = lola, { id } = (await anna.run('see-bookings', {})).rows.find((row) => row.plate === '1234 KLM'), at = async () => (await anna.see(id, 'see-booking')).facts.find((fact) => fact.name === 'when').value; let press; const pressed = new Promise((done) => { press = done; });
  await lola.move(`${days[1]} 16:00`); await page.route('**/offer', async (route) => { await pressed; await route.continue(); }); await shop.floor.answer('run_always'); for (const end = Date.now() + 20_000; await at() !== `${days[1]} 16:00` && Date.now() < end;) await page.waitForTimeout(200);
  const came = page.waitForResponse((reply) => reply.url().endsWith('/offer')); await page.clock.runFor(10_000); await page.hover('.booked .when'); await page.mouse.down(); press(); await (await came).finished(); await page.waitForTimeout(100); assert.match(await when(), /8:30/, 'nothing changes under a finger');
  await page.mouse.up(); await lola.told('has a new time'); assert.match(await when(), /4:00/); assert.equal(await page.locator('.told', { hasText: 'You asked for' }).count(), 0); await page.unroute('**/offer');
  // From here on they are allowed, and the next move counts at once.
  await shop.floor.always(true); await lola.move(`${days[2]} 08:30`); assert.match(await when(), /8:30/);
  await desk.bookings(); const card = cardOf('later', '1234 KLM').filter({ hasText: 'Lola Ruiz: Moved it to' }); await card.waitFor({ timeout: 20_000 }); await card.click(); await desk.page.locator('.asked button', { hasText: 'Seen' }).click(); await desk.page.waitForSelector('.asked', { state: 'detached' });
  assert.equal(await desk.page.locator('.thing button', { hasText: 'Take a picture' }).count(), 0, 'there is no car to take one of yet');
});

it('⛔ the front desk books in a car by phone, also at a time that is taken, but only when it says so', async () => {
  await desk.bookings(); await desk.page.goto(`${shop.staff}/#/auto-repair/book`); await desk.page.waitForSelector('#field-when .slot'); await desk.page.locator(`.slot input[value="${days[0]}"]`).check(); assert.equal(await desk.page.locator('.slot input[value="16:00"]').isDisabled(), true); await fits(desk.page, 'the form to book a car in', '.form-pane *');
  const id = await desk.book({ service: 'Oil and filter', anyway: true, when: `${days[0]} 16:00`, plate: '5521 mzb', customer_name: 'Marta Gil', customer_phone: '+34 600 555 666' }); const { facts, story } = await anna.see(id, 'see-booking'); assert.equal(facts.find((fact) => fact.name === 'when').value, `${days[0]} 16:00`); assert.equal(story[0].who, 'Anna');
});

it('⛔ one link: the car comes in, and the page that showed the booking shows how it is doing, then the price, and takes the yes', async () => {
  const { id } = (await anna.run('see-bookings', {})).rows.find((row) => row.plate === '1234 KLM'); await desk.booking(id); await desk.page.locator('.thing button', { hasText: 'The car is here' }).click(); await desk.page.waitForSelector('dialog.sheet'); await desk.fill({ mileage: '84200' }, 'dialog.sheet'); await desk.page.click('dialog.sheet .main');
  await desk.page.waitForFunction((id) => location.hash.includes(`/car/${id}`) && document.querySelector('.thing-top .chip.accent')?.textContent === 'Waiting for inspection', id); const { lines } = await anna.see(id); assert.deepEqual(lines.map((line) => [line.what, Number(line.price)]), [['Oil and filter', 89]]);
  await lola.page.reload(); await lola.page.waitForSelector('.way'); assert.equal(await lola.page.getAttribute('.way-bar', 'aria-label'), 'Step 1 of 5'); assert.match(await lola.page.textContent('.way'), /Your car is with us/); assert.equal(await lola.page.locator('.booked').count(), 0);
  await desk.action(id, 'Move to “Ready to quote”'); const link = await desk.send(id); assert.equal(link, lolas.link, 'the driver has it already');
  await lola.open(link); await lola.yes('Lola Ruiz'); await lola.told('Thank you'); await lola.page.waitForFunction(() => document.querySelector('.way-bar')?.getAttribute('aria-label') === 'Step 4 of 5'); assert.match(await lola.page.textContent('.way'), /We are working on your car/); await fits(lola.page, 'the driver’s page');
  for (const one of Object.values(devices)) assert.deepEqual(one.problems, []);
});
