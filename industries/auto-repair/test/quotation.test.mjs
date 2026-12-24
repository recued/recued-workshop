/** The quotation, on the screens people use, against a real Recued: the customer chooses and says yes, an old price
 *  counts for nothing, extra work needs its own yes, two people at one car, and a key that is turned off. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { makeDevice, makeNetwork, signIn } from '../../../test/helpers/browser.mjs';
import { customer, hands } from './hands.mjs';
import { makePerson, tap } from '../../../test/helpers/person.mjs';
import { REPAIR_SHOP, startShop } from '../../../test/helpers/shop.mjs';
import { PRICES } from '../usual.mjs';

const plan = { ...REPAIR_SHOP, mailbox: 'taller', runs: [['set-repair-shop-rates', { ...REPAIR_SHOP.runs[0][1], mailbox: 'taller' }]], people: { ...REPAIR_SHOP.people, Anna: [...REPAIR_SHOP.people.Anna, 'put-in-customer-words', 'email-quotation'], Ben: [...REPAIR_SHOP.people.Ben, 'change-car-picture'], Cara: REPAIR_SHOP.people.Ben } };
const DRIVER = { customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222', customer_email: 'lola@elsewhere.example' };
let shop, network, anna, mate, desk, ben, cara, lola, devices;
/** The page's own answer to a link, without a browser. */
const answer = async (link, body) => { for (;;) { const got = await (await fetch(`${link}/answer`, { method: 'POST', headers: { 'content-type': 'application/json', origin: new URL(link).origin, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) })).json(); if (!got.asked) return got; await new Promise((done) => setTimeout(done, 800)); } };
const offerAt = async (link) => (await (await fetch(`${link}/offer`)).json()).offer;
/** A car with its quotation sent, by calls: for the tests that begin after that. */
const quoted = async (plate) => {
  const { id } = await anna.run('receive-car', { tap: tap(), plate, car: 'Seat Ibiza, white', ...DRIVER, wrong: 'Squeals when braking.' });
  for (const line of [{ kind: 'work', what: 'Fit front pads', hours: 1.5 }, { kind: 'part', what: 'Front pads', price: 80 }, { kind: 'part', what: 'Wiper blades', price: 20, quantity: 2 }]) await anna.run('save-line', { id, tap: tap(), ...line });
  await anna.run('move-car', { id, seen: (await anna.see(id)).revision, stage: 'inspected' });
  await anna.offer('quotation', 'send', { id, seen: (await anna.see(id)).revision, tap: tap() });
  return { id, link: (await anna.offer('quotation', 'link', { id })).url };
};

before(async () => {
  shop = await startShop(plan); network = await makeNetwork(shop.app.ports.staff); anna = await makePerson(shop, 'Anna'); mate = await makePerson(shop, 'Ben'); await makePerson(shop, 'Cara');
  // Once for each recipe the owner says "Always", so what follows is a day like any other.
  const { link } = await quoted('0000 AAA'), offer = await offerAt(link); assert.equal((await answer(link, { offer: offer.offer, yes: true, name: 'Someone', chosen: offer.lines.map((line) => line.id), total: '254.10' })).answer?.done, true);
  devices = { desk: makeDevice({ size: 'desk' }), ben: makeDevice(), cara: makeDevice({ engine: 'webkit' }), lola: makeDevice({ engine: 'webkit' }) };
  desk = hands(await signIn(devices.desk, shop.staff, shop.floor.people.Anna.key, { name: 'Anna' }), shop.staff);
  ben = hands(await signIn(devices.ben, network.url, shop.floor.people.Ben.key, { name: 'Ben' }), network.url);
  cara = hands(await signIn(devices.cara, shop.staff, shop.floor.people.Cara.key, { name: 'Cara' }), shop.staff);
  lola = customer(await devices.lola.open());
});
after(async () => { for (const one of Object.values(devices ?? {})) await one.end(); network?.stop(); await shop?.stop(); });

describe('a quotation, on the screens people use', () => {
  let id, link;
  it('⛔ the customer plays the video, leaves out a line, sees the total change and says yes; the desk sees it within five seconds, and the car has moved on', async () => {
    id = await desk.receive({ plate: '1234 KLM', car: 'Seat Ibiza, white', ...DRIVER, wrong: 'Squeals when braking.', mileage: '84200' });
    await ben.inspect(id, { 'Front pads': ['Now', '2 mm', 'Worn down on the left'], 'Front discs': ['OK'], Leaks: ['OK'] }); await ben.film('Front pads', 4); await ben.inspected();
    await desk.line(id, 'Work', { what: 'Fit front pads', hours: '1.5' }, { from: 'Front pads' }); await desk.line(id, 'Part', { what: 'Front pads', part: 'BP-1234', price: '80' }); await desk.line(id, 'Part', { what: 'Wiper blades', price: '20', quantity: '2' });
    link = await desk.send(id, 'The pads are down to 2 mm. The video shows it.');
    await lola.open(link); assert.match(await lola.page.textContent('.offer-note'), /The video shows it/);
    // The video the mechanic took of that point goes along without anyone looking for it.
    await lola.page.locator('.offer .thumb', { has: lola.page.locator('.thumb-play') }).click(); await lola.page.waitForFunction(() => { const video = document.querySelector('dialog.sheet video'); return video && video.videoWidth > 0 && video.currentTime > 1; }); await lola.page.click('dialog.sheet header button');
    assert.equal(await lola.total(), '€254.10'); await lola.leaveOut('Wiper blades'); assert.equal(await lola.total(), '€205.70'); assert.match(await lola.page.textContent('.offer'), /including €35\.70 VAT/);
    // A yes needs a name, and the shop hears nothing before it has one.
    await lola.yes(); assert.match(await lola.page.textContent('.note'), /Your name/);
    await desk.board(); const card = desk.page.locator('.column[data-stage="approved"] .card', { hasText: '1234 KLM' }); assert.equal(await card.count(), 0);
    const from = Date.now(); await lola.yes('Lola Ruiz'); await card.waitFor({ timeout: 20_000 }); const took = Date.now() - from; assert.ok(took < 5000, `the desk saw it after ${took} ms`);
    await lola.told('Thank you');
    const car = await anna.see(id); assert.equal(car.stage, 'approved'); assert.deepEqual(car.lines.map((line) => [line.what, line.state]), [['Fit front pads', 'accepted'], ['Front pads', 'accepted'], ['Wiper blades', 'declined']]);
    assert.equal(car.offers[0].answered_by, 'Lola Ruiz'); assert.equal(car.offers[0].how, 'on the page'); assert.equal(Number(car.offers[0].chosen_total), 205.7);
  });

  it('⛔ extra work found later needs a yes of its own: the earlier yes does not release it', async () => {
    await ben.inspect(id, { 'Brake fluid': ['Now', '4 % water'] }); await ben.sent(); await desk.line(id, 'Work', { what: 'Change the brake fluid', hours: '0.5', price: '60' }, { from: 'Brake fluid' });
    let car = await anna.see(id); assert.equal(car.lines.at(-1).state, 'open'); assert.equal(await desk.page.locator('.line', { hasText: 'Change the brake fluid' }).locator('button', { hasText: 'Done' }).count(), 0, 'nobody can mark it as done');
    const same = await desk.send(id, 'We found this while the wheels were off.'); assert.equal(same, link, 'the link stays the same');
    car = await anna.see(id); assert.equal(car.stage, 'approved', 'the agreed work goes on'); assert.equal(Number(car.facts.find((fact) => fact.name === 'agreed_total').value), 205.7);
    await lola.page.reload(); await lola.page.waitForSelector('.offer-lines'); assert.deepEqual(await lola.page.locator('.offer-lines li .offer-what').allTextContents(), ['Change the brake fluid']); await lola.told('on top of what you already agreed to'); assert.equal(await lola.total(), '€36.30');
    await lola.yes('Lola Ruiz'); await lola.told('Thank you');
    car = await anna.see(id); assert.equal(car.lines.at(-1).state, 'accepted'); assert.equal(Number(car.facts.find((fact) => fact.name === 'agreed_total').value), 242);
  });
});

describe('a price that changed after the link was opened', () => {
  it('⛔ a yes to the old price does nothing, and the customer is told why; the new one comes at the same link', async () => {
    const { id, link } = await quoted('3333 PPP'); await lola.open(link); assert.equal(await lola.total(), '€254.10');
    await desk.reprice(id, 'Front pads', '95'); await lola.yes('Lola Ruiz'); await lola.told('The shop is changing this quotation. Nothing was kept');
    assert.deepEqual([(await anna.see(id)).stage, (await anna.see(id)).agreed], ['quoted', null]);
    assert.equal(await desk.send(id), link);
    // The page looks again by itself while the shop is changing it.
    await lola.page.waitForFunction(() => document.querySelector('.offer-sum')?.textContent === '€272.25', undefined, { timeout: 30_000 });
    await lola.yes('Lola Ruiz'); await lola.told('Thank you'); const car = await anna.see(id); assert.equal(car.stage, 'approved'); assert.equal(Number(car.offers[0].chosen_total), 272.25); assert.deepEqual(car.offers.map((offer) => offer.state), ['accepted', 'replaced']);
  });
  it('⛔ changed and sent again behind an open page: a yes is refused, and the page shows the new one', async () => {
    const { id, link } = await quoted('4444 QQQ'); await lola.open(link); await desk.reprice(id, 'Front pads', '70'); await desk.send(id);
    assert.equal(await lola.total(), '€254.10', 'the open page still shows the old one'); await lola.yes('Lola Ruiz'); await lola.told('The shop has sent a newer quotation. Nothing was kept from this one');
    assert.equal(await lola.total(), '€242.00'); assert.equal((await anna.see(id)).stage, 'quoted'); await lola.no(); await lola.told('The shop will be in touch'); assert.deepEqual((await anna.see(id)).lines.map((line) => line.state), ['declined', 'declined', 'declined']);
  });
});

describe('two people at one car', () => {
  const move = (one) => one.page.locator('.actions button', { hasText: 'Move to “Ready to quote”' }).click(), first = (one) => one.page.locator('dialog.sheet h2', { hasText: 'was first' });
  const readIt = async (one) => { await one.page.click('dialog.sheet[aria-label$="was first"] .main'); await first(one).waitFor({ state: 'detached' }); };
  const correct = async (one, id, wrong) => { await one.open(id); await one.page.locator('.quiet-actions button', { hasText: 'Correct details' }).click(); await one.page.fill('dialog.sheet #field-wrong', wrong); };
  it('⛔ both change it at once: one succeeds, and the other reads who was first', async () => {
    const { id } = await anna.run('receive-car', { tap: tap(), plate: '5555 TWO', car: 'Renault Clio', ...DRIVER, wrong: 'Rattles.' });
    await ben.open(id); await correct(desk, id, 'Rattles, only when cold.'); await Promise.all([move(ben), desk.page.click('dialog.sheet .main')]);
    await Promise.race([first(ben).waitFor(), first(desk).waitFor()]); const told = [await first(ben).count(), await first(desk).count()]; assert.equal(told[0] + told[1], 1, 'one of them, and only one');
    const { stage, text: wrong, story } = await anna.see(id), [loser, winner] = told[0] === 1 ? [ben, 'Anna'] : [desk, 'Ben'];
    assert.equal(await first(loser).textContent(), `${winner} was first`); assert.equal(story[0].who, winner);
    assert.deepEqual([stage, wrong], winner === 'Ben' ? ['inspected', 'Rattles.'] : ['received', 'Rattles, only when cold.'], 'only the first change is there');
    await readIt(loser); if (loser === desk) { assert.equal(await desk.page.inputValue('dialog.sheet #field-wrong'), 'Rattles, only when cold.'); await desk.page.click('dialog.sheet header button'); }
    for (const { page } of [ben, desk]) await page.waitForSelector('dialog.sheet', { state: 'detached' });
  });
  it('⛔ someone was first while a person typed: what they typed stays, and goes on top of what the other did', async () => {
    const { id } = await anna.run('receive-car', { tap: tap(), plate: '5656 TYP', car: 'Renault Clio', ...DRIVER, wrong: 'Rattles.' });
    await correct(desk, id, 'Rattles, only when cold, for the first ten minutes.'); await ben.open(id); await move(ben); await ben.page.waitForFunction(() => document.querySelector('.thing-top .chip.accent')?.textContent === 'Ready to quote');
    await desk.page.click('dialog.sheet .main'); await first(desk).waitFor(); assert.match(await desk.page.locator('dialog.sheet[aria-label$="was first"]').textContent(), /^Ben was firstMoved it to/, JSON.stringify((await anna.see(id)).story)); await readIt(desk);
    assert.equal(await desk.page.inputValue('dialog.sheet #field-wrong'), 'Rattles, only when cold, for the first ten minutes.'); await desk.page.click('dialog.sheet .main'); await desk.page.waitForSelector('dialog.sheet', { state: 'detached' });
    const { stage, text } = await anna.see(id); assert.deepEqual([stage, text], ['inspected', 'Rattles, only when cold, for the first ten minutes.']);
    // The same for the word that goes along with a quotation.
    await anna.run('save-line', { id, tap: tap(), kind: 'work', what: 'Find the rattle', hours: 1 }); await desk.quotation(id); await desk.page.click('text=Send the quotation'); await desk.page.fill('#offer-note', 'It is the exhaust, we think.');
    await ben.page.waitForSelector('text=Rattles, only when cold, for the first ten minutes.'); await ben.page.locator('.quiet-actions button', { hasText: 'Move to another stage' }).click(); await ben.page.selectOption('dialog.sheet #field-stage', 'received'); await ben.page.click('dialog.sheet .main'); await ben.page.waitForSelector('dialog.sheet', { state: 'detached' });
    await desk.page.click('dialog.sheet .main'); await first(desk).waitFor(); await readIt(desk);
    assert.equal(await desk.page.inputValue('#offer-note'), 'It is the exhaust, we think.'); await desk.page.click('dialog.sheet .main'); await desk.page.waitForSelector('.share .link'); await desk.page.click('dialog.sheet [aria-label="Close"]'); assert.equal((await anna.see(id)).stage, 'quoted');
  });
  it('⛔ a line a colleague adds while the quotation is about to go does not go out unseen, and the word typed for the driver stays', async () => {
    const { id } = await anna.run('receive-car', { tap: tap(), plate: '5959 ADD', car: 'Renault Clio', ...DRIVER, wrong: 'Squeals.' }), { page } = desk; await anna.run('save-line', { id, tap: tap(), kind: 'part', what: 'Front pads', price: 80 });
    await desk.quotation(id); await page.click('text=Send the quotation'); await page.fill('#offer-note', 'The pads are worn.'); assert.match(await page.textContent('dialog.sheet .lead'), /96\.80/);
    await mate.run('save-line', { id, tap: tap(), kind: 'part', what: 'Front discs', price: 120 }); await page.click('dialog.sheet .main'); await first(desk).waitFor();
    assert.match(await page.locator('dialog.sheet[aria-label$="was first"]').textContent(), /^Ben was first“Front discs” is not as it was on this screen/); assert.deepEqual((await anna.see(id)).offers, []); await readIt(desk);
    await page.locator('dialog.sheet .lead', { hasText: '242.00' }).waitFor(); assert.equal(await page.inputValue('#offer-note'), 'The pads are worn.'); await page.click('dialog.sheet .main'); await page.waitForSelector('.share .link'); await page.click('dialog.sheet [aria-label="Close"]');
    assert.deepEqual(JSON.parse((await anna.see(id)).offers[0].lines).map((line) => line.what), ['Front pads', 'Front discs']);
  });
  it('⛔ a picture a colleague has hidden stays hidden when an old screen saves it, and what was typed about it is kept', async () => {
    const { id } = await anna.run('receive-car', { tap: tap(), plate: '6060 PIC', car: 'Renault Clio', ...DRIVER, wrong: 'Squeals.' }), picture = await mate.picture(id, '', 'The bill of another car'), { page } = ben, text = page.locator('dialog.sheet .picture-change input[type="text"]'), box = page.locator('dialog.sheet .picture-change input[type="checkbox"]');
    await ben.open(id); await page.locator('.strip .thumb').click(); await text.fill('The bill, not the car'); await anna.run('change-car-picture', { id, picture, seen: (await anna.see(id)).pictures[0].revision, shown: false });
    await page.click('dialog.sheet .main'); await first(ben).waitFor(); assert.equal(await first(ben).textContent(), 'Anna was first'); await readIt(ben);
    await text.waitFor(); assert.deepEqual([await text.inputValue(), await box.isChecked()], ['The bill, not the car', false]); await page.click('dialog.sheet .main'); await page.waitForSelector('dialog.sheet', { state: 'detached' });
    const { pictures, story } = await anna.see(id); assert.deepEqual(pictures.map((one) => [one.caption, one.shown]), [['The bill, not the car', false]]); assert.deepEqual(story.slice(0, 2).map((one) => `${one.who}: ${one.what}`), ['Ben: Wrote what a picture shows', 'Anna: Hid a picture from the driver']);
  });
  it('⛔ a tap counts although a colleague’s change comes in while the finger is down, and it goes out as the person saw things', async () => {
    const { id } = await anna.run('receive-car', { tap: tap(), plate: '6161 TAP', car: 'Renault Clio', ...DRIVER, wrong: 'Squeals.' }), { page } = cara, pads = page.locator('.point[data-point="Front pads"]');
    /** A colleague does something, and this page's readings wait at a gate. The finger goes down, the gate opens, the page has the `news`, and only then the finger goes up. */
    const press = async (what, news, colleague) => {
      let open; const gate = new Promise((done) => { open = done; }); await page.route('**/api/run', async (route) => { if (route.request().postDataJSON().reads) await gate; await route.continue(); });
      await colleague(); await what.scrollIntoViewIfNeeded(); const { x, y, width, height } = await what.boundingBox(); await page.mouse.move(x + width / 2, y + height / 2); await page.mouse.down(); open();
      await page.waitForFunction((news) => JSON.stringify(shopApp.screens.map(({ ctx }) => ctx.thing?.())).includes(news), news); await page.mouse.up(); await page.unroute('**/api/run');
    };
    await cara.open(id); await press(page.locator('.actions button', { hasText: 'Move to “Ready to quote”' }), 'Squeals when braking.', async () => anna.run('correct-car', { id, seen: (await anna.see(id)).revision, wrong: 'Squeals when braking.' }));
    await first(cara).waitFor(); assert.equal(await first(cara).textContent(), 'Anna was first'); await readIt(cara); await page.locator('.thing .lead', { hasText: 'Squeals when braking.' }).waitFor(); assert.equal((await anna.see(id)).stage, 'received');
    // Both mark the same point: the colleague's mark was not on this screen yet, so it is not replaced without a word.
    await press(pads.locator('.mark', { hasText: 'OK' }), 'Worn down', async () => { await cara.inspect(id, {}); await mate.run('save-check', { id, checklist: 'inspection', point: 'Front pads', mark: 'now', note: 'Worn down', reading: '' }); });
    assert.match(await pads.locator('.conflict').textContent(), /Ben marked this: Now · Worn down/); assert.equal((await anna.see(id)).marks.find((mark) => mark.point === 'Front pads').mark, 'now'); await pads.locator('button', { hasText: 'Keep theirs' }).click(); await pads.locator('.conflict').waitFor({ state: 'detached' });
  });
  it('⛔ a phone with an old screen cannot undo what someone did meanwhile', async () => {
    const { id } = await anna.run('receive-car', { tap: tap(), plate: '6666 OLD', car: 'Renault Clio', ...DRIVER, wrong: 'Rattles.' }); await ben.inspect(id, {});
    // Both mark the same point; Ben's phone had no network when Cara did.
    network.cut(); await cara.inspect(id, { 'Front pads': ['Now', '1 mm', 'Down to the metal'] }); await cara.sent(); await ben.page.locator('.point[data-point="Front pads"] .mark', { hasText: 'OK' }).click(); network.back();
    const conflict = ben.page.locator('.point[data-point="Front pads"] .conflict'); await conflict.waitFor({ timeout: 45_000 }); assert.match(await conflict.textContent(), /Cara marked this: Now · Down to the metal/);
    assert.equal((await anna.see(id)).marks.find((mark) => mark.point === 'Front pads').mark, 'now'); await conflict.locator('button', { hasText: 'Keep theirs' }).click(); await conflict.waitFor({ state: 'detached' });
    assert.equal(await ben.page.locator('.point[data-point="Front pads"] .mark[aria-pressed="true"]').textContent(), 'Now');
  });
});

/** The AI model of the shop's Recued, played by this test. It answers with what it was given for each line, and a price nobody asked for. */
describe('words for the driver, written by an AI', () => {
  let model, asked = [], writes = (lines) => lines.map(({ id, what, point, mechanic_note, reading }) => ({ id, rewritten: `${what}: ${point}, ${mechanic_note}, ${reading}.`, price: 1 }));
  before(async () => {
    model = createServer((req, res) => { let body = ''; req.on('data', (bytes) => { body += bytes; }); req.on('end', () => {
      const lines = JSON.parse(JSON.parse(body).messages.at(-1).content.replace(/^[^[]*/, '')); asked.push(lines); res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: 'one', object: 'chat.completion', model: 'played', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(writes(lines)) } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
    }); });
    await new Promise((done) => { model.listen(0, '127.0.0.1', done); });
  });
  after(() => model?.close());
  const write = () => desk.page.locator('.work button', { hasText: 'Write it for the driver' });
  it('⛔ each line without words gets a sentence, the driver reads that, and the prices stay the shop’s', async () => {
    const { id } = await anna.run('receive-car', { tap: tap(), plate: '5757 WRD', car: 'Renault Clio', ...DRIVER, wrong: 'Squeals.' }); await anna.run('save-check', { id, checklist: 'inspection', point: 'Front pads', label: 'Front pads', mark: 'now', reading: '2 mm', note: 'Worn down on the left' }); await anna.run('move-car', { id, seen: (await anna.see(id)).revision, stage: 'inspected' });
    await desk.line(id, 'Work', { what: 'Fit front pads', hours: '1' }, { from: 'Front pads' }); await desk.line(id, 'Part', { what: 'BP-1234', price: '80', words: 'New brake pads for the front wheels.' });
    // Without a model the desk is told so, and can still write the words.
    await write().click(); assert.match(await desk.refused('The AI gave no answer'), /write it yourself/); assert.equal(asked.length, 0);
    await shop.floor.owner('server.setLLMSlot', { slot_key: 'slot_1', slot: { provider: 'openai-compatible', model: 'played', api_key: 'none', base_url: `http://127.0.0.1:${model.address().port}/v1`, context_window_tokens: 64_000, supports_json: true, speed: 'fast' } });
    await write().click(); await write().waitFor({ state: 'detached' }); assert.deepEqual(asked.map((lines) => lines.map(({ id: _line, ...line }) => line)), [[{ kind: 'work', what: 'Fit front pads', point: 'Front pads', mechanic_note: 'Worn down on the left', reading: '2 mm' }]], 'only the line without words, and no price');
    await desk.page.locator('.line', { hasText: 'Fit front pads: Front pads, Worn down on the left, 2 mm.' }).waitFor();
    await lola.open(await desk.send(id)); assert.deepEqual(await lola.page.locator('.offer-lines li .offer-what').allTextContents(), ['Fit front pads: Front pads, Worn down on the left, 2 mm.', 'New brake pads for the front wheels.']); assert.equal(await lola.total(), '€169.40');
  });
});

describe('the quotation by email', () => {
  it('⛔ goes to the driver as the desk read it, its link opens the quotation, and one press of Send is one email', async () => {
    const { id, link } = await quoted('5858 EML'), { page } = desk, { contract_id } = shop.floor.people.Anna;
    await desk.quotation(id); await page.locator('.with-customer button', { hasText: 'The driver’s link' }).click(); await page.locator('.share button', { hasText: 'Email' }).click(); await page.waitForSelector('#email-body');
    assert.equal(await page.inputValue('#email-to'), DRIVER.customer_email); const text = await page.inputValue('#email-body'); assert.ok(text.includes('Hello Lola Ruiz') && text.includes(link), text);
    await page.fill('#email-to', 'lola@'); await page.click('dialog.sheet .main'); await desk.refused('“lola@” is not an email address'); await page.fill('#email-to', DRIVER.customer_email);
    // The recipe is on for Anna; "Your mail", which it needs, is a switch of its own.
    await page.click('dialog.sheet .main'); await desk.refused('This is not turned on for you'); assert.deepEqual(await shop.floor.emails(), []);
    await shop.floor.owner('contract.grant.write', { contract_id, entry_key: 'data.mail', granted: true }); await page.click('dialog.sheet .main'); await page.waitForSelector('dialog.sheet', { state: 'detached', timeout: 30_000 });
    const [email, ...more] = await shop.floor.emails(); assert.deepEqual([email.to, email.subject, more], [[DRIVER.customer_email], 'Your quotation from Taller Rueda', []]); assert.ok(email.raw.includes(link)); assert.match((await anna.see(id)).story[0].what, /^Emailed the quotation to lola@elsewhere.example/);
    await lola.open(link); assert.equal(await lola.total(), '€254.10');
    // A phone that got no answer says it again: nothing more goes out, and it reads that. "I cannot find it" is a second email.
    const args = { id, tap: 'mail-twice', offer: (await anna.see(id)).offers[0].id, to: DRIVER.customer_email, subject: 'Your quotation', body: link };
    assert.equal((await anna.offer('quotation', 'email', args)).say, 'Emailed to lola@elsewhere.example.'); assert.equal((await shop.floor.emails()).length, 2);
    assert.equal((await anna.offer('quotation', 'email', args)).say, 'This email already went to lola@elsewhere.example.'); assert.equal((await shop.floor.emails()).length, 2);
  });
});

describe('tax that is added at the end', () => {
  it('⛔ stands between the lines and the total, on the driver’s page and at the desk, and changes with what is left out', async () => {
    const { id, link } = await quoted('6161 TAX'), rates = (values) => shop.floor.ownerRuns('set-repair-shop-rates', values), sums = (page, where) => page.locator(`${where} .part-sum`).allTextContents();
    await rates({ tax_name: 'Sales tax', tax_percent: 0, parts_tax_percent: 10, prices: PRICES.after }); for (const { id: line, revision, what } of (await anna.see(id)).lines) await anna.run('save-line', { id, line, seen: revision, what });
    // The driver has the quotation as it was sent until there is a new one.
    await lola.open(link); assert.deepEqual([await lola.total(), await sums(lola.page, '.offer')], ['€254.10', []]); await desk.quotation(id); assert.deepEqual(await sums(desk.page, '.work'), ['Before tax€210.00', 'Sales tax€12.00']); assert.match(await desk.page.textContent('.work'), /Front pads.*€80\.00/);
    await desk.send(id); await lola.open(link); assert.deepEqual(await lola.page.locator('.offer-lines .amount').allTextContents(), ['€90.00', '€80.00', '€40.00']); assert.deepEqual([await lola.total(), await sums(lola.page, '.offer')], ['€222.00', ['Before tax€210.00', 'Sales tax€12.00']]);
    await lola.leaveOut('Wiper blades'); assert.deepEqual([await lola.total(), await sums(lola.page, '.offer')], ['€178.00', ['Before tax€170.00', 'Sales tax€8.00']]); await lola.yes('Lola Ruiz'); await lola.told('Thank you'); assert.deepEqual([await lola.total(), await sums(lola.page, '.offer')], ['€178.00', ['Before tax€170.00', 'Sales tax€8.00']]);
    await rates({ tax_name: 'VAT', tax_percent: 21, prices: PRICES.shown, clear: ['parts_tax_percent'] });
  });
});

describe('another tax for one car', () => {
  it('⛔ the desk reads the usual one beside it and sets it, on top of what a colleague did meanwhile; the driver is asked again, at the price without it', async () => {
    const { id, link } = await quoted('6262 TAX'), { page } = desk, button = page.locator('.work button', { hasText: 'Change the tax' }), total = () => page.textContent('.work .sum strong'); await desk.quotation(id); assert.deepEqual([await total(), await page.locator('.own-tax').count()], ['€254.10', 0]);
    await button.click(); assert.match(await page.textContent('dialog.sheet'), /VAT for this car[\s\S]*The usual is 21%\./); assert.equal(await page.inputValue('dialog.sheet #field-tax'), '21'); await desk.fill({ tax: '0' }, 'dialog.sheet');
    await mate.run('move-car', { id, seen: (await anna.see(id)).revision, stage: 'inspected' }); await page.click('dialog.sheet >> text=Save'); await page.locator('dialog.sheet h2', { hasText: 'Ben was first' }).waitFor(); await page.click('dialog.sheet[aria-label$="was first"] .main');
    await page.waitForSelector('dialog.sheet #field-tax'); assert.equal(await page.inputValue('dialog.sheet #field-tax'), '0'); await page.click('dialog.sheet >> text=Save'); await page.waitForSelector('dialog.sheet', { state: 'detached' });
    assert.deepEqual([await total(), await page.textContent('.own-tax')], ['€210.00', 'VAT for this car: 0% instead of 21%']); assert.equal(await desk.send(id), link); await lola.open(link); assert.equal(await lola.total(), '€210.00');
    // Whoever may not set it reads it all the same.
    await ben.quotation(id); assert.deepEqual([await ben.page.textContent('.own-tax'), await ben.page.locator('.work button', { hasText: 'Change the tax' }).count()], ['VAT for this car: 0% instead of 21%', 0]);
  });
});

describe('the phone’s Back button', () => {
  it('closes the sheet or the camera that lies on top, keeps what was filmed, and stays at the car', async () => {
    const { id } = await anna.run('receive-car', { tap: tap(), plate: '6767 BCK', car: 'Renault Clio', ...DRIVER, wrong: 'Rattles.' }), here = `#/auto-repair/car/${id}`;
    for (const { page, board, open } of [ben, cara]) {
      await board(); await open(id); await page.locator('.quiet-actions button', { hasText: 'Move to another stage' }).click(); await page.waitForSelector('dialog.sheet'); await page.goBack(); await page.waitForSelector('dialog.sheet', { state: 'detached' });
      assert.equal(await page.evaluate(() => location.hash), here); assert.match(await page.textContent('.thing-title'), /6767/); await page.goBack(); await page.waitForSelector('.board'); assert.equal(await page.evaluate(() => location.hash), '#/auto-repair/cars');
    }
    const { page } = ben; await ben.inspect(id, {}); await page.locator('.point[data-point="Front pads"] [aria-label$="Take a picture"]').click(); await page.waitForFunction(() => document.querySelector('.camera video')?.videoWidth > 0); await page.click('.camera >> text=Video'); await page.waitForTimeout(1500); await page.click('.shutter'); await page.waitForSelector('.camera[data-recording]'); await page.waitForTimeout(3000);
    await page.goBack(); await page.waitForSelector('.camera', { state: 'detached' }); assert.match(await page.evaluate(() => location.hash), /inspect/); await ben.sent(); assert.deepEqual((await anna.see(id)).pictures.map((one) => [one.kind, one.of]), [['video', 'inspection/Front pads']]);
  });
});

describe('a key that is turned off', () => {
  const nothingLeft = (page) => page.evaluate(async () => ({ text: document.body.innerText, kept: (await Promise.all(['kept', 'checks', 'pictures', 'pieces'].map((name) => shopApp.store.keys(name)))).flat().length }));
  it('⛔ the next tap is refused, and the phone shows nothing of the shop any more', async () => {
    const { id } = await anna.run('receive-car', { tap: tap(), plate: '7777 OFF', car: 'Renault Clio', ...DRIVER, wrong: 'Rattles.' }); await ben.open(id);
    await shop.floor.owner('chat.inbound_token.revoke', { token_id: shop.floor.people.Ben.token_id }); await ben.page.locator('.actions button', { hasText: 'Move to' }).click();
    await ben.page.waitForSelector('text=This device is signed out', { timeout: 10_000 }); assert.equal((await anna.see(id)).stage, 'received'); const { text, kept } = await nothingLeft(ben.page); assert.ok(!/7777|Lola/.test(text)); assert.equal(kept, 0);
    await ben.page.goto(network.url); await ben.page.waitForSelector('text=This device is signed out'); assert.ok(!/7777|Lola/.test(await ben.page.textContent('body')));
  });
  it('⛔ a phone nobody touches shows nothing within a minute', async () => {
    await cara.board(); await cara.page.locator('.card', { hasText: '7777 OFF' }).waitFor(); const from = Date.now(); await shop.floor.owner('chat.inbound_token.revoke', { token_id: shop.floor.people.Cara.token_id });
    await cara.page.waitForSelector('text=This device is signed out', { timeout: 60_000 }); const { text, kept } = await nothingLeft(cara.page); assert.ok(!/7777/.test(text)); assert.equal(kept, 0); assert.ok(Date.now() - from < 60_000);
  });
  it('the others work on', async () => { await desk.board(); await desk.page.locator('.card', { hasText: '7777 OFF' }).waitFor(); const page = await fetch(`${shop.customer}/`); assert.deepEqual([page.status, new URL(page.url).pathname], [200, '/book']); });
});

it('nothing went wrong in any of the pages', () => assert.deepEqual(Object.entries(devices).flatMap(([name, one]) => one.problems.map((problem) => `${name}: ${problem}`)), []));
