/** Bookings, as drivers and the front desk make them (`repair-day.ts`): the free times, no place given twice, and a booked car that
 *  comes in without anything being typed again. */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { LONG, PRICES, closeShop, linkOf, repairShop, secretOf } from './repair-day.js';

vi.setConfig(LONG);
type Day = Awaited<ReturnType<typeof repairShop>>;
let shop: Day['shop'], anna: Day['anna'], ben: Day['ben'], board: Day['board'], page: Day['page'], rowOf: Day['rowOf'], visitOf: Day['visitOf'], seen: Day['seen'];
beforeAll(async () => { ({ shop, anna, ben, board, page, rowOf, visitOf, seen } = await repairShop()); });
afterAll(closeShop);

const DAY = 86_400_000, text = (ms: number) => new Date(ms).toLocaleDateString('sv-SE'), midday = new Date().setHours(12, 0, 0, 0);
/** A day so many days from now, as the shop writes it. */
const inDays = (n: number) => text(midday + n * DAY);
/** The working days of the next weeks, from three days ahead on, so each test has days of its own. */
const workdays = Array.from({ length: 37 }, (_, i) => i + 3).filter((n) => ![0, 6].includes(new Date(midday + n * DAY).getDay())).map(inDays);
const sunday = inDays(Array.from({ length: 7 }, (_, i) => i + 3).find((n) => new Date(midday + n * DAY).getDay() === 0)!);
const bookingOf = (id: string) => rowOf('booking', id)!;
const lola = { plate: '1234 KLM', car: 'Seat Ibiza', customer_name: 'Lola', customer_phone: '+34 611 111 111', wrong: 'Brakes squeal' };
const online = (tap: string, when: string, more: Record<string, unknown> = {}) => page.tap('book-online', { tap, link: linkOf(tap), ...lola, plate: `${tap} 1`, when, ...more });
const byPhone = (tap: string, when: string, more: Record<string, unknown> = {}) => anna.tap('book-car', { tap, link: linkOf(tap), ...lola, plate: `${tap} 1`, when, ...more });
const free = async (more: Record<string, unknown> = {}) => (await page.call('see-free-times', more)).answer;
const dayOf = async (day: string) => (await free()).days.find((one: { day: string }) => one.day === day);

describe('before the owner has filled anything in', () => {
  it('nobody can book, and the page says so without an error', async () => {
    expect(await free()).toMatchObject({ done: true, open: false, days: [] });
    expect((await online('early', `${workdays[0]} 08:30`)).errors.join()).toContain('The owner fills in “Your booking times” first');
  });
});

describe('the owner’s times', () => {
  it('⛔ takes the first times however they are written, and refuses what it cannot read', async () => {
    for (const weekdays of ['8:00 - 10:00', '8:00, half past nine', '8:07', '4:30']) expect((await shop.owner('set-booking-times', { weekdays })).errors.join(), weekdays).toContain('Write each time like 8:30');
    expect((await shop.owner('set-booking-times', { weekdays: 'closed' })).errors.join()).toContain('Write at least one time');
    expect(rowOf('hours', 'shop')).toBeNull();
    const did = await shop.owner('set-booking-times', { weekdays: '8, 8.30,9H30 , 10:00, 08:30', saturday: '9:00', a_day: 3, note: 'Leave the key at the desk.' });
    expect(did.errors).toEqual([]);
    const saved = rowOf('hours', 'shop')!, slots = JSON.parse(saved.offered) as Array<{ slot: string; at: number }>;
    expect(slots.filter(({ slot }) => slot.startsWith('Monday')).map(({ slot, at }) => [slot, at])).toEqual([['Monday 08:00', 480], ['Monday 08:30', 510], ['Monday 09:30', 570], ['Monday 10:00', 600]]);
    expect(slots.filter(({ slot }) => /^S/.test(slot)).map(({ slot }) => slot)).toEqual(['Saturday 09:00']);
    expect(saved).toMatchObject({ at_once: 1, a_day: 3, days_before: 1, days_ahead: 30, confirms: false, online: true, note: 'Leave the key at the desk.' });
  });

  it('keeps what is not sent, and empties what is named', async () => {
    const { offered } = rowOf('hours', 'shop')!;
    expect((await shop.owner('set-booking-times', { days_ahead: 40, confirms: 'yes' })).errors).toEqual([]);
    expect(rowOf('hours', 'shop')).toMatchObject({ offered, a_day: 3, days_ahead: 40, confirms: true, note: 'Leave the key at the desk.' });
    expect((await shop.owner('set-booking-times', { confirms: 'no', clear: ['note', 'saturday'] })).errors).toEqual([]);
    expect(rowOf('hours', 'shop')).toMatchObject({ days_ahead: 40, confirms: false }); expect(rowOf('hours', 'shop')!.note || null).toBeNull(); expect(rowOf('hours', 'shop')!.offered).not.toContain('Saturday');
    for (const wrong of [{ a_day: 0 }, { days_ahead: 61 }, { days_before: 50 }]) expect((await shop.owner('set-booking-times', wrong)).errors.length, JSON.stringify(wrong)).toBeGreaterThan(0);
  });

  it('the shop’s rates keep what is not sent too', async () => {
    const saved = await shop.owner('set-repair-shop-rates', { hourly_rate: 62 }); expect(saved.errors).toEqual([]); expect(saved.answer.fields).toContainEqual({ label: 'Hourly rate', value: '62.0000', format: 'currency', currency: 'EUR' });
    expect(rowOf('rates', 'shop')).toMatchObject({ tax_name: 'VAT', tax_percent: 21, parts_tax_percent: null, prices: PRICES.shown, shop_name: 'Taller Rueda', shop_phone: '+34 600 000 000' });
    expect(Number(rowOf('rates', 'shop')!.hourly_rate)).toBe(62);
  });

  it('gives a shop its first services, and changes one without touching the rest of it', async () => {
    expect((await free()).rows.map((one: { id: string }) => one.id)).toEqual(['brakes', 'inspection', 'service', 'tyres', 'unknown']);
    expect((await shop.owner('save-booking-service', { service: 'brakes', help: 'Pads and discs, front or rear', price: 89, a_day: 1, until: '9.30' })).errors).toEqual([]);
    expect((await shop.owner('save-booking-service', { service: 'brakes', price: 95 })).errors).toEqual([]);
    expect(rowOf('service', 'brakes')).toMatchObject({ name: 'Brakes', help: 'Pads and discs, front or rear', a_day: 1, until: '09:30', until_at: 570, price_from: false, off: false }); expect(Number(rowOf('service', 'brakes')!.price)).toBe(95);
    expect((await shop.owner('save-booking-service', { service: 'tyres', off: 'yes' })).errors).toEqual([]);
    expect((await shop.owner('save-booking-service', { service: 'nothing', price: 1 })).errors.join()).toContain('There is no such service'); expect((await shop.owner('save-booking-service', { price: 1 })).errors.join()).toContain('Give the service a name');
    const { rows } = await free(); expect(rows.map((one: { id: string }) => one.id)).not.toContain('tyres'); expect(rows.find((one: { id: string }) => one.id === 'brakes')).toMatchObject({ name: 'Brakes', until: '09:30' });
  });

  it('⛔ a service without a price has none after something else of it changed, and one that costs nothing says so', async () => {
    const offered = async () => (await free()).rows.find((one: { id: string }) => one.id === 'inspection').price ?? null, stored = () => rowOf('service', 'inspection')!.price ?? null;
    const save = async (values: Record<string, unknown>) => { const { errors, answer } = await shop.owner('save-booking-service', values); expect(errors, JSON.stringify(values)).toEqual([]); return JSON.stringify(answer); };
    expect([stored(), await offered()]).toEqual([null, null]);
    for (const values of [{ service: 'inspection', help: 'Lights, brakes and tyres' }, { name: 'check before the official inspection', a_day: 3 }, { service: 'inspection' }, { service: 'inspection', clear: ['help', 'a_day'] }]) {
      expect(await save(values)).not.toMatch(/"Price"[^}]*0/); expect([stored(), await offered()], JSON.stringify(values)).toEqual([null, null]);
    }
    await save({ service: 'inspection', price: 0 }); expect([stored(), await offered()]).toEqual(['0.0000', '0.0000']);
    await save({ service: 'inspection', clear: ['price'] }); expect([stored(), await offered()]).toEqual([null, null]);
  });

  it('⛔ a name that is on the list means that service, so “brakes cost 99 from now on”, said to an AI, adds no second one', async () => {
    const offered = async () => (await free()).rows.map((one: { id: string; name: string }) => [one.id, one.name]), save = async (values: Record<string, unknown>) => (await shop.owner('save-booking-service', values)).errors.join(), before = await offered();
    expect(await save({ name: ' brakes ', price: 99 })).toBe(''); expect(await offered()).toEqual(before); expect(Number(rowOf('service', 'brakes')!.price)).toBe(99); expect(rowOf('service', 'brakes')).toMatchObject({ help: 'Pads and discs, front or rear', a_day: 1 });
    expect(await save({ service: 'inspection', name: 'BRAKES' })).toContain('Another service has that name'); expect(await offered()).toEqual(before);
    // The name of one that was called otherwise since is free again, and the renamed one stays.
    expect(await save({ name: 'Oil', price: 50 })).toBe(''); const [oil] = (await offered()).find(([, name]) => name === 'Oil')!; expect(await save({ service: oil, name: 'Engine oil' })).toBe(''); expect(await save({ name: 'Oil', price: 60 })).toBe('');
    expect((await offered()).map(([, name]) => name)).toEqual(expect.arrayContaining(['Brakes', 'Engine oil', 'Oil'])); expect(Number(rowOf('service', oil)!.price)).toBe(50); 
    // Only its limit changes, and the price is not sent again.
    expect(await save({ service: oil, until: '11:00' })).toBe(''); expect(rowOf('service', oil)).toMatchObject({ name: 'Engine oil', until: '11:00' }); expect(Number(rowOf('service', oil)!.price)).toBe(50);
    for (const [id, name] of await offered()) if (name.endsWith('il')) expect(await save({ service: id, off: 'yes' })).toBe(''); expect(await save({ name: 'Brakes', price: 95 })).toBe(''); expect(await offered()).toEqual(before);
  });
});

describe('the free times', () => {
  it('has every day the shop is open with its times, the shop’s name and phone, and nobody’s name', async () => {
    const all = await free(); expect(all).toMatchObject({ open: true, days_before: 1, days_ahead: 40, shop: 'Taller Rueda', phone: '+34 600 000 000', currency: 'EUR' });
    expect(all.days.some((one: { day: string }) => one.day === sunday)).toBe(false);
    expect(all.days.find((one: { day: string }) => one.day === workdays[0])).toMatchObject({ times: ['08:00', '08:30', '09:30', '10:00'], left: 3 });
    expect(all.days.length).toBeGreaterThan(40); expect(all.days.every((one: { away: number }) => one.away >= 0 && one.away <= 60)).toBe(true);
  });

  it('counts what is taken, by time, by day and by service, and not the booking that is being moved', async () => {
    const [, day] = workdays;
    expect((await online('count-1', `${day} 08:30`, { service: 'brakes' })).answer).toMatchObject({ done: true, state: 'booked', when: `${day} 08:30` });
    expect(await dayOf(day!)).toMatchObject({ left: 2, full: ['08:30'] });
    const { rows } = await free(); expect(rows.find((one: { id: string }) => one.id === 'brakes').full).toEqual([day]); expect(rows.find((one: { id: string }) => one.id === 'service').full).toBeNull();
    expect((await free({ link: linkOf('count-1') })).days.find((one: { day: string }) => one.day === day)).toMatchObject({ left: 3, full: null });
    expect(JSON.stringify(await free())).not.toMatch(/Lola|611|KLM|count-1/);
  });
});

describe('a driver books online', () => {
  it('has a booking, a link that opens it, and a line in the shop’s story; the same tap again is one booking', async () => {
    const when = `${workdays[2]} 09:30`, did = await online('lola-1', when, { service: 'service', plate: '1234 klm' });
    expect(did.answer).toMatchObject({ done: true, already: false, id: 'lola-1', state: 'booked', when });
    expect(bookingOf('lola-1')).toMatchObject({ day: workdays[2], time: '09:30', at: 570, plate: '1234 KLM', service: 'Service with oil change', service_ref: 'service/service', open: true, listed: true, online: true, changed_by: 'Lola' });
    expect(rowOf('link', linkOf('lola-1'))).toMatchObject({ thing: 'lola-1' });
    expect((await online('lola-1', when, { service: 'service', plate: '1234 klm' })).answer).toMatchObject({ done: true, already: true, id: 'lola-1' });
    expect(await dayOf(workdays[2]!)).toMatchObject({ left: 2 });
    expect((await anna.call('see-booking', { id: 'lola-1' })).answer.story).toMatchObject([{ who: 'Lola', what: expect.stringContaining('Booked') }]);
  });

  it('⛔ says why not, in words for the driver, and writes nothing', async () => {
    const day = workdays[3]!, refused = async (why: string, when: string, more: Record<string, unknown> = {}) => { const { answer, errors } = await online(`no-${why}`, when, more); expect(errors, why).toEqual([]); expect(answer, why).toMatchObject({ done: false, why }); expect(answer.say.length, why).toBeGreaterThan(10); expect(rowOf('booking', `no-${why}`), why).toBeNull(); };
    // Too soon is a day the shop does take cars in: today, and on a weekend the Monday after it.
    const next = [0, 1, 2].find((n) => ![0, 6].includes(new Date(midday + n * DAY).getDay()))!, before = async (days_before: number) => expect((await shop.owner('set-booking-times', { days_before })).errors).toEqual([]);
    await before(next + 1); await refused('soon', `${inDays(next)} 08:30`); await before(1);
    // Check the horizon on an open weekday. A weekend would fail the time check first.
    await refused('past', `${inDays(-1)} 08:30`); await refused('late', `${inDays(next + 56)} 08:30`); await refused('time', `${day} 07:00`); await refused('time', `${sunday} 08:30`); await refused('until', `${day} 10:00`, { service: 'brakes' });
    await refused('missing', `${day} 08:30`, { customer_phone: ' ', plate: '', car: '' });
    for (const when of ['', 'tomorrow', `${day}`, `${day} 8:30`, '2027-02-30 08:30']) expect((await online('no-when', when)).errors.join(), when).toContain('Choose a day and a time');
    expect((await online('no-long', `${day} 08:30`, { wrong: 'x'.repeat(4000) })).errors.join()).toContain('That is too long'); expect((await page.tap('book-online', { tap: 'no-link', link: 'short', ...lola, when: `${day} 08:30` })).errors.join()).toContain('This link does not open anything');
    expect(await dayOf(day)).toMatchObject({ left: 3, full: null });
  });

  it('⛔ a day the shop closes takes nobody, and says why', async () => {
    const day = workdays[4]!, did = await shop.owner('close-days', { from: day, why: 'Holiday' }); expect(did.errors).toEqual([]);
    expect(await dayOf(day)).toMatchObject({ closed: true, why: 'Holiday' }); expect((await online('closed-1', `${day} 08:30`)).answer).toMatchObject({ done: false, why: 'closed' });
    expect((await shop.owner('close-days', { from: day, open: true })).errors).toEqual([]); expect((await online('closed-1', `${day} 08:30`)).answer).toMatchObject({ done: true });
  });

  it('⛔ one car has at most three bookings open', async () => {
    const plate = '9999 ZZZ'; for (const [i, day] of workdays.slice(5, 8).entries()) expect((await online(`many-${i}`, `${day} 08:00`, { plate })).answer.done).toBe(true);
    expect((await online('many-3', `${workdays[8]} 08:00`, { plate: '9999-zzz' })).answer).toMatchObject({ done: false, why: 'enough' });
  });

  it('⛔ what the shop has stopped offering is not booked from a page that still shows it; what is booked already stays, and the front desk can when it says so', async () => {
    const day = workdays[18]!; expect((await shop.owner('save-booking-service', { name: 'Air conditioning', price: 40 })).errors).toEqual([]); const service = (await free()).rows.find((one: { name: string }) => one.name === 'Air conditioning').id as string;
    expect((await online('off-1', `${day} 08:00`, { service })).answer).toMatchObject({ done: true }); expect((await shop.owner('save-booking-service', { service, off: 'yes' })).errors).toEqual([]);
    const no = (await online('off-2', `${day} 08:30`, { service })).answer; expect(no).toMatchObject({ done: false, why: 'service' }); expect(no.say).toContain('does not offer this any more'); expect(rowOf('booking', 'off-2')).toBeNull();
    // The same tap again, whose answer was lost on the way, is still the booking it made.
    expect((await online('off-1', `${day} 08:00`, { service })).answer).toMatchObject({ done: true, already: true });
    expect((await page.tap('change-my-booking', { link: linkOf('off-1'), do: 'move', when: `${day} 09:30` })).answer).toMatchObject({ done: true }); expect((await anna.tap('change-booking', { id: 'off-1', seen: bookingOf('off-1')._record.revision, when: `${day} 10:00` })).answer).toMatchObject({ done: true });
    expect((await byPhone('off-3', `${day} 08:30`, { service })).answer).toMatchObject({ done: false, why: 'service' }); expect((await byPhone('off-3', `${day} 08:30`, { service, anyway: true })).answer).toMatchObject({ done: true });
    // The desk corrects a phone number, and the work and its price stay. Another booking gets that work only when the desk says so.
    const corrects = async (id: string, more: Record<string, unknown>) => (await anna.tap('change-booking', { id, seen: bookingOf(id)._record.revision, ...more })).answer;
    expect(await corrects('off-1', { service, customer_phone: '+34 622 222 222' })).toMatchObject({ done: true }); expect(bookingOf('off-1')).toMatchObject({ customer_phone: '+34 622 222 222', service: 'Air conditioning', price: '40.0000' });
    const other = workdays[17]!; expect((await byPhone('off-4', `${other} 08:30`, { service: 'brakes' })).answer).toMatchObject({ done: true }); expect(await corrects('off-4', { service })).toMatchObject({ done: false, why: 'service' }); expect(bookingOf('off-4').service).not.toBe('Air conditioning');
    expect(await corrects('off-4', { service, anyway: true })).toMatchObject({ done: true }); expect(bookingOf('off-4')).toMatchObject({ service: 'Air conditioning', price: '40.0000' });
  });

  it('only asks for the time where the shop confirms first', async () => {
    await shop.owner('save-booking-service', { service: 'unknown', asks_first: 'yes' });
    expect((await online('ask-1', `${workdays[8]} 08:30`, { service: 'unknown' })).answer).toMatchObject({ done: true, state: 'asked' });
    const row = (await board.call('see-bookings')).answer.rows.find((one: { id: string }) => one.id === 'ask-1'); expect(row).toMatchObject({ stage: 'asked', customer: 'Lola' });
    const did = await anna.tap('change-booking', { id: 'ask-1', seen: row.revision, confirm: true }); expect(did.answer).toMatchObject({ done: true, state: 'booked' });
    expect(bookingOf('ask-1').last_change).toContain('Confirmed it');
  });
});

describe('two take the last place at the same moment', () => {
  /** As the app does it: a tap that lost the race is run once more, and reads what is there now. */
  const asTheApp = async (one: () => ReturnType<typeof online>) => { const did = await one(); return did.errors.length > 0 ? { first: did, then: await one() } : { first: did, then: did }; };
  /** Recued runs a recipe like these from end to end once it has begun, so by themselves two of them never meet. Here neither goes on before both have
   *  read the day, as they would where something makes a run wait. */
  const meeting = () => {
    const store = shop.storage.recordsStore!, real = store.execute.bind(store), both: Array<() => void> = [];
    vi.spyOn(store, 'execute').mockImplementation(((call: Parameters<typeof real>[0]) => {
      const read = real(call); if (both.length === 2 || call.binding.entity !== 'day' || call.binding.action !== 'get') return read;
      return new Promise((go) => { both.push(() => go(read)); if (both.length === 2) for (const each of both) each(); });
    }) as never);
  };
  afterEach(() => { vi.restoreAllMocks(); });

  it('⛔ both read that it is free before either writes: the store refuses one, and its next try reads that it is taken', async () => {
    // On a day that nobody has booked yet, and on one that somebody has.
    for (const [round, time] of ['08:00', '09:30'].entries()) {
      const taps = [`meet-page-${round}`, `meet-desk-${round}`], when = `${workdays[9]} ${time}`; meeting();
      const all = await Promise.all([asTheApp(() => online(taps[0]!, when)), asTheApp(() => byPhone(taps[1]!, when))]); vi.restoreAllMocks();
      const lost = all.filter(({ first }) => first.errors.length > 0); expect(lost.length, 'the store had to choose').toBe(1);
      // By this the app knows that it may simply try again (`outcomeOf` in its `door.mjs`).
      expect(JSON.stringify(JSON.parse(lost[0]!.first.raw).errors[0]), `round ${round}`).toMatch(/"(code|reason)":"[^"]*(revision|conflict)/i);
      expect(all.map(({ then }) => then.answer.done).sort()).toEqual([false, true]); expect(all.find(({ then }) => !then.answer.done)!.then.answer).toMatchObject({ why: 'full' });
      expect(taps.filter((tap) => rowOf('booking', tap) !== null).length).toBe(1);
    }
  });

  it('⛔ one of them gets it, however many try, and the others read that it is taken', async () => {
    const when = `${workdays[9]} 08:30`, all = await Promise.all(['a', 'b', 'c', 'd', 'e'].map((who) => asTheApp(() => online(`race-${who}`, when))));
    const won = all.filter(({ then }) => then.answer?.done === true); expect(won.length).toBe(1);
    for (const { then } of all.filter((one) => !won.includes(one))) expect(then.answer).toMatchObject({ done: false, why: 'full' });
    expect(['a', 'b', 'c', 'd', 'e'].filter((who) => rowOf('booking', `race-${who}`) !== null).length).toBe(1);
  });

  it('⛔ the day’s own limit holds too, across different times', async () => {
    const day = workdays[10]!; expect((await online('limit-0', `${day} 08:00`)).answer.done).toBe(true); expect((await online('limit-1', `${day} 08:30`)).answer.done).toBe(true); meeting();
    const all = await Promise.all([asTheApp(() => online('limit-2', `${day} 09:30`)), asTheApp(() => byPhone('limit-3', `${day} 10:00`))]);
    expect(all.filter(({ first }) => first.errors.length > 0).length, 'the store had to choose').toBe(1); expect(all.filter(({ then }) => then.answer?.done === true).length).toBe(1); expect(await dayOf(day)).toMatchObject({ left: 0 });
  });
});

describe('the front desk', () => {
  const rows = async () => (await anna.call('see-bookings')).answer.rows as Array<Record<string, any>>, stageOf = async (id: string) => (await rows()).find((one) => one.id === id)?.stage;

  it('books for a driver who calls, also over a limit when it says so', async () => {
    const day = workdays[11]!; expect((await byPhone('call-1', `${day} 08:30`)).answer).toMatchObject({ done: true, say: expect.stringContaining('08:30') });
    expect((await byPhone('call-2', `${day} 08:30`)).answer).toMatchObject({ done: false, why: 'full' }); expect((await byPhone('call-2', `${day} 08:30`, { anyway: true })).answer).toMatchObject({ done: true });
    expect((await byPhone('call-3', `${day} 12:15`, { anyway: true })).answer).toMatchObject({ done: true, when: `${day} 12:15` }); expect(bookingOf('call-3')).toMatchObject({ at: 735, online: false, changed_by: 'Anna' });
    expect((await byPhone('call-4', `${inDays(0)} 08:00`, { anyway: true })).answer).toMatchObject({ done: true }); expect((await ben.call('see-bookings')).ok).toBe(false); expect((await page.call('see-bookings')).ok).toBe(false);
  });

  it('sees who comes when, in the order they come', async () => {
    await byPhone('soon-1', `${inDays(1)} 09:15`, { anyway: true });
    expect([await stageOf('call-4'), await stageOf('soon-1'), await stageOf('call-1')]).toEqual(['today', 'tomorrow', 'later']);
    const order = (await rows()).filter((one) => one.stage !== 'asked').map((one) => `${one.day} ${one.time}`); expect(order).toEqual([...order].sort());
    const { answer } = await anna.call('see-booking', { id: 'call-1' }); expect(answer).toMatchObject({ title: 'CALL-1 1 Seat Ibiza', stage: 'later', closed: false, text: 'Brakes squeal' });
  });

  it('⛔ moves and corrects one, keeps what it did not change, and never goes over what somebody else did', async () => {
    const [, , , , , , , , , , , day, other] = workdays, was = bookingOf('call-1')._record.revision;
    expect((await anna.tap('change-booking', { id: 'call-1', seen: was, when: `${other} 09:30`, car: 'Seat León' })).answer).toMatchObject({ done: true, when: `${other} 09:30` });
    expect(bookingOf('call-1')).toMatchObject({ day: other, at: 570, car: 'Seat León', customer_name: 'Lola', wrong: 'Brakes squeal' }); expect((await dayOf(day!)).left).toBe(1);
    expect((await anna.call('change-booking', { id: 'call-1', seen: was, car: 'Opel Corsa' })).answer).toMatchObject({ done: false, why: 'first', who: 'Anna' });
    await online('there-1', `${other} 08:00`); expect((await anna.call('change-booking', { id: 'call-1', seen: bookingOf('call-1')._record.revision, when: `${other} 08:00` })).answer).toMatchObject({ done: false, why: 'full' });
    // Correcting the car asks for no place, so a time that is full by now does not stand in its way.
    expect((await anna.call('change-booking', { id: 'call-2', seen: bookingOf('call-2')._record.revision, customer_phone: '+34 622 222 222', clear: ['wrong'], service: 'service' })).errors).toEqual([]);
  });

  it('⛔ keeps a booking whose time the shop no longer offers, and lets it be corrected and cancelled', async () => {
    const revision = () => bookingOf('call-3')._record.revision; expect((await anna.tap('change-booking', { id: 'call-3', seen: revision(), car: 'Audi A3' })).answer).toMatchObject({ done: true, when: `${workdays[11]} 12:15` });
    expect((await anna.tap('end-booking', { id: 'call-3', seen: revision(), reason: 'Sold the car' })).answer).toMatchObject({ done: true }); expect(bookingOf('call-3')).toMatchObject({ state: 'cancelled', open: false, listed: false, last_change: 'Cancelled the booking: Sold the car' });
    expect((await anna.call('end-booking', { id: 'call-3', seen: 1 })).answer).toMatchObject({ done: true, already: true }); expect((await anna.call('change-booking', { id: 'call-3', seen: revision(), car: 'X' })).errors.join()).toContain('This booking is over');
    expect((await anna.tap('end-booking', { id: 'call-4', seen: bookingOf('call-4')._record.revision, how: 'did not come' })).answer).toMatchObject({ done: true, state: 'missed' });
  });
});

describe('the car is here', () => {
  it('⛔ becomes a visit with nothing typed again, once, and with the same link', async () => {
    const day = workdays[12]!; expect((await online('here-1', `${day} 08:30`, { service: 'brakes', customer_email: 'lola@elsewhere.example' })).answer.done).toBe(true);
    const revision = bookingOf('here-1')._record.revision, did = await anna.tap('receive-booked-car', { id: 'here-1', seen: revision, mileage: 80500 }); expect(did.errors).toEqual([]); expect(did.answer).toMatchObject({ done: true, id: 'here-1', state: 'here' });
    expect(visitOf('here-1')).toMatchObject({ plate: 'HERE-1 1', car: 'Seat Ibiza', customer_name: 'Lola', customer_email: 'lola@elsewhere.example', wrong: 'Brakes: Brakes squeal', mileage: 80500, stage: 'received', changed_by: 'Anna' });
    const car = (await anna.call('see-car', { id: 'here-1' })).answer; expect(car.lines).toMatchObject([{ what: 'Brakes', state: 'open' }]); expect(Number(car.lines[0].total)).toBe(95);
    expect(car.story.map((one: { what: string }) => one.what)).toEqual(expect.arrayContaining(['The car is here', expect.stringContaining('Booked')]));
    expect((await anna.call('receive-booked-car', { id: 'here-1', seen: revision })).answer).toMatchObject({ done: true, already: true }); expect(seen('here-1')).toBe(0); expect((await dayOf(day)).left).toBe(1);
    expect((await anna.call('end-booking', { id: 'here-1', seen: bookingOf('here-1')._record.revision })).errors.join()).toContain('This car is in the shop already');
    expect((await anna.call('receive-booked-car', { id: 'call-3', seen: 9 })).errors.join()).toContain('This booking was cancelled');
  });

  it('⛔ costs what it did when it was booked, whatever the shop asks since: on its driver’s page, at the desk, and as its first line of work', async () => {
    const day = workdays[19]!, price = async (value: number) => expect((await shop.owner('save-booking-service', { service: 'brakes', price: value })).errors).toEqual([]), mine = async () => (await page.call('see-my-visit', { link: linkOf('price-1') })).answer.booking;
    expect((await online('price-1', `${day} 08:30`, { service: 'brakes' })).answer).toMatchObject({ done: true }); expect(await mine()).toMatchObject({ service: 'Brakes', ref: 'service/brakes', price: '95.0000', price_from: false, currency: 'EUR' });
    await price(120); expect(await mine()).toMatchObject({ price: '95.0000' }); const desk = (await anna.call('see-booking', { id: 'price-1' })).answer; expect(desk.facts.find((fact: { name: string }) => fact.name === 'price')).toMatchObject({ label: 'Price', value: '95.0000' }); expect(desk.money).toMatchObject({ currency: 'EUR' });
    const change = async (more: Record<string, unknown>) => expect((await anna.tap('change-booking', { id: 'price-1', seen: bookingOf('price-1')._record.revision, ...more })).answer).toMatchObject({ done: true });
    // Another day or another car is still the same work. Other work has its own price, or none.
    await change({ when: `${day} 09:30`, car: 'Seat León' }); expect(bookingOf('price-1')).toMatchObject({ price: '95.0000', price_from: false }); await change({ service: 'unknown' }); expect(bookingOf('price-1').price ?? null).toBeNull();
    await change({ service: 'brakes' }); expect(bookingOf('price-1')).toMatchObject({ price: '120.0000' }); await price(95);
    expect((await anna.tap('receive-booked-car', { id: 'price-1', seen: bookingOf('price-1')._record.revision })).errors).toEqual([]); expect((await anna.call('see-car', { id: 'price-1' })).answer.lines).toMatchObject([{ what: 'Brakes', price: '99.1736', total: '120.0000', tax: '20.8300' }]);
  });

  it('a price that is only the lowest one, or none, is no line of work', async () => {
    const day = workdays[13]!, priced = async (id: string) => (await anna.call('see-booking', { id })).answer.facts.filter((fact: { name: string }) => fact.name.startsWith('price'));
    expect((await online('here-3', `${day} 09:30`, { service: 'service', wrong: '' })).answer.done).toBe(true); expect(await priced('here-3')).toMatchObject([{ value: null }]); expect((await shop.owner('save-booking-service', { service: 'service', price: 89, price_from: 'yes' })).errors).toEqual([]);
    // The front desk reads that it is the lowest price. A label of the layout's own goes by the name of the fact, so this one has a name of its own.
    expect((await online('here-2', `${day} 08:30`, { service: 'service', wrong: '' })).answer.done).toBe(true); expect(await priced('here-2')).toMatchObject([{ name: 'price_from', label: 'Price from', value: '89.0000' }]);
    for (const id of ['here-2', 'here-3']) { expect((await anna.tap('receive-booked-car', { id, seen: bookingOf(id)._record.revision })).answer.done).toBe(true); expect((await anna.call('see-car', { id })).answer.lines, id).toEqual([]); expect(visitOf(id)!.wrong).toBe('Service with oil change'); }
  });
});

describe('the driver, behind their own link', () => {
  it('⛔ moves it to a free time and cancels it; the front desk sees both until it takes note', async () => {
    const [day, next] = workdays.slice(14, 16); await online('mine-1', `${day} 08:30`); await online('mine-2', `${next} 09:30`);
    const mine = (more: Record<string, unknown>, tap = 'mine-1') => page.tap('change-my-booking', { link: linkOf(tap), ...more });
    expect((await mine({ when: `${next} 09:30` })).answer).toMatchObject({ done: false, why: 'full' }); expect((await mine({ when: `${next} 08:30` })).answer).toMatchObject({ done: true, when: `${next} 08:30` });
    expect((await mine({ when: `${next} 08:30` })).answer).toMatchObject({ done: true, already: true });
    const row = (await anna.call('see-bookings')).answer.rows.find((one: { id: string }) => one.id === 'mine-1'); expect(row.news).toContain('Lola: Moved it to'); expect(row).toMatchObject({ stage: 'later' }); expect((await dayOf(day!)).left).toBe(3);
    expect((await anna.tap('notice-booking', { id: 'mine-1', seen: row.revision })).answer).toMatchObject({ done: true }); expect((await anna.call('see-bookings')).answer.rows.find((one: { id: string }) => one.id === 'mine-1').news || null).toBeNull();
    expect((await mine({ do: 'cancel' })).answer).toMatchObject({ done: true, state: 'cancelled' }); expect((await mine({ do: 'cancel' })).answer).toMatchObject({ done: true, already: true }); expect((await mine({ when: `${day} 08:30` })).errors.join()).toContain('This booking is over');
    const gone = (await anna.call('see-bookings')).answer.rows.find((one: { id: string }) => one.id === 'mine-1'); expect(gone).toMatchObject({ stage: 'cancelled', news: 'Lola: Cancelled it' }); expect((await dayOf(next!)).left).toBe(2);
    await anna.tap('notice-booking', { id: 'mine-1', seen: gone.revision }); expect((await anna.call('see-bookings')).answer.rows.some((one: { id: string }) => one.id === 'mine-1')).toBe(false);
  });

  it('⛔ moves to another time of the same day right after it was booked, by its driver and by the front desk', async () => {
    const day = workdays[7]!, was = (await dayOf(day)).left; await online('same-1', `${day} 08:30`); await byPhone('same-2', `${day} 10:00`);
    const moved = await page.tap('change-my-booking', { link: linkOf('same-1'), do: 'move', when: `${day} 09:30` }); expect(moved.errors).toEqual([]); expect(moved.answer).toMatchObject({ done: true, when: `${day} 09:30` });
    const too = await anna.tap('change-booking', { id: 'same-2', seen: bookingOf('same-2')._record.revision, when: `${day} 08:30` }); expect(too.errors).toEqual([]); expect(too.answer).toMatchObject({ done: true, when: `${day} 08:30` });
    // Each on a day where nobody else took a place between the two.
    const next = workdays[6]!; await online('same-3', `${next} 08:30`); const alone = await page.tap('change-my-booking', { link: linkOf('same-3'), do: 'move', when: `${next} 09:30` }); expect(alone.errors).toEqual([]);
    const last = workdays[5]!; await byPhone('same-4', `${last} 08:30`); const desk = await anna.tap('change-booking', { id: 'same-4', seen: bookingOf('same-4')._record.revision, when: `${last} 09:30` }); expect(desk.errors).toEqual([]); expect((await dayOf(day)).left).toBe(was - 2);
  });

  it('⛔ changes nothing from a page that still shows the time before the front desk moved it, and goes on from the new one', async () => {
    const day = workdays[20]!, mine = async (more: Record<string, unknown>) => (await page.tap('change-my-booking', { link: linkOf('page-1'), ...more })).answer; await online('page-1', `${day} 08:30`);
    expect((await anna.tap('change-booking', { id: 'page-1', seen: bookingOf('page-1')._record.revision, when: `${day} 09:30` })).answer).toMatchObject({ done: true });
    for (const what of [{ do: 'move', when: `${day} 10:00` }, { do: 'cancel' }]) expect(await mine({ ...what, was: `${day} 08:30` }), what.do).toMatchObject({ done: false, why: 'first', say: expect.stringContaining('moved this booking meanwhile') }); expect(bookingOf('page-1')).toMatchObject({ time: '09:30', open: true });
    // Its car or its phone number may change: that is not what the driver decides by.
    await anna.tap('change-booking', { id: 'page-1', seen: bookingOf('page-1')._record.revision, car: 'Seat León' }); expect(await mine({ do: 'move', when: `${day} 10:00`, was: `${day} 09:30` })).toMatchObject({ done: true, when: `${day} 10:00` });
    // Sent again after its answer was lost on the way, it is done already, though the page shows the time before.
    expect(await mine({ do: 'move', when: `${day} 10:00`, was: `${day} 09:30` })).toMatchObject({ done: true, already: true }); expect(await mine({ do: 'cancel', was: `${day} 10:00` })).toMatchObject({ done: true, state: 'cancelled' }); expect(await mine({ do: 'cancel', was: `${day} 09:30` })).toMatchObject({ done: true, already: true });
  });

  it('⛔ finds nothing with an id, with another link, or once the car is in the shop', async () => {
    expect((await page.tap('change-my-booking', { link: 'mine-2', do: 'cancel' })).errors.join()).toContain('This link does not open anything'); expect((await page.tap('change-my-booking', { link: secretOf('a guess'), do: 'cancel' })).errors.join()).toContain('This link does not open anything');
    expect((await page.tap('change-my-booking', { link: linkOf('here-1'), do: 'cancel' })).errors.join()).toContain('This booking is over'); expect(bookingOf('mine-2').open).toBe(true); expect(visitOf('here-1')).not.toBeNull();
  });
});

describe('a shop where only the front desk books', () => {
  it('⛔ takes nothing online, and moves nothing; a driver can still cancel, and the front desk books as before', async () => {
    const [first, second] = workdays.slice(-3); expect((await online('switch-a', `${first} 09:30`)).answer).toMatchObject({ done: true });
    expect((await shop.owner('set-booking-times', { online: 'no' })).errors).toEqual([]); expect(rowOf('hours', 'shop')).toMatchObject({ online: false, a_day: 3 }); expect(await free()).toMatchObject({ open: true, books: false });
    expect((await online('switch-b', `${second} 09:30`)).answer).toMatchObject({ done: false, why: 'offline', say: 'The shop takes no bookings here now. Please call.' }); expect(rowOf('booking', 'switch-b')).toBeNull();
    const link = linkOf('switch-a'); expect((await page.call('see-my-visit', { link })).answer).toMatchObject({ books: false, booking: { open: true } });
    expect((await page.tap('change-my-booking', { link, do: 'move', when: `${second} 09:30` })).answer).toMatchObject({ done: false, why: 'offline' }); expect(bookingOf('switch-a').day).toBe(first);
    expect((await byPhone('switch-c', `${second} 09:30`)).answer).toMatchObject({ done: true }); expect((await page.tap('change-my-booking', { link, do: 'cancel' })).answer).toMatchObject({ done: true }); expect(bookingOf('switch-a').state).toBe('cancelled');
    expect((await shop.owner('set-booking-times', { online: 'yes' })).errors).toEqual([]); expect((await online('switch-b', `${second} 10:00`)).answer).toMatchObject({ done: true });
  });
});

describe('a shop that takes cars in on the same day', () => {
  it('⛔ gives nobody a time that is over, and the front desk writes down who came late', async () => {
    // The shop is where it is between ten and two now, whatever time it is here.
    const at = (timeZone: string) => new Date().toLocaleString('sv-SE', { timeZone }), zone = ['Pacific/Honolulu', 'America/Costa_Rica', 'America/Noronha', 'Africa/Johannesburg', 'Asia/Dhaka', 'Australia/Brisbane'].find((one) => /T1[0-3]/.test(at(one).replace(' ', 'T')))!, zones = shop.storage.serverTimeZoneStore!, was = zones.read();
    zones.write('fixed', zone, Date.now());
    try {
      const all = '8:00, 22:00', set = await shop.owner('set-booking-times', { weekdays: all, saturday: all, sunday: all, days_before: 0 }); expect(set.errors).toEqual([]);
      const today = at(zone).slice(0, 10), now = await free(); expect(now.clock).toMatch(new RegExp(`^${today}T1[0-4]:`)); expect(now.days[0]).toMatchObject({ day: today, times: ['08:00', '22:00'] });
      expect((await online('late-1', `${today} 08:00`)).answer).toMatchObject({ done: false, why: 'past' }); expect((await online('late-2', `${today} 22:00`)).answer).toMatchObject({ done: true, state: 'booked' });
      expect((await page.tap('change-my-booking', { link: linkOf('late-2'), when: `${today} 08:00` })).answer).toMatchObject({ done: false, why: 'past' }); expect((await byPhone('late-3', `${today} 08:00`)).answer).toMatchObject({ done: true });
    } finally { zones.write(was?.mode ?? 'follows_host', was?.zone ?? null, Date.now()); }
  });
});

describe('the owner asks', () => {
  it('who comes in, which days are closed, and what can be booked', async () => {
    const day = workdays[16]!, did = await shop.owner('close-days', { from: day, to: workdays[17], why: 'Holiday' }); expect(did.raw).toContain('Cars still booked on them');
    const who = await shop.owner('list-bookings'); expect(who.errors).toEqual([]); expect(who.raw).toContain('MINE-2 1'); expect(who.raw).toContain(day); expect(who.raw).not.toContain('CALL-3 1');
    const offered = (await shop.owner('list-booking-services')).raw; for (const says of ['Service with oil change', '€89.00']) expect(offered).toContain(says); expect((await shop.owner('close-days', { from: workdays[17], to: day })).errors.length).toBeGreaterThan(0);
  });
});

it('⛔ a service gets no price before the shop has its rates: without them there is no currency for the driver, and no line of work when the car comes in', async () => {
  const { shop: bare, rowOf: rowIn } = await repairShop({ rates: false }); expect((await bare.owner('set-booking-times', { weekdays: '8:30' })).errors).toEqual([]);
  expect((await bare.owner('save-booking-service', { service: 'brakes', price: 90 })).errors.join()).toContain('Fill in “Your repair shop’s rates” first'); expect(rowIn('service', 'brakes')!.price ?? null).toBeNull();
  expect((await bare.owner('save-booking-service', { service: 'brakes', help: 'Pads and discs' })).errors).toEqual([]); expect((await bare.owner('set-repair-shop-rates', { hourly_rate: 60 })).errors).toEqual([]);
  expect((await bare.owner('save-booking-service', { service: 'brakes', price: 90 })).errors).toEqual([]); expect(rowIn('service', 'brakes')).toMatchObject({ help: 'Pads and discs', price: '90.0000' });
});
