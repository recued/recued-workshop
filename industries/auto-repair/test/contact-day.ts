/** A repair shop whose days go by, for the tests of the list “To contact”. The clock of this process is moved; everything else is as it runs in a
 *  shop (`repair-day.ts`). */
import { expect, vi } from 'vitest';

import { closeShop, linkOf, repairShop } from './repair-day.js';

export type Row = Record<string, any>;
const ZONE = 'Europe/Madrid';
/** Goes on to this day and hour of the shop's. */
export const on = (day: string, time = '10:00') => {
  const utc = Date.parse(`${day}T${time}:00Z`), there = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, timeZoneName: 'longOffset' }).formatToParts(utc).find((part) => part.type === 'timeZoneName')!.value.slice(3);
  vi.setSystemTime(Date.parse(`${day}T${time}:00${there || 'Z'}`));
};
export const closeContactShop = async () => { vi.useRealTimers(); await closeShop(); };

export const contactShop = async (first: string) => {
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true }); on(first);
  const day = await repairShop(), { shop, anna, board, rowOf, seen, receive, send, lines } = day;
  shop.storage.serverTimeZoneStore!.write('fixed', ZONE, Date.now());
  expect((await shop.owner('set-booking-times', { weekdays: '8:00, 8:30' })).errors).toEqual([]);
  /** The list as everybody sees it, or only the cards about these. */
  const list = async (...about: string[]): Promise<Row[]> => {
    const reply = await board.call('see-who-to-contact'); expect(reply.errors).toEqual([]);
    return (reply.answer.rows as Row[]).filter((row) => about.length === 0 || about.includes(row.id.split('.')[1]));
  };
  /** The ids of the cards about these that wait for somebody, in the list's order. The owner reads the same ones in Recued. */
  const waiting = async (...about: string[]) => {
    const ids = (await list()).filter((row) => row.todo).map((row) => row.id as string), { errors, answer } = await shop.owner('list-who-to-contact'); expect(errors).toEqual([]); expect((answer.rows as Row[]).map((row) => row.id)).toEqual(ids);
    return ids.filter((id) => about.length === 0 || about.includes(id.split('.')[1]!));
  };
  const message = async (id: string) => (await anna.call('see-message', { id })).answer as Row;
  const note = (who: typeof anna, id: string, how: string) => who.tap('note-contact', { id, how });
  /** A car with two parts on its quotation, of which its driver said yes to the first. */
  const agreed = async (tap: string, more: Row = {}) => {
    await receive(tap, more);
    for (const [part, price] of [['Front pads', 100], ['Rear pads', 80]] as const) await anna.tap('save-line', { id: tap, tap: `${tap}-${price}`, kind: 'part', what: part, price, quantity: 1 });
    expect((await send(tap, `${tap}-1`, linkOf(tap))).errors).toEqual([]);
    const [front] = await lines(tap), did = await anna.tap('record-answer', { id: tap, offer: `q-${tap}-1`, yes: true, chosen: [front!.id], total: '121.00', how: 'by phone' });
    expect(did.answer).toMatchObject({ done: true });
    return tap;
  };
  const ready = async (tap: string, more: Row = {}) => { await agreed(tap, more); expect((await anna.tap('move-car', { id: tap, seen: seen(tap), stage: 'ready' })).answer).toMatchObject({ done: true }); return tap; };
  const handOver = async (id: string, more: Row = {}) => { const did = await anna.tap('hand-over-car', { id, seen: seen(id), ...more }); expect(did.errors).toEqual([]); expect(did.answer).toMatchObject({ done: true }); };
  const book = async (tap: string, when: string, more: Row = {}) => { const did = await anna.tap('book-car', { tap, link: linkOf(tap), service: 'service', when, plate: `${tap} 1`, customer_name: 'Mia', customer_phone: '700', ...more }); expect(did.errors).toEqual([]); expect(did.answer).toMatchObject({ done: true }); return tap; };
  const bookingSeen = (id: string): number => rowOf('booking', id)!._record.revision;
  return { ...day, list, waiting, message, note, agreed, ready, handOver, book, bookingSeen };
};
