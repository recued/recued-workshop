/** An invoice the shop wrote itself (`repair-day.ts`): its number and total are kept with the car, its pages are pictures that the driver finds behind
 *  their link, and a car never has one of the shop's own beside one in a service. QuickBooks is made up here (`made-up-books.ts`). */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { NOW_AGAIN, connect, invoiceDay, minutesLater } from './invoice-day.js';
import { QUICKBOOKS, noBooks, quickBooks } from './made-up-books.js';
import { LONG, closeShop, linkOf } from './repair-day.js';

vi.setConfig(LONG);
type Row = Record<string, any>;
afterEach(() => { noBooks(); NOW_AGAIN(); }); afterAll(closeShop);
/** What the tests of both kinds of shop do with an invoice of its own. */
const own = (day: Awaited<ReturnType<typeof invoiceDay>>) => {
  const { anna, page, seen } = day;
  const save = (id: string, more: Row = {}) => anna.tap('save-own-invoice', { id, seen: seen(id), ...more });
  const paper = (id: string, picture: string, more: Row = {}) => anna.tap('add-car-picture', { id, picture, file: `${picture}.pdf`, fingerprint: 'd'.repeat(64), kind: 'pdf', of: 'invoice', ...more });
  const mine = async (id: string) => (await page.call('see-my-visit', { link: linkOf(id) })).answer as Row;
  const see = async (id: string) => (await anna.call('see-car', { id })).answer as Row;
  return { ...day, save, paper, mine, see };
};

describe('the shop’s own invoice', () => {
  let day: ReturnType<typeof own>;
  beforeAll(async () => { day = own(await invoiceDay({ packs: [], make: 'save-own-invoice', up: '', connect: async () => {}, setUp: null })); });

  it('starts with what the driver said yes to, is kept with the car, and says where it is another amount', async () => {
    const { agreed, save, see, invoiceOf, factOf, visitOf } = day; await agreed('a');
    const before = await see('a'); expect(before.values).toMatchObject({ invoice_total: 168.92, invoice_number: null }); expect(before.has).toEqual({ own_invoice: false, invoice_file: false });
    const saved = await save('a', { invoice_total: 168.92, invoice_number: ' 2026-17 ' });
    expect(saved.errors).toEqual([]); expect(saved.answer).toMatchObject({ done: true, already: false, id: 'a', say: 'Invoice 2026-17 is saved.', gone: [] });
    expect(invoiceOf('a')).toMatchObject({ made: true, number: '2026-17', total: '168.9200', agreed: '168.9200', currency: 'EUR', changed_by: 'Anna' }); expect(invoiceOf('a')!.made_in ?? null).toBeNull(); expect(invoiceOf('a')!.asked_at ?? null).toBeNull();
    expect([await factOf('a'), await factOf('a', 'invoice_total'), await factOf('a', 'invoice_tax')]).toEqual(['2026-17', '168.9200', null]);
    const after = await see('a'); expect(after.values).toMatchObject({ invoice_total: 168.92, invoice_number: '2026-17' }); expect(after.has).toEqual({ own_invoice: true, invoice_file: false });
    expect(after.story[0]).toMatchObject({ who: 'Anna', what: 'Added invoice 2026-17. It comes to 168.92 EUR.' }); expect(visitOf('a')!.last_change).toBe('Added invoice 2026-17. It comes to 168.92 EUR.');
    // Two cents are what rounding makes of three lines. More is another amount.
    expect((await save('a', { invoice_total: 168.9 })).answer.say).toBe('Invoice 2026-17 is saved.');
    expect((await save('a', { invoice_total: 170 })).answer.say).toBe('Invoice 2026-17 is saved. It comes to 170.00 EUR, and 168.92 EUR was agreed to.');
    expect((await see('a')).story[0].what).toBe('Changed invoice 2026-17. It comes to 170.00 EUR, and 168.92 EUR was agreed to.');
    // Only what was emptied goes. The rest stays without being said again.
    expect((await save('a', { clear: ['invoice_number'] })).answer.say).toBe('The invoice is saved. It comes to 170.00 EUR, and 168.92 EUR was agreed to.'); expect(await factOf('a')).toBe('without a number'); expect(invoiceOf('a')).toMatchObject({ total: '170.0000' });
    const again = await save('a', { invoice_total: 170 }); expect(again.errors).toEqual([]); expect(again.answer).toMatchObject({ done: true, already: true });
  });

  it('is refused without a total, with one that is no amount, on an old screen, and for a visit that was cancelled', async () => {
    const { agreed, receive, save, invoiceOf, anna, ben, seen } = day; await agreed('b'); await receive('c');
    expect((await save('b', { invoice_number: '7' })).errors.join()).toContain('Write what the invoice comes to.');
    for (const invoice_total of [-1, 1.234]) expect((await save('b', { invoice_total })).errors.join(), String(invoice_total)).toContain('such as 168.90');
    expect(invoiceOf('b')).toBeNull();
    const old = seen('b'); expect((await save('b', { invoice_total: 100, invoice_number: '7' })).answer).toMatchObject({ done: true });
    expect((await save('b', { seen: old, invoice_total: 90 })).answer).toMatchObject({ done: false, why: 'first', who: 'Anna', what: 'Added invoice 7. It comes to 100.00 EUR, and 168.92 EUR was agreed to.' });
    // The same tap sent once more finds it done, whatever its screen was.
    expect((await save('b', { seen: old, invoice_total: 100, invoice_number: '7' })).answer).toMatchObject({ done: true, already: true });
    // A mechanic’s key has no such recipe.
    expect((await ben.tap('save-own-invoice', { id: 'b', seen: seen('b'), invoice_total: 1 })).errors).not.toEqual([]);
    // Nothing was agreed to, so there is nothing to hold it against.
    expect((await save('c', { invoice_total: 45 })).answer.say).toBe('The invoice is saved.');
    await receive('d'); expect((await anna.tap('cancel-visit', { id: 'd', seen: seen('d') })).answer).toMatchObject({ done: true }); expect((await save('d', { invoice_total: 45 })).errors.join()).toContain('This visit was cancelled.');
  });

  it('⛔ its pages are the driver’s to open once it is there, also when their car is gone, and go with it', async () => {
    const { agreed, anna, save, paper, mine, see, seen, rowOf, pictures } = day; await agreed('e');
    expect((await paper('e', 'e-early')).errors.join()).toContain('was taken off the car again'); expect(rowOf('picture', 'e-early')).toBeNull();
    expect((await paper('e', 'e-odd', { of: 'inspection/Front pads' })).errors.join()).toContain('Only an invoice can be a PDF.');
    expect((await anna.tap('hand-over-car', { id: 'e', seen: seen('e') })).answer).toMatchObject({ done: true }); expect((await mine('e')).papers).toEqual([]);
    expect((await save('e', { invoice_total: 168.92, invoice_number: '18' })).answer).toMatchObject({ done: true }); expect((await mine('e')).papers).toEqual([]);
    expect((await paper('e', 'e-1')).errors).toEqual([]); expect((await paper('e', 'e-2', { kind: 'photo', file: 'e-2.jpg' })).errors).toEqual([]); expect((await paper('e', 'e-3', { shown: false })).errors).toEqual([]);
    // A car that is gone takes no other picture.
    expect((await paper('e', 'e-4', { kind: 'photo', of: '' })).errors.join()).toContain('has left the shop');
    expect((await mine('e')).papers).toEqual([{ of: 'invoice', number: '18', total: '168.9200', currency: 'EUR', files: [{ id: 'e-1', kind: 'pdf', caption: '' }, { id: 'e-2', kind: 'photo', caption: '' }] }]);
    expect((await see('e')).has).toEqual({ own_invoice: true, invoice_file: true });
    const seenOf = (picture: string) => rowOf('picture', picture)!._record.revision as number, change = (picture: string, more: Row) => anna.tap('change-car-picture', { id: 'e', picture, seen: seenOf(picture), ...more });
    expect((await change('e-1', { shown: false })).answer).toMatchObject({ done: true }); expect((await change('e-2', { remove: true })).answer).toMatchObject({ done: true, gone: true, id: 'e-2' });
    expect((await see('e')).story.slice(0, 2).map((line: Row) => line.what)).toEqual(['Took a page of the invoice off', 'Hid a page of the invoice from the driver']); expect((await mine('e')).papers).toEqual([]); expect((await see('e')).has.invoice_file).toBe(false);
    await change('e-1', { shown: true }); expect((await mine('e')).papers).toMatchObject([{ files: [{ id: 'e-1' }] }]);

    const off = await save('e', { remove: true }); expect(off.errors).toEqual([]); expect(off.answer).toMatchObject({ done: true, say: 'Invoice 18 is taken off.' }); expect([...off.answer.gone].sort()).toEqual(['e-1', 'e-2', 'e-3']);
    expect(await pictures('e')).toEqual([]); expect((await mine('e')).papers).toEqual([]); expect(rowOf('invoice', 'e')).toMatchObject({ made: false }); expect((await see('e')).values).toMatchObject({ invoice_total: 168.92, invoice_number: null }); expect((await see('e')).has).toEqual({ own_invoice: false, invoice_file: false });
    // The answer may never have come, so the same tap names them again.
    expect((await save('e', { remove: true })).answer).toMatchObject({ done: true, already: true, gone: expect.arrayContaining(['e-1', 'e-2', 'e-3']) }); expect((await paper('e', 'e-5')).errors.join()).toContain('was taken off');
    expect((await save('e', { invoice_total: 20, invoice_number: '19' })).answer).toMatchObject({ done: true, already: false }); expect(await pictures('e')).toEqual([]);
  });

  it('⛔ no quotation shows its pages, and the messages say what it comes to', async () => {
    const { agreed, add, anna, send, mine, save, paper, seen, lines } = day; await agreed('f');
    const message = async (id: string) => (await anna.call('see-message', { id })).answer as Row;
    expect(await message('invoice.f')).toMatchObject({ closed: true, say: 'There is no invoice here that the driver could open. Add a photo or a PDF of it first.', files: [] });
    await save('f', { invoice_total: 170, invoice_number: '20' }); expect(await message('invoice.f')).toMatchObject({ closed: true }); await paper('f', 'f-1');
    const ready = await message('invoice.f'); expect(ready).toMatchObject({ closed: false, stage: 'invoice', about: { screen: 'car', id: 'f' }, files: [{ id: 'f-1', kind: 'pdf' }], values: { total: '170.0000', customer: 'Lola', shop: 'Taller Rueda' } });
    expect(ready.text).toContain('Here is the invoice for your car ({car}).'); expect(ready.facts).toContainEqual({ name: 'invoice_number', label: 'Invoice number', value: '20' });
    await anna.tap('move-car', { id: 'f', seen: seen('f'), stage: 'ready' }); expect(await message('ready.f')).toMatchObject({ files: [], values: { total: '170.0000' } });
    // Work found after it: the driver is sent the pictures that were chosen, and never the invoice.
    await add('f', { kind: 'work', what: 'Wiper blades', price: 10 }); await anna.tap('add-car-picture', { id: 'f', picture: 'f-2', file: 'f-2.jpg', fingerprint: 'e'.repeat(64) });
    expect((await send('f', 'f-more', linkOf('f'), { pictures: ['f-1', 'f-2'] })).errors).toEqual([]); expect((await mine('f')).shown.pictures.map((one: Row) => one.id)).toEqual(['f-2']); expect((await lines('f')).at(-1)).toMatchObject({ state: 'offered' });
    const sent = await anna.tap('note-contact', { id: 'invoice.f', how: 'whatsapp' }); expect(sent.answer).toMatchObject({ done: true }); expect(await message('invoice.f')).toMatchObject({ told: { who: 'Anna', what: 'Wrote on WhatsApp' } });
  });
});

describe('beside one in a service', () => {
  const shopWithBooks = async () => {
    const books = quickBooks({});
    return { books, ...own(await invoiceDay({ packs: ['email-outbox-pack', 'accounting-quickbooks', 'auto-repair-quickbooks'], make: 'make-invoice-quickbooks', up: 'set-up-quickbooks-invoices', connect: (shop) => connect(shop, 'quickbooks', QUICKBOOKS), setUp: { work_item: 'Labour', part_item: 'Parts', tax_code: 'IVA 21%' } })) };
  };

  it('⛔ a car has one or the other', async () => {
    const { books, agreed, invoice, save, invoiceOf, mine } = await shopWithBooks(); await agreed('a'); await agreed('b');
    expect((await invoice('a')).answer).toMatchObject({ done: true, number: '1043' });
    for (const more of [{ invoice_total: 168.92 }, { invoice_total: 168.92, invoice_number: '1043' }, { remove: true }]) expect((await save('a', more)).errors.join()).toContain('is in the service your shop keeps its books in');
    expect(invoiceOf('a')).toMatchObject({ made_in: 'QuickBooks', number: '1043' }); expect((await mine('a')).papers).toEqual([]);
    expect((await save('b', { invoice_total: 168.92, invoice_number: '21' })).answer).toMatchObject({ done: true }); expect((await invoice('b')).answer).toMatchObject({ done: true, already: true, say: 'This car has its invoice already: 21.' });
    await save('b', { clear: ['invoice_number'] }); expect((await invoice('b')).answer).toMatchObject({ already: true, say: 'This car has its invoice already: the shop’s own.' }); expect(books.invoices).toHaveLength(1);
    // Taken off, the service makes it, and it is that service's.
    expect((await save('b', { remove: true })).answer).toMatchObject({ done: true }); const made = await invoice('b'); expect(made.errors).toEqual([]); expect(made.answer).toMatchObject({ done: true, already: false, number: '1044' });
    expect(books.invoices).toHaveLength(2); expect(invoiceOf('b')).toMatchObject({ made: true, made_in: 'QuickBooks', number: '1044', total: '168.9200', tax: '29.3200' });
  });

  it('⛔ one that a service was asked for and never answered about gives way after two minutes, and is found there later', async () => {
    const { books, agreed, invoice, save, invoiceOf } = await shopWithBooks(); await agreed('a');
    books.next.lose = true; expect((await invoice('a')).errors).not.toEqual([]); expect(books.invoices).toHaveLength(1);
    expect((await save('a', { invoice_total: 168.92 })).errors.join()).toContain('it may still be on its way'); expect(invoiceOf('a')).toMatchObject({ made: false, made_in: 'QuickBooks' });
    minutesLater(3); const saved = await save('a', { invoice_total: 168.92, invoice_number: '22' }); expect(saved.errors).toEqual([]);
    expect(saved.answer.say).toBe('Invoice 22 is saved. One was also asked for in QuickBooks, which never said that it is there. Look there, or the driver may get two.');
    expect(invoiceOf('a')).toMatchObject({ made: true, number: '22' }); expect(invoiceOf('a')!.made_in ?? null).toBeNull(); expect((await save('a', { invoice_total: 170 })).answer.say).not.toContain('QuickBooks');
    // The one that is there is taken, and no second one is made.
    await save('a', { remove: true }); const found = await invoice('a'); expect(found.errors).toEqual([]); expect(found.answer).toMatchObject({ done: true, number: '1043' }); expect(books.invoices).toHaveLength(1); expect(invoiceOf('a')).toMatchObject({ made: true, made_in: 'QuickBooks', number: '1043' });
  });
});
