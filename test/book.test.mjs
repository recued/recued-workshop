/** The page where anybody books a time, and what a booking's link does afterwards: over real HTTP, with a stand-in for Recued. A stranger is
 *  behind every one of these requests, so most of this is about what they are not told and cannot do. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { boardOf, pageBefore, stagesOf } from '../app/page/screens.js';
import { placesOf } from '../app/page/times.js';
import { forAnybody } from '../app/server/book.mjs';
import { calendarOf } from '../app/server/calendar.mjs';
import { wayOf } from '../app/server/customer.mjs';
import { untilSettled } from '../app/server/door.mjs';
import { makeLimit, oneOf } from '../app/server/http.mjs';
import { hashOf } from '../app/server/secrets.mjs';
import { makeWaits } from '../app/server/waits.mjs';
import { ANNA, BOARD, FREE, PACK, PAGE, listen, makeRecued, startWith, until } from './helpers/app.mjs';

let recued, it_is;
beforeEach(() => { recued = makeRecued(); });
afterEach(async () => { await it_is?.stop(); it_is = undefined; });
const start = async (options) => { it_is = await startWith(recued, options); return it_is; };
const TAP = 'a1b2c3d4e5f60718293a4b5c', TYPED = { when: '2026-12-29 16:00', service: 'oil', plate: '1234 KLM', customer_name: 'Lola', customer_phone: '600 111 222' };
const send = (app, body = {}, options = {}) => app.ask(app.customer, '/book', { method: 'POST', body: { tap: TAP, args: TYPED, ...body }, ...options });
const callsOf = (recipe) => recued.calls.filter((call) => call.recipe === recipe);
const linkIn = (reply) => reply.body.url.split('/q/')[1];

describe('the page where anybody books', () => {
  it('is what the shop’s own address shows, by the shop’s name, and may be found', async () => {
    recued.layouts = [{ id: 'auto-repair', changes: JSON.stringify({ name: 'Ruiz & <Hijos>' }) }];
    const app = await start(), first = await app.ask(app.customer, '/'); assert.deepEqual([first.status, first.headers.get('location')], [302, '/book']);
    const page = await app.ask(app.customer, '/book'); assert.equal(page.status, 200); assert.match(page.text, /<title>Ruiz &amp; &lt;Hijos&gt;<\/title>/); assert.equal(page.headers.get('x-robots-tag'), null); assert.doesNotMatch(page.text, /noindex/);
  });
  it('is not there for a shop whose layout has none', async () => {
    recued.answers['auto-repair-layout'] = () => ({ ...PACK, screens: PACK.screens.filter((screen) => screen.block !== 'book') });
    const app = await start(); for (const path of ['/', '/book', '/book/times']) assert.equal((await app.ask(app.customer, path)).status, 404, path); assert.equal((await send(app)).status, 404);
  });
  it('⛔ shows the days that can be booked there, and nothing of what the shop sees of them', async () => {
    const app = await start(), { body } = await app.ask(app.customer, '/book/times');
    assert.deepEqual(body.times.days, [{ day: '2026-12-29', closed: false, why: null, times: ['08:30', '16:00'], full: ['08:30'], left: 2 }]); assert.deepEqual(['today', 'clock', 'done', 'days_before', 'days_ahead'].filter((name) => name in body.times), []); assert.equal(body.times.note, 'Bring the service book.');
    assert.deepEqual(callsOf('see-free-times'), [{ key: PAGE, recipe: 'see-free-times', args: {} }]);
  });
  it('asks for what its recipe takes, in the words the layout has for customers', async () => {
    const app = await start(), { groups, fields, tool, layout } = (await app.ask(app.customer, '/book/times')).body;
    assert.deepEqual(groups.map((group) => group.name), ['What does your car need?', 'When will you bring it?', 'Your car', 'You']); assert.equal(fields.customer_name.label, 'Your name'); assert.equal(fields.when.times, 'see-free-times'); assert.equal(fields.plate.capitals, true);
    assert.deepEqual(['tap', 'link'].filter((name) => name in tool.fields), []); assert.deepEqual(Object.keys(layout).sort(), ['look', 'name', 'words']);
  });
  it('⛔ one reading does for everybody, and after a booking it is read anew', async () => {
    const app = await start(); await Promise.all([1, 2, 3, 4].map(() => app.ask(app.customer, '/book/times'))); assert.equal(callsOf('see-free-times').length, 1);
    await send(app); await app.ask(app.customer, '/book/times'); assert.equal(callsOf('see-free-times').length, 2);
    // Somebody else had the time: what this page shows next has to be what is left.
    recued.answers['book-online'] = () => ({ done: false, why: 'full', say: 'That time is taken.' }); await send(app); await app.ask(app.customer, '/book/times'); assert.equal(callsOf('see-free-times').length, 3);
  });
  it('Recued away or paused is told in the shop’s words, and is asked again at the next look', async () => {
    recued.answers['see-free-times'] = () => ({ outcome: { ok: false, why: 'silent' } }); const app = await start(), look = async () => (await app.ask(app.customer, '/book/times')).body;
    const { ok, why, words } = await look(); assert.deepEqual([ok, why, words.thing], [false, 'silent', 'car']); recued.answers['see-free-times'] = () => FREE; assert.equal((await look()).ok, true);
  });
  it('⛔ a key that was turned off is nobody’s business: the page says only that it is not possible now', async () => { const app = await start(); recued.keys.delete(PAGE); await until(async () => (await app.ask(app.customer, '/book/times')).body.why === 'refused'); assert.equal((await send(app)).body.why, 'refused'); });
});

describe('a stranger’s booking', () => {
  it('⛔ gets an id and a link that only this app can make, and Recued only the link’s hash', async () => {
    const app = await start(), reply = await send(app), [call] = callsOf('book-online'), link = linkIn(reply); assert.deepEqual(reply.body.answer, { done: true }); assert.match(link, /^[\w-]{43}$/);
    const { tap, link: hash, ...rest } = call.args; assert.equal(call.key, PAGE); assert.deepEqual(rest, TYPED); assert.match(tap, /^[a-f0-9]{24}$/); assert.notEqual(tap, TAP); assert.equal(hash, hashOf(link)); assert.ok(!JSON.stringify(recued.calls).includes(link));
    assert.equal((await app.ask(app.customer, `/q/${link}/offer`)).body.ok, true);
  });
  it('sent again with the same tap it is the same one, and with another tap another', async () => {
    const app = await start(), replies = [await send(app), await send(app), await send(app, { tap: TAP.replace('a1', 'ff') })], ids = callsOf('book-online').map((call) => call.args.tap);
    assert.equal(ids[0], ids[1]); assert.notEqual(ids[0], ids[2]); assert.equal(linkIn(replies[0]), linkIn(replies[1])); assert.notEqual(linkIn(replies[0]), linkIn(replies[2]));
  });
  it('⛔ takes the fields of its form as text or a number, and nothing else that is sent along', async () => {
    const app = await start(); await send(app, { args: { ...TYPED, tap: 'v-1', id: 'v-1', link: 'x', anyway: true, plate: { $gt: '' }, car: ['a'], wrong: 'x'.repeat(9000) }, recipe: 'move-car' }); const [{ args, recipe }] = callsOf('book-online');
    assert.equal(recipe, 'book-online'); assert.deepEqual(Object.keys(args).sort(), ['customer_name', 'customer_phone', 'link', 'service', 'tap', 'when', 'wrong']); assert.equal(args.wrong.length, 2000); assert.notEqual(args.tap, 'v-1'); assert.match(args.link, /^[a-f0-9]{64}$/);
  });
  it('⛔ only from the page itself, and only with an id for the tap', async () => {
    const app = await start(); assert.equal((await send(app, {}, { headers: { origin: 'https://elsewhere.example', 'sec-fetch-site': 'cross-site' } })).status, 403);
    for (const tap of [undefined, 7, '', 'short', 'x'.repeat(65), '../../../../etc/passwd', 'a1b2c3d4e5f60718 or']) assert.equal((await send(app, { tap })).status, 400, String(tap)); assert.equal(callsOf('book-online').length, 0);
  });
  it('a reason of the recipe’s comes back as it is, without a link', async () => {
    recued.answers['book-online'] = () => ({ done: false, why: 'full', say: 'That time is taken.' }); const app = await start(); assert.deepEqual((await send(app)).body, { ok: true, answer: { done: false, why: 'full', say: 'That time is taken.' } });
    recued.answers['book-online'] = () => ({ outcome: { ok: false, why: 'said', say: 'Write a phone number.' } }); assert.deepEqual((await send(app)).body, { ok: false, why: 'said', say: 'Write a phone number.' });
  });
  it('⛔ that waits for the owner is told as such, with its link and without the ref of the run', async () => { recued.answers['book-online'] = () => ({ outcome: { ok: false, asked: true, ref: 'secret-ref' } }); const app = await start(), { ok, asked, url, ...more } = (await send(app)).body; assert.deepEqual([ok, asked, more], [false, true, {}]); assert.match(url, /^\/q\//); });
  it('⛔ one address books only so much in an hour, and what came to nothing does not count', async () => {
    const app = await start(), tap = (n) => `${TAP}-${n}`; recued.answers['book-online'] = () => ({ done: false, why: 'full', say: 'Taken.' });
    for (let n = 0; n < 3; n += 1) assert.equal((await send(app, { tap: tap(n) })).status, 200); recued.answers['book-online'] = () => ({ done: true });
    for (let n = 0; n < 6; n += 1) assert.equal((await send(app, { tap: tap(n) })).status, 200, String(n));
    const no = await send(app, { tap: tap(9) }); assert.equal(no.status, 429); assert.deepEqual([no.body.why, no.body.words.thing], ['enough', 'car']); assert.equal(callsOf('book-online').length, 9);
    // And no more than ten tries a minute, whatever becomes of them.
    assert.equal((await send(app, { tap: tap(10) })).body.why, 'busy'); assert.equal(callsOf('book-online').length, 9);
  });
});

describe('what a booking’s link does', () => {
  const BOOKED = { done: true, title: '1234 KLM', customer: 'Lola', shop: 'Taller Rueda', offer: null, lines: [], shown: null, booking: { state: 'booked', open: true, when: '2026-12-29 16:00', starts_at: Date.UTC(2026, 11, 29, 15), service: 'Oil change', wrong: '' }, visit: null };
  const opened = async () => { recued.answers['see-my-visit'] = () => BOOKED; const app = await start(), link = linkIn(await send(app)); recued.calls.length = 0; return { app, link, ask: (path, options) => app.ask(app.customer, `/q/${link}/${path}`, options), change: (body) => app.ask(app.customer, `/q/${link}/change`, { method: 'POST', body }) }; };
  it('shows it, with everything to change it by', async () => { const { ask } = await opened(), { offer, moves, books } = (await ask('offer')).body; assert.equal(offer.booking.when, '2026-12-29 16:00'); assert.deepEqual([moves, books], [true, true]); });
  it('⛔ how far the thing is, told in the customers’ words: the shop’s own names for it stay in the shop', async () => {
    const { ask } = await opened(); recued.answers['see-my-visit'] = () => ({ ...BOOKED, booking: null, visit: { stage: 'approved', counts_as: 'approved', promised: '2026-12-30', closed: false, cancelled: false } });
    const { body, text } = await ask('offer'); assert.deepEqual(body.offer.visit, { promised: '2026-12-30', closed: false, cancelled: false, way: { n: 4, of: 5, tells: 'We are working on your car.' } }); assert.doesNotMatch(text, /approved|Go ahead/);
  });
  it('its own times are read for it alone, so the place it has counts as free', async () => {
    const { ask, link, app } = await opened(); await app.ask(app.customer, '/book/times'); const { body } = await ask('times'); assert.equal(body.ok, true); assert.deepEqual(body.times.days.map((day) => day.day), ['2026-12-29']); assert.deepEqual(callsOf('see-free-times').map((call) => call.args), [{}, { link: hashOf(link) }]);
  });
  it('moves it or gives it back, and nothing else that is sent along', async () => {
    const { change, link, app } = await opened(); await app.ask(app.customer, '/book/times'); await change({ do: 'move', when: '2026-12-29 08:30', link: 'x', recipe: 'move-car', plate: 'x' }); await change({ do: 'cancel' }); await change({ do: 'drop table' });
    assert.deepEqual(callsOf('change-my-booking').map((call) => call.args), [{ do: 'move', when: '2026-12-29 08:30', link: hashOf(link) }, { do: 'cancel', link: hashOf(link) }, { do: 'move', link: hashOf(link) }]);
    await app.ask(app.customer, '/book/times'); assert.equal(callsOf('see-free-times').length, 2, 'everybody sees the place that was given back');
  });
  it('⛔ and not without end', async () => { const { change } = await opened(); let status = 200, count = 0; while (status === 200 && count < 50) { ({ status } = await change({ do: 'move', when: '2026-12-29 08:30' })); count += 1; } assert.deepEqual([status, count], [429, 21]); });
  it('gives it to a calendar, as long as it stands', async () => {
    const { ask, link } = await opened(), file = await ask('booking.ics'); assert.equal(file.headers.get('content-type'), 'text/calendar; charset=utf-8'); assert.equal(file.headers.get('x-robots-tag'), 'noindex, nofollow'); assert.match(file.text, /SUMMARY:Take the car to Taller Rueda\r\n/); assert.match(file.text, /DTSTART:20261229T150000Z\r\n/); assert.ok(file.text.replaceAll('\r\n ', '').includes(`URL:http://localhost:2/q/${link}`));
    for (const booking of [null, { ...BOOKED.booking, open: false }]) { recued.answers['see-my-visit'] = () => ({ ...BOOKED, booking }); assert.equal((await ask('booking.ics')).status, 404); }
  });
});

/** The owner is asked the first time a recipe runs, and again after an update of the pack. A driver does not know that, and their booking must not get lost over it. */
describe('what waits until the owner says yes', () => {
  const WAITS = { ok: false, asked: true, ref: 'secret-ref' }, MINE = { done: true, title: '1234 KLM', shop: 'Taller Rueda', offer: null, lines: [], shown: null, visit: null, booking: { state: 'booked', open: true, when: TYPED.when, service: 'Oil change', wrong: '' } };
  let owner, there;
  beforeEach(() => {
    owner = WAITS; there = undefined; recued.door.follow = async (key, ref) => { assert.deepEqual([key, ref], [PAGE, 'secret-ref']); return owner; };
    recued.answers['see-my-visit'] = () => there ?? { outcome: { ok: false, why: 'said', say: 'This link does not open a visit.' } };
  });
  const asks = (recipe) => { recued.answers[recipe] = () => ({ outcome: WAITS }); };
  const opened = async () => { const app = await start(), reply = await send(app), link = linkIn(reply); return { app, reply, look: async () => (await app.ask(app.customer, `/q/${link}/offer`)).body, change: async (body) => (await app.ask(app.customer, `/q/${link}/change`, { method: 'POST', body })).body }; };

  it('⛔ a booking: its link shows at once what was asked for and whom to call, and the owner is asked once however often it is sent', async () => {
    asks('book-online'); const { app, reply, look } = await opened(), { offer, waits, said } = await look(); assert.deepEqual([reply.body.ok, reply.body.asked], [false, true]);
    assert.deepEqual(offer.booking, { state: 'asked', open: true, when: TYPED.when }); assert.deepEqual([offer.title, offer.shop, offer.phone, waits, said], ['Take the car to Taller Rueda', 'Taller Rueda', FREE.phone, { do: 'book' }, undefined]); assert.ok(!JSON.stringify(await look()).includes('secret-ref'));
    assert.deepEqual((await send(app)).body, reply.body); assert.equal(callsOf('book-online').length, 1);
    owner = { ok: true, answer: { done: true } }; there = MINE; const now = await look(); assert.deepEqual([now.offer.booking.state, now.waits, now.said], ['booked', undefined, { of: 'book', done: true }]); assert.equal((await look()).said, undefined);
  });
  it('⛔ a booking that came to nothing: whoever opens the link reads that, also later, and the driver can ask for it again', async () => {
    asks('book-online'); const { app, look } = await opened(); owner = { ok: false, why: 'no' }; const { offer, waits, said } = await look();
    assert.deepEqual([offer.booking, waits, said], [{ state: 'cancelled', open: false, when: TYPED.when }, undefined, { of: 'book', done: false }]); const later = await look(); assert.deepEqual([later.offer.booking.state, later.offer.phone, later.said], ['cancelled', FREE.phone, undefined]);
    owner = WAITS; await send(app); assert.equal(callsOf('book-online').length, 2); assert.equal((await look()).offer.booking.state, 'asked');
    // The owner says yes, and somebody else has had that time meanwhile.
    owner = { ok: true, answer: { done: false, why: 'full', say: 'That time is taken.' } }; const full = await look(); assert.deepEqual([full.offer.booking.state, full.said], ['cancelled', { of: 'book', done: false, why: 'full', say: 'That time is taken.' }]);
  });
  it('⛔ a change to a booking: it is shown while it waits, asked for once, and what came of it is told once', async () => {
    const { app, look, change } = await opened(), MOVE = { do: 'move', when: '2026-12-29 08:30' }; there = MINE; asks('change-my-booking');
    assert.deepEqual(await change(MOVE), { ok: false, asked: true }); const { offer, waits } = await look(); assert.deepEqual([offer.booking.when, waits], [TYPED.when, MOVE]);
    assert.deepEqual(await change({ do: 'cancel' }), { ok: false, asked: true }); assert.equal(callsOf('change-my-booking').length, 1); assert.deepEqual((await look()).waits, MOVE); owner = { ok: false, why: 'paused' }; assert.deepEqual((await look()).waits, MOVE);
    await app.ask(app.customer, '/book/times'); const reads = callsOf('see-free-times').length; owner = { ok: true, answer: { done: true } }; const now = await look(); assert.deepEqual([now.waits, now.said], [undefined, { of: 'change', do: 'move', done: true }]); assert.equal((await look()).said, undefined);
    await app.ask(app.customer, '/book/times'); assert.equal(callsOf('see-free-times').length, reads + 1, 'everybody sees the place that was given back');
    owner = WAITS; await change({ do: 'cancel' }); owner = { ok: false, why: 'no' }; assert.deepEqual((await look()).said, { of: 'change', do: 'cancel', done: false }); assert.equal((await look()).waits, undefined);
  });
  it('⛔ what Recued no longer knows: an answer can be given again, and a booking came to nothing', async () => {
    const waits = makeWaits({ follow: async () => ({ ok: false, why: 'gone' }) }); for (const of of ['answer', 'change', 'book']) waits.put(of, 'h', { ref: 'r' });
    assert.deepEqual([await waits.settle('answer', 'h'), await waits.settle('change', 'h')], [undefined, undefined]); assert.equal((await waits.settle('book', 'h')).done, false); assert.deepEqual(['answer', 'change', 'book'].map((of) => waits.get(of, 'h')), [undefined, undefined, { ref: undefined }]);
  });
  it('keeps the newest, also one that was sent again while Recued was asked about the one before', async () => {
    let tell; const waits = makeWaits({ follow: () => new Promise((done) => { tell = done; }), most: 2 }); for (const n of [1, 2, 3]) waits.put('answer', `h${n}`, { ref: `r${n}` });
    assert.deepEqual([1, 2, 3].map((n) => waits.get('answer', `h${n}`)?.ref), [undefined, 'r2', 'r3']); const came = waits.settle('answer', 'h3'); waits.put('answer', 'h3', { ref: 'r4' }); tell({ ok: true, answer: { done: true } });
    assert.equal((await came).done, true); assert.equal(waits.get('answer', 'h3').ref, 'r4');
  });
});

describe('the shop’s side of it', () => {
  const run = (app, cookie, recipe, args) => app.ask(app.staff, '/api/run', { method: 'POST', cookie, body: { layout: 'auto-repair', recipe, args } });
  it('⛔ a recipe that takes the customer’s link is given its fingerprint by the app, whatever the phone says', async () => {
    recued.keys.get(ANNA).push('book-car', 'receive-car', 'see-booking'); const app = await start(), cookie = await app.signIn(), link = async (thing) => hashOf((await app.ask(app.staff, '/api/offer', { method: 'POST', cookie, body: { layout: 'auto-repair', screen: 'car', does: 'link', args: { id: thing } } })).body.url.split('/q/')[1]);
    await run(app, cookie, 'book-car', { tap: 'tap-1', plate: 'A', link: 'from-the-phone' }); await run(app, cookie, 'receive-car', { tap: 'tap-2', plate: 'B' }); await run(app, cookie, 'see-booking', { id: 'tap-1', link: 'from-the-phone' }); await run(app, cookie, 'book-car', { plate: 'C', link: 'from-the-phone' });
    assert.deepEqual(recued.calls.filter((call) => call.key === ANNA && call.recipe !== 'see-cars').map((call) => call.args), [{ tap: 'tap-1', plate: 'A', link: await link('tap-1') }, { tap: 'tap-2', plate: 'B', link: await link('tap-2') }, { id: 'tap-1' }, { plate: 'C' }]);
  });
  it('a board that changes seldom is read as often as it says, and at once after a change', async () => {
    recued.keys.get(ANNA).push('see-bookings'); recued.keys.get(BOARD).push('see-bookings'); const app = await start(), cookie = await app.signIn(), screen = await listen(app.staff, cookie), count = (recipe) => callsOf(recipe).filter((call) => call.key === BOARD).length;
    await until(() => count('see-cars') > 4); assert.equal(count('see-bookings'), 1); await run(app, cookie, 'move-car', { id: 'v-1' }); await until(() => count('see-bookings') === 2); await screen.close();
  });
});

describe('the parts of it', () => {
  it('⛔ nothing of the days where only the shop books, but whom to call', () => { const { open, days, rows, shop, phone } = forAnybody({ ...FREE, books: false }); assert.deepEqual([open, days, rows, shop, phone], [false, [], [], FREE.shop, FREE.phone]); });
  it('today only the times that are still to come, where a shop takes the same day', () => assert.deepEqual(forAnybody({ ...FREE, days_before: 0 }).days.map((day) => [day.day, day.times]), [['2026-12-28', ['16:00']], ['2026-12-29', ['08:30', '16:00']]]));
  it('which times have a place', () => {
    const day = { day: '2026-12-29', closed: false, times: ['08:30', '12:00', '16:00'], full: ['12:00'], left: 2 }, free = (one, service) => placesOf(one, service).filter((place) => place.free).map((place) => place.time);
    assert.deepEqual(free(day), ['08:30', '16:00']); assert.deepEqual(free({ ...day, closed: true }), []); assert.deepEqual(free({ ...day, left: 0 }), []); assert.deepEqual(free({ ...day, left: null, full: null }), ['08:30', '12:00', '16:00']);
    assert.deepEqual(free(day, { until: '09:00', full: [] }), ['08:30'], 'the last time for this one'); assert.deepEqual(free(day, { until: null, full: ['2026-12-29'] }), [], 'none left of this one that day'); assert.deepEqual(free({ day: '2026-12-29' }), []);
  });
  it('how far something is: a stage of the shop’s own says what the one before it says, and one that is hidden counts only while it is there', () => {
    const layout = { stages: [{ id: 'in', tells: 'It is with us.' }, { id: 'wash' }, { id: 'aside', hide: true }, { id: 'out', tells: 'It is ready.' }] };
    assert.deepEqual(wayOf(layout, { stage: 'wash', counts_as: 'in' }), { n: 2, of: 3, tells: 'It is with us.' }); assert.deepEqual(wayOf(layout, { stage: 'aside', counts_as: 'aside' }), { n: 3, of: 4, tells: undefined }); assert.deepEqual(wayOf(layout, { stage: 'gone', counts_as: 'out' }), { n: 3, of: 3, tells: 'It is ready.' }); assert.equal(wayOf(layout, { stage: 'x', counts_as: 'y' }), undefined);
  });
  it('a file any calendar takes: escaped, folded at 75 bytes, and the same event after a move', () => {
    const file = calendarOf({ id: 'one', starts_at: Date.UTC(2026, 11, 29, 7, 30), title: `Ruiz, Gómez; hijos \\ ${'ñ'.repeat(60)}\nNext`, url: 'https://shop.example/q/abc', now: Date.UTC(2026, 11, 23) }), lines = file.split('\r\n');
    assert.ok(lines.every((line) => Buffer.byteLength(line) <= 75)); assert.ok(file.replaceAll('\r\n ', '').includes(`SUMMARY:Ruiz\\, Gómez\\; hijos \\\\ ${'ñ'.repeat(60)}\\nNext`)); assert.deepEqual([lines[0], lines.at(-2), lines.at(-1)], ['BEGIN:VCALENDAR', 'END:VCALENDAR', '']);
    const sequence = (now) => Number(/SEQUENCE:(\d+)/.exec(calendarOf({ id: 'one', starts_at: 0, title: 'x', now }))[1]); assert.ok(sequence(Date.UTC(2026, 11, 24)) > sequence(Date.UTC(2026, 11, 23))); assert.ok(sequence(Date.now()) < 2 ** 31);
  });
  it('who counts as one: an address, and a whole home network of the newer kind', () => {
    assert.equal(oneOf('::ffff:203.0.113.7'), '203.0.113.7'); assert.equal(oneOf('2001:db8:1:2:aaaa::1'), oneOf('2001:DB8:0001:2:bbbb:cccc:dddd:eeee')); assert.notEqual(oneOf('2001:db8:1:2::1'), oneOf('2001:db8:1:3::1')); assert.equal(oneOf('::1'), '0:0:0:0'); assert.equal(oneOf('fe80::1%en0'), 'fe80:0:0:0');
  });
  it('a limit counts anew after its time, and gives back what came to nothing', () => {
    let time = 0; const may = makeLimit(2, () => time, 1000); assert.deepEqual([may('a'), may('a'), may('a'), may('b')], [true, true, false, true]); may.back('a'); may.back('a'); assert.deepEqual([may('a'), may('a')], [true, false]); time = 1000; assert.equal(may('a'), true); may.back('nobody');
  });
  it('several who want the last place at once: each is tried again a few times, and then told', async () => {
    let calls = 0; const outcome = (why) => async () => { calls += 1; return calls < 4 ? { ok: false, why: 'moved' } : { ok: why === undefined, why }; }; assert.equal((await untilSettled(outcome())).ok, true); assert.equal(calls, 4);
    calls = 0; assert.equal((await untilSettled(async () => { calls += 1; return { ok: false, why: 'moved' }; }, 3)).why, 'moved'); assert.equal(calls, 3); calls = 0; await untilSettled(async () => { calls += 1; return { ok: false, why: 'silent' }; }); assert.equal(calls, 1, 'one without an answer may have been done');
  });
  it('which board a screen belongs to, and whose stages it goes by', () => {
    const screen = (id) => PACK.screens.find((one) => one.id === id), board = (id) => boardOf(PACK, screen(id)).id;
    assert.deepEqual(['cars', 'car', 'receive', 'quotation', 'inspect'].map(board), ['cars', 'cars', 'cars', 'cars', 'cars']); assert.deepEqual(['bookings', 'booking', 'book'].map(board), ['bookings', 'bookings', 'bookings']); assert.equal(pageBefore(PACK, screen('quotation')).id, 'car'); assert.equal(pageBefore(PACK, screen('car')), undefined, 'a booking becomes a car, and is not what lies behind it');
    assert.equal(stagesOf(PACK, screen('car')), PACK.stages); assert.equal(stagesOf(PACK, screen('booking')), screen('bookings').stages);
  });
});
