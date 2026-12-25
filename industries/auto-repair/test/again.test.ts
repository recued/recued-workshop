/** Whatever can be saved can be saved again as it is: somebody opens a form, looks, and presses Save. Recued's store refuses a change that changes
 *  nothing, so every recipe has to see that before it writes. Here each one runs twice, the second time on what the first one left. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { LONG, PRICES, closeShop, linkOf, repairShop } from './repair-day.js';

vi.setConfig(LONG);
let day: Awaited<ReturnType<typeof repairShop>>;
beforeAll(async () => { day = await repairShop(); });
afterAll(closeShop);

type Reply = Awaited<ReturnType<Awaited<ReturnType<typeof repairShop>>['shop']['owner']>>;
const twice = async (what: string, act: () => Promise<Reply>) => {
  for (const time of ['first', 'again']) { const { errors, answer } = await act(); expect(errors, `${what}, ${time}`).toEqual([]); if (answer?.done !== undefined) expect(answer, `${what}, ${time}`).toMatchObject({ done: true }); }
};
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv-SE');
/** A day from Monday to Friday, a week or more from now. */
const workday = (n: number) => { let d = 7 + n; while ([0, 6].includes(new Date(Date.now() + d * 86_400_000).getDay())) d += 2; return inDays(d); };

describe('the owner saves a form again', () => {
  it.each<[string, Record<string, unknown>]>([
    ['set-repair-shop-rates', { hourly_rate: 60, tax_percent: 21, prices: PRICES.shown, shop_name: 'Taller Rueda' }],
    ['set-booking-times', { weekdays: '8:00, 8:30, 9:30', a_day: 6, note: 'Leave the key at the desk.', online: 'yes' }],
    ['save-booking-service', { service: 'brakes', name: 'Brakes', price: 80, asks_first: 'no' }], ['save-booking-service', { service: 'service' }], ['save-booking-service', { name: 'Air conditioning', a_day: 2, until: '12:00' }],
    ['close-days', { from: inDays(30), to: inDays(31), why: 'Holiday' }], ['close-days', { from: inDays(30), to: inDays(31), open: true }],
    ['set-driver-messages', { ready: 'Your car is ready.' }],
    ['change-shop-layout', { layout: 'auto-repair', action: 'Save a draft', changes: '{"name":"Taller"}', note: 'A name' }],
  ])('⛔ %s', async (recipe, values) => { await twice(recipe, () => day.shop.owner(recipe, values)); });

  it('⛔ a person who works there, without a change, and one who left', async () => {
    const { shop, anna, ben } = day; await twice('as it is', () => shop.owner('update-shop-person', { person_id: anna.contract_id }));
    await twice('the same name', () => shop.owner('update-shop-person', { person_id: anna.contract_id, name: 'Anna' })); await twice('gone', () => shop.owner('update-shop-person', { person_id: ben.contract_id, status: 'gone' })); await twice('here again', () => shop.owner('update-shop-person', { person_id: ben.contract_id, status: 'here' }));
  });
});

describe('somebody at the shop saves it again', () => {
  it('⛔ a car, a point, a line and a picture', async () => {
    const { anna, receive, seen, lines, pictures } = day, id = await receive('again');
    await twice('their name', () => anna.tap('set-up-shop-phone', { name: 'Anna' }));
    await twice('the car', () => anna.tap('correct-car', { id, seen: seen(id), plate: 'AGAIN-1', customer_phone: '601', mileage: 84200, promised_on: inDays(3), deposit: 50 }));
    await twice('its stage', () => anna.tap('move-car', { id, seen: seen(id), stage: 'inspected' }));
    const point = { id, point: 'Front pads', mark: 'now', note: 'Worn', reading: '2 mm' }; let revision: number | undefined; await twice('a point', async () => { const did = await anna.tap('save-check', { ...point, ...(revision === undefined ? {} : { seen: revision }) }); revision = did.answer?.revision; return did; });
    const made = (await anna.tap('save-line', { id, tap: 'again-a', kind: 'part', what: 'Front pads', price: 80, quantity: 1 })).answer; await twice('a line', async () => anna.tap('save-line', { id, line: made.id, seen: (await lines(id))[0]!.revision, what: 'Front pads', price: 90, words: 'New pads' }));
    await anna.tap('add-car-picture', { id, picture: 'picture-again', file: 'a.jpg', fingerprint: 'a'.repeat(64) }); await twice('a picture', async () => anna.tap('change-car-picture', { id, picture: 'picture-again', seen: (await pictures(id))[0]!.revision, caption: 'The pads', shown: true }));
  });

  it('⛔ a booking, and what its driver changes', async () => {
    const { anna, page, rowOf } = day, revision = (id: string) => rowOf('booking', id)!._record.revision, first = workday(0), later = workday(1);
    const booked = (tap: string, when: string) => ({ tap, link: linkOf(tap), when, wrong: 'Brakes squeal', plate: `${tap} 1`, customer_name: 'Lola', customer_phone: '600' });
    await twice('by phone', () => anna.tap('book-car', booked('desk', `${first} 08:00`))); await twice('changed', () => anna.tap('change-booking', { id: 'desk', seen: revision('desk'), when: `${first} 08:30`, car: 'Audi A3' }));
    await twice('online', () => page.tap('book-online', booked('own', `${later} 08:00`))); await twice('moved', () => page.tap('change-my-booking', { link: linkOf('own'), do: 'move', when: `${later} 08:30` }));
    await twice('noticed', () => anna.tap('notice-booking', { id: 'own', seen: revision('own') })); await twice('cancelled', () => page.tap('change-my-booking', { link: linkOf('own'), do: 'cancel' }));
    await twice('here', () => anna.tap('receive-booked-car', { id: 'desk', seen: revision('desk') })); await twice('a question', () => page.tap('ask-the-shop', { link: linkOf('desk'), question: 'Is it the battery?' }));
    await twice('answered', () => anna.tap('correct-car', { id: 'desk', seen: rowOf('visit', 'desk')!._record.revision, answered: true })); await twice('cancelled there', () => anna.tap('cancel-visit', { id: 'desk', seen: rowOf('visit', 'desk')!._record.revision }));
  });
});

/** Last, because it leaves the shop with other times. */
describe('the owner opens a form and fills in nothing', () => {
  it('⛔ what is stored is taken back as it is', async () => {
    const { shop, rowOf } = day, everything: [string, Record<string, unknown>, string, string, string?][] = [
      ['set-repair-shop-rates', { hourly_rate: 61.5, tax_name: 'IVA', tax_percent: 21, parts_tax_percent: 10.5, valid_days: 14, prices: PRICES.after, shop_name: 'Taller Rueda', shop_phone: '+34 600 000 000' }, 'rates', 'shop'],
      ['set-booking-times', { weekdays: '8:00, 9:30', saturday: '9:00', sunday: 'closed', at_once: 2, a_day: 6, days_before: 2, days_ahead: 40, note: 'Leave the key.', confirms: 'yes', online: 'yes' }, 'hours', 'shop'],
      ['save-booking-service', { service: 'brakes', help: 'Front or rear', price: 89.9, price_from: 'yes', a_day: 2, until: '12:00', asks_first: 'yes' }, 'service', 'brakes', 'service'],
      ['set-driver-messages', { ready: 'Your car is ready.', tomorrow: 'See you tomorrow.', review: 'https://example.com/taller' }, 'wording', 'shop'],
    ];
    for (const [recipe, values, table, id, key] of everything) {
      const typed = await shop.owner(recipe, values), before = rowOf(table, id); expect(typed.errors, recipe).toEqual([]); expect(before, recipe).toBeTruthy();
      const empty = await shop.owner(recipe, key ? { [key]: id } : {}); expect(empty.errors, recipe).toEqual([]); expect(rowOf(table, id), recipe).toEqual(before);
      // The store writes 89.9 as “89.9000”. Nobody reads that: a field that says its currency is written out by Recued's page, and no other may have it.
      const read = JSON.stringify(typed.answer, (_, one) => (one?.format === 'currency' && one.currency === 'EUR' ? 'written out' : one));
      expect(empty.answer, recipe).toEqual(typed.answer); expect(read, recipe).not.toMatch(/\d\.\d{4}/); if (recipe === 'set-repair-shop-rates') expect(read).toContain('written out');
    }
  });

  it('⛔ only what was said changes, also where all the rest is empty', async () => {
    const { shop, rowOf } = day, little: [string, Record<string, unknown>, string, Record<string, unknown>, string, string][] = [
      ['set-repair-shop-rates', { hourly_rate: 60, clear: ['shop_name', 'shop_phone', 'mailbox', 'parts_tax_percent'] }, 'shop_name', { shop_name: 'Taller Rueda' }, 'rates', 'shop'],
      ['set-booking-times', { weekdays: '8:00', clear: ['saturday', 'sunday', 'note'] }, 'note', { note: 'Leave the key.' }, 'hours', 'shop'],
      ['save-booking-service', { service: 'brakes', clear: ['help', 'price', 'a_day', 'until'] }, 'help', { service: 'brakes', help: 'Front or rear' }, 'service', 'brakes'],
      ['set-driver-messages', { clear: ['ready', 'tomorrow', 'quotation', 'review'] }, 'ready', { ready: 'Your car is ready.' }, 'wording', 'shop'],
    ];
    for (const [recipe, fewest, field, one, table, id] of little) {
      // An emptied text is stored as none, and as an empty text once the form is saved again. Nothing tells the two apart.
      const others = () => { const { _record, [field]: said, ...rest } = rowOf(table, id)!; return { said, rest: Object.fromEntries(Object.entries(rest).map(([name, value]) => [name, value ?? ''])) }; };
      expect((await shop.owner(recipe, fewest)).errors, recipe).toEqual([]); const before = others();
      expect((await shop.owner(recipe, one)).errors, recipe).toEqual([]); const after = others();
      expect(after.rest, recipe).toEqual(before.rest); expect([before.said ?? '', after.said], recipe).toEqual(['', one[field]]);
    }
  });

  it('⛔ a number the shop cannot do without is asked for when it was emptied, never taken as 0', async () => {
    const { shop, rowOf } = day, needed: [string, string, string[], string][] = [
      ['set-booking-times', 'hours', ['at_once', 'a_day', 'days_before', 'days_ahead'], 'Write whole numbers from 1 on'], ['set-repair-shop-rates', 'rates', ['hourly_rate'], 'Write the hourly rate'],
      ['set-repair-shop-rates', 'rates', ['tax_percent'], 'Tax is a percentage'], ['set-repair-shop-rates', 'rates', ['tax_name'], 'Write what the tax is called'], ['set-repair-shop-rates', 'rates', ['valid_days'], 'Write for how many days'],
    ];
    for (const [recipe, table, fields, asks] of needed) for (const field of fields) {
      const before = rowOf(table, 'shop'); expect((await shop.owner(recipe, { clear: [field] })).errors.join(), field).toContain(asks); expect(rowOf(table, 'shop'), field).toEqual(before);
    }
  });
});
