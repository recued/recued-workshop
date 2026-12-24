/** A made-up day with ten cars, on the screens people use. Among them a changed quotation, a declined
 *  line, extra work found during the repair, a visit cancelled after a part was ordered, and a fault that comes back. Two
 *  mechanics, a desk and the wall work at the same time; the drivers answer on phones of their own. Nobody in it exists.
 *
 *  The owner allows the recipes when they turn them on, and is not there after that: a question would stop the day, since
 *  nobody answers one. That evening a new version of the pack comes in, they answer once, and the next day asks nothing. */
import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import { makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { customer, hands } from './hands.mjs';
import { makePerson } from '../../../test/helpers/person.mjs';
import { REPAIR_SHOP, startShop } from '../../../test/helpers/shop.mjs';

const { Anna, Ben } = REPAIR_SHOP.people, plan = { ...REPAIR_SHOP, always: false, people: { ...REPAIR_SHOP.people, Cara: Ben, Wall: ['see-cars'] } };
const driver = (customer_name, wrong, more = {}) => ({ customer_name, customer_phone: '+34 600 111 222', wrong, ...more });
let shop, anna, desk, ben, cara, wall, devices, id = {}, link = {};
before(async () => {
  shop = await startShop(plan); for (const name of ['Anna', 'Ben', 'Cara', 'Page']) assert.ok((await shop.floor.allowAhead(name)).length > 0, name);
  anna = await makePerson(shop, 'Anna');
  devices = { desk: makeDevice({ size: 'desk' }), ben: makeDevice(), cara: makeDevice({ engine: 'webkit' }), wall: makeDevice({ size: 'wall' }), driver: makeDevice({ engine: 'webkit' }), other: makeDevice() };
  [desk, ben, cara] = [['desk', 'Anna'], ['ben', 'Ben'], ['cara', 'Cara']].map(([device, name]) => [devices[device], name]);
  desk = hands(await signIn(...[desk[0], shop.staff, shop.floor.people.Anna.key, { name: 'Anna' }]), shop.staff); ben = hands(await signIn(ben[0], shop.staff, shop.floor.people.Ben.key, { name: 'Ben' }), shop.staff); cara = hands(await signIn(cara[0], shop.staff, shop.floor.people.Cara.key, { name: 'Cara' }), shop.staff);
  wall = await signIn(devices.wall, shop.staff, shop.floor.people.Wall.key); await devices.driver.open(); await devices.other.open();
});
after(async () => { for (const one of Object.values(devices ?? {})) await one.end(); await shop?.stop(); });

const see = (car) => anna.see(id[car]), states = async (car) => Object.fromEntries((await see(car)).lines.map((line) => [line.what, line.state]));
/** A driver opens their link on a phone, leaves out what they do not want, and says yes. */
const saysYes = async (phone, car, name, { leave = [] } = {}) => { const one = customer(phone.page); await one.open(link[car]); for (const what of leave) await one.leaveOut(what); const total = await one.total(); await one.yes(name); await one.told('Thank you'); return total; };
const onWall = (car, stage) => wall.locator(`.column[data-stage="${stage}"] .card`, { hasText: car }).waitFor({ timeout: 20_000 });

it('the morning: seven cars come in while two mechanics start on the first ones', async () => {
  id.ibiza = await desk.receive({ plate: '1234 klm', car: 'Seat Ibiza, white', mileage: '84200', ...driver('Lola Ruiz', 'Squeals when braking, more when it is cold.') });
  id.clio = await desk.receive({ plate: '8830 JTR', car: 'Renault Clio, blue', ...driver('Pau Vidal', 'Yearly service.') });
  const received = (async () => {
    id.duster = await desk.receive({ plate: '5521 MZB', car: 'Dacia Duster, grey', ...driver('Marta Gil', 'The engine light comes on on the motorway.') });
    id.focus = await desk.receive({ plate: '0417 HGF', car: 'Ford Focus, black', ...driver('Omar Haddad', 'The clutch slips.', { deposit: '50' }) });
    id.golf = await desk.receive({ plate: '7702 LPD', car: 'VW Golf, red', ...driver('Ines Prat', 'Pulls to the left.') });
    id.panda = await desk.receive({ plate: '3310 BCN', car: 'Fiat Panda, green', ...driver('Jordi Mas', 'The left headlight is out.') });
    id.yaris = await desk.receive({ plate: '6045 TRS', car: 'Toyota Yaris, silver', ...driver('Aina Soler', 'The air conditioning smells.') });
  })();
  await Promise.all([received,
    (async () => { await ben.inspect(id.ibiza, { 'Front pads': ['Now', '2 mm', 'Worn down on the left'], 'Rear pads': ['Soon', '4 mm'], 'Front discs': ['OK'], Leaks: ['OK'] }); await ben.film('Front pads', 3); await ben.photo('Rear pads'); await ben.inspected(); })(),
    (async () => { await cara.inspect(id.clio, { 'Engine oil': ['Now', '', 'Black, over a year old'], 'Air filter': ['Now', '', 'Full of leaves'], Coolant: ['OK'], Battery: ['OK', '12.6 V'] }); await cara.photo('Air filter'); await cara.inspected(); })()]);
  assert.deepEqual([(await see('ibiza')).stage, (await see('clio')).stage, (await see('yaris')).stage], ['inspected', 'inspected', 'received']); await Promise.all([onWall('1234 KLM', 'inspected'), onWall('6045 TRS', 'received')]);
});

it('⛔ a declined line: the driver wants the front pads and not the rear ones', async () => {
  await desk.line(id.ibiza, 'Work', { what: 'Fit front pads', hours: '1.5' }, { from: 'Front pads' }); await desk.line(id.ibiza, 'Part', { what: 'Front pads', part: 'BP-1234', price: '80' }); await desk.line(id.ibiza, 'Part', { what: 'Rear pads', price: '60' }, { from: 'Rear pads' });
  const inspecting = (async () => { await ben.inspect(id.duster, { Battery: ['OK', '12.4 V'], Belts: ['Now', '', 'Cracked'] }); await ben.inspected(); await ben.inspect(id.focus, { Leaks: ['Now', '', 'Oil at the gearbox'] }); await ben.inspected(); })();
  link.ibiza = await desk.send(id.ibiza, 'The front pads cannot wait. The rear ones can, until summer.'); assert.equal(await saysYes(devices.driver, 'ibiza', 'Lola Ruiz', { leave: ['Rear pads'] }), '€205.70');
  await onWall('1234 KLM', 'approved'); assert.deepEqual(await states('ibiza'), { 'Fit front pads': 'accepted', 'Front pads': 'accepted', 'Rear pads': 'declined' }); await inspecting;
});

it('⛔ a changed quotation: the filter costs less than thought, and the yes is to the new price', async () => {
  await desk.line(id.clio, 'Work', { what: 'Yearly service', hours: '2' }); await desk.line(id.clio, 'Part', { what: 'Air filter', price: '35' }, { from: 'Air filter' }); link.clio = await desk.send(id.clio);
  const pau = customer(devices.other.page); await pau.open(link.clio); assert.equal(await pau.total(), '€187.55');
  await desk.reprice(id.clio, 'Air filter', '22'); assert.equal(await desk.send(id.clio, 'We found the filter for less.'), link.clio); await pau.page.reload(); await pau.page.waitForSelector('.offer-lines'); assert.equal(await pau.total(), '€171.82'); await pau.yes('Pau Vidal'); await pau.told('Thank you');
  const { offers, stage } = await see('clio'); assert.equal(stage, 'approved'); assert.deepEqual(offers.map(({ version, state, total }) => [version, state, Number(total)]), [[2, 'accepted', 171.82], [1, 'replaced', 187.55]]);
});

it('three more quotations: a question first, a yes by phone, and a no', async () => {
  await cara.inspect(id.golf, { 'Front left tyre': ['Now', '1.2 mm', 'Worn on the inside'] }); await cara.photo('Front left tyre'); await cara.inspected(); await Promise.all([ben.action(id.panda, 'Move to “Ready to quote”'), cara.action(id.yaris, 'Move to “Ready to quote”')]);
  await desk.line(id.golf, 'Part', { what: 'Front tyres', price: '70', quantity: '2' }, { from: 'Front left tyre' }); await desk.line(id.golf, 'Work', { what: 'Fit and align', hours: '1' }); link.golf = await desk.send(id.golf);
  const ines = customer(devices.driver.page); await ines.open(link.golf); await ines.ask('Can you fit them before Friday?');
  await desk.open(id.golf); await desk.page.locator('.asked', { hasText: 'before Friday' }).waitFor({ timeout: 20_000 }); await desk.page.locator('.asked button', { hasText: 'Answered' }).click(); await desk.page.waitForSelector('.asked', { state: 'detached' });
  await ines.yes('Ines Prat'); await ines.told('Thank you'); assert.equal((await see('golf')).stage, 'approved');
  await desk.line(id.panda, 'Part', { what: 'Headlight bulb', price: '12' }); await desk.send(id.panda); await desk.record(id.panda, { how: 'by phone' }); const panda = await see('panda'); assert.deepEqual([panda.stage, panda.offers[0].how, panda.offers[0].state], ['approved', 'by phone', 'accepted']); assert.match(panda.story[0].what + panda.story[1].what, /by phone/);
  await desk.line(id.yaris, 'Work', { what: 'Clean the air conditioning', hours: '1.5' }); link.yaris = await desk.send(id.yaris); const aina = customer(devices.other.page); await aina.open(link.yaris); await aina.no(); await aina.told('The shop will be in touch'); assert.deepEqual([(await see('yaris')).stage, await states('yaris')], ['quoted', { 'Clean the air conditioning': 'declined' }]);
  // It stays among those that wait for an answer until somebody acts, so its card says that there is one.
  await desk.board(); const chips = (plate) => desk.page.locator('.column[data-stage="quoted"] .card', { hasText: plate }).locator('.chip', { hasText: 'The driver said no' }); await chips('6045 TRS').waitFor({ timeout: 20_000 }); await desk.open(id.yaris); await desk.page.locator('.thing-top .chip', { hasText: 'The driver said no' }).waitFor();
});

it('⛔ cancelled after a part was ordered: the part and the deposit are answered for first', async () => {
  await desk.line(id.focus, 'Part', { what: 'Clutch kit', part: 'CK-77', price: '190' }, { from: 'Leaks' }); await desk.line(id.focus, 'Work', { what: 'Fit the clutch', hours: '5' }); link.focus = await desk.send(id.focus); await saysYes(devices.other, 'focus', 'Omar Haddad'); await desk.step(id.focus, 'Clutch kit', 'Ordered'); assert.equal((await states('focus'))['Clutch kit'], 'ordered');
  // The driver sells the car and calls it off.
  const cancel = async (values) => { await desk.open(id.focus); await desk.page.locator('.quiet-actions button', { hasText: 'Cancel the visit' }).click(); await desk.page.waitForSelector('dialog.sheet'); await desk.fill(values, 'dialog.sheet'); await desk.page.click('dialog.sheet .main'); };
  await cancel({ reason: 'Sold the car' }); assert.match(await desk.refused('deposit'), /Say whether it was given back or kept/); await desk.page.click('dialog.sheet header button');
  await cancel({ reason: 'Sold the car', deposit: 'given back' }); assert.match(await desk.refused('A part was ordered'), /sent back or kept, then cancel/); await desk.page.click('dialog.sheet header button');
  await desk.step(id.focus, 'Clutch kit', 'Sent back'); await cancel({ reason: 'Sold the car', deposit: 'given back' }); await desk.page.waitForSelector('dialog.sheet', { state: 'detached' });
  const focus = await see('focus'); assert.equal(focus.closed, true); assert.match(focus.story[0].what, /Cancelled the visit: Sold the car/); assert.equal((await states('focus'))['Clutch kit'], 'returned');
  await wall.locator('.card', { hasText: '0417 HGF' }).waitFor({ state: 'detached', timeout: 20_000 }); const omar = customer(devices.other.page); await omar.open(link.focus); await omar.told('This visit was cancelled'); assert.equal(await omar.page.locator('.offer-answer').count(), 0);
});

it('⛔ extra work found during the repair goes to the driver by itself, while the agreed work goes on', async () => {
  await desk.line(id.duster, 'Part', { what: 'Drive belt', price: '45' }, { from: 'Belts' }); await desk.line(id.duster, 'Work', { what: 'Fit the belt', hours: '1' }); link.duster = await desk.send(id.duster); assert.equal(await saysYes(devices.driver, 'duster', 'Marta Gil'), '€127.05');
  await cara.inspect(id.duster, { Exhaust: ['Now', '', 'Broken at the clamp'] }); await cara.photo('Exhaust'); await cara.sent(); await desk.line(id.duster, 'Part', { what: 'Exhaust clamp', price: '18' }, { from: 'Exhaust' }); assert.equal(await desk.send(id.duster, 'We found this under the car.'), link.duster);
  assert.equal((await see('duster')).stage, 'approved'); assert.equal((await states('duster'))['Exhaust clamp'], 'offered'); await ben.step(id.duster, 'Drive belt', 'Done');
  // Nobody hands the car over, or calls it ready, while the driver still has something to answer.
  await desk.open(id.duster); await desk.page.locator('.actions button', { hasText: 'Move to “Ready to collect”' }).click(); await desk.refused('quotation they have not answered');
  assert.equal(await saysYes(devices.driver, 'duster', 'Marta Gil'), '€21.78'); const { facts } = await see('duster'); assert.equal(Number(facts.find((fact) => fact.name === 'agreed_total').value), 148.83);
});

it('the afternoon: work is done, cars go home, two more come in', async () => {
  await Promise.all([(async () => { await ben.step(id.ibiza, 'Fit front pads', 'Done'); await ben.action(id.ibiza, 'Move to “Ready to collect”'); await ben.action(id.panda, 'Move to “Ready to collect”'); })(), (async () => { await cara.action(id.clio, 'Move to “Ready to collect”'); await cara.action(id.duster, 'Move to “Ready to collect”'); })()]);
  for (const car of ['ibiza', 'clio', 'duster', 'panda']) await desk.action(id[car], 'Hand over', {}); await desk.action(id.yaris, 'Move to another stage', { stage: 'ready' }); await desk.action(id.yaris, 'Hand over', { mileage: '40100' });
  assert.deepEqual(await states('ibiza'), { 'Fit front pads': 'done', 'Front pads': 'done', 'Rear pads': 'declined' }); assert.deepEqual(await states('yaris'), { 'Clean the air conditioning': 'declined' });
  id.corsa = await desk.receive({ plate: '1199 VLC', car: 'Opel Corsa, yellow', ...driver('Nil Costa', 'Noise from the back.') }); await cara.inspect(id.corsa, { Suspension: ['Now', '', 'Rear left damper leaks'] }); await cara.inspected(); id.rio = await desk.receive({ plate: '4488 GRN', car: 'Kia Rio, white', ...driver('Rosa Blanc', 'Will not start.') });
});

it('⛔ a fault that comes back: the car is known, with what was done and what the driver said no to', async () => {
  id.again = await desk.receive({ plate: '1234 KLM', car: 'Seat Ibiza, white', ...driver('Lola Ruiz', 'It squeals again.') }); assert.notEqual(id.again, id.ibiza);
  await ben.open(id.again); const before = await ben.page.locator('section', { has: ben.page.locator('h2', { hasText: 'Here before' }) }).textContent();
  assert.match(before, /Squeals when braking/); assert.match(before, /Done before: Fit front pads/); assert.match(before, /Said no to: Rear pads/);
  // What they said no to last time is one tap away.
  await ben.inspect(id.again, { 'Rear pads': ['Now', '1 mm', 'Down to the metal'] }); await ben.inspected(); await desk.line(id.again, 'Part', { what: 'Rear pads', price: '60' }, { from: '72.60' }); link.again = await desk.send(id.again); assert.notEqual(link.again, link.ibiza, 'a visit of its own, with a link of its own');
  assert.equal(await saysYes(devices.driver, 'again', 'Lola Ruiz'), '€72.60'); const old = customer(devices.other.page); await old.open(link.ibiza); await old.told('This is finished');
});

it('at the end of the day the board has what is still there, every change has a name, and no page went wrong', async () => {
  const left = { received: ['4488 GRN'], inspected: ['1199 VLC'], quoted: [], approved: ['1234 KLM', '7702 LPD'], ready: [] };
  // Each screen shows it once it has read the board again, which takes it a few seconds.
  const shows = (page) => page.evaluate((stages) => Object.fromEntries(stages.map((stage) => [stage, [...document.querySelectorAll(`.column[data-stage="${stage}"] .card strong`)].map((one) => one.textContent.trim()).filter((text) => /\d{4}/.test(text)).sort()])), Object.keys(left));
  for (const page of [wall, (await desk.board(), desk.page)]) { for (const end = Date.now() + 30_000; Date.now() < end && JSON.stringify(await shows(page)) !== JSON.stringify(left);) await page.waitForTimeout(250); assert.deepEqual(await shows(page), left, page === wall ? 'on the wall' : 'on the desk'); }
  const [table] = await shop.floor.ownerRuns('list-staff-changes'), text = JSON.stringify(table); for (const name of ['Anna', 'Ben', 'Cara', 'Lola Ruiz']) assert.ok(text.includes(name), name);
  for (const car of Object.keys(id)) for (const { who, what, at } of (await see(car)).story) assert.ok(who && what && at, `${car}: ${JSON.stringify({ who, what, at })}`);
  assert.deepEqual(Object.entries(devices).flatMap(([name, one]) => one.problems.map((problem) => `${name}: ${problem}`)), []); assert.deepEqual(await shop.floor.asks(), []);
});

it('⛔ an update that evening asks the owner once, for everyone, and the next day asks nothing', async () => {
  await shop.floor.update('auto-repair'); const [ask, ...more] = await shop.floor.asks(); assert.deepEqual(more, []);
  assert.match(ask.title, /^The Auto Repair update changes \d+ recipes that run without asking you$/); assert.match(ask.text, /^Anna, Page and 2 others run these \d+ recipes without asking you\. The Auto Repair update changes them\./);
  assert.deepEqual(ask.options.map((option) => option.label), ['Keep letting them run', 'Ask me again']); await shop.floor.owner('notification.submitAnswer', { ask_id: ask.ask_id, option_id: ask.options[0].id });
  id.leaf = await desk.receive({ plate: '9067 TNK', car: 'Nissan Leaf, blue', ...driver('Vera Lis', 'A rattle at the front.') }); await ben.inspect(id.leaf, { 'Front pads': ['Now', '2 mm', 'Worn down'] }); await ben.photo('Front pads'); await ben.inspected();
  await desk.line(id.leaf, 'Part', { what: 'Front pads', price: '80' }, { from: 'Front pads' }); link.leaf = await desk.send(id.leaf); assert.equal(await saysYes(devices.driver, 'leaf', 'Vera Lis'), '€96.80');
  await cara.action(id.leaf, 'Move to “Ready to collect”'); await desk.action(id.leaf, 'Hand over', {}); assert.equal((await see('leaf')).closed, true); assert.deepEqual(await shop.floor.asks(), []);
});
