/** Tax, as a shop's own country has it (`repair-day.ts`): another one on parts than on work, or none on one of the two, prices with the tax in them or
 *  before it, and one car that has another tax than all the others. The amounts here were worked out by hand. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { getTransform } from '@recued/transforms';

// From Recued: `run.mjs` puts this folder among its tests.
import { shippedPack } from '../helpers/shipped-pack.js';
import { LONG, PRICES, closeShop, linkOf, repairShop } from './repair-day.js';

vi.setConfig(LONG);
let day: Awaited<ReturnType<typeof repairShop>>;
beforeAll(async () => { day = await repairShop(); });
afterAll(closeShop);

const AMERICA = { hourly_rate: 120, currency: 'USD', tax_name: 'Sales tax', tax_percent: 0, parts_tax_percent: 8.25, prices: PRICES.after };
const rates = async (values: Record<string, unknown>) => expect((await day.shop.owner('set-repair-shop-rates', values)).errors).toEqual([]);
const add = async (id: string, n: number, line: Record<string, unknown>) => expect((await day.anna.tap('save-line', { id, tap: `${id}-${n}`, ...line })).errors).toEqual([]);
/** What each line comes to, and what of that is tax. */
const sums = async (id: string) => (await day.lines(id)).map(({ total, tax }) => [total, tax]);
const driver = async (id: string) => (await day.page.call('see-my-visit', { link: linkOf(id) })).answer;

describe('tax on work and on parts', () => {
  it('⛔ none on work, some on parts, and added at the end: the driver sees both, and says yes to the whole amount', async () => {
    await rates(AMERICA); const id = await day.receive('america');
    await add(id, 1, { kind: 'work', what: 'Fit front pads', hours: 1.5 }); await add(id, 2, { kind: 'part', what: 'Front pads', price: 80 }); await add(id, 3, { kind: 'part', what: 'Wiper blades', price: 19.99, quantity: 3 });
    // 59.97 and 8.25 % of it, which is 4.947525.
    expect(await sums(id)).toEqual([['180.0000', '0.0000'], ['86.6000', '6.6000'], ['64.9200', '4.9500']]);
    expect((await day.anna.call('see-car', { id })).answer.money).toMatchObject({ currency: 'USD', tax: { name: 'Sales tax', added: true } });
    expect((await day.send(id, 'america-1', linkOf(id))).errors).toEqual([]);
    const opened = await driver(id); expect(opened).toMatchObject({ total: '331.5200', currency: 'USD', shown: { tax: { name: 'Sales tax', added: true } } }); expect(opened.lines.map((line: { tax: string }) => line.tax)).toEqual(['0.0000', '6.6000', '4.9500']);
    const chosen = opened.lines.slice(0, 2).map((line: { id: string }) => line.id), say = (total: string) => day.page.tap('answer-quotation', { link: linkOf(id), offer: opened.offer, yes: true, name: 'Lola Ruiz', chosen, total });
    // What the lines come to before tax is not the price.
    expect((await say('260.00')).answer).toMatchObject({ done: false, why: 'price' }); expect((await say('266.60')).answer).toMatchObject({ done: true, stage: 'approved' });
    // Whatever the shop's tax is from now on, this one was sent and agreed to as it was.
    await rates({ tax_name: 'State tax', parts_tax_percent: 9, prices: PRICES.inside }); expect(await driver(id)).toMatchObject({ total: '331.5200', chosen_total: '266.6000', shown: { tax: { name: 'Sales tax', added: true } } }); expect(await sums(id)).toEqual([['180.0000', '0.0000'], ['86.6000', '6.6000'], ['64.9200', '4.9500']]);
  });

  it('⛔ two rates inside the prices, or on top of what is typed; without one of its own a part is taxed as work is', async () => {
    await rates({ hourly_rate: 60.5, currency: 'EUR', tax_name: 'IVA', tax_percent: 21, parts_tax_percent: 10, prices: PRICES.inside }); const id = await day.receive('inside');
    await add(id, 1, { kind: 'work', what: 'Work', hours: 2 }); await add(id, 2, { kind: 'part', what: 'Part', price: 110 }); expect(await sums(id)).toEqual([['121.0000', '21.0000'], ['110.0000', '10.0000']]);
    expect((await day.anna.call('see-car', { id })).answer.money).toMatchObject({ tax: { name: 'IVA', added: false } });
    await rates({ prices: PRICES.shown }); await add(id, 3, { kind: 'work', what: 'Work', hours: 2, price: 50 }); await add(id, 4, { kind: 'part', what: 'Part', price: 100 }); expect((await sums(id)).slice(2)).toEqual([['121.0000', '21.0000'], ['110.0000', '10.0000']]);
    await rates({ clear: ['parts_tax_percent'] }); await add(id, 5, { kind: 'part', what: 'Part', price: 100 }); expect((await sums(id)).at(-1)).toEqual(['121.0000', '21.0000']);
    // A line that is saved again is priced again with the tax there is now, also when nothing else in it changed.
    const [, part] = await day.lines(id), again = async (seen: number) => (await day.anna.tap('save-line', { id, line: part!.id, seen, what: 'Part', price: 110, quantity: 1 })), first = await again(part!.revision);
    expect(first.errors).toEqual([]); expect(first.answer).toMatchObject({ done: true, already: false }); expect((await sums(id))[1]).toEqual(['133.1000', '23.1000']); expect((await again(first.answer.revision)).answer).toMatchObject({ done: true, already: true });
  });

  it('⛔ what the driver said yes to keeps its price while it is ordered and done, whatever the shop asks by then', async () => {
    await rates(AMERICA); const id = await day.receive('agreed'), line = async (n: number) => (await day.lines(id))[n]!;
    await add(id, 1, { kind: 'work', what: 'Fit front pads', hours: 1.5 }); await add(id, 2, { kind: 'part', what: 'Front pads', price: 80 }); expect((await day.send(id, 'agreed-1', linkOf(id))).errors).toEqual([]);
    const { offer, lines } = await driver(id); expect((await day.page.tap('answer-quotation', { link: linkOf(id), offer, yes: true, name: 'Lola Ruiz', chosen: lines.map((one: { id: string }) => one.id), total: '266.60' })).answer).toMatchObject({ done: true });
    await rates({ hourly_rate: 200, tax_percent: 21, parts_tax_percent: 21, prices: PRICES.shown });
    const go = async (n: number, values: Record<string, unknown>) => { const { id: at, revision } = await line(n); expect((await day.ben.tap('save-line', { id, line: at, seen: revision, ...values })).errors, JSON.stringify(values)).toEqual([]); };
    // Not even where a price or other words come along with it.
    await go(0, { do: 'done' }); await go(1, { do: 'ordered', price: 1, quantity: 5, what: 'Cheap pads' }); await go(1, { do: 'done' });
    expect(await day.lines(id)).toMatchObject([{ what: 'Fit front pads', hours: '1.5000', price: '120.0000', total: '180.0000', tax: '0.0000', state: 'done' }, { what: 'Front pads', quantity: '1.0000', price: '80.0000', total: '86.6000', tax: '6.6000', state: 'done' }]);
    expect(day.visitOf(id)).toMatchObject({ agreed_total: '266.6000' });
  });

  it('⛔ takes only one of the three ways to type prices, and a percentage up to 100', async () => {
    const before = day.rowOf('rates', 'shop');
    for (const wrong of [{ prices: 'without' }, { prices: 'yes' }, { tax_percent: 101 }, { parts_tax_percent: 101 }, { parts_tax_percent: -1 }]) expect((await day.shop.owner('set-repair-shop-rates', wrong)).errors.length, JSON.stringify(wrong)).toBeGreaterThan(0);
    expect(day.rowOf('rates', 'shop')).toEqual(before); await rates({ tax_percent: 0, parts_tax_percent: 0 }); expect(day.rowOf('rates', 'shop')).toMatchObject({ tax_percent: 0, parts_tax_percent: 0 });
  });

  it('⛔ to the cent: less its tax an amount is what was typed, and a price without its tax comes to the same amount again', () => {
    const { recipes } = shippedPack('auto-repair') as unknown as { recipes: Array<{ recipe_id: string; steps: Array<Record<string, any>> }> };
    const { expression } = recipes.find((recipe) => recipe.recipe_id === 'save-line')!.steps.find((step) => step.id === 'worked_out')!, project = getTransform('project')!;
    const work = (object: Record<string, unknown>) => project({ object, expression }, {} as never) as { total: string; tax: string; price: string }, inCents = (value: string) => Math.round(Number(value) * 100), wrong: unknown[] = [];
    for (const percent of [0, 4.225, 5.5, 7.7, 8.25, 10, 19, 21, 25]) for (let cents = 1; cents < 60_000; cents += cents < 300 ? 1 : 37) {
      const price = (cents / 100).toFixed(4), onTop = work({ units: '1', price, percent, within: 0, before: 0 }), inside = work({ units: '1', price, percent, within: percent, before: percent });
      if (inCents(onTop.total) - inCents(onTop.tax) !== cents || inCents(inside.total) !== cents) wrong.push([percent, price, onTop, inside]);
      if (inCents(work({ units: '1', price: inside.price, percent, within: 0, before: 0 }).total) !== cents) wrong.push([percent, price, inside.price]);
      if ([onTop.total, onTop.tax, inside.tax].some((amount) => !/^\d+(\.\d{1,2})?$/.test(amount))) wrong.push([percent, price, onTop, inside]);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});

describe('the tax of one car', () => {
  const set = (id: string, values: Record<string, unknown> = {}, seen = day.seen(id)) => day.anna.tap('set-car-tax', { id, seen, ...values });
  const taxed = async (id: string, values: Record<string, unknown> = {}) => { const { errors, answer } = await set(id, values); expect(errors).toEqual([]); expect(answer).toMatchObject({ done: true, already: false }); return answer.say as string; };
  const taxes = async (id: string) => (await day.anna.call('see-car', { id })).answer.money.taxes, story = async (id: string) => ((await day.anna.call('see-car', { id })).answer.story as Array<{ who: string; what: string }>).filter((one) => one.what.includes('the tax'));
  const own = (id: string) => { const { tax_percent, parts_tax_percent } = day.visitOf(id)!; return [tax_percent, parts_tax_percent]; };

  it('⛔ a driver who pays none: whichever way the shop types its prices, each line is what it costs without tax, and so is one that comes later', async () => {
    // Two hours at 50 and a part of 100, before tax: with it, that is 60.50 and 110.
    for (const [prices, hourly_rate, part] of [[PRICES.inside, 60.5, 110], [PRICES.shown, 50, 100], [PRICES.after, 50, 100]] as const) {
      await rates({ hourly_rate, currency: 'EUR', tax_name: 'IVA', tax_percent: 21, parts_tax_percent: 10, prices }); const id = await day.receive(`exempt-${part}-${prices.length}`), usual = [['121.0000', '21.0000'], ['110.0000', '10.0000']], none = ['100.0000', '0.0000'];
      await add(id, 1, { kind: 'work', what: 'Work', hours: 2 }); await add(id, 2, { kind: 'part', what: 'Part', price: part }); expect(await sums(id), prices).toEqual(usual); expect(await taxes(id)).toEqual([{ field: 'work_tax', percent: 21, usual: 21 }, { field: 'parts_tax', percent: 10, usual: 10 }]);
      expect(await taxed(id, { tax: 0 })).toBe('The tax for this car is now 0%.'); expect(await sums(id), prices).toEqual([none, none]); expect(await taxes(id)).toEqual([{ field: 'work_tax', percent: 0, usual: 21 }, { field: 'parts_tax', percent: 0, usual: 10 }]);
      await add(id, 3, { kind: 'part', what: 'Another part', price: part }); expect((await sums(id))[2], prices).toEqual(none);
      // Nothing written is the usual, and that car follows the shop's rates again.
      expect(await taxed(id)).toBe('The tax for this car is now 21% on work and 10% on parts, as usual.'); expect(await sums(id), prices).toEqual([...usual, usual[1]]); expect(own(id)).toEqual([null, null]);
      expect(await story(id)).toMatchObject([{ who: 'Anna', what: 'Set the tax for this car to 21% on work and 10% on parts, as usual' }, { who: 'Anna', what: 'Set the tax for this car to 0%' }]);
    }
  });

  it('⛔ a quotation that was sent with another tax counts no more; the driver says yes to the new one', async () => {
    await rates(AMERICA); const id = await day.receive('sent-before'); await add(id, 1, { kind: 'work', what: 'Fit front pads', hours: 1.5 }); await add(id, 2, { kind: 'part', what: 'Front pads', price: 80 }); expect((await day.send(id, 'before-1', linkOf(id))).errors).toEqual([]);
    const old = await driver(id), yes = async (from: any, total: string) => (await day.page.tap('answer-quotation', { link: linkOf(id), offer: from.offer, yes: true, name: 'Lola Ruiz', chosen: from.lines.map((line: { id: string }) => line.id), total })).answer; expect(old.total).toBe('266.6000');
    // There is no tax on work here, so only the part is another price now, and only that one has to be sent again.
    await taxed(id, { tax: 0 }); expect((await day.lines(id)).map((line) => line.state)).toEqual(['offered', 'open']); expect(await driver(id)).toMatchObject({ changing: true }); expect(await yes(old, '266.60')).toMatchObject({ done: false, why: 'changing' });
    expect((await day.send(id, 'before-2', linkOf(id))).errors).toEqual([]); const now = await driver(id); expect(now.total).toBe('260.0000'); expect(await yes(now, '260.00')).toMatchObject({ done: true }); expect(day.visitOf(id)).toMatchObject({ agreed_total: '260.0000' });
  });

  it('⛔ what the driver said yes to stays as it was agreed, and that is said', async () => {
    await rates(AMERICA); const id = await day.receive('agreed-before'); await add(id, 1, { kind: 'part', what: 'Front pads', price: 80 }); expect((await day.send(id, 'agreed-before-1', linkOf(id))).errors).toEqual([]);
    const { offer, lines } = await driver(id); expect((await day.page.tap('answer-quotation', { link: linkOf(id), offer, yes: true, name: 'Lola Ruiz', chosen: [lines[0].id], total: '86.60' })).answer).toMatchObject({ done: true }); await add(id, 2, { kind: 'part', what: 'Wiper blades', price: 100 });
    const agreed = (await day.lines(id))[0]; expect(await taxed(id, { parts_tax: 4 })).toBe('The tax for this car is now 0% on work and 4% on parts. What the driver said yes to stays as it was agreed.');
    expect((await day.lines(id))[0]).toEqual(agreed); expect((await sums(id))[1]).toEqual(['104.0000', '4.0000']); expect(day.visitOf(id)).toMatchObject({ agreed_total: '86.6000' });
  });

  it('is one field where work and parts are taxed alike, and two where they are not, also only for this car', async () => {
    await rates({ hourly_rate: 100, tax_percent: 21, prices: PRICES.after, clear: ['parts_tax_percent'] }); const id = await day.receive('fields'); expect(await taxes(id)).toEqual([{ field: 'tax', percent: 21, usual: 21 }]);
    expect(await taxed(id, { tax: 9.5 })).toBe('The tax for this car is now 9.5%.'); expect(await taxes(id)).toEqual([{ field: 'tax', percent: 9.5, usual: 21 }]);
    // One of the two is the usual unless it is said as well.
    expect(await taxed(id, { work_tax: 0 })).toBe('The tax for this car is now 0% on work and 21% on parts.'); expect(await taxes(id)).toEqual([{ field: 'work_tax', percent: 0, usual: 21 }, { field: 'parts_tax', percent: 21, usual: 21 }]); expect(await taxed(id, { work_tax: 0, tax: 5 })).toBe('The tax for this car is now 0% on work and 5% on parts.');
    // The board shows a car to everybody, and a mechanic who opens it reads its tax; only whoever may send a quotation sets it.
    expect((await day.ben.call('see-car', { id })).answer.money.taxes).toHaveLength(2); expect((await day.ben.tap('set-car-tax', { id, seen: day.seen(id), tax: 0 })).errors).not.toEqual([]); expect(own(id)).toEqual([0, 5]);
  });

  it('⛔ a car with a tax of its own keeps that when the shop’s changes; one that has the usual follows it', async () => {
    await rates({ hourly_rate: 100, tax_percent: 21, prices: PRICES.after, clear: ['parts_tax_percent'] }); const [mine, usual] = [await day.receive('keeps-its-own'), await day.receive('goes-along')];
    await taxed(mine, { tax: 10 }); expect((await set(usual, { tax: 21 })).answer).toMatchObject({ done: true, already: true }); await add(usual, 1, { kind: 'work', what: 'Work', hours: 1 }); await rates({ tax_percent: 25 });
    for (const [id, n, sum] of [[mine, 2, ['110.0000', '10.0000']], [usual, 2, ['125.0000', '25.0000']]] as const) { await add(id, n, { kind: 'work', what: 'More work', hours: 1 }); expect((await sums(id)).at(-1), id).toEqual(sum); }
    // The line from before has the tax of that day. Setting the usual once more prices it again, though nothing about the car itself changes, and twice in a row is no trouble either.
    const seen = day.seen(usual); expect((await sums(usual))[0]).toEqual(['121.0000', '21.0000']); expect(await taxed(usual)).toBe('The tax for this car is now 25%, as usual.'); expect(await sums(usual)).toEqual([['125.0000', '25.0000'], ['125.0000', '25.0000']]);
    await rates({ prices: PRICES.inside }); await taxed(usual); expect(await sums(usual)).toEqual([['100.0000', '20.0000'], ['100.0000', '20.0000']]); expect(day.seen(usual)).toBe(seen); expect(await story(usual)).toHaveLength(2); expect((await set(usual)).answer).toMatchObject({ done: true, already: true }); expect(await story(usual)).toHaveLength(2);
  });

  it('⛔ leaves alone what has no price yet, a line of nothing included; and whoever was second reads who was first', async () => {
    await rates({ hourly_rate: 100, tax_percent: 21, prices: PRICES.after, clear: ['parts_tax_percent'] }); const id = await day.receive('odd-ones'); await add(id, 1, { kind: 'part', what: 'No price yet' }); await add(id, 2, { kind: 'work', what: 'A look at it', price: 0 });
    const [blank] = await day.lines(id), before = day.seen(id); await taxed(id, { tax: 0 }); expect((await day.lines(id))[0]).toEqual(blank); expect(await sums(id)).toEqual([[null, null], ['0.0000', '0.0000']]); expect(day.rowOf('line', (await day.lines(id))[1]!.id)).toMatchObject({ tax_percent: 0 });
    expect((await set(id, { tax: 4 }, before)).answer).toMatchObject({ done: false, why: 'first', who: 'Anna', what: 'Set the tax for this car to 0%' }); expect(own(id)).toEqual([0, 0]);
    // The same as it is already is no change, whatever screen it comes from.
    const now = day.visitOf(id); expect((await set(id, { tax: 0 }, before)).answer).toMatchObject({ done: true, already: true, say: 'The tax for this car is now 0%.' }); expect(day.visitOf(id)).toEqual(now);
    for (const wrong of [{ tax: 101 }, { work_tax: 100.5 }, { parts_tax: -1 }, { tax: 'none' }]) expect((await set(id, wrong)).errors.length, JSON.stringify(wrong)).toBeGreaterThan(0); expect(day.visitOf(id)).toEqual(now);
    expect((await day.anna.tap('cancel-visit', { id, seen: day.seen(id), reason: 'The driver came for it' })).errors).toEqual([]); expect((await set(id, { tax: 5 })).errors.join()).toContain('This car has left the shop');
  });
});

describe('a price for the whole job', () => {
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv-SE'), workday = (n: number) => { let d = 7 + n * 7; while ([0, 6].includes(new Date(Date.now() + d * 86_400_000).getDay())) d += 1; return inDays(d); };
  /** A car that was booked for brakes at 89, and is here. */
  const booked = async (id: string, n: number) => {
    expect((await day.anna.tap('book-car', { tap: id, link: linkOf(id), when: `${workday(n)} 08:30`, service: 'brakes', plate: `${id} 1`, customer_name: 'Lola', customer_phone: '600', wrong: 'Squeals' })).errors).toEqual([]);
    const told = (await driver(id)).booking; expect((await day.anna.tap('receive-booked-car', { id, seen: day.rowOf('booking', id)!._record.revision })).errors).toEqual([]); return told;
  };
  const change = async (id: string, values: Record<string, unknown>) => { const [line] = await day.lines(id); expect((await day.anna.tap('save-line', { id, line: line!.id, seen: line!.revision, ...values })).errors).toEqual([]); return (await day.lines(id))[0]!; };

  it('⛔ a service booked at a price costs that, however the shop types its prices, and still does when its line is saved again', async () => {
    expect((await day.shop.owner('set-booking-times', { weekdays: '8:30', days_ahead: 40, online: 'yes' })).errors).toEqual([]); expect((await day.shop.owner('save-booking-service', { service: 'brakes', name: 'Brakes', price: 89 })).errors).toEqual([]);
    const ways: Array<[string, string, string, string, string, string]> = [['with', PRICES.inside, '89.0000', '89.0000', '15.4500', ''], ['before', PRICES.shown, '73.5537', '89.0000', '15.4500', ''], ['plus', PRICES.after, '89.0000', '107.6900', '18.6900', 'VAT']];
    for (const [n, [id, prices, price, total, tax, plus]] of ways.entries()) {
      await rates({ hourly_rate: 60, tax_name: 'VAT', tax_percent: 21, prices, clear: ['parts_tax_percent'] });
      // Where tax comes on top, the driver reads so before they book, and on the page of their booking.
      expect((await day.page.call('see-free-times')).answer, id).toMatchObject({ plus, rows: expect.arrayContaining([expect.objectContaining({ id: 'brakes', price: '89.0000' })]) }); expect(await booked(id, n), id).toMatchObject({ price: '89.0000', plus });
      expect(await day.lines(id), id).toMatchObject([{ what: 'Brakes', hours: null, price, total, tax }]); expect(await change(id, { words: 'Pads and discs' }), id).toMatchObject({ price, total, tax, words: 'Pads and discs' });
    }
    await rates({ tax_percent: 0 }); expect((await day.page.call('see-free-times')).answer).toMatchObject({ plus: '' });
  });

  it('⛔ work with a price and no hours is one job; the hourly rate is only for hours', async () => {
    await rates({ hourly_rate: 60, tax_percent: 0, prices: PRICES.inside }); const id = await day.receive('job'), only = async (values: Record<string, unknown>) => { const { hours, price, total } = await change(id, values); return [hours, price, total]; };
    await add(id, 1, { kind: 'work', what: 'Diagnosis' }); expect(await day.lines(id)).toMatchObject([{ hours: null, price: null, total: null, tax: null }]);
    expect(await only({ price: 45 })).toEqual([null, '45.0000', '45.0000']); expect(await only({ hours: 2 })).toEqual(['2.0000', '45.0000', '90.0000']); expect(await only({ clear: ['price'] })).toEqual(['2.0000', '60.0000', '120.0000']);
    expect(await only({ clear: ['hours', 'price'] })).toEqual([null, null, null]); expect(await only({ price: 0 })).toEqual([null, '0.0000', '0.0000']);
  });
});
