/** Who to contact while a car is here, booked or quoted (`contact-day.ts`): each reason brings the right driver on the right day and goes by
 *  itself, and nobody is written to twice. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { closeContactShop, contactShop, on } from './contact-day.js';
import { LONG, linkOf } from './repair-day.js';

vi.setConfig(LONG);
let day: Awaited<ReturnType<typeof contactShop>>;
beforeAll(async () => { day = await contactShop('2027-01-11'); }); // a Monday
afterAll(closeContactShop);

describe('a car that is ready', () => {
  it('⛔ is on the list once, for everybody, until somebody told its driver', async () => {
    const { anna, ben, agreed, list, message, note, seen } = day;
    await agreed('ready-a'); expect(await list()).toEqual([]);
    await anna.tap('move-car', { id: 'ready-a', seen: seen('ready-a'), stage: 'ready' });
    const [card, ...others] = await list(); expect(others).toEqual([]);
    expect(card).toMatchObject({ id: 'ready.ready-a', stage: 'ready', title: 'READY-A-1', car: 'Seat Ibiza', customer: 'Lola', phone: '600', todo: true });
    const open = await message('ready.ready-a');
    expect(open).toMatchObject({ title: 'READY-A-1', stage: 'ready', closed: false, told: null, offer: false, revision: 0, phone: '600', about: { screen: 'car', id: 'ready-a' }, money: { currency: 'EUR' },
      values: { customer: 'Lola', car: 'Seat Ibiza', plate: 'READY-A-1', total: '121.0000', shop: 'Taller Rueda', phone: '+34 600 000 000', when: null, work: null } });
    expect(open.text).toContain('is ready to collect');

    expect((await note(anna, 'ready.ready-a', 'whatsapp')).answer).toMatchObject({ done: true, already: false, say: 'Wrote on WhatsApp.' });
    expect(await list()).toMatchObject([{ id: 'ready.ready-a', stage: 'done', what: 'Anna: Wrote on WhatsApp', todo: false }]);
    // The same tap again is done already, and a colleague reads who was first.
    expect((await note(anna, 'ready.ready-a', 'whatsapp')).answer).toMatchObject({ done: true, already: true });
    expect((await note(ben, 'ready.ready-a', 'call')).answer).toMatchObject({ done: false, why: 'first', who: 'Anna', what: 'Wrote on WhatsApp' });
    expect((await message('ready.ready-a')).told).toMatchObject({ who: 'Anna', what: 'Wrote on WhatsApp' });
    expect((await anna.call('see-car', { id: 'ready-a' })).answer.story[0]).toMatchObject({ who: 'Anna', what: 'Wrote on WhatsApp: Ready to collect' });
  });

  it('is back when somebody puts it back, and by itself when the car still stands there a week later', async () => {
    const { anna, ben, handOver, list, message, note, waiting } = day;
    expect((await note(ben, 'ready.ready-a', 'undo')).answer).toMatchObject({ done: true, already: false }); expect(await waiting()).toEqual(['ready.ready-a']);
    expect((await note(ben, 'ready.ready-a', 'undo')).answer).toMatchObject({ done: true, already: true });
    expect((await note(ben, 'ready.ready-a', 'call')).answer).toMatchObject({ done: true }); expect(await waiting()).toEqual([]);
    on('2027-01-12'); expect(await list()).toEqual([]);
    on('2027-01-18'); expect(await list()).toEqual([]);
    on('2027-01-19'); expect(await waiting()).toEqual(['ready.ready-a']);
    expect((await note(anna, 'ready.ready-a', 'text')).answer).toMatchObject({ done: true, already: false });
    await handOver('ready-a'); expect(await waiting()).toEqual([]);
    expect(await message('ready.ready-a')).toMatchObject({ closed: true, say: 'This car is not waiting to be collected any more.' });
  });

  it('⛔ has no card without a way to reach its driver, and nobody can note one that is made up', async () => {
    const { anna, handOver, note, ready, rowOf, shop, waiting } = day;
    await ready('ready-b', { customer_phone: '' }); expect(await waiting('ready-b')).toEqual([]);
    for (const id of ['ready.nothing', 'due.ready-b', 'nonsense', 'nonsense.ready-b']) { expect((await note(anna, id, 'call')).errors.join(), id).toContain('This is not on the list any more'); expect(rowOf('contact', id)).toBeNull(); }
    expect((await note(anna, '', 'call')).errors.length).toBeGreaterThan(0);
    expect((await note(anna, 'ready.ready-b', 'never')).errors.join()).toContain('so it is no offer');
    expect((await shop.owner('see-who-to-contact')).errors.join()).toContain('In Recued, use “Whom to contact”');
    await handOver('ready-b');
  });
});

describe('a booking', () => {
  it('⛔ is on the list on the last day the shop is open before it, and once more when it was moved', async () => {
    const { anna, book, bookingSeen, list, message, note, shop, waiting } = day, ours = ['mon', 'mon-early', 'tue'];
    on('2027-01-21'); await book('mon', '2027-01-25 08:30'); await book('mon-early', '2027-01-25 08:00'); await book('tue', '2027-01-26 08:00');
    expect(await waiting(...ours)).toEqual([]);
    on('2027-01-22'); // a Friday
    expect(await waiting(...ours)).toEqual(['tomorrow.mon-early.2027-01-25', 'tomorrow.mon.2027-01-25']);
    expect(await list('mon')).toMatchObject([{ stage: 'tomorrow', title: 'MON 1', customer: 'Mia', what: '08:30 · Service with oil change', day: '2027-01-25' }]);
    expect(await message('tomorrow.mon.2027-01-25')).toMatchObject({ about: { screen: 'booking', id: 'mon' }, values: { when: '2027-01-25 08:30', work: 'Service with oil change' }, closed: false });
    // The shop closes that Monday, so the next day it is open is Tuesday.
    await shop.owner('close-days', { from: '2027-01-25', why: 'Holiday' }); expect(await waiting(...ours)).toEqual(['tomorrow.tue.2027-01-26']);
    await shop.owner('close-days', { from: '2027-01-25', open: true });
    expect((await note(anna, 'tomorrow.mon.2027-01-25', 'text')).answer).toMatchObject({ done: true }); expect(await waiting(...ours)).toEqual(['tomorrow.mon-early.2027-01-25']);
    expect((await anna.tap('change-booking', { id: 'mon', seen: bookingSeen('mon'), when: '2027-01-26 08:30' })).answer).toMatchObject({ done: true });
    expect(await message('tomorrow.mon.2027-01-25')).toMatchObject({ closed: true, say: 'This booking was moved or cancelled.' });
    on('2027-01-25'); expect(await waiting(...ours)).toEqual(['tomorrow.tue.2027-01-26', 'tomorrow.mon.2027-01-26']);
    for (const id of ours) await anna.tap('end-booking', { id, seen: bookingSeen(id) });
    expect(await waiting(...ours)).toEqual([]);
  });

  it('counts for somebody at the shop while it waits for their word, or while its driver changed it and nobody took note', async () => {
    const { anna, board, page, shop } = day, link = linkOf('online'), row = async () => (await board.call('see-bookings')).answer.rows.find((one: { id: string }) => one.id === 'online');
    on('2027-01-27'); await shop.owner('set-booking-times', { confirms: 'yes' });
    expect((await page.tap('book-online', { tap: 'online', link, service: 'service', when: '2027-02-01 08:00', plate: 'ONLINE 1', customer_name: 'Noa', customer_phone: '800' })).answer).toMatchObject({ done: true });
    expect(await row()).toMatchObject({ stage: 'asked', todo: true });
    expect((await anna.tap('change-booking', { id: 'online', seen: (await row()).revision, confirm: true })).answer).toMatchObject({ done: true }); expect(await row()).toMatchObject({ stage: 'later', todo: false });
    await shop.owner('set-booking-times', { confirms: 'no' });
    expect((await page.tap('change-my-booking', { link, do: 'move', when: '2027-02-02 08:00' })).answer).toMatchObject({ done: true }); expect(await row()).toMatchObject({ todo: true });
    expect((await anna.tap('notice-booking', { id: 'online', seen: (await row()).revision })).answer).toMatchObject({ done: true }); expect(await row()).toMatchObject({ todo: false });
  });
});

describe('a quotation', () => {
  it('⛔ without an answer is on the list from the second day on, until there is one', async () => {
    const { anna, list, message, note, page, receive, rowOf, seen, send, shop, waiting } = day;
    on('2027-02-01', '17:00'); await receive('open'); await anna.tap('save-line', { id: 'open', tap: 'open-a', kind: 'part', what: 'Battery', price: 100, quantity: 1 }); await send('open', 'open-1', linkOf('open'));
    on('2027-02-02', '18:00'); expect(await list('open')).toEqual([]);
    on('2027-02-03', '08:00'); expect(await list('open')).toMatchObject([{ id: 'quotation.open.q-open-1', stage: 'quotation', title: 'OPEN-1', customer: 'Lola', phone: '600', what: '121.00 EUR', todo: true }]);
    expect((await shop.owner('list-who-to-contact')).answer.rows.find((row: { id: string }) => row.id === 'quotation.open.q-open-1')).toMatchObject({ why: 'No answer yet', title: 'OPEN-1', customer: 'Lola', phone: '600', what: '121.00 EUR' });
    expect(await message('quotation.open.q-open-1')).toMatchObject({ about: { screen: 'car', id: 'open' }, values: { total: '121.0000' } });
    await note(anna, 'quotation.open.q-open-1', 'call'); expect(await list('open')).toMatchObject([{ id: 'quotation.open.q-open-1', stage: 'done' }]);
    // A new version waits for an answer of its own.
    await anna.tap('save-line', { id: 'open', tap: 'open-b', kind: 'part', what: 'Clamp', price: 10, quantity: 1 }); expect((await send('open', 'open-2', linkOf('open'))).errors).toEqual([]);
    on('2027-02-05'); expect(await waiting('open')).toEqual(['quotation.open.q-open-2']);
    const { offer } = (await page.call('see-my-visit', { link: linkOf('open') })).answer; await page.tap('answer-quotation', { link: linkOf('open'), offer, yes: false });
    expect(await waiting('open')).toEqual([]); expect((await message('quotation.open.q-open-2')).closed).toBe(true);
    // The driver said no to all of it and takes the car home: that is work for later too, and no reason for a thank-you.
    expect((await anna.tap('cancel-visit', { id: 'open', seen: seen('open'), reason: 'Said no' })).answer).toMatchObject({ done: true });
    expect(rowOf('contact', 'declined.open')).toMatchObject({ reason: 'declined', what: 'Battery, Clamp', from: '2027-02-12', until: '2027-03-14' }); expect(rowOf('contact', 'thanks.open')).toBeNull();
    on('2027-02-11'); expect(await list('open')).toEqual([]);
    on('2027-02-12'); expect(await list('open')).toMatchObject([{ id: 'declined.open', stage: 'declined', what: 'Battery, Clamp' }]);
    on('2027-03-14'); expect(await waiting('open')).toEqual(['declined.open']); on('2027-03-15'); expect(await list('open')).toEqual([]);
  });
});
