/** A shop whose driver said yes, for the tests of its invoices: what `quickbooks/` and `xero/` share. */
import { expect, vi } from 'vitest';

import { handleConnectionEnroll } from '../../connection-handler.js';
import { connectionTo } from './made-up-books.js';
import { CAR, linkOf, repairShop } from './repair-day.js';
import { shippedPack } from '../helpers/shipped-pack.js';

type Row = Record<string, any>;
export const connect = async (shop: any, name: string, base_url: string): Promise<void> => {
  await handleConnectionEnroll({ store: shop.app.connectionStoreRef!, now: () => Date.now(), getEncryptionKey: shop.app.keys!.keyProvider('connection') } as never, connectionTo(name, base_url) as never);
  shop.execution.reconcileConnectionProfile!(name);
};
/** `packs`: what the owner installed for it, in that order. `make`: the recipe that makes the invoice, and `up` the one that sets it up. */
export const invoiceDay = async ({ packs, make, up, connect, rates = {}, setUp }: { packs: string[]; make: string; up: string; connect: (shop: any) => Promise<void>; rates?: Row; setUp: Row | null }) => {
  const day = await repairShop({ more: packs.map((slug) => shippedPack(slug)) }), { shop, anna } = day;
  await connect(shop); shop.turnOn(anna.contract_id, [make]);
  if (Object.keys(rates).length > 0) expect((await shop.owner('set-repair-shop-rates', rates)).errors).toEqual([]);
  const settle = (more: Row = {}) => shop.owner(up, more);
  if (setUp !== null) expect((await settle(setUp)).errors).toEqual([]);
  /** The driver says yes to every line that waits for them. */
  const yes = async (id: string, tap: string) => {
    expect((await day.send(id, tap, linkOf(id))).errors).toEqual([]);
    const lines = (await day.lines(id)).filter((line) => line.state === 'offered'), total = lines.reduce((sum, line) => sum + Number(line.total), 0).toFixed(2);
    const did = await anna.tap('record-answer', { id, offer: `q-${tap}`, yes: true, chosen: lines.map((line) => line.id), total, how: 'by phone' }); expect(did.errors).toEqual([]); expect(did.answer).toMatchObject({ done: true });
  };
  const add = async (id: string, line: Row) => expect((await anna.tap('save-line', { id, tap: `${line.what}-${id}`.replaceAll(' ', '-'), ...line })).errors).toEqual([]);
  /** A car whose driver said yes to an hour and a half of work and to two parts: 90 and 49.60 before 21% tax, 168.92 with it. */
  const agreed = async (id: string, more: Row = {}) => {
    await day.receive(id, { customer_email: 'lola@example.com', ...more });
    await add(id, { kind: 'work', what: 'Change the front pads', words: 'New front brake pads', hours: 1.5 }); await add(id, { kind: 'part', what: 'Front pads', quantity: 2, price: 24.8 });
    await yes(id, `${id}-1`); return id;
  };
  const invoice = (id: string, more: Row = {}) => anna.tap(make, { id, seen: day.seen(id), bill_to: 'Lola', ...more });
  const invoiceOf = (id: string) => day.rowOf('invoice', id);
  const factOf = async (id: string, name = 'invoice') => ((await anna.call('see-car', { id })).answer.facts as Row[]).find((fact) => fact.name === name)?.value ?? null;
  /** A car that has another tax than the shop's usual: said before the driver is asked, so they say yes to what it costs with that. */
  const otherTax = async (id: string, values: Row) => {
    await day.receive(id); await add(id, { kind: 'work', what: 'Change the front pads', hours: 1.5 }); await add(id, { kind: 'part', what: 'Front pads', quantity: 2, price: 24.8 });
    expect((await anna.tap('set-car-tax', { id, seen: day.seen(id), ...values })).errors).toEqual([]); await yes(id, `${id}-1`); return id;
  };
  return { ...day, settle, yes, add, agreed, otherTax, invoice, invoiceOf, factOf };
};
/** The server runs in this process, so its clock is this one. */
export const minutesLater = (minutes: number): void => { const at = Date.now() + minutes * 60_000; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(at); };
export const NOW_AGAIN = (): void => { vi.useRealTimers(); };
export { CAR };
