/** Who to contact after a visit (`contact-day.ts`): a thank-you, the work a driver said no to, and the next service. Each comes on its day, and
 *  whoever wants no offers gets none. The shop's own words for all of it, and sending one by email. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { closeContactShop, contactShop, on, type Row } from './contact-day.js';
import { LONG, linkOf } from './repair-day.js';

vi.setConfig(LONG);
let day: Awaited<ReturnType<typeof contactShop>>;
beforeAll(async () => { day = await contactShop('2027-04-05'); }); // a Monday
afterAll(closeContactShop);

describe('after the visit', () => {
  it('⛔ a thank-you the day after, with an address for reviews; what they said no to after a week; the next service a month before', async () => {
    const { anna, ben, handOver, list, message, note, ready, seen, shop, visitOf, waiting } = day;
    await ready('after', { plate: '1111 AAA' });
    expect((await anna.tap('hand-over-car', { id: 'after', seen: seen('after'), next_due: '2027-04-05' })).errors.join()).toContain('Write a day to come');
    await handOver('after', { next_due: '2027-09-20' }); expect(visitOf('after')).toMatchObject({ next_due: '2027-09-20', archived: true });
    on('2027-04-06'); expect(await list('after')).toEqual([]);
    expect((await shop.owner('set-driver-messages', { review: 'example.test/reviews' })).errors.join()).toContain('Write the whole address');
    expect((await shop.owner('set-driver-messages', { review: 'https://example.test/reviews' })).errors).toEqual([]);
    expect(await list('after')).toMatchObject([{ id: 'thanks.after', stage: 'thanks', title: '1111 AAA', customer: 'Lola', todo: true }]);
    expect((await message('thanks.after')).values).toMatchObject({ review: 'https://example.test/reviews' });
    await note(anna, 'thanks.after', 'text'); expect(await list('after')).toMatchObject([{ id: 'thanks.after', stage: 'done' }]);
    on('2027-04-11'); expect(await list('after')).toEqual([]);
    on('2027-04-12'); expect(await list('after')).toMatchObject([{ id: 'declined.after', what: 'Rear pads' }]); expect(await message('declined.after')).toMatchObject({ offer: true, about: { screen: 'car', id: 'after' }, values: { work: 'Rear pads' } });
    await note(ben, 'declined.after', 'skip'); expect(await waiting('after')).toEqual([]);
    on('2027-08-20'); expect(await list('after')).toEqual([]);
    on('2027-08-21'); expect(await list('after')).toMatchObject([{ id: 'due.after', stage: 'due', day: '2027-09-20' }]); expect((await message('due.after')).values).toMatchObject({ when: '2027-09-20' });
    on('2027-10-04'); expect(await waiting('after')).toEqual(['due.after']); on('2027-10-05'); expect(await list('after')).toEqual([]);
  });

  it('⛔ nobody gets an offer whose car is here or booked, and a car that was here again starts anew', async () => {
    const { anna, book, bookingSeen, handOver, page, ready, receive, rowOf, seen, send, waiting } = day, ours = ['twice', 'twice-again', 'twice-third'];
    on('2027-11-01'); await ready('twice', { plate: '2222 BBB' }); await handOver('twice', { next_due: '2027-11-29' });
    // The next service is near and there is work left over: one card, not two.
    on('2027-11-08'); expect(await waiting(...ours)).toEqual(['due.twice']);
    await book('twice-again', '2027-11-18 08:00', { plate: '2222-bbb' }); expect(await waiting(...ours)).toEqual([]);
    on('2027-11-18'); expect((await anna.tap('receive-booked-car', { id: 'twice-again', seen: bookingSeen('twice-again') })).answer).toMatchObject({ done: true }); expect(await waiting(...ours)).toEqual([]);
    // It came for that very service, so the day said last time is not offered again. A day further off is.
    expect((await anna.call('see-car', { id: 'twice-again' })).answer.values).toEqual({ next_due: null });
    await anna.tap('save-line', { id: 'twice-again', tap: 'tw-a', kind: 'part', what: 'Oil', price: 50, quantity: 1 }); await send('twice-again', 'tw-1', linkOf('twice-again'));
    const { offer, lines: shown, total } = (await page.call('see-my-visit', { link: linkOf('twice-again') })).answer; await page.tap('answer-quotation', { link: linkOf('twice-again'), offer, yes: true, name: 'Lola', chosen: shown.map((line: Row) => line.id), total: Number(total).toFixed(2) });
    await anna.tap('move-car', { id: 'twice-again', seen: seen('twice-again'), stage: 'ready' }); await handOver('twice-again', { next_due: '2028-11-20' });
    expect(rowOf('contact', 'due.twice')).toMatchObject({ until: '2027-11-17' }); expect(rowOf('contact', 'declined.twice')).toMatchObject({ until: '2027-11-17' }); expect(rowOf('contact', 'declined.twice-again')).toBeNull();
    on('2027-11-25'); expect(await waiting(...ours)).toEqual([]);
    await receive('twice-third', { plate: '2222 BBB' }); expect((await anna.call('see-car', { id: 'twice-third' })).answer.values).toEqual({ next_due: '2028-11-20' });
    // A visit that comes to nothing says nothing about the next service.
    await anna.tap('cancel-visit', { id: 'twice-third', seen: seen('twice-third') }); expect(rowOf('contact', 'due.twice-again')).toMatchObject({ until: '2028-12-04' });
  });

  it('⛔ who wants no more offers gets none for that car, that phone number or that address, and still hears that their car is ready', async () => {
    const { anna, handOver, note, ready, rowOf, shop, waiting } = day, ours = ['no-a', 'no-b', 'no-c', 'no-d', 'no-e'];
    on('2028-01-10'); const phones = { 'no-a': '+34 633-111', 'no-b': '+34633 111', 'no-c': '+34 655' } as Row, plates = { 'no-a': '3333 CCC', 'no-b': '4444 DDD', 'no-c': '5555 EEE' } as Row;
    for (const tap of ['no-a', 'no-b', 'no-c']) { await ready(tap, { plate: plates[tap], customer_phone: phones[tap], ...(tap === 'no-b' ? {} : { customer_email: tap === 'no-a' ? 'Lola@example.test' : 'mia@example.test' }) }); await handOver(tap); }
    on('2028-01-17'); expect((await waiting(...ours)).sort()).toEqual(['declined.no-a', 'declined.no-b', 'declined.no-c']);
    expect((await note(anna, 'declined.no-a', 'never')).answer).toMatchObject({ done: true, say: 'Wants no more offers.' }); expect(await waiting(...ours)).toEqual(['declined.no-c']);
    // The same car with another number, and another car with the same address.
    await ready('no-d', { plate: '3333-ccc', customer_phone: '+34 999' }); expect(await waiting(...ours)).toContain('ready.no-d'); await handOver('no-d', { next_due: '2028-02-01' });
    await ready('no-e', { plate: '6666 FFF', customer_phone: '', customer_email: 'lola@example.test' }); await handOver('no-e', { next_due: '2028-02-01' });
    on('2028-01-24'); expect(await waiting(...ours)).toEqual(['declined.no-c']);
    // The owner sees who that is, and can let them have offers again. It takes nobody else by mistake.
    expect((await shop.owner('set-driver-messages', { again: '7777 GGG' })).errors.join()).toContain('Nobody by this number plate');
    const wants = async (more: Row = {}) => { const reply = await shop.owner('set-driver-messages', more); expect(reply.errors).toEqual([]); return reply.answer.fields.find((field: Row) => field.label === 'Want no offers').value; };
    expect(await wants()).toBe('Lola 3333 CCC'); expect(await wants({ again: '3333-ccc' })).toBe(''); expect(rowOf('contact', 'declined.no-a')).toMatchObject({ never: false, how: null, changed_by: 'The owner' });
    expect((await waiting(...ours)).sort()).toEqual(['declined.no-b', 'declined.no-c', 'due.no-d', 'due.no-e']);
  });

  it('can be taken back by whoever tapped it by mistake, on any day', async () => {
    const { anna, ben, note, waiting } = day;
    await note(anna, 'due.no-d', 'never'); expect(await waiting('no-d')).toEqual([]); on('2028-03-20'); expect((await note(ben, 'due.no-d', 'undo')).answer).toMatchObject({ done: true, already: false });
    on('2028-02-01'); expect(await waiting('no-d')).toEqual(['due.no-d']);
  });

  it('two cars without a plate are not taken for one', async () => {
    const { handOver, ready, receive, waiting } = day, ours = ['bare-a', 'bare-b'];
    on('2028-04-03'); for (const tap of ours) { await ready(tap, { plate: '', customer_phone: `+34 ${tap}` }); await handOver(tap); }
    on('2028-04-10'); expect((await waiting(...ours)).sort()).toEqual(['declined.bare-a', 'declined.bare-b']);
    await receive('bare-c', { plate: '' }); expect(await waiting(...ours)).toHaveLength(2);
  });
});

describe('the shop’s own words', () => {
  it('keeps what is not sent, and a message that was emptied is one nobody is asked to send', async () => {
    const { message, rowOf, shop, waiting } = day, before = (await message('declined.bare-a')).text; expect(before).toContain('you left this for later: {work}');
    expect((await shop.owner('set-driver-messages', { declined: 'Hola {customer}: {work}?' })).errors).toEqual([]);
    expect(rowOf('wording', 'shop')).toMatchObject({ declined: 'Hola {customer}: {work}?', review: 'https://example.test/reviews', ready: expect.stringContaining('ready to collect') });
    expect((await message('declined.bare-a')).text).toBe('Hola {customer}: {work}?');
    expect((await shop.owner('set-driver-messages', { clear: ['declined'] })).errors).toEqual([]); expect(await waiting('bare-a', 'bare-b')).toEqual([]);
    // And it stays so when something else is changed.
    expect((await shop.owner('set-driver-messages', { due: 'Time for a service, {customer}: {book}' })).errors).toEqual([]); expect(await waiting('bare-a', 'bare-b')).toEqual([]); expect(rowOf('wording', 'shop')!.declined || null).toBeNull();
    expect((await shop.owner('set-driver-messages', { declined: before })).errors).toEqual([]); expect(await waiting('bare-a', 'bare-b')).toHaveLength(2);
  });

  it('⛔ sends no email without the shop’s mailbox, and then notes nothing', async () => {
    const { anna, rowOf, shop } = day, id = 'declined.bare-a', mail = (more: Row = {}) => anna.tap('email-message', { id, to: 'lola@example.test', subject: 'Taller Rueda', body: 'Hello', ...more });
    expect((await mail()).errors.join()).toContain('The owner chooses the mailbox first'); expect(rowOf('contact', id)!.how || null).toBeNull();
    await shop.owner('set-repair-shop-rates', { mailbox: 'nobody' }); expect((await mail({ to: '' })).errors.join()).toContain('There is no email address for this driver'); expect((await mail({ body: ' ' })).errors.length).toBeGreaterThan(0);
    expect((await mail()).errors.length).toBeGreaterThan(0); expect(rowOf('contact', id)!.how || null).toBeNull();
  });
});
