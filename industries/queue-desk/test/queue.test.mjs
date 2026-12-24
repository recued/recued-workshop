/** Queue Desk runs in the same app. An AI wrote its layout from a few sentences of an owner, and the app has
 *  no word of it. A morning at a town hall: one person at the door with a phone, two counters, and a screen on the wall. */
import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import { makeDevice, signIn, untilTrue } from '../../../test/helpers/browser.mjs';
import { layoutOf } from '../../../test/helpers/packs.mjs';
import { makePerson } from '../../../test/helpers/person.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

const LAYOUT = layoutOf('queue-desk');
const [GIVE, CALL] = ['give-queue-number', 'call-next-number'].map((runs) => LAYOUT.screens.find((one) => one.runs === runs).id), { id: LINE, opens: TICKET } = LAYOUT.screens.find((one) => one.block === 'board');
const stage = (id) => LAYOUT.stages.find((one) => one.id === id).name, action = (runs) => LAYOUT.screens.find((one) => one.id === TICKET).actions.find((one) => one.runs === runs).name;
const ALL = ['set-up-shop-phone', 'see-waiting-line', 'see-queue-number', 'finish-queue-number', 'pass-queue-number', 'put-queue-number-back', 'pick-waiting-line'], COUNTER = [...ALL, 'call-next-number', 'pick-service-counter'];
const line = (queue_id, name, code, sort_order) => ['add-queue-service', { queue_id, name, code, pick_value: name, endpoint_ref: 'none', sort_order }];

let shop, door, one, two, wall, all = [];
/** What a person does on these screens. A form's page is there once its lists have arrived. */
const at = (page) => {
  const me = {
    page,
    go: async (to, id) => { await page.goto(`${shop.staff}/#/queue-desk/${to}${id ? `/${id}` : ''}`); await page.waitForFunction(([to, id]) => globalThis.shopApp?.at.screen === to && shopApp.at.id === id, [to, id ?? null]); },
    form: async (to, lists) => { await me.go(to); await page.waitForFunction((lists) => lists.every((name) => document.querySelector(`.form-pane #field-${name}`)?.options.length > 1), lists); },
    fill: async (values) => { for (const [name, value] of Object.entries(values)) { const field = page.locator(`.form-pane #field-${name}`); if (await field.evaluate((el) => el.tagName) === 'SELECT') await field.selectOption(value); else await field.fill(String(value)); } },
    value: (name) => page.locator(`.form-pane #field-${name}`).inputValue(),
    press: () => page.click('.form-end button'),
    /** The number whose page has come up, once it is another than `not`. */
    ticket: async (not = '') => { await page.waitForFunction((not) => { const title = document.querySelector('.thing-title')?.textContent; return title !== undefined && title !== not; }, not, { timeout: 60_000 }); return { title: await page.textContent('.thing-title'), id: await page.evaluate(() => shopApp.at.id), says: await page.textContent('.page-pane') }; },
    give: async (values) => { await me.form(GIVE, ['queue']); await me.fill(values); await me.press(); return me.ticket(); },
    does: async (runs) => { const button = page.locator('.thing button', { hasText: action(runs) }).first(); await button.click(); },
    board: async () => { await me.go(LINE); await page.waitForSelector('.board .column'); },
    /** Waits until a column of the board holds these numbers, in this order. The board brings changes by itself. */
    sees: async (stage, ...numbers) => { try { await untilTrue(page, ([stage, numbers]) => JSON.stringify([...document.querySelectorAll(`.column[data-stage="${stage}"] .card-title`)].map((title) => title.textContent)) === JSON.stringify(numbers), [stage, numbers], 10_000); } catch { assert.deepEqual(await page.locator(`.column[data-stage="${stage}"] .card-title`).allTextContents(), numbers, stage); } },
  };
  return me;
};
const change = (action, more = {}) => shop.floor.ownerRuns('change-shop-layout', { layout: 'queue-desk', action, ...more });
const calling = () => wall.evaluate(() => ({ number: document.querySelector('.number-big')?.textContent, at: document.querySelector('.number-at')?.textContent ?? null, before: document.querySelector('.number-before')?.textContent ?? null }));

before(async () => {
  shop = await startShop({
    packs: ['shop-app', 'queue-desk', 'queue-desk-staff'],
    runs: [line('papers', 'Papers', 'A', 1), line('cash', 'Cash desk', 'B', 2), ['add-service-counter', { counter_id: 'one', name: 'Counter 1' }], ['add-service-counter', { counter_id: 'two', name: 'Counter 2' }]],
    // The app's own key has no layout of this industry, as with an industry that no pack has one for.
    people: { Anna: [...ALL, 'give-queue-number'], Ben: COUNTER, Cleo: COUNTER, Wall: ['now-calling'], Board: ['see-waiting-line', 'now-calling', 'shop-layouts'] },
  }, { seconds: { board: 1, layouts: 2, keys: 45 } });
});
after(async () => { for (const device of all) await device.end().catch(() => undefined); await shop?.stop(); });
const device = async (size, name, engine) => { const made = makeDevice({ size, engine }); all.push(made); return made.open(shop.linkFor(name, size)); };

it('⛔ an industry nobody has a layout for: an AI’s draft is looked at, then published, and the screens are there', async () => {
  const page = await device('desk', 'Ben'); await page.fill('#your-name', 'Ben'); await page.click('text=Start'); await page.locator('text=Nothing is turned on').waitFor();
  const phone = await device('phone', 'Anna'); await phone.fill('#your-name', 'Anna'); await phone.click('text=Start'); await phone.locator('text=Nothing is turned on').waitFor(); door = at(phone);
  await change('Save a draft', { changes: JSON.stringify(LAYOUT), note: 'A town hall’s front office' });
  // The app asks Recued now and then. Until it has, there is no draft to look at.
  await untilTrue(page, async () => (await (await fetch('/api/draft')).json()).drafts?.length === 1, undefined, 20_000);
  await page.goto(`${shop.staff}/#/draft`); await page.waitForSelector('.preview'); assert.equal(await page.locator('.problems').count(), 0);
  const text = await page.textContent('.preview'); for (const { name } of [...LAYOUT.screens, ...LAYOUT.stages]) assert.ok(text.includes(name), name); assert.ok(!text.includes('undefined'));
  // Published: the screens come to the phones that are open, by themselves.
  await change('Publish the draft'); await phone.waitForSelector('.tabs a'); await page.click('.top >> text=Close'); await page.waitForSelector('.preview', { state: 'detached' }); await page.waitForSelector('.tabs a'); one = at(page);
});

it('⛔ the wall has nothing to call yet, and says so without a word that is no word', async () => {
  wall = await device('wall', 'Wall', 'webkit'); await wall.waitForSelector('.number-big'); const text = await wall.textContent('body'); assert.ok(!/undefined|null|NaN/.test(text), text); assert.equal((await calling()).at, null);
});

it('at the door: who it is and what they need, and the number to tell them stays on the screen', async () => {
  const first = await door.give({ queue: 'papers', visitor_name: 'Marta Gil', visitor_phone: '600 111 222', need: 'A copy of the deeds', people: 2 }); assert.equal(first.title, 'A-1 Marta Gil'); assert.ok(first.says.includes('A copy of the deeds'));
  assert.equal((await door.give({ queue: 'cash', visitor_name: 'Omar' })).title, 'B-1 Omar'); assert.equal((await door.give({ queue: 'papers', visitor_name: 'Rosa' })).title, 'A-2 Rosa');
  // The next one starts empty.
  await door.form(GIVE, ['queue']); assert.equal(await door.value('visitor_name'), ''); assert.equal(await door.value('people'), '1');
  await door.board(); await door.sees('waiting', 'A-1', 'B-1', 'A-2');
});

it('⛔ at the counter: the next one is called, with who it is and what they need, and the wall says where to go', async () => {
  await one.form(CALL, ['counter', 'queue']); await one.fill({ counter: 'one', queue: 'papers' }); await one.press();
  const called = await one.ticket(); assert.equal(called.title, 'A-1 Marta Gil'); for (const word of ['A copy of the deeds', 'Counter 1', '600 111 222', stage('called')]) assert.ok(called.says.includes(word), word);
  await untilTrue(wall, () => document.querySelector('.number-big')?.textContent === 'A-1', undefined, 5_000); assert.equal((await calling()).at, 'Counter 1'); assert.ok(!(await wall.textContent('body')).includes('Marta'), 'a wall says no names');
  // The door sees it too, without a tap.
  await door.sees('called', 'A-1');
  await one.does('finish-queue-number'); await door.sees('called'); await door.sees('waiting', 'B-1', 'A-2');
});

it('⛔ two counters call at the same moment, and nobody is called twice', async () => {
  for (const visitor_name of ['Iván', 'Lola']) await door.give({ queue: 'papers', visitor_name }); await door.board();
  const page = await device('desk', 'Cleo'); await page.fill('#your-name', 'Cleo'); await page.click('text=Start'); await page.waitForSelector('.tabs'); two = at(page);
  // Each has their counter and their line from the last time, so from the second call on it is one tap.
  await two.form(CALL, ['counter', 'queue']); await two.fill({ counter: 'two', queue: 'papers' }); await two.press(); const first = await two.ticket(); assert.equal(first.title, 'A-2 Rosa'); await two.does('finish-queue-number'); await door.sees('called');
  await one.form(CALL, ['counter', 'queue']); await two.form(CALL, ['counter', 'queue']); for (const [me, counter] of [[one, 'one'], [two, 'two']]) { await me.page.waitForFunction(() => document.querySelector('.form-pane #field-counter').value !== ''); assert.deepEqual([await me.value('counter'), await me.value('queue')], [counter, 'papers']); }
  await Promise.all([one.press(), two.press()]); const [mine, theirs] = await Promise.all([one.ticket(), two.ticket()]);
  assert.deepEqual([mine.title, theirs.title].sort(), ['A-3 Iván', 'A-4 Lola']); await untilTrue(wall, () => /^A-[34]$/.test(document.querySelector('.number-big')?.textContent ?? ''), undefined, 5_000); assert.match((await calling()).before, /A-2 · A-1/);
});

it('⛔ someone who did not come is set aside, turns up after all, and is first in the line again', async () => {
  const mine = await one.ticket(), number = mine.title.split(' ')[0]; await one.does('pass-queue-number'); await door.sees('skipped', number);
  const next = await door.give({ queue: 'papers', visitor_name: 'Eva' }); assert.equal(next.title, 'A-5 Eva'); await door.go(TICKET, mine.id); await door.ticket(next.title); await door.does('put-queue-number-back'); await door.board(); await door.sees('waiting', 'B-1', number, 'A-5');
  await one.form(CALL, ['counter', 'queue']); await one.press(); assert.equal((await one.ticket()).title, mine.title);
});

it('⛔ two people settle one number at once: one of them does, and the other reads who was first', async () => {
  const { id, title } = await one.ticket(); await two.go(TICKET, id); await untilTrue(two.page, (title) => document.querySelector('.thing-title')?.textContent === title, title);
  await two.page.waitForTimeout(500); await Promise.all([one.does('finish-queue-number'), two.does('pass-queue-number')]);
  const told = (me) => me.page.locator('dialog.sheet', { hasText: 'was first' }).waitFor({ timeout: 15_000 }).then(() => me.page.textContent('dialog.sheet')); const [late, by] = await Promise.any([told(one).then((text) => [text, 'Cleo']), told(two).then((text) => [text, 'Ben'])]);
  assert.ok(late.includes(by), late); await one.page.locator('dialog.sheet button').first().click({ timeout: 1000 }).catch(() => undefined); await two.page.locator('dialog.sheet button').first().click({ timeout: 1000 }).catch(() => undefined);
  // Who did what is kept with the number.
  const anna = await makePerson(shop, 'Anna', 'queue-desk'), story = (await anna.see(id, 'see-queue-number')).story.map((each) => each.who); assert.ok(['Ben', 'Cleo'].includes(story[0])); assert.equal(story.at(-1), 'Anna');
});

it('nothing went wrong in the pages', () => assert.deepEqual(all.flatMap((each) => each.problems), []));
