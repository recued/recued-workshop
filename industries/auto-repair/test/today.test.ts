/** The owner's day (`contact-day.ts`): each car is where it belongs, and the notification comes only on a morning that has something to say. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { closeContactShop, contactShop, on, type Row } from './contact-day.js';
import { LONG, linkOf, partsOf, repairShop } from './repair-day.js';

vi.setConfig(LONG);
let day: Awaited<ReturnType<typeof contactShop>>;
/** What reached the owner. */
const listen = (shop: Awaited<ReturnType<typeof repairShop>>['shop']) => { const told: Row[] = []; shop.storage.eventBus!.subscribe('the owner', { kinds: ['notification.notify'] }, (event) => { told.push(event as Row); }); return told; };
let told: Row[];
beforeAll(async () => { day = await contactShop('2027-01-08'); told = listen(day.shop); }); // a Friday
afterAll(closeContactShop);

const PARTS = ['Comes in today', 'Was booked and did not come', 'Waits for the shop’s answer', 'Waits for the driver’s answer', 'Promised for today or before', 'Ready to collect', 'Parts on order'];
/** How many there are of each, and the rows of each, as the owner reads them in Recued. */
const today = async () => {
  const reply = await day.shop.owner('your-shop-today'); expect(reply.errors).toEqual([]);
  const [card, ...tables] = partsOf(reply) as [{ fields: Row[] }, ...Array<{ rows: Row[] }>], numbers = Object.fromEntries(card.fields.map(({ label, value }) => [label, value]));
  return { numbers, of: Object.fromEntries(PARTS.map((name, i) => [name, tables[i]!.rows])) };
};
const tell = async (shop = day.shop) => { const reply = await shop.owner('tell-me-each-morning'); expect(reply.errors).toEqual([]); return reply; };

describe('a shop with nothing in it', () => {
  it('⛔ has a day of zeros, and nobody is told that there is nothing', async () => {
    const { numbers, of } = await today();
    expect(numbers).toEqual({ 'Today is': '2027-01-08', ...Object.fromEntries(PARTS.map((name) => [name, 0])) }); expect(Object.values(of).flat()).toEqual([]);
    await tell(); expect(told).toEqual([]);
  });
});

describe('a day with some of everything', () => {
  it('⛔ has each car where it belongs, and no other', async () => {
    const { anna, page, shop, agreed, book, lines, ready, receive, send } = day;
    // In the shop: one is late, with a part on order. One has time, one is ready, one waits for its driver, and one driver asks something.
    await agreed('late', { promised_on: '2027-01-11' }); const [front] = await lines('late'); expect((await anna.tap('save-line', { id: 'late', line: front!.id, seen: front!.revision, do: 'ordered' })).errors).toEqual([]);
    await agreed('in-time', { promised_on: '2027-01-13' }); await ready('done', { promised_on: '2027-01-11' });
    await receive('waits'); await anna.tap('save-line', { id: 'waits', tap: 'waits-a', kind: 'part', what: 'Battery', price: 90, quantity: 1 }); expect((await send('waits', 'waits-1', linkOf('waits'))).errors).toEqual([]);
    await receive('asks'); expect((await page.tap('ask-the-shop', { link: linkOf('asks'), question: 'Is it the battery?' })).answer).toMatchObject({ done: true });
    // Booked: for the Monday, for the Tuesday, later on, and two that somebody at the shop has to look at.
    await book('monday', '2027-01-11 08:00'); await book('second', '2027-01-12 08:30'); await book('first', '2027-01-12 08:00'); await book('thursday', '2027-01-14 08:00');
    const done = (reply: Awaited<ReturnType<typeof page.tap>>) => { expect(reply.errors).toEqual([]); expect(reply.answer).toMatchObject({ done: true }); };
    const online = async (tap: string, when: string) => done(await page.tap('book-online', { tap, link: linkOf(tap), service: 'service', when, plate: `${tap} 1`, customer_name: 'Noa', customer_phone: '700' }));
    await online('moved', '2027-01-13 08:00'); done(await page.tap('change-my-booking', { link: linkOf('moved'), do: 'move', when: '2027-01-13 08:30' }));
    expect((await shop.owner('set-booking-times', { confirms: 'yes' })).errors).toEqual([]); await online('asked', '2027-01-14 08:30');

    on('2027-01-12', '07:00'); const { numbers, of } = await today(), plates = (name: string) => of[name]!.map((row) => row.plate);
    expect(plates('Comes in today')).toEqual(['FIRST 1', 'SECOND 1']); expect(of['Comes in today']![0]).toMatchObject({ time: '08:00', customer: 'Mia', phone: '700' });
    expect(plates('Was booked and did not come')).toEqual(['MONDAY 1']);
    expect(plates('Waits for the shop’s answer').sort()).toEqual(['ASKED 1', 'ASKS-1', 'MOVED 1']); expect(of['Waits for the shop’s answer']!.map((row) => row.what).join()).toContain('Is it the battery?');
    expect(plates('Waits for the driver’s answer')).toEqual(['WAITS-1']);
    expect(plates('Promised for today or before')).toEqual(['LATE-1']); expect(of['Promised for today or before']![0]).toMatchObject({ promised: '2027-01-11', customer: 'Lola' });
    expect(plates('Ready to collect')).toEqual(['DONE-1']);
    expect(of['Parts on order']).toMatchObject([{ what: 'Front pads', plate: 'LATE-1' }]);
    expect(numbers).toEqual({ 'Today is': '2027-01-12', 'Comes in today': 2, 'Was booked and did not come': 1, 'Waits for the shop’s answer': 3, 'Waits for the driver’s answer': 1, 'Promised for today or before': 1, 'Ready to collect': 1, 'Parts on order': 1 });
    // A car promised for today is said on the day itself.
    on('2027-01-13', '07:00'); expect((await today()).of['Promised for today or before']!.map((row) => row.plate).sort()).toEqual(['IN-TIME-1', 'LATE-1']);
  });

  it('⛔ is told in one notification, in numbers, without a name or a plate', async () => {
    on('2027-01-12', '07:00'); await tell(); expect(told).toHaveLength(1);
    const { title, text } = told[0]!; expect(title).toBe('Your shop today');
    for (const line of ['Comes in today: 2, the first at 08:00', 'Was booked and did not come: 1', 'Waits for the shop’s answer: 3', 'Waits for the driver’s answer: 1', 'Promised for today or before: 1', 'Ready to collect: 1', 'Parts on order: 1']) expect(text.split('\n')).toContain(line);
    for (const theirs of ['Lola', 'Mia', 'Noa', 'LATE', 'FIRST', '600', '700', 'battery']) expect(text).not.toContain(theirs);
  });

  it('says only what there is', async () => {
    const { handOver } = day; told.length = 0; on('2027-01-12', '18:00'); await handOver('done');
    on('2027-01-15', '07:00'); await tell(); expect(told).toHaveLength(1); expect(told[0]!.text).not.toContain('Ready to collect'); expect(told[0]!.text).not.toContain('Comes in today');
  });

  it('⛔ is not told on a day the shop takes no cars in: a Sunday, and one the owner closed. Who asks is shown it all the same', async () => {
    const { shop } = day; told.length = 0;
    on('2027-01-17', '07:00'); await tell(); expect(told).toEqual([]); expect((await today()).numbers['Parts on order']).toBe(1);
    expect((await shop.owner('close-days', { from: '2027-01-18', why: 'Holiday' })).errors).toEqual([]); on('2027-01-18', '07:00'); await tell(); expect(told).toEqual([]);
    expect((await shop.owner('close-days', { from: '2027-01-18', open: true })).errors).toEqual([]); await tell(); expect(told).toHaveLength(1);
  });

  it('⛔ is the owner’s: it asks nobody, changes nothing, and is no recipe of anybody’s phone', async () => {
    const { shop, anna, visitOf, rowOf } = day, asked = shop.asks().length, before = [visitOf('late')!._record.revision, rowOf('booking', 'thursday')!._record.revision];
    await today(); await tell(); expect(shop.asks()).toHaveLength(asked); expect([visitOf('late')!._record.revision, rowOf('booking', 'thursday')!._record.revision]).toEqual(before);
    for (const recipe of ['your-shop-today', 'tell-me-each-morning']) expect((await anna.list()).join(), recipe).not.toContain(recipe);
  });
});

describe('a shop that never set the times cars can be brought in', () => {
  it('is told every day, also on a Sunday', async () => {
    const { shop, receive } = await repairShop(), heard = listen(shop); shop.storage.serverTimeZoneStore!.write('fixed', 'Europe/Madrid', Date.now());
    await receive('alone', { promised_on: '2027-01-15' }); on('2027-01-17', '07:00'); await tell(shop); expect(heard.map(({ text }) => text.split('\n')[0])).toEqual(['Promised for today or before: 1']);
  });
});
