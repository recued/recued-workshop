/** One link for the whole visit (`repair-day.ts`): what a driver finds behind it, from the booking to the day they collect the car. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { LONG, closeShop, linkOf, repairShop, secretOf } from './repair-day.js';

vi.setConfig(LONG);
type Day = Awaited<ReturnType<typeof repairShop>>;
let shop: Day['shop'], anna: Day['anna'], board: Day['board'], page: Day['page'], rowOf: Day['rowOf'], visitOf: Day['visitOf'], seen: Day['seen'], lines: Day['lines'], send: Day['send'], receive: Day['receive'];
beforeAll(async () => { ({ shop, anna, board, page, rowOf, visitOf, seen, lines, send, receive } = await repairShop()); await shop.owner('set-booking-times', { note: 'Bring the papers.' }); });
afterAll(closeShop);

const mine = async (thing: string) => (await page.call('see-my-visit', { link: linkOf(thing) })).answer;
/** The first time a driver can book, and one a week later. */
const times = async () => { const { days } = (await page.call('see-free-times')).answer as { days: Array<{ day: string; away: number; times: string[] }> }, ahead = days.filter((one) => one.away > 0); return [ahead[0]!, ahead[5]!].map((one) => `${one.day} ${one.times[0]}`) as [string, string]; };
const book = (tap: string, when: string) => page.tap('book-online', { tap, link: linkOf(tap), when, plate: `${tap} 1`, car: 'Seat Ibiza', customer_name: 'Lola', customer_phone: '611', wrong: 'Brakes squeal' });
const quote = async (id: string) => { await anna.tap('save-line', { id, tap: `${id}-a`, kind: 'part', what: 'Front pads', price: 80, quantity: 1 }); return send(id, `${id}-q`, linkOf(id)); };

describe('one link, from the booking to the day the car is collected', () => {
  it('⛔ opens the booking, then where the car is, then the quotation and its answer, and in the end that it is over', async () => {
    const [when] = await times(); expect((await book('all', when)).answer.done).toBe(true);
    const booked = await mine('all'); expect(booked).toMatchObject({ done: true, title: 'ALL 1 Seat Ibiza', customer: 'Lola', shop: 'Taller Rueda', phone: '+34 600 000 000', booking: { state: 'booked', open: true, when, wrong: 'Brakes squeal' } }); expect(booked.visit ?? null).toBeNull(); expect(booked.offer ?? null).toBeNull();
    // The moment it starts, for the driver's calendar, whatever zone their phone is in.
    expect(new Date(booked.booking.starts_at).toLocaleString('sv-SE').slice(0, 16)).toBe(when);

    await anna.tap('receive-booked-car', { id: 'all', seen: rowOf('booking', 'all')!._record.revision });
    const here = await mine('all'); expect(here).toMatchObject({ visit: { stage: 'received', counts_as: 'received', closed: false, cancelled: false } }); expect(here.booking ?? null).toBeNull(); expect(here.offer ?? null).toBeNull();
    // A question needs no quotation. The front desk has it on the board.
    expect((await page.tap('ask-the-shop', { link: linkOf('all'), question: 'Can I collect it at six?' })).answer).toMatchObject({ done: true });
    expect((await board.call('see-cars')).answer.rows.find((row: { id: string }) => row.id === 'all')).toMatchObject({ question: 'Can I collect it at six?' }); expect((await mine('all')).asked).toBe('Can I collect it at six?');

    expect((await quote('all')).errors).toEqual([]); const offered = await mine('all'); expect(offered).toMatchObject({ state: 'sent', visit: { stage: 'quoted' }, total: '96.8000' });
    const [line] = await lines('all'); expect((await page.tap('answer-quotation', { link: linkOf('all'), offer: offered.offer, yes: true, name: 'Lola', chosen: [line!.id], total: '96.80' })).answer).toMatchObject({ done: true, stage: 'approved' });
    await anna.tap('move-car', { id: 'all', seen: seen('all'), stage: 'ready' }); expect(await mine('all')).toMatchObject({ state: 'accepted', visit: { stage: 'ready', closed: false } });
    await anna.tap('hand-over-car', { id: 'all', seen: seen('all') }); expect(await mine('all')).toMatchObject({ closed: true, visit: { closed: true, cancelled: false } });
    expect((await page.tap('ask-the-shop', { link: linkOf('all'), question: 'And now?' })).errors.join()).toContain('There is no car in the shop to ask about');
  });

  it('a car that came in without a booking has one from the first moment', async () => {
    await receive('walk'); expect(await mine('walk')).toMatchObject({ title: 'WALK-1 Seat Ibiza', visit: { stage: 'received' } }); expect((await mine('walk')).booking ?? null).toBeNull();
    // The same tap again makes neither a second visit nor a second link.
    expect((await anna.tap('receive-car', { tap: 'walk', link: linkOf('walk'), plate: 'walk-1', car: 'Seat Ibiza', customer_name: 'Lola', customer_phone: '600', wrong: 'Brakes squeal' })).answer).toMatchObject({ done: true, already: true });
    expect((await anna.tap('receive-car', { tap: 'no-link', link: 'x', plate: 'x', customer_name: 'x', wrong: 'x' })).errors.join()).toContain('This link does not open anything'); expect(visitOf('no-link')).toBeNull();
  });

  it('says so when a booking was cancelled, and goes on saying it', async () => {
    const [, when] = await times(); await book('off', when); await page.tap('change-my-booking', { link: linkOf('off'), do: 'cancel' }); expect(await mine('off')).toMatchObject({ booking: { state: 'cancelled', open: false, when } });
    await anna.tap('notice-booking', { id: 'off', seen: rowOf('booking', 'off')!._record.revision }); expect(await mine('off')).toMatchObject({ booking: { state: 'cancelled', open: false } });
  });

  it('⛔ opens nothing of another car: neither with an id, nor its quotation', async () => {
    await receive('one'); await receive('two'); await quote('one'); await quote('two'); const [first, second] = [await mine('one'), await mine('two')], [line] = await lines('two');
    for (const link of ['one', secretOf('a guess'), '']) expect((await page.call('see-my-visit', { link })).errors.length).toBeGreaterThan(0);
    expect((await page.tap('answer-quotation', { link: linkOf('one'), offer: second.offer, yes: true, name: 'Lola', chosen: [line!.id], total: '96.80' })).errors.join()).toContain('This link does not open that quotation'); expect(visitOf('two')).toMatchObject({ stage: 'quoted', waiting: true });
    expect(first.offer).not.toBe(second.offer); expect(JSON.stringify(first)).not.toContain('TWO-1');
  });
});
