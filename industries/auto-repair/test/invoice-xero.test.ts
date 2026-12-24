/** An invoice in Xero for what a driver said yes to: that it shows prices as the driver saw them and comes to what they agreed to, that a car never gets two,
 *  and that the right organisation gets it. Xero is made up here (`made-up-books.ts`). */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

import { NOW_AGAIN, connect, invoiceDay, minutesLater } from './invoice-day.js';
import { XERO, noBooks, xero } from './made-up-books.js';
import { LONG, PRICES, closeShop } from './repair-day.js';

vi.setConfig(LONG);
afterEach(() => { noBooks(); NOW_AGAIN(); }); afterAll(closeShop);
const PACKS = ['email-outbox-pack', 'accounting-xero', 'auto-repair-xero'], CODES = { work_account: '200', part_account: '210', tax_rate: 'IVA 21%' }, DRAFT = 'It is a draft there until somebody approves it.';
const shopWithBooks = async ({ company = {} as Parameters<typeof xero>[0], rates = {}, setUp = CODES as Record<string, unknown> | null } = {}) => {
  const books = xero(company);
  return { books, ...await invoiceDay({ packs: PACKS, make: 'make-invoice-xero', up: 'set-up-xero-invoices', connect: (shop) => connect(shop, 'xero', XERO), rates, setUp }) };
};

describe('the invoice', () => {
  it('has the prices as the driver saw them, with the tax in them, and comes to what was agreed to the cent, as a draft', async () => {
    const { books, agreed, add, yes, invoice, invoiceOf, factOf, anna } = await shopWithBooks(); await agreed('a');
    // The tax on each of these is a little less than a third of the tax on all three.
    for (const what of ['Bulb left', 'Bulb right', 'Bulb rear']) await add('a', { kind: 'part', what, quantity: 1, price: 10.07 });
    await yes('a', 'a-2'); const made = await invoice('a');
    expect(made.errors).toEqual([]); expect(made.answer).toMatchObject({ done: true, already: false, number: 'INV-0043', say: `Invoice INV-0043 is in Xero. ${DRAFT}` });
    const [sent] = books.sent(); expect(sent).toMatchObject({ Type: 'ACCREC', Status: 'DRAFT', LineAmountTypes: 'Inclusive', CurrencyCode: 'EUR', Reference: 'A-1 · a', Contact: { Name: 'Lola', EmailAddress: 'lola@example.com' } }); expect(sent!.DueDate).toBe(sent!.Date);
    // How much tax that is, it is not told.
    expect(sent!.LineItems.slice(0, 3)).toEqual([{ Description: 'New front brake pads · 1.5 h', Quantity: 1, UnitAmount: 108.9, AccountCode: '200', TaxType: 'OUTPUT1' },
      { Description: 'Front pads · × 2', Quantity: 1, UnitAmount: 60.02, AccountCode: '210', TaxType: 'OUTPUT1' }, { Description: 'Bulb left', Quantity: 1, UnitAmount: 12.18, AccountCode: '210', TaxType: 'OUTPUT1' }]);
    expect(books.invoices[0]).toMatchObject({ Total: 205.46, TotalTax: 35.65 }); expect(invoiceOf('a')).toMatchObject({ made: true, made_in: 'Xero', number: 'INV-0043', their_id: 'invoice-1', agreed: '205.4600', total: '205.4600', tax: '35.6500' }); expect(await factOf('a')).toBe('Xero INV-0043');
    expect(books.asked.filter((one) => one.what !== '/connections').every((one) => one.tenant === 'org-0')).toBe(true);
    expect((await invoice('a')).answer).toMatchObject({ already: true, say: 'This car has its invoice already: Xero INV-0043.' }); expect(books.invoices).toHaveLength(1);
    expect((await anna.call('see-car', { id: 'a' })).answer.story[0]).toMatchObject({ who: 'Anna', what: `Made invoice INV-0043 in Xero. ${DRAFT}` });
  });

  it('⛔ is made once, also when its answer never came; and one that was deleted there does not count', async () => {
    const { books, agreed, invoice, invoiceOf } = await shopWithBooks({ setUp: { ...CODES, approved: 'yes', days: 30 } }); await agreed('a'); await agreed('b');
    books.next.lose = true; expect((await invoice('a')).errors).not.toEqual([]); books.next.lose = true; expect((await invoice('b')).errors).not.toEqual([]); expect(books.invoices).toHaveLength(2);
    books.invoices[1]!.Status = 'DELETED'; expect((await invoice('a')).errors.join()).toContain('less than two minutes ago');
    minutesLater(3); expect((await invoice('a')).answer).toMatchObject({ done: true, number: 'INV-0043', say: 'Invoice INV-0043 is in Xero.' }); expect(books.invoices).toHaveLength(2);
    expect((await invoice('b')).answer).toMatchObject({ done: true, number: 'INV-0045' }); expect(books.invoices).toHaveLength(3); expect(invoiceOf('b')).toMatchObject({ number: 'INV-0045', their_id: 'invoice-3' });
    expect(books.invoices[2]).toMatchObject({ Status: 'AUTHORISED', Contact: { ContactID: 'contact-1' } }); expect(Date.parse(books.invoices[2]!.DueDate) - Date.parse(books.invoices[2]!.Date)).toBe(30 * 86_400_000);
  });

  it('⛔ is not made out to a namesake, however the name is written; and the person reads why Xero refused', async () => {
    const { books, agreed, invoice } = await shopWithBooks(); await agreed('a'); await agreed('b'); books.contacts.push({ ContactID: 'their-own', Name: 'LOLA', EmailAddress: 'another@example.com', ContactStatus: 'ACTIVE' });
    expect((await invoice('a')).errors.join()).toContain('Xero has a customer of this name with another email address'); expect(books.sent()).toEqual([]);
    books.next.refuse = 'The document date cannot be before the period lock date.'; expect((await invoice('a', { same_customer: true })).errors.join()).toContain('The document date cannot be before the period lock date.');
    minutesLater(3); expect((await invoice('a', { same_customer: true })).answer).toMatchObject({ done: true }); expect(books.invoices[0]!.Contact).toEqual({ ContactID: 'their-own', Name: 'LOLA' });
    expect((await invoice('b', { bill_to: 'Lola’s 5 + 3 {{item.id}}' })).answer).toMatchObject({ done: true }); expect(books.sent().at(-1)!.Contact, 'with the apostrophe of a computer, whoever typed it').toEqual({ Name: 'Lola\'s 5 + 3 {{item.id}}' });
  });

  it('has them before tax where the driver saw the tax at the end; and names no tax on a line that has none, or the rate of 0% that the owner named', async () => {
    const { books, settle, agreed, invoice, invoiceOf } = await shopWithBooks({ rates: { tax_percent: 0, parts_tax_percent: 10, prices: PRICES.after }, setUp: { work_account: '200', parts_tax_rate: 'IVA 10%' } });
    await agreed('a'); expect((await invoice('a')).answer.say).toBe(`Invoice INV-0043 is in Xero. ${DRAFT}`); const taxes = () => (books.sent().at(-1)!.LineItems as any[]).map((line) => [line.TaxType, line.UnitAmount, line.AccountCode]); expect(taxes()).toEqual([['NONE', 90, '200'], ['OUTPUT2', 49.6, '200']]);
    expect(books.sent().at(-1)!.LineAmountTypes).toBe('Exclusive'); expect(invoiceOf('a')).toMatchObject({ agreed: '144.5600', total: '144.5600', tax: '4.9600' });
    expect((await settle({ tax_rate: 'Exento' })).errors).toEqual([]); await agreed('b'); expect((await invoice('b')).errors).toEqual([]); expect(taxes()).toEqual([['OUTPUT3', 90, '200'], ['OUTPUT2', 49.6, '200']]);
  });

  it('⛔ a car that the shop set to no tax has none there either, and one with another percentage gets the tax rate there, which is said', async () => {
    const { books, otherTax, invoice, invoiceOf } = await shopWithBooks(), types = () => (books.sent().at(-1)!.LineItems as any[]).map((line) => [line.TaxType, line.UnitAmount]);
    await otherTax('a', { tax: 0 }); expect((await invoice('a')).answer.say).toBe(`Invoice INV-0043 is in Xero. ${DRAFT}`); expect(types()).toEqual([['NONE', 90], ['NONE', 49.6]]); expect(invoiceOf('a')).toMatchObject({ agreed: '139.6000', total: '139.6000', tax: '0.0000' });
    await otherTax('b', { parts_tax: 10 }); expect((await invoice('b')).answer.say).toBe(`Invoice INV-0044 is in Xero. ${DRAFT} Some of it was agreed with another tax than the shop’s usual, so look at the tax rate there.`); expect(types()).toEqual([['OUTPUT1', 108.9], ['OUTPUT1', 54.56]]);
  });
});

describe('the tax on it', () => {
  it('⛔ stops once the shop has another tax, until the owner says which tax rate that is; and says it of what was agreed before', async () => {
    const { books, shop, settle, agreed, invoice } = await shopWithBooks({ company: { rates: { 'IVA 21%': 21, 'IVA 22%': 22 } } }); await agreed('a');
    expect((await shop.owner('set-repair-shop-rates', { tax_percent: 22 })).errors).toEqual([]); await agreed('b');
    for (const id of ['a', 'b']) expect((await invoice(id)).errors.join()).toContain('The tax in the shop’s rates was changed, and Xero has not been told which one it is now'); expect(books.sent()).toEqual([]);
    expect((await settle({ tax_rate: 'IVA 22%' })).errors).toEqual([]); expect((await invoice('b')).answer.say).toBe(`Invoice INV-0043 is in Xero. ${DRAFT}`);
    expect((await invoice('a')).answer.say).toBe(`Invoice INV-0044 is in Xero. ${DRAFT} Some of it was agreed with another tax than the shop’s usual, so look at the tax rate there.`); expect(books.invoices.map((one) => one.Total)).toEqual([170.31, 168.92]);
    // Where the tax is added at the end, that makes another total as well.
    expect((await shop.owner('set-repair-shop-rates', { prices: PRICES.after })).errors).toEqual([]); await agreed('c'); expect((await shop.owner('set-repair-shop-rates', { tax_percent: 21 })).errors).toEqual([]); expect((await settle({ tax_rate: 'IVA 21%' })).errors).toEqual([]);
    expect((await invoice('c')).answer.say).toBe(`Invoice INV-0045 is in Xero. ${DRAFT} Some of it was agreed with another tax than the shop’s usual, so look at the tax rate there. It comes to 168.92 EUR there, and 170.31 EUR was agreed to.`);
  });
});

describe('what the owner says of their Xero', () => {
  const row = (shop: any) => shop.storage.recordsStore!.ownerGet({ publisher: 'recued-workshop', pack_slug: 'auto-repair-xero' }, 'books', 'shop') as Record<string, any> | null;
  it('names accounts and tax rates, and each is looked up there', async () => {
    const { shop, settle } = await shopWithBooks({ setUp: null });
    const no = async (config: Record<string, unknown>, why: string) => { const reply = await settle(config); expect(reply.errors.join()).toContain(why); };
    await no({}, 'the code of the account in Xero for the money for work'); await no({ work_account: '999' }, 'no account with this code for work'); await no({ work_account: '299', tax_rate: 'IVA 21%' }, 'no account with this code for work'); await no({ ...CODES, part_account: '999' }, 'no account with this code for parts');
    await no({ work_account: '200' }, 'a tax on work, so write which tax rate'); await no({ ...CODES, tax_rate: 'IVA' }, 'exactly this name for work'); await no({ ...CODES, tax_rate: 'IVA soportado 21%' }, 'exactly this name for work'); await no({ ...CODES, tax_rate: 'IVA 10%' }, 'has another percentage');
    await no({ ...CODES, parts_tax_rate: 'IVA 10%' }, 'has another percentage than “Your repair shop’s rates” have for parts'); await no({ ...CODES, days: 'ten' }, 'days to pay as a whole number'); await no({ ...CODES, organisation: 'Another SL' }, 'does not open an organisation'); expect(row(shop)).toBeNull();
    expect((await settle(CODES)).errors).toEqual([]); expect(row(shop)).toMatchObject({ currency: 'EUR', organisation: '', organisation_id: 'org-0', work_account: '200', part_account: '210', tax_rate: 'IVA 21%', tax_type: 'OUTPUT1', parts_tax_rate: '', parts_tax_type: 'OUTPUT1', days: 0, approved: false, work_free: false, parts_free: false });
    expect((await settle()).errors).toEqual([]); expect(row(shop)!._record.revision).toBe(0); expect((await settle({ approved: 'yes' })).errors).toEqual([]); expect(row(shop)).toMatchObject({ approved: true, work_account: '200' });
    expect((await settle({ clear: ['part_account'] })).errors).toEqual([]); expect((await settle()).errors).toEqual([]); expect(row(shop)).toMatchObject({ approved: true, work_account: '200' });
    expect((await shop.owner('set-repair-shop-rates', { parts_tax_percent: 10 })).errors).toEqual([]); await no({ days: 5 }, 'Write the one for parts'); expect((await settle({ parts_tax_rate: 'IVA 10%' })).errors).toEqual([]); expect(row(shop)).toMatchObject({ tax_type: 'OUTPUT1', parts_tax_type: 'OUTPUT2' });
  });

  it('⛔ says which organisation it is, where the sign-in opens several', async () => {
    const { books, shop, settle, agreed, invoice } = await shopWithBooks({ company: { opens: ['Rueda Rental SL', 'Taller Rueda SL'] }, setUp: null });
    expect((await settle(CODES)).errors.join()).toContain('more than one organisation, so write which one'); expect((await settle({ ...CODES, organisation: 'Taller Rueda SL' })).errors).toEqual([]);
    const { errors, answer } = await shop.owner('list-xero-choices'); expect(errors).toEqual([]);
    expect(answer).toEqual({ company: 'Taller Rueda SL', currency: 'EUR', organisations: ['Rueda Rental SL', 'Taller Rueda SL'], accounts: [{ value: '200', label: 'Sales' }, { value: '210', label: 'Parts sold' }], rates: ['IVA 21%', 'IVA 10%', 'Exento'] });
    await agreed('a'); expect((await invoice('a')).answer).toMatchObject({ done: true }); expect(books.asked.at(-1)).toMatchObject({ method: 'POST', tenant: 'org-1' });
  });

  it('needs none of that where the sign-in is for one organisation and does not say which', async () => {
    const { books, shop, agreed, invoice } = await shopWithBooks({ company: { opens: [] } }); expect(row(shop)).toMatchObject({ organisation_id: null }); expect((await shop.owner('list-xero-choices')).answer).toMatchObject({ company: 'Taller Rueda SL', organisations: [] });
    await agreed('a'); expect((await invoice('a')).answer).toMatchObject({ done: true, number: 'INV-0043' }); expect(books.asked.at(-1)).toMatchObject({ method: 'POST', tenant: null });
  });
});
