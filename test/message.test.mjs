/** A message to a customer, as it is filled in on the page before a person sends it. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fill, namesIn, readable, textFor } from '../app/page/fill.js';
import { makeFormat } from '../app/page/format.js';
import { waysTo } from '../app/page/share.js';
import { makeSay } from '../app/page/words.js';
import { sample } from '../app/server/sample.mjs';
import { layoutOf } from './helpers/packs.mjs';
import * as usual from '../industries/auto-repair/usual.mjs';

const fmt = makeFormat(makeSay({ lang: 'en-GB' })), read = readable(fmt, 'EUR');

describe('a message', () => {
  it('has each value in its place, and every one of a name that is there twice', () => {
    assert.equal(fill('Hello {customer}.\n{shop}, {shop}', { customer: 'Lola', shop: 'Taller Rueda' }), 'Hello Lola.\nTaller Rueda, Taller Rueda');
  });
  it('⛔ loses a whole line when that names something there is nothing for, never half of one', () => {
    const text = 'Hello {customer}.\nIt comes to {total}, on {when}.\nCall us: {phone}\n{shop}';
    assert.equal(fill(text, { customer: '', total: '12', when: null, phone: undefined, shop: 'Us' }), 'Us');
    assert.equal(fill(text, { customer: 'Lola', total: '12', when: 'Friday', phone: ' ', shop: 'Us' }), 'Hello Lola.\nIt comes to 12, on Friday.\nUs');
  });
  it('keeps a name nobody knows as it was typed, so whoever sends it sees that', () => { assert.equal(fill('Hello {custmer}.', { customer: 'Lola' }), 'Hello {custmer}.'); });
  it('⛔ fills in nothing that came in with a value', () => { assert.equal(fill('{work}', { work: 'the {shop} sign', shop: 'Us' }), 'the {shop} sign'); assert.equal(fill('{a}', { a: '$& $1' }), '$& $1'); });
  it('says a day in full and an amount with its currency, for whoever reads it tomorrow', () => {
    assert.equal(read('2026-12-28'), 'Monday 28 December'); assert.equal(read('2026-12-28 08:30'), 'Monday 28 December, 8:30'); assert.equal(read('121.0000'), '€121.00'); assert.equal(read('Seat Ibiza'), 'Seat Ibiza'); assert.equal(read(null), null);
    const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10); assert.ok(!/tomorrow/i.test(read(day)));
  });
  it('has the customer’s page and the page to book in it, and leaves the second out while customers do not book by themselves', () => {
    const thing = { text: usual.MESSAGES.declined, values: { customer: 'Lola', car: 'Seat Ibiza', work: 'Rear pads', phone: '+34 600 000 000' } }, given = { fmt, shop: 'Taller Rueda', links: { link: 'https://c.example/q/1', book: 'https://c.example/book' } };
    assert.match(textFor(thing, given), /Call us: \+34 600 000 000\nYou can choose a time here: https:\/\/c\.example\/book\n/); const without = textFor({ ...thing, books: false }, given); assert.ok(!without.includes('/book') && without.includes('Shall we do it now? Call us: +34 600 000 000\nIf you would'), without);
    assert.match(textFor({ text: '{link}', values: {} }, given), /\/q\/1$/); assert.equal(textFor({ text: 'Hello\n{link}', values: {} }, { ...given, links: {} }), 'Hello');
  });
  it('knows which names a text has', () => { assert.deepEqual(namesIn('{a} and {b_c}\n{a}, { d }'), ['a', 'b_c', 'a']); assert.deepEqual(namesIn(null), []); });
});

describe('the ways to send it', () => {
  it('open the phone’s own messages and WhatsApp with the words in them', () => {
    const { text, whatsapp } = waysTo('+34 600-111 222', 'Hello & bye\n100 %'); assert.equal(text, 'sms:+34600111222?&body=Hello%20%26%20bye%0A100%20%25'); assert.equal(whatsapp, 'https://wa.me/34600111222?text=Hello%20%26%20bye%0A100%20%25');
  });
  it('let the person choose in WhatsApp when a number has no country in front', () => { assert.equal(waysTo('600 111 222', 'x').whatsapp, 'https://wa.me/?text=x'); assert.equal(waysTo(null, 'x').text, 'sms:?&body=x'); });
});

describe('the repair shop’s usual messages', () => {
  const { review: _review, ...texts } = usual.MESSAGES, known = ['customer', 'car', 'plate', 'when', 'work', 'total', 'shop', 'phone', 'link', 'book', 'review'];
  it('⛔ name only what the app can fill in, and make sense with nothing but the car', () => {
    for (const [name, text] of Object.entries(texts)) {
      assert.deepEqual(namesIn(text).filter((one) => !known.includes(one)), [], name); const bare = fill(text, { ...Object.fromEntries(known.map((one) => [one, ''])), car: 'Seat Ibiza', shop: 'Us' });
      assert.ok(!/[{}]|: *$|\(\)|^(Or|Also|And) /m.test(bare), `${name}: ${bare}`); assert.ok(bare.endsWith('Us'), name);
    }
  });
  it('⛔ an offer says how to have no more of them', () => { for (const name of ['declined', 'due', 'thanks']) assert.match(texts[name], /would rather not get messages like this/, name); });
});

it('the preview of a layout has a message in it, with nothing left to fill in', () => {
  const layout = { ...layoutOf('auto-repair') }; layout.screens = layout.screens.map((screen) => ({ ...screen, on: screen.on ?? ['phone'] })); layout.checklists = {};
  const { answers } = sample({ ...layout, fields: layout.fields ?? {}, words: layout.words ?? {} }), one = answers['see-message']; assert.equal(namesIn(fill(one.text, one.values)).length, 0); assert.ok(answers['see-who-to-contact'].rows.some((row) => row.todo === true));
});
