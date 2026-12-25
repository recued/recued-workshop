/** What people see while the owner is asked first: in the shop, and behind a customer's link. The first run of each writing
 *  recipe waits for the owner, unless they allowed it when they turned it on, so every shop's first day has these. */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { makeDevice, signIn, untilTrue } from '../helpers/browser.mjs';
import { customer, hands } from '../../industries/auto-repair/test/hands.mjs';
import { makePerson, tap } from '../helpers/person.mjs';
import { REPAIR_SHOP, startShop } from '../helpers/shop.mjs';

let shop, anna, phone, ben, desk, cleo, theirs, cars = [], link;
const receive = async (plate) => (await anna.run('receive-car', { tap: tap(), plate, car: 'Seat Ibiza', customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222', wrong: 'Squeals.' })).id;
before(async () => {
  shop = await startShop({ ...REPAIR_SHOP, people: { ...REPAIR_SHOP.people, Cleo: REPAIR_SHOP.people.Anna } }); anna = await makePerson(shop, 'Anna'); await makePerson(shop, 'Ben');
  for (const plate of ['1111 ASK', '2222 ASK', '3333 ASK']) cars.push(await receive(plate));
  for (const what of ['Fit front pads', 'Fit rear pads']) await anna.run('save-line', { id: cars[2], tap: tap(), kind: 'work', what, hours: 1 });
  await anna.offer('quotation', 'send', { id: cars[2], seen: (await anna.see(cars[2])).revision, tap: tap() }); link = (await anna.offer('quotation', 'link', { id: cars[2] })).url;
  phone = makeDevice(); ben = hands(await signIn(phone, shop.staff, shop.floor.people.Ben.key, { name: 'Ben' }), shop.staff); desk = makeDevice({ size: 'desk' }); cleo = hands(await signIn(desk, shop.staff, shop.floor.people.Cleo.key, { name: 'Cleo' }), shop.staff); theirs = makeDevice({ engine: 'webkit' }); await theirs.open();
  // From here on the owner answers for themselves.
  await shop.floor.always(false);
});
after(async () => { await phone?.end(); await desk?.end(); await theirs?.end(); await shop?.stop(); });

const asks = async () => (await shop.floor.owner('notification.pending_asks')).asks;
const owner = (option) => shop.floor.answer(option);
const says = (page, text, where = '.note') => page.locator(where, { hasText: text }).first().waitFor({ timeout: 30_000 });
const move = async (id) => { await ben.open(id); await ben.page.locator('.thing button', { hasText: 'Move to “Ready to quote”' }).first().click(); await says(ben.page, 'The owner is asked the first time you do this'); };

describe('in the shop', () => {
  it('⛔ a tap waits for the owner’s yes, through a page that is closed and opened again, and then it is done', async () => {
    await move(cars[0]); await says(ben.page, 'Move to “Ready to quote”', '.banner'); await phone.kill(); ben = hands(await phone.open(shop.staff), shop.staff); await says(ben.page, 'Move to “Ready to quote”', '.banner');
    assert.equal((await anna.see(cars[0])).stage, 'received'); await owner('run_once'); await says(ben.page, '1111 ASK is now at'); await ben.page.waitForSelector('.banner', { state: 'detached' }); assert.equal((await anna.see(cars[0])).stage, 'inspected');
  });
  it('⛔ after a no, nothing was changed and the person is told', async () => {
    await move(cars[1]); await owner('run_no'); await says(ben.page, 'The owner said no.'); await ben.page.waitForSelector('.banner', { state: 'detached' }); assert.equal((await anna.see(cars[1])).stage, 'received');
  });
  it('⛔ the points of a checklist wait as long as the owner takes, and none is taken for refused', async () => {
    await ben.inspect(cars[1], { 'Front pads': ['Now', '2 mm', 'Worn down'], 'Rear pads': ['OK'] }); await untilTrue(ben.page, async () => (await shopApp.store.all('checks')).some((one) => one.held));
    // Long enough for the phone to ask several times whether there is an answer.
    await ben.page.waitForTimeout(12_000); assert.deepEqual(await ben.page.evaluate(async () => (await shopApp.store.all('checks')).map((one) => [one.args.point, one.held !== undefined, ['asked', 'waiting'].includes(one.state)]).sort()), [['Front pads', true, true], ['Rear pads', false, true]]); assert.equal((await asks()).length, 1, 'one question for both points');
    await owner('run_always'); await ben.sent(); assert.deepEqual((await anna.see(cars[1])).marks.map(({ point, mark, reading, note }) => [point, mark, reading || '', note || '']).sort(), [['Front pads', 'now', '2 mm', 'Worn down'], ['Rear pads', 'ok', '', '']]);
  });
});

/** Cleo has not received a car before, so the owner is asked about each of these. */
describe('in a form', () => {
  const ASKED = 'The owner is asked the first time you do this', car = (plate, customer_name) => ({ plate, car: 'Opel Corsa', customer_name, customer_phone: '+34 600 333 444', wrong: 'Smells of petrol.' });
  const typed = () => cleo.page.evaluate(() => Object.fromEntries(['plate', 'car', 'customer_name', 'customer_phone', 'wrong'].map((name) => [name, document.querySelector(`#field-${name}`)?.value])));
  const shows = (values) => cleo.page.waitForFunction((plate) => document.querySelector('.form-pane #field-plate')?.value === plate, values?.plate ?? '').then(async () => assert.deepEqual(await typed(), values ?? { plate: '', car: '', customer_name: '', customer_phone: '', wrong: '' }));
  const press = () => cleo.page.click('.form-end button'), send = async (values) => { await cleo.fill(values, '.form-pane'); await press(); };
  const fresh = async () => { await cleo.page.goto(`${shop.staff}/#/auto-repair/receive`); await shows(); }, plates = async () => (await anna.run('see-cars', {})).rows.map((row) => row.plate).filter((plate) => plate.endsWith('FRM')).sort();
  it('⛔ what is typed the moment the form opens stays, on a phone whose storage takes its time', async () => {
    await cleo.board(); await cleo.page.evaluate(() => { const { get } = shopApp.store; shopApp.store.get = async (...what) => { await new Promise((done) => { setTimeout(done, 1500); }); return get(...what); }; });
    await cleo.page.goto(`${shop.staff}/#/auto-repair/receive`); await cleo.page.click('.form-pane #field-plate'); await cleo.page.keyboard.type('9999 FRM'); await cleo.page.waitForTimeout(2000); assert.equal((await typed()).plate, '9999 FRM');
    await cleo.fill({ plate: '' }, '.form-pane'); await untilTrue(cleo.page, async () => (await shopApp.store.get('kept', 'form|auto-repair|receive')) === undefined, undefined, 15_000); await cleo.page.reload(); await shows();
  });
  it('⛔ the next car can be typed and sent while the owner is asked, and the yes to the first takes nothing away', async () => {
    const first = car('1111 FRM', 'Iván Paz'), next = car('2222 FRM', 'Rosa Gil');
    await fresh(); await send(first); await says(cleo.page, ASKED); await shows();
    await cleo.fill(next, '.form-pane'); await owner('run_once'); await says(cleo.page, '1111 FRM'); await shows(next); assert.deepEqual(await plates(), ['1111 FRM']);
    // Nothing else is typed after this one, so its page opens by itself.
    await press(); await says(cleo.page, ASKED); await owner('run_once'); await cleo.page.waitForFunction(() => document.querySelector('.thing-title')?.textContent.startsWith('2222 FRM')); assert.deepEqual(await plates(), ['1111 FRM', '2222 FRM']);
  });
  it('⛔ after a no, what was typed comes back, also to a page that was closed meanwhile, and can be sent again', async () => {
    const values = car('3333 FRM', 'Omar Sol');
    await fresh(); await send(values); await says(cleo.page, ASKED); await shows(); await desk.kill(); cleo = hands(await desk.open(shop.staff), shop.staff); await fresh();
    await owner('run_no'); await says(cleo.page, 'The owner said no.'); await shows(values); assert.deepEqual(await plates(), ['1111 FRM', '2222 FRM']);
    await press(); await says(cleo.page, ASKED); await owner('run_once'); await cleo.page.waitForFunction(() => document.querySelector('.thing-title')?.textContent.startsWith('3333 FRM')); assert.deepEqual(await plates(), ['1111 FRM', '2222 FRM', '3333 FRM']);
  });
  it('⛔ what comes back waits until the car being typed is sent', async () => {
    const refused = car('4444 FRM', 'Ana Mora'), next = car('5555 FRM', 'Leo Vidal');
    await fresh(); await send(refused); await says(cleo.page, ASKED); await shows(); await cleo.fill(next, '.form-pane'); await owner('run_no'); await says(cleo.page, 'The owner said no.'); await shows(next);
    await press(); await shows(refused); await owner('run_once'); await says(cleo.page, '5555 FRM'); await shows(refused); assert.deepEqual(await plates(), ['1111 FRM', '2222 FRM', '3333 FRM', '5555 FRM']);
    await cleo.fill({ plate: '', car: '', customer_name: '', customer_phone: '', wrong: '' }, '.form-pane');
  });
  it('⛔ what is typed over a car that is still on its way is another car', async () => {
    await shop.floor.always(true); const slow = car('6666 FRM', 'Eva Ríos'), next = car('7777 FRM', 'Eva Ríos');
    // The owner has said "Always" after this one, so the next two only take their time on the way.
    await fresh(); await send(slow); await cleo.page.waitForFunction(() => document.querySelector('.thing-title')?.textContent.startsWith('6666 FRM')); await shop.floor.always(false); await fresh();
    await cleo.page.route('**/api/run', async (route) => { await new Promise((done) => { setTimeout(done, 1500); }); await route.continue(); });
    await send(next); await cleo.fill({ plate: '8888 FRM' }, '.form-pane'); await says(cleo.page, '7777 FRM'); await shows({ ...next, plate: '8888 FRM' }); await cleo.page.unroute('**/api/run');
    await press(); await cleo.page.waitForFunction(() => document.querySelector('.thing-title')?.textContent.startsWith('8888 FRM')); assert.deepEqual((await plates()).slice(-3), ['6666 FRM', '7777 FRM', '8888 FRM']);
  });
});

describe('behind a customer’s link', () => {
  const buttons = () => theirs.page.locator('.offer-answer button').count(), HELD = 'Your answer is with the shop';
  it('⛔ the answer is shown as given while it waits, also when the page is opened again, and a no is told', async () => {
    const lola = customer(theirs.page); await lola.open(link); assert.equal(await buttons(), 2); await lola.leaveOut('Fit rear pads'); const total = await lola.total(); await lola.yes('Lola Ruiz'); await lola.told(HELD); assert.equal(await buttons(), 0);
    await theirs.page.reload(); await lola.told(HELD); assert.equal(await buttons(), 0); assert.equal(await lola.total(), total); assert.equal(await theirs.page.locator('.offer-lines .left-out', { hasText: 'Fit rear pads' }).count(), 1);
    assert.equal((await anna.see(cars[2])).stage, 'quoted'); await owner('run_no'); await lola.told('The shop did not take this answer. Please call them.'); assert.equal(await buttons(), 2);
  });
  it('⛔ given again, and with the owner’s yes, it counts, and the page says so by itself', async () => {
    const lola = customer(theirs.page); await lola.yes('Lola Ruiz'); await lola.told(HELD); await owner('run_once'); await lola.told('Thank you'); assert.equal(await buttons(), 0);
    const car = await anna.see(cars[2]); assert.equal(car.stage, 'approved'); assert.deepEqual(car.lines.map((line) => line.state).sort(), ['accepted', 'declined']); assert.equal((await asks()).length, 0);
  });
});
it('nothing went wrong in the pages', () => assert.deepEqual([...phone.problems, ...desk.problems, ...theirs.problems], []));
