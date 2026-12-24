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
  // An app that lost what waits knows nothing of it. The page stays, and goes on by itself once the owner has said yes.
  await lola.page.route('**/offer', (route) => route.fulfill({ json: { ok: false, why: 'link' } }), { times: 1 }); await shop.floor.answer('run_always'); await lola.later('You are booked.');
  lolas = await lola.booked(); assert.match(lolas.when, /8:30/); assert.match(await lola.page.textContent('.booked'), /Oil and filter · €89\.00.*It squeals/s);
});

it('⛔ somebody else had that time meanwhile: it is said, what was typed stays, and the next one works', async () => {
  // This page was opened before Lola booked, so it still shows the time as free. He comes back to it, and it looks for newer ones, but that takes long.
  let late, looks = 0; const old = new Promise((done) => { late = done; }); await pau.page.route('**/book/times', async (route) => {
    looks += 1; if (looks > 2) { await route.continue(); return; } if (looks === 2) { await route.abort(); return; } const given = await (await route.fetch()).json(); Object.assign(given.times.days.find((one) => one.day === days[0]), { full: [], left: 2 }); await old; await route.fulfill({ json: given });
  });
  // He is refused, and what is left cannot be read. Only then the list from before comes in. The time he had is not sent once more.
  await pau.comesBack(); await pau.book({ service: 'Brakes', when: `${days[0]} 08:30`, ...PAU }); await pau.refused('not free any more'); await pau.page.waitForSelector('.times:focus-within .retry');
  const came = pau.page.waitForResponse((reply) => reply.url().endsWith('/book/times')); late(); await (await came).finished(); await pau.page.waitForTimeout(100); await pau.page.click('.offer-answer .main'); await pau.refused('Day and time'); await pau.page.click('.times .retry');
  await pau.page.waitForSelector(`.days .slot input[value="${days[0]}"]:not(:checked)`); assert.equal(await pau.page.inputValue('#field-plate'), PAU.plate);
  assert.equal(await pau.page.textContent('.book-picked'), '', 'nor does the line beside the button say he still has it');
  await pau.page.locator(`.slot input[value="${days[0]}"]`).check(); assert.equal(await pau.page.locator('.slot input[value="08:30"]').isDisabled(), true);
  // The shop books it, and the answer is lost on the way. He loads the page anew, and it takes him to his booking. There is one.
  await pau.page.route('**/book', async (route) => { await route.fetch(); await route.abort(); }, { times: 1 }); await pau.book({ when: `${days[0]} 16:00` }); await pau.refused('does not answer now'); await pau.page.reload(); assert.match((await pau.booked()).when, /4:00/);
  assert.equal((await anna.run('see-bookings', {})).rows.filter((row) => row.plate === '8830 JTR').length, 1);
  // Two a day, so now this day is full for everybody.
  const eva = customer(pau.page); await eva.page.goto(`${shop.customer}/book`); await eva.page.waitForSelector('.days .slot'); assert.equal(await eva.page.locator(`.slot input[value="${days[0]}"]`).isDisabled(), true); assert.match(await eva.page.locator('.slot', { has: eva.page.locator(`input[value="${days[0]}"]`) }).textContent(), /full/);
  // She chooses another one and is called away, and somebody else books that. When she is back it is gone from the page, and what she typed is not.
  await eva.book({ service: 'Brakes', when: `${days[3]} 08:30`, plate: '7719 HHX' }); await eva.refused('Your name'); const headers = { origin: shop.customer, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
  assert.equal((await (await fetch(`${shop.customer}/book`, { method: 'POST', headers, body: JSON.stringify({ tap: 'somebody-else-0001', args: { when: `${days[3]} 08:30`, plate: '2040 BCD', customer_name: 'Iker Soto', customer_phone: '+34 600 777 888', wrong: 'It does not start.' } }) })).json()).ok, true);
  await eva.comesBack(); await eva.page.locator('.times .help', { hasText: 'not free any more' }).waitFor(); assert.deepEqual([await eva.page.inputValue('#field-plate'), await eva.page.locator('.choice :checked').count(), await eva.page.locator('.slot :checked').count(), await eva.page.textContent('.book-picked')], ['7719 HHX', 1, 0, '']);
});

it('⛔ the driver moves it on their own page: until the owner has said yes the old time stands, a no is told, and the front desk sees the new one until it has taken note', async () => {
  await lola.page.click('text=Choose another time'); await lola.page.waitForSelector('dialog.sheet .days .slot'); await fits(lola.page, 'the sheet to move a booking'); await lola.page.click('dialog.sheet [aria-label="Close"]');
  const when = () => lola.page.textContent('.booked .when'), buttons = () => lola.page.locator('.booked .actions button').count();
  await lola.move(`${days[1]} 16:00`); assert.match(await lola.told('You asked for'), /4:00.*confirms it soon/); assert.match(await when(), /8:30/); assert.equal(await buttons(), 0, 'nothing can be sent twice');
  await shop.floor.answer('run_no'); await lola.later('did not confirm this'); assert.match(await when(), /8:30/); assert.equal(await buttons(), 2);
  // The same for giving it back. What was said about the move is over by then.
  await lola.page.click('text=Cancel the booking'); await lola.page.click('dialog.sheet .main'); await lola.told('You asked to cancel this booking'); assert.equal(await buttons(), 0); assert.equal(await lola.page.locator('.told', { hasText: 'did not confirm this' }).count(), 0);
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
  // The desk moves it while her page still shows the time before. What she taps then changes nothing, and the page says why and shows the new time.
  assert.equal((await anna.run('change-booking', { id, seen: (await anna.see(id, 'see-booking')).revision, when: `${days[2]} 16:00` })).done, true); await lola.move(`${days[1]} 08:30`); await lola.told('has moved this booking meanwhile'); assert.match(await when(), /4:00/); assert.equal(await at(), `${days[2]} 16:00`);
});

it('⛔ the front desk books in a car by phone, also at a time that is taken, but only when it says so', async () => {
  await desk.bookings(); await desk.page.goto(`${shop.staff}/#/auto-repair/book`); await desk.page.waitForSelector('#field-when .slot'); await desk.page.locator(`.slot input[value="${days[0]}"]`).check(); assert.equal(await desk.page.locator('.slot input[value="16:00"]').isDisabled(), true); await fits(desk.page, 'the form to book a car in', '.form-pane *');
  const id = await desk.book({ service: 'Oil and filter', anyway: true, when: `${days[0]} 16:00`, plate: '5521 mzb', customer_name: 'Marta Gil', customer_phone: '+34 600 555 666' }); const { facts, story } = await anna.see(id, 'see-booking'); assert.equal(facts.find((fact) => fact.name === 'when').value, `${days[0]} 16:00`); assert.equal(story[0].who, 'Anna');
  // The shop stops offering that. A phone number is corrected all the same, and what the car is booked for stays, with its price.
  await shop.floor.ownerRuns('save-booking-service', { name: 'Oil and filter', off: 'yes' }); await desk.booking(id); await desk.page.locator('.thing button', { hasText: 'Correct details' }).click(); await desk.page.waitForSelector('dialog.sheet'); await desk.fill({ customer_phone: '+34 600 555 777' }, 'dialog.sheet');
  assert.equal(await desk.page.locator('dialog.sheet #field-service option:checked').textContent(), 'Oil and filter'); await desk.page.click('dialog.sheet .main'); await desk.page.waitForSelector('dialog.sheet', { state: 'detached' });
  const now = (await anna.see(id, 'see-booking')).facts; assert.deepEqual(['customer_phone', 'service', 'price'].map((name) => now.find((fact) => fact.name === name)?.value), ['+34 600 555 777', 'Oil and filter', '89.0000']);
});

it('⛔ one link: the car comes in, and the page that showed the booking shows how it is doing, then the price, and takes the yes', async () => {
  const { id } = (await anna.run('see-bookings', {})).rows.find((row) => row.plate === '1234 KLM'); await desk.booking(id); await desk.page.locator('.thing button', { hasText: 'The car is here' }).click(); await desk.page.waitForSelector('dialog.sheet'); await desk.fill({ mileage: '84200' }, 'dialog.sheet'); await desk.page.click('dialog.sheet .main');
  await desk.page.waitForFunction((id) => location.hash.includes(`/car/${id}`) && document.querySelector('.thing-top .chip.accent')?.textContent === 'Waiting for inspection', id); const { lines } = await anna.see(id); assert.deepEqual(lines.map((line) => [line.what, Number(line.total)]), [['Oil and filter', 89]]);
  await lola.page.reload(); await lola.page.waitForSelector('.way'); assert.equal(await lola.page.getAttribute('.way-bar', 'aria-label'), 'Step 1 of 5'); assert.match(await lola.page.textContent('.way'), /Your car is with us/); assert.equal(await lola.page.locator('.booked').count(), 0);
  await desk.action(id, 'Move to “Ready to quote”'); const link = await desk.send(id); assert.equal(link, lolas.link, 'the driver has it already');
  await lola.open(link);
  // She is asked whether she is sure, and meanwhile the page looks by itself and finds a newer version. Her no is for the one she has read.
  const answers = [], { offer } = (await (await fetch(`${link}/offer`)).json()).offer; await lola.page.route('**/answer', (route) => { answers.push(route.request().postDataJSON().offer); return route.fulfill({ json: { ok: true, answer: { done: false, why: 'newer', say: 'There is a new version.' } } }); });
  await lola.page.route('**/offer', async (route) => { const got = await (await route.fetch()).json(); await route.fulfill({ json: { ...got, offer: { ...got.offer, offer: 'a-newer-one' } } }); }); await lola.page.click('text=No, thank you'); const looked = lola.page.waitForResponse((reply) => reply.url().endsWith('/offer')); await lola.page.clock.runFor(120_000); await (await looked).finished();
  await lola.page.click('dialog.sheet .main'); await lola.told('There is a new version'); assert.deepEqual(answers, [offer]); for (const path of ['**/answer', '**/offer']) await lola.page.unroute(path); await lola.open(link);
  // The page looks by itself just before her yes, and the answer to that comes in long after it: what she sees then is still her yes.
  let late; const held = new Promise((done) => { late = done; }); await lola.page.route('**/offer', async (route) => { const response = await route.fetch(); await held; await route.fulfill({ response }); }, { times: 1 }); await lola.page.clock.runFor(120_000);
  // Her yes waits for the owner's word. Meanwhile the page says so, and asks for no answer any more.
  await shop.floor.always(false); await lola.yes('Lola Ruiz'); await lola.told('Your answer is with the shop'); await lola.page.waitForSelector('.way .lead', { state: 'detached', timeout: 8000 }); assert.equal(await lola.page.locator('.offer-answer').count(), 0);
  // The owner said no by mistake. She sends it again, and now the yes comes at once: what the page says last is what came of it.
  await shop.floor.answer('run_no'); await lola.later('did not take this answer'); await shop.floor.always(true); await lola.yes('Lola Ruiz'); await lola.told('Thank you'); await lola.page.waitForFunction(() => document.querySelector('.way-bar')?.getAttribute('aria-label') === 'Step 4 of 5'); const old = lola.page.waitForResponse((reply) => reply.url().endsWith('/offer')); late(); await (await old).finished(); await lola.page.waitForTimeout(100);
  assert.match(await lola.page.textContent('.way'), /We are working on your car/); await fits(lola.page, 'the driver’s page');
  await lola.page.click('text=Ask a question'); await lola.page.fill('dialog.sheet textarea', 'When? '.repeat(84)); await lola.refused('No more than 500 characters'); await lola.page.click('dialog.sheet [aria-label="Close"]');
  for (const one of Object.values(devices)) assert.deepEqual(one.problems, []);
});
