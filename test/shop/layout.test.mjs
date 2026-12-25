/** The shop changes a word, a colour, a stage and a point of the checklist without code, and the pack's next
 *  update keeps all four, and brings what the shop did not change. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, it } from 'node:test';
import { makeDevice, signIn, untilTrue } from '../helpers/browser.mjs';
import { hands } from '../../industries/auto-repair/test/hands.mjs';
import { recipe } from '../helpers/packs.mjs';
import { makePerson, tap } from '../helpers/person.mjs';
import { REPAIR_SHOP, startShop } from '../helpers/shop.mjs';

let shop, anna, desk, phone, wide, small, id;
before(async () => {
  shop = await startShop(REPAIR_SHOP); anna = await makePerson(shop, 'Anna'); wide = makeDevice({ size: 'desk' }); small = makeDevice({ engine: 'webkit' });
  desk = hands(await signIn(wide, shop.staff, shop.floor.people.Anna.key, { name: 'Anna' }), shop.staff); phone = hands(await signIn(small, shop.staff, shop.floor.people.Ben.key, { name: 'Ben' }), shop.staff);
  ({ id } = await anna.run('receive-car', { tap: tap(), plate: '1234 LAY', car: 'Seat Ibiza', customer_name: 'Lola', customer_phone: '1', wrong: 'Squeals.' }));
  await anna.run('save-line', { id, tap: tap(), kind: 'work', what: 'Fit front pads', hours: 1 });
});
after(async () => { await wide?.end(); await small?.end(); await shop?.stop(); });

const CHANGES = {
  words: { offer: 'estimate', signed_out: 'Nobody is signed in', offer_bad_link: 'Nothing opens here' }, look: { accent: '#1c7c54' },
  stages: [{ id: 'received', name: 'In the yard' }, { id: 'washing', name: 'Washing', after: 'approved' }],
  checklists: { inspection: { rename: { 'Front pads': 'Brake pads, front' }, hide: ['Leaks'], add: [{ group: 'Brakes', points: ['Handbrake travel'] }] } },
};
const change = (action, more = {}) => shop.floor.ownerRuns('change-shop-layout', { layout: 'auto-repair', action, ...more });
const accent = (page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
const columns = (page) => page.locator('.column h2').allTextContents(), points = (page) => page.locator('.point').evaluateAll((all) => all.map((one) => [one.dataset.point, one.querySelector('strong').textContent]));

it('⛔ a draft that cannot be used says what is wrong with it, in words an AI can work with, and nobody at work sees it', async () => {
  await desk.board(); const was = await accent(desk.page); await change('Save a draft', { changes: JSON.stringify({ look: { accent: 'green' }, stages: [{ id: 'washing', after: 'approved' }] }), note: 'From an AI' });
  const look = makeDevice({ size: 'desk' });
  try {
    const page = await signIn(look, shop.staff, shop.floor.people.Anna.key, { name: 'Anna' }), copied = () => page.evaluate(() => navigator.clipboard.readText()); await page.goto(`${shop.staff}/#/draft`); await page.waitForSelector('.problems');
    const problems = await page.locator('.problems li').allTextContents(); assert.ok(problems.some((one) => one.includes('look.accent is "green"')), problems.join('\n')); assert.ok(problems.some((one) => one.includes('washing')), problems.join('\n')); assert.equal(await page.locator('.preview').count(), 0);
    await page.click('text=Copy this for your AI'); await untilTrue(page, async () => (await navigator.clipboard.readText()).includes('look.accent is "green"')); assert.equal((await copied()).split('\n- ').length - 1, problems.length);
    // An AI that has never seen the app gets the whole format.
    await page.click('text=Copy the format for your AI'); await untilTrue(page, async () => !(await navigator.clipboard.readText()).includes('look.accent is "green"')); assert.equal((await copied()).trim(), readFileSync(new URL('../../app/LAYOUT.md', import.meta.url), 'utf8').trim());
  } finally { await look.end(); }
  assert.equal(await accent(desk.page), was); assert.ok(!(await desk.page.textContent('body')).includes('washing'));
});

it('⛔ a word, a colour, a stage and a point, changed as an owner does it: a draft, a look at it, and published', async () => {
  await desk.board(); await phone.inspect(id, {}); const was = await accent(desk.page), pointsWere = await points(phone.page); assert.equal(await accent(phone.page), was);
  const [shown] = await change('Save a draft', { changes: JSON.stringify(CHANGES), note: 'Green, “estimate”, a stage for washing' }); assert.equal(shown.layout, 'auto-repair');
  // The draft is drawn on made-up things. Nobody who works sees any of it yet.
  const look = makeDevice({ size: 'desk' });
  try {
    const page = await signIn(look, shop.staff, shop.floor.people.Anna.key, { name: 'Anna' }); await page.goto(`${shop.staff}/#/draft`); await page.waitForSelector('.preview'); assert.equal(await page.locator('.problems').count(), 0);
    const text = await page.textContent('.preview'); for (const word of ['Washing', 'In the yard', 'Handbrake travel', 'Brake pads, front', 'estimate']) assert.ok(text.includes(word), word); assert.ok(!text.includes('quotation')); assert.notEqual(await accent(page), was);
    // Closed, the page wears the shop's own colours again.
    await page.click('.top >> text=Close'); await page.waitForSelector('.preview', { state: 'detached' }); await page.waitForSelector('.board'); assert.equal(await accent(page), was); assert.ok(!(await page.textContent('body')).includes('Washing'));
  } finally { await look.end(); }
  assert.equal(await accent(desk.page), was); assert.ok(!(await desk.page.textContent('body')).includes('Washing'));

  // Published: the screens that are open change by themselves.
  await change('Publish the draft'); await desk.page.waitForSelector('.column >> text=Washing', { timeout: 60_000 });
  assert.deepEqual((await columns(desk.page)).map((name) => name.replace(/\d+$/, '').trim()), ['In the yard', 'Ready to quote', 'With the driver', 'Go ahead', 'Washing', 'Ready to collect']);
  assert.notEqual(await accent(desk.page), was); await untilTrue(phone.page, () => document.querySelector('.point[data-point="Handbrake travel"]') !== null, undefined, 60_000);
  const now = await points(phone.page); assert.equal(now.length, pointsWere.length, 'one added, one left out'); assert.ok(!now.some(([point]) => point === 'Leaks')); assert.deepEqual(now.find(([point]) => point === 'Front pads'), ['Front pads', 'Brake pads, front']);
});

it('people work with all of it: the renamed point, the new one, the word and the stage', async () => {
  await phone.inspect(id, { 'Front pads': ['Now', '2 mm'], 'Handbrake travel': ['Soon', '9 clicks'] }); await phone.inspected();
  await desk.quotation(id); await desk.page.locator('button', { hasText: 'Send the estimate' }).waitFor(); await desk.send(id);
  const offer = (await anna.see(id)).offers[0], { url } = await anna.offer('quotation', 'link', { id }); assert.equal(offer.state, 'sent');
  const theirs = makeDevice({ engine: 'webkit' });
  try { const page = await theirs.open(url); await page.waitForSelector('.offer-lines'); await page.fill('#signed', 'Lola'); await page.click('.offer-answer .main'); await page.locator('.told', { hasText: 'Thank you' }).waitFor({ timeout: 45_000 }); assert.equal(await accent(page), await accent(desk.page)); } finally { await theirs.end(); }
  // The shop's own stage comes after the driver's yes, and follows its rule.
  await desk.open(id); await desk.page.locator('.thing-top .chip.success').waitFor(); await desk.action(id, 'Move to another stage', { stage: 'washing' }); assert.equal((await anna.see(id)).stage, 'washing'); await desk.board(); await desk.page.locator('.column[data-stage="washing"] .card', { hasText: '1234 LAY' }).waitFor();
});

it('the pages where nobody is signed in, and a link that opens nothing, are the shop’s too', async () => {
  const now = await accent(desk.page), look = makeDevice();
  try { for (const [address, says] of [[shop.staff, 'Nobody is signed in'], [`${shop.staff}/setup`, 'The app’s setup'], [`${shop.customer}/q/${'x'.repeat(43)}`, 'Nothing opens here']]) { const page = await look.open(address); await page.locator('h1', { hasText: says }).waitFor(); assert.equal(await accent(page), now, says); } } finally { await look.end(); }
});

it('what a page says about time moves on with the time', async () => {
  const look = makeDevice({ size: 'desk' });
  try {
    const page = await signIn(look, shop.staff, shop.floor.people.Anna.key, { name: 'Anna' }); await page.clock.install({ time: Date.now() }); await page.goto(`${shop.staff}/#/auto-repair/car/${id}`); await page.reload();
    const newest = page.locator('.story time').first(); await newest.waitFor(); assert.equal(await newest.textContent(), 'just now'); await page.clock.runFor(95_000); assert.match(await newest.textContent(), /^\d{1,2}:\d{2}/);
  } finally { await look.end(); }
});

it('⛔ the pack’s next update keeps all four, and brings what the shop did not change', async () => {
  // The next release: its own new colour and word, another name for a stage, and one point more.
  let text = JSON.stringify(recipe('auto-repair-layout'), null, 2); const put = (a, b) => { assert.ok(text.includes(a), a); text = text.replace(a, b); };
  put('"#0b5fa5"', '"#a01c1c"'); put('"Ready to collect"', '"Done, call the driver"'); put('"offer": "quotation"', '"offer": "price"'); put('"Suspension"', '"Suspension", "Wheel bearings"'); put('"Waiting for inspection"', '"Just in"');
  const before = await accent(desk.page), went = await shop.floor.update('auto-repair', { 'auto-repair-layout': JSON.parse(text) }); assert.equal(went.to, went.from + 1);
  await desk.page.waitForSelector('.column >> text=Done, call the driver', { timeout: 90_000 });
  assert.deepEqual((await columns(desk.page)).map((name) => name.replace(/\d+$/, '').trim()), ['In the yard', 'Ready to quote', 'With the driver', 'Go ahead', 'Washing', 'Done, call the driver']);
  assert.equal(await accent(desk.page), before, 'the shop’s colour'); await desk.page.locator('.column[data-stage="washing"] .card', { hasText: '1234 LAY' }).waitFor();
  await phone.inspect(id, {}); await untilTrue(phone.page, () => document.querySelector('.point[data-point="Wheel bearings"]') !== null, undefined, 60_000);
  const now = await points(phone.page); assert.deepEqual([now.some(([point]) => point === 'Leaks'), now.some(([point]) => point === 'Handbrake travel'), now.find(([point]) => point === 'Front pads')[1]], [false, true, 'Brake pads, front']);
  // What was marked before the update is still there, under its new name.
  assert.equal(await phone.page.locator('.point[data-point="Handbrake travel"] input').inputValue(), '9 clicks');
  // And the shop works on: a line more, and the word is still the shop's.
  await desk.line(id, 'Work', { what: 'Adjust the handbrake', hours: '0.5' }); await desk.page.locator('button', { hasText: 'Send the estimate' }).waitFor(); await desk.action(id, 'Move to another stage', { stage: 'approved' }); assert.equal((await anna.see(id)).stage, 'approved');
});

it('nothing went wrong in the pages', () => assert.deepEqual([...wide.problems, ...small.problems], []));
