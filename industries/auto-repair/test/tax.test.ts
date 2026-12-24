/** Tax, as a shop's own country has it (`repair-day.ts`): another one on parts than on work, or none on one of the two, and prices with the tax in them
 *  or before it. The amounts here were worked out by hand. */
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
      const price = (cents / 100).toFixed(4), onTop = work({ units: '1', price, percent, added: percent, before: 0 }), inside = work({ units: '1', price, percent, added: 0, before: percent });
      if (inCents(onTop.total) - inCents(onTop.tax) !== cents || inCents(inside.total) !== cents) wrong.push([percent, price, onTop, inside]);
      if (inCents(work({ units: '1', price: inside.price, percent, added: percent, before: 0 }).total) !== cents) wrong.push([percent, price, inside.price]);
      if ([onTop.total, onTop.tax, inside.tax].some((amount) => !/^\d+(\.\d{1,2})?$/.test(amount))) wrong.push([percent, price, onTop, inside]);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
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
