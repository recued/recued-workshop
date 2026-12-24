/** An invoice in QuickBooks for what a driver said yes to: what QuickBooks is sent, that a car never gets two, and that whoever pays is not taken
 *  for somebody else. QuickBooks is made up here (`made-up-books.ts`). */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

import { NOW_AGAIN, connect, invoiceDay, minutesLater } from './invoice-day.js';
import { QUICKBOOKS, noBooks, quickBooks } from './made-up-books.js';
import { LONG, PRICES, closeShop } from './repair-day.js';

vi.setConfig(LONG);
afterEach(() => { noBooks(); NOW_AGAIN(); }); afterAll(closeShop);
const PACKS = ['email-outbox-pack', 'accounting-quickbooks', 'auto-repair-quickbooks'], NAMES = { work_item: 'Labour', part_item: 'Parts', tax_code: 'IVA 21%' };
const shopWithBooks = async ({ company = {} as Parameters<typeof quickBooks>[0], rates = {}, setUp = NAMES as Record<string, unknown> | null } = {}) => {
  const books = quickBooks(company);
  return { books, ...await invoiceDay({ packs: PACKS, make: 'make-invoice-quickbooks', up: 'set-up-quickbooks-invoices', connect: (shop) => connect(shop, 'quickbooks', QUICKBOOKS), rates, setUp }) };
};

describe('the invoice', () => {
  it('has every line the driver said yes to, without its tax, and comes to what was agreed', async () => {
    const { books, agreed, invoice, invoiceOf, anna, visitOf, seen } = await shopWithBooks(); await agreed('a');
    const made = await invoice('a');
    expect(made.errors).toEqual([]); expect(made.answer).toMatchObject({ done: true, already: false, number: '1043', say: 'Invoice 1043 is in QuickBooks.' });
    expect(books.sent('customer')).toEqual([{ DisplayName: 'Lola', PrimaryEmailAddr: { Address: 'lola@example.com' } }]);
    const [sent] = books.sent('invoice'), sold = (id: string) => ({ ItemRef: { value: id }, TaxCodeRef: { value: '2' } });
    expect(sent).toMatchObject({ CustomerRef: { value: '58' }, BillEmail: { Address: 'lola@example.com' }, CustomerMemo: { value: 'A-1 Seat Ibiza' }, GlobalTaxCalculation: 'TaxExcluded', Line: [
      { Amount: 90, Description: 'New front brake pads · 1.5 h', DetailType: 'SalesItemLineDetail', SalesItemLineDetail: sold('11') }, { Amount: 49.6, Description: 'Front pads · × 2', DetailType: 'SalesItemLineDetail', SalesItemLineDetail: sold('12') }] });
    expect(sent!.TxnTaxDetail).toBeUndefined(); expect(sent).not.toHaveProperty('ShipAddr'); expect(sent!.DueDate).toBe(sent!.TxnDate); expect(sent!.PrivateNote).toContain('visit a');
    expect(books.invoices[0]!.TotalAmt).toBe(168.92);
    expect(invoiceOf('a')).toMatchObject({ made: true, made_in: 'QuickBooks', number: '1043', their_id: '145', customer_id: '58', customer_name: 'Lola', currency: 'EUR', agreed: '168.9200', total: '168.9200', tax: '29.3200', changed_by: 'Anna' });
    const shown = (await anna.call('see-car', { id: 'a' })).answer;
    expect(shown.facts).toContainEqual({ name: 'invoice', label: 'Invoice', value: 'QuickBooks 1043' }); expect(shown.facts).toContainEqual({ name: 'invoice_total', label: 'Invoiced', value: '168.9200' }); expect(shown.facts).toContainEqual({ name: 'invoice_tax', label: 'Tax on the invoice', value: '29.3200' }); expect(shown.story[0]).toMatchObject({ who: 'Anna', what: 'Made invoice 1043 in QuickBooks.' });
    expect(visitOf('a')!.last_change).toBe('Made invoice 1043 in QuickBooks.');
    // Once more, by somebody whose screen is old. And a car that is handed over keeps it.
    expect((await invoice('a', { seen: 1, bill_to: 'Somebody else' })).answer).toMatchObject({ done: true, already: true, say: 'This car has its invoice already: QuickBooks 1043.' });
    expect((await anna.tap('hand-over-car', { id: 'a', seen: seen('a') })).answer).toMatchObject({ done: true });
    expect((await invoice('a')).answer).toMatchObject({ already: true }); expect(books.invoices).toHaveLength(1);
  });

  it('⛔ is made once, also when QuickBooks made it and its answer never came', async () => {
    const { books, agreed, invoice, invoiceOf, factOf } = await shopWithBooks(); await agreed('a');
    books.next.lose = true; const lost = await invoice('a');
    expect(lost.errors).not.toEqual([]); expect(books.invoices).toHaveLength(1); expect(invoiceOf('a')).toMatchObject({ made: false, number: null }); expect(await factOf('a')).toBeNull();
    // It may still be on its way, whoever asks.
    expect((await invoice('a')).errors.join()).toContain('less than two minutes ago');
    minutesLater(3); const found = await invoice('a', { bill_to: 'Garage insurance' });
    expect(found.errors).toEqual([]); expect(found.answer).toMatchObject({ done: true, number: '1043', say: 'Invoice 1043 is in QuickBooks. It was started for somebody else before, so look there whom it is for.' });
    expect(books.invoices).toHaveLength(1); expect(invoiceOf('a')).toMatchObject({ made: true, number: '1043', customer_name: 'Lola', customer_id: '58' });
  });

  it('is asked for anew once QuickBooks refused it, and the person reads why it did', async () => {
    const { books, agreed, invoice, invoiceOf } = await shopWithBooks(); await agreed('a');
    books.next.refuse = 'The account period has closed.'; const refused = await invoice('a');
    expect(refused.errors.join()).toContain('The account period has closed.'); expect(books.invoices).toHaveLength(0);
    minutesLater(3); const made = await invoice('a', { bill_to: 'Garage insurance' });
    expect(made.answer).toMatchObject({ done: true, number: '1043', say: 'Invoice 1043 is in QuickBooks.' }); expect(books.invoices).toHaveLength(1);
    expect(invoiceOf('a')).toMatchObject({ made: true, customer_name: 'Garage insurance', customer_id: '59' }); expect(books.sent('customer')[1]).toEqual({ DisplayName: 'Garage insurance' }); expect(books.sent('invoice')[1]!.BillEmail).toBeUndefined();
  });

  it('⛔ is not made out to a namesake', async () => {
    const { books, agreed, invoice } = await shopWithBooks(); await agreed('a'); await agreed('b'); await agreed('c', { customer_email: '' }); await agreed('d', { customer_name: 'Pat O\'Brien' });
    books.customers.push({ Id: '7', DisplayName: 'Lola', PrimaryEmailAddr: { Address: 'another@example.com' }, Active: true }); books.others.push('Brake Supplies');
    expect((await invoice('a')).errors.join()).toContain('QuickBooks has a customer of this name with another email address'); expect(books.invoices).toHaveLength(0);
    expect((await invoice('a', { same_customer: true })).answer).toMatchObject({ done: true }); expect(books.invoices[0]!.CustomerRef).toEqual({ value: '7' });
    expect((await invoice('b', { bill_to: 'Lola B-1' })).answer).toMatchObject({ done: true }); expect(books.invoices[1]!.CustomerRef).toEqual({ value: '59' });
    // Whose email nobody knows is asked about nothing.
    expect((await invoice('c')).answer).toMatchObject({ done: true }); expect(books.invoices[2]!.CustomerRef).toEqual({ value: '7' });
    const taken = await invoice('d', { bill_to: 'Brake Supplies' }); expect(taken.errors.join()).toContain('The name supplied already exists.'); expect(taken.errors.join()).not.toContain('null');
    expect((await invoice('d', { bill_to: 'Pat O\'Brien' })).answer).toMatchObject({ done: true }); expect(books.customers.at(-1)).toMatchObject({ DisplayName: 'Pat O\'Brien', PrimaryEmailAddr: { Address: 'lola@example.com' } });
    await agreed('e', { customer_name: 'Pat O\'Brien' }); expect((await invoice('e', { bill_to: ' Pat O\'Brien ' })).answer).toMatchObject({ done: true }); expect(books.customers).toHaveLength(3);
    // A phone writes another apostrophe than a computer does, and to QuickBooks that is another name. Capitals are not.
    await agreed('f'); expect((await invoice('f', { bill_to: 'pat o’brien' })).answer).toMatchObject({ done: true }); expect(books.customers).toHaveLength(3); expect(books.invoices.at(-1)!.CustomerRef).toEqual(books.invoices.at(-2)!.CustomerRef);
    await agreed('g', { customer_name: 'Ana D’Angelo' }); expect((await invoice('g', { bill_to: 'Ana D’Angelo' })).answer).toMatchObject({ done: true }); expect(books.customers.at(-1)).toMatchObject({ DisplayName: 'Ana D\'Angelo', PrimaryEmailAddr: { Address: 'lola@example.com' } });
  });

  it('waits for the driver, and says what is missing', async () => {
    const { books, shop, agreed, add, yes, receive, send, invoice, anna, ben, seen, factOf } = await shopWithBooks({ setUp: null }); await agreed('a');
    expect((await invoice('a')).errors.join()).toContain('under “Invoices in QuickBooks”'); expect((await shop.owner('set-up-quickbooks-invoices', NAMES)).errors).toEqual([]);
    await receive('b'); expect((await invoice('b')).errors.join()).toContain('said yes to nothing yet'); expect((await invoice('a', { bill_to: '  ' })).errors.join()).toContain('Write whom the invoice is for');
    await add('a', { kind: 'part', what: 'Wiper blades', quantity: 1, price: 20 }); await send('a', 'a-2', 'f'.repeat(64)); expect((await invoice('a')).errors.join()).toContain('a quotation they have not answered');
    const [line] = (await anna.call('see-car', { id: 'a' })).answer.lines.slice(-1); expect((await anna.tap('record-answer', { id: 'a', offer: 'q-a-2', yes: true, chosen: [line.id], total: '24.20', how: 'by phone' })).answer).toMatchObject({ done: true });
    expect((await invoice('a', { seen: 1 })).answer).toMatchObject({ done: false, why: 'first', who: 'Anna' });
    expect((await anna.tap('cancel-visit', { id: 'b', seen: seen('b'), reason: 'The driver came for it' })).errors).toEqual([]); expect((await anna.call('see-car', { id: 'b' })).answer).toMatchObject({ closed: true, cancelled: true }); expect((await invoice('b')).errors.join()).toContain('This visit was cancelled');
    // Somebody the owner did not turn it on for, and the owner, who is nobody in the shop app.
    expect((await ben.tap('make-invoice-quickbooks', { id: 'a', seen: seen('a'), bill_to: 'Lola' })).errors).not.toEqual([]); expect((await shop.owner('make-invoice-quickbooks', { id: 'a', seen: seen('a'), bill_to: 'Lola' })).errors.join()).toContain('This is for people in the shop app');
    expect(books.asked.filter((one) => one.method === 'POST')).toEqual([]); expect(await factOf('a')).toBeNull();
    expect((await invoice('a')).answer).toMatchObject({ done: true }); expect(books.invoices[0]).toMatchObject({ TotalAmt: 193.12 }); void yes;
  });
});

describe('the tax on it', () => {
  const US = { country: 'US', currency: 'USD' }, PARTS_ONLY = { currency: 'USD', tax_percent: 0, parts_tax_percent: 8, prices: PRICES.after }, SOLD = { work_item: 'Labour', part_item: 'Parts' };
  /** Three small parts. The shop rounds the tax of each, 0.27 in all, and QuickBooks that of the three together, 0.26. */
  const small = async ({ receive, add, yes }: Pick<Awaited<ReturnType<typeof shopWithBooks>>, 'receive' | 'add' | 'yes'>, id: string) => {
    await receive(id); for (const what of ['Bolt', 'Washer', 'Clip']) await add(id, { kind: 'part', what, quantity: 1, price: 1.07 }); await yes(id, `${id}-1`);
  };

  it('⛔ is what QuickBooks makes of it: the car shows that beside what was agreed, and nobody is warned of a cent', async () => {
    const day = await shopWithBooks({ company: { ...US, rates: { California: 8, Close: 9.5, Further: 9.8 } }, rates: PARTS_ONLY, setUp: { ...SOLD, tax_code: 'California' } }), { books, settle, invoice, invoiceOf, factOf } = day; await small(day, 'a');
    expect((await invoice('a')).answer).toMatchObject({ done: true, number: '1043', say: 'Invoice 1043 is in QuickBooks.' });
    // It is asked once, and told which tax it is and not how much.
    const [made, ...more] = books.sent('invoice'); expect(more).toEqual([]); expect(made!.TxnTaxDetail).toEqual({ TxnTaxCodeRef: { value: '2' } }); expect(made).not.toHaveProperty('ShipAddr'); expect(books.invoices[0]).toMatchObject({ TotalAmt: 3.47, TxnTaxDetail: { TotalTax: 0.26 } });
    expect(invoiceOf('a')).toMatchObject({ made: true, agreed: '3.4800', total: '3.4700', tax: '0.2600' }); expect(await Promise.all(['agreed_total', 'invoice_total', 'invoice_tax'].map((name) => factOf('a', name)))).toEqual(['3.4800', '3.4700', '0.2600']);
    // Three lines can be three cents apart by rounding alone, and not four.
    for (const [id, tax_code, says] of [['b', 'Close', ''], ['c', 'Further', ' It comes to 3.52 USD there, and 3.48 USD was agreed to.']] as const) { expect((await settle({ tax_code })).errors).toEqual([]); await small(day, id); expect((await invoice(id)).answer.say.replace(/^Invoice \d+ is in QuickBooks\./, ''), id).toBe(says); }
    expect(invoiceOf('b')).toMatchObject({ agreed: '3.4800', total: '3.5100' });
  });

  /** They bought something there before, so QuickBooks knows where they live, or what else there is to know of them. */
  const known = (more: Record<string, unknown>) => ({ Id: '5', DisplayName: 'Lola', PrimaryEmailAddr: { Address: 'lola@example.com' }, Active: true, ...more });

  it('⛔ in the United States: where QuickBooks works the tax out by itself, everybody pays that of the shop’s own place, wherever they live', async () => {
    const day = await shopWithBooks({ company: { ...US, automatic: 8, rates: {} }, rates: PARTS_ONLY, setUp: SOLD }), { books, agreed, invoice, invoiceOf } = day;
    // By that address they would pay no tax at all. The car is handed over at the shop.
    books.customers.push(known({ ShipAddr: { Line1: '1 Desert Road', City: 'Tucson', CountrySubDivisionCode: 'AZ' } })); await agreed('a');
    expect((await invoice('a')).answer).toMatchObject({ done: true, say: 'Invoice 1043 is in QuickBooks.' }); expect(books.invoices[0]).toMatchObject({ TotalAmt: 143.57, TxnTaxDetail: { TotalTax: 3.97 } });
    const [sent] = books.sent('invoice'); expect(sent!.CustomerRef).toEqual({ value: '5' }); expect(sent!.ShipAddr).toEqual({}); expect(sent!.TxnTaxDetail).toBeUndefined();
    await small(day, 'b'); expect((await invoice('b')).answer).toMatchObject({ say: 'Invoice 1044 is in QuickBooks.' }); expect(books.sent('invoice')).toHaveLength(2); expect(invoiceOf('b')).toMatchObject({ agreed: '3.4800', total: '3.4700' });
  });

  it('in the United States: whoever QuickBooks has as exempt from sales tax pays none there, and that is said', async () => {
    const { books, agreed, invoice, invoiceOf } = await shopWithBooks({ company: { ...US, automatic: 8, rates: {} }, rates: PARTS_ONLY, setUp: SOLD }); books.customers.push(known({ Taxable: false })); await agreed('a');
    expect((await invoice('a')).answer.say).toBe('Invoice 1043 is in QuickBooks. It comes to 139.60 USD there, and 143.57 USD was agreed to.'); expect(books.sent('invoice')).toHaveLength(1); expect(invoiceOf('a')).toMatchObject({ made: true, agreed: '143.5700', total: '139.6000' });
  });

  it('in the United States: a line is taxed or not, and a total that QuickBooks makes another is said', async () => {
    const { books, shop, settle, agreed, invoice, invoiceOf, visitOf, anna, seen } = await shopWithBooks({ company: { country: 'US', currency: 'USD', rates: { 'New York': 8.875 }, automatic: 8 }, rates: { currency: 'USD', tax_percent: 0, parts_tax_percent: 8, prices: PRICES.after }, setUp: { work_item: 'Labour', part_item: 'Parts' } });
    await agreed('a'); await agreed('b'); expect((await anna.tap('correct-car', { id: 'b', seen: seen('b'), deposit: 50 })).errors).toEqual([]);
    expect((await invoice('a')).answer).toMatchObject({ say: 'Invoice 1043 is in QuickBooks.' });
    const [sent] = books.sent('invoice'); expect(sent!.GlobalTaxCalculation).toBeUndefined(); expect(sent!.TxnTaxDetail).toBeUndefined();
    expect((sent!.Line as any[]).map((line) => [line.Amount, line.SalesItemLineDetail])).toEqual([[90, { ItemRef: { value: '11' }, TaxCodeRef: { value: 'NON' } }], [49.6, { ItemRef: { value: '12' }, TaxCodeRef: { value: 'TAX' } }]]);
    expect(invoiceOf('a')).toMatchObject({ currency: 'USD', agreed: '143.5700', total: '143.5700' });
    // The owner names a tax code, and it has another percentage than the shop's rates.
    expect((await settle({ tax_code: 'New York' })).errors).toEqual([]);
    // How much tax there is, QuickBooks says there, so it does not matter to an invoice that the shop's own is another one by now.
    expect((await shop.owner('set-repair-shop-rates', { parts_tax_percent: 9 })).errors).toEqual([]); const other = await invoice('b');
    expect(books.sent('invoice')[1]!.TxnTaxDetail).toEqual({ TxnTaxCodeRef: { value: '2' } });
    expect(other.answer.say).toBe('Invoice 1044 is in QuickBooks. It comes to 144.00 USD there, and 143.57 USD was agreed to. The deposit of 50 USD is not taken off there yet.');
    expect(visitOf('b')!.last_change).toBe('Made invoice 1044 in QuickBooks. It comes to 144.00 USD there, and 143.57 USD was agreed to. The deposit of 50 USD is not taken off there yet.'); expect(invoiceOf('b')).toMatchObject({ agreed: '143.5700', total: '144.0000' });
  });

  it('where nobody charges any, no line names a tax; and an invoice without a number is there as well', async () => {
    const { books, agreed, invoice, invoiceOf, factOf } = await shopWithBooks({ company: { rates: {}, numbers: false }, rates: { tax_percent: 0 }, setUp: { work_item: 'Labour', days: 14 } });
    await agreed('a'); const made = await invoice('a'); expect(made.errors).toEqual([]); expect(made.answer).toMatchObject({ done: true, number: null, say: 'Invoice without a number is in QuickBooks.' });
    const [sent] = books.sent('invoice'); expect(sent!.GlobalTaxCalculation).toBe('NotApplicable'); expect((sent!.Line as any[]).map((line) => line.SalesItemLineDetail)).toEqual([{ ItemRef: { value: '11' } }, { ItemRef: { value: '11' } }]);
    expect(Date.parse(sent!.DueDate) - Date.parse(sent!.TxnDate)).toBe(14 * 86_400_000); expect(invoiceOf('a')).toMatchObject({ number: null, made: true, total: '139.6000' }); expect(await factOf('a')).toBe('QuickBooks');
  });

  it('⛔ stops once the shop has another tax, until the owner says which tax code that is', async () => {
    const { books, shop, settle, agreed, invoice } = await shopWithBooks({ company: { rates: { 'IVA 21%': 21, 'IVA 22%': 22 } } }); await agreed('a');
    expect((await shop.owner('set-repair-shop-rates', { tax_percent: 22 })).errors).toEqual([]); await agreed('b');
    for (const id of ['a', 'b']) expect((await invoice(id)).errors.join()).toContain('The tax in the shop’s rates was changed, and QuickBooks has not been told which one it is now'); expect(books.asked.filter((one) => one.method === 'POST')).toEqual([]);
    expect((await settle({ tax_code: 'IVA 22%' })).errors).toEqual([]); expect((await invoice('b')).answer.say).toBe('Invoice 1043 is in QuickBooks.');
    // What was agreed before has the tax of that day.
    expect((await invoice('a')).answer.say).toBe('Invoice 1044 is in QuickBooks. It comes to 170.31 EUR there, and 168.92 EUR was agreed to.');
  });

  it('is one for work and another for parts where the owner says so; and a cent that QuickBooks rounds the other way is no trouble', async () => {
    const { books, agreed, add, yes, invoice, invoiceOf } = await shopWithBooks({ rates: { tax_percent: 21, parts_tax_percent: 10 }, setUp: { ...NAMES, parts_tax_code: 'IVA 10%' } });
    await agreed('a'); expect((await invoice('a')).answer).toMatchObject({ say: 'Invoice 1043 is in QuickBooks.' });
    expect((books.sent('invoice')[0]!.Line as any[]).map((line) => line.SalesItemLineDetail.TaxCodeRef.value)).toEqual(['2', '3']); expect(books.invoices[0]!.TotalAmt).toBe(163.46);
    // The shop rounds the tax of each line, and QuickBooks that of all of one rate together.
    await agreed('b'); for (const what of ['Bulb left', 'Bulb right', 'Bulb rear']) await add('b', { kind: 'part', what, quantity: 1, price: 10.07 }); await yes('b', 'b-2');
    expect((await invoice('b')).answer).toMatchObject({ done: true, say: 'Invoice 1044 is in QuickBooks.' }); expect(invoiceOf('b')).toMatchObject({ agreed: '196.7000', total: '196.6900' });
  });

  it('⛔ in the United States: a car that the shop set to no tax has none there either, and one with another percentage gets that of QuickBooks, which is said', async () => {
    const { books, otherTax, invoice, invoiceOf } = await shopWithBooks({ company: { ...US, automatic: 8, rates: {} }, rates: PARTS_ONLY, setUp: SOLD }), codes = () => (books.sent('invoice').at(-1)!.Line as any[]).map((line) => line.SalesItemLineDetail.TaxCodeRef.value);
    await otherTax('a', { tax: 0 }); expect((await invoice('a')).answer).toMatchObject({ done: true, say: 'Invoice 1043 is in QuickBooks.' }); expect(codes()).toEqual(['NON', 'NON']); expect(invoiceOf('a')).toMatchObject({ agreed: '139.6000', total: '139.6000', tax: '0.0000' });
    await otherTax('b', { parts_tax: 4 }); expect((await invoice('b')).answer.say).toBe('Invoice 1044 is in QuickBooks. It comes to 143.57 USD there, and 141.58 USD was agreed to.'); expect(codes()).toEqual(['NON', 'TAX']);
  });

  it('⛔ anywhere else such a car needs the tax code for no tax, and is not sent with another one; a line that costs nothing does not', async () => {
    const { books, settle, otherTax, receive, add, yes, invoice, invoiceOf } = await shopWithBooks({ company: { rates: { 'IVA 21%': 21, 'Exento': 0 } } }), codes = () => (books.sent('invoice').at(-1)!.Line as any[]).map((line) => line.SalesItemLineDetail.TaxCodeRef.value);
    await otherTax('a', { tax: 0 }); expect((await invoice('a')).errors.join()).toContain('There is no tax on some of this, and QuickBooks has not been told which tax code that is.'); expect(books.asked.filter((one) => one.method === 'POST')).toEqual([]); expect(invoiceOf('a')).toBeNull();
    await receive('b'); await add('b', { kind: 'work', what: 'A look at it', price: 0 }); await add('b', { kind: 'part', what: 'Front pads', price: 100 }); await yes('b', 'b-1'); expect((await invoice('b')).answer).toMatchObject({ done: true }); expect(codes()).toEqual(['2', '2']);
    expect((await settle({ no_tax_code: 'Exento' })).errors).toEqual([]); expect((await invoice('a')).answer).toMatchObject({ done: true, say: 'Invoice 1044 is in QuickBooks.' }); expect(codes()).toEqual(['3', '3']); expect(invoiceOf('a')).toMatchObject({ agreed: '139.6000', total: '139.6000', tax: '0.0000' });
  });

  it('⛔ where the shop has no tax on parts, the code for parts is the one for no tax; not that of work, when none was named', async () => {
    const { books, settle, agreed, otherTax, invoice } = await shopWithBooks({ company: { rates: { 'IVA 21%': 21, 'Exento': 0 } }, rates: { parts_tax_percent: 0 }, setUp: null }), codes = () => (books.sent('invoice').at(-1)!.Line as any[]).map((line) => line.SalesItemLineDetail.TaxCodeRef.value);
    expect((await settle(NAMES)).errors.join()).toContain('Your rates have no tax on parts, so write which tax code in QuickBooks that is.'); expect((await settle({ ...NAMES, parts_tax_code: 'Exento' })).errors).toEqual([]); await agreed('a'); expect((await invoice('a')).answer).toMatchObject({ say: 'Invoice 1043 is in QuickBooks.' }); expect(codes()).toEqual(['2', '3']);
    await otherTax('b', { tax: 0 }); expect((await invoice('b')).answer).toMatchObject({ say: 'Invoice 1044 is in QuickBooks.' }); expect(codes()).toEqual(['3', '3']);
  });
});

describe('what the owner says of their QuickBooks', () => {
  it('names what it sells, and each name is looked up there', async () => {
    const { books, shop, settle } = await shopWithBooks({ setUp: null }), row = () => shop.storage.recordsStore!.ownerGet({ publisher: 'recued-workshop', pack_slug: 'auto-repair-quickbooks' }, 'books', 'shop') as Record<string, any> | null;
    const no = async (config: Record<string, unknown>, why: string) => { const reply = await settle(config); expect(reply.errors.join()).toContain(why); };
    await no({}, 'which product or service in QuickBooks stands for work'); await no({ work_item: 'Labor' }, 'no product or service with exactly this name for work'); await no({ work_item: 'Workshop' }, 'no product or service with exactly this name for work');
    // It would refuse every invoice with one of these: it wants to know how many of them were sold.
    await no({ work_item: 'Pump' }, 'or counts it as stock'); await no({ work_item: 'Labour', part_item: 'Pump' }, 'or counts it as stock');
    await no({ work_item: 'Labour', part_item: 'Bolts' }, 'with exactly this name for parts'); await no({ work_item: 'Labour' }, 'write which tax code in QuickBooks it is'); await no({ work_item: 'Labour', tax_code: 'IVA' }, 'no tax code with exactly this name for work');
    await no({ ...NAMES, parts_tax_code: 'IVA 4%' }, 'no tax code with exactly this name for parts'); await no({ ...NAMES, no_tax_code: 'Exento' }, 'no tax code with exactly this name for where there is no tax'); await no({ ...NAMES, days: -1 }, 'days to pay as a whole number'); await no({ ...NAMES, days: 1.5 }, 'days to pay as a whole number'); expect(row()).toBeNull();
    expect((await settle(NAMES)).errors).toEqual([]); expect(row()).toMatchObject({ currency: 'EUR', work_item: 'Labour', work_item_id: '11', part_item: 'Parts', part_item_id: '12', tax_code: 'IVA 21%', tax_code_id: '2', parts_tax_code: '', parts_tax_code_id: '2', no_tax_code: '', no_tax_code_id: null, no_tax_known: false, days: 0, us: false, coded: true, one_code: false });
    // Saved again as it is, then one thing of it, then one emptied.
    expect((await settle()).errors).toEqual([]); expect((await settle(NAMES)).errors).toEqual([]); expect(row()!._record.revision).toBe(0);
    expect((await settle({ days: 30 })).errors).toEqual([]); expect(row()).toMatchObject({ work_item: 'Labour', part_item: 'Parts', days: 30 }); expect((await settle({ clear: ['part_item'] })).errors).toEqual([]); expect(row()).toMatchObject({ part_item: null, part_item_id: '11', days: 30 }); expect((await settle()).errors).toEqual([]);
    books.items.push({ Id: '40', Name: 'Labour', Type: 'Service', Active: true }); await no({ days: 10 }, 'or has more than one');
    const { errors, answer } = await shop.owner('list-quickbooks-choices'); expect(errors).toEqual([]); expect(answer).toEqual({ company: 'Taller Rueda SL', currency: 'EUR', us: false, items: ['Labour', 'Parts', 'Labour'], codes: ['IVA 21%', 'IVA 10%'], line_codes: ['IVA 21%', 'IVA 10%'] });
  });

  it('⛔ in the United States: which tax it is, where QuickBooks does not work it out by itself', async () => {
    const { books, shop, settle, agreed, invoice } = await shopWithBooks({ company: { country: 'US', currency: 'USD', rates: { California: 8, Tucson: 9.1 } }, rates: { currency: 'USD', tax_percent: 0, parts_tax_percent: 8, prices: PRICES.after }, setUp: null }), sold = { work_item: 'Labour', part_item: 'Parts' };
    // Three on its list are no tax that an invoice can have.
    expect((await shop.owner('list-quickbooks-choices')).answer).toMatchObject({ us: true, codes: ['California', 'Tucson'], line_codes: null });
    expect((await settle(sold)).errors.join()).toContain('QuickBooks does not work out the sales tax by itself in this company'); for (const tax_code of ['TAX', 'NON', 'CustomSalesTax']) expect((await settle({ ...sold, tax_code })).errors.join()).toContain('no tax code with exactly this name for work');
    expect((await settle({ ...sold, tax_code: 'California' })).errors).toEqual([]); await agreed('a'); expect((await invoice('a')).answer).toMatchObject({ say: 'Invoice 1043 is in QuickBooks.' }); expect(books.invoices[0]).toMatchObject({ TotalAmt: 143.57 });
    // A shop that charges none has none to name.
    expect((await shop.owner('set-repair-shop-rates', { clear: ['parts_tax_percent'] })).errors).toEqual([]); expect((await settle({ clear: ['tax_code'] })).errors).toEqual([]);
  });

  it('⛔ in the United States: where QuickBooks does work it out by itself, there is no tax code to say, unless the company made one', async () => {
    const { shop, settle } = await shopWithBooks({ company: { country: 'US', currency: 'USD', rates: {}, automatic: 8 }, rates: { currency: 'USD', tax_percent: 0, parts_tax_percent: 8, prices: PRICES.after }, setUp: null }), sold = { work_item: 'Labour', part_item: 'Parts' };
    expect((await shop.owner('list-quickbooks-choices')).answer).toEqual({ company: 'Taller Rueda SL', currency: 'USD', us: true, items: ['Labour', 'Parts'], codes: null, line_codes: null }); expect((await settle(sold)).errors).toEqual([]);
    // Those it made itself, for each place it worked the tax out for, change nothing on an invoice.
    for (const tax_code of ['US-Our town', 'Out of scope']) expect((await settle({ tax_code })).errors.join()).toContain('Where it works out the sales tax by itself, leave this empty.');
  });

  it('in the United States: a tax code that such a company made counts for everybody, also for who lives elsewhere', async () => {
    const { books, shop, agreed, invoice } = await shopWithBooks({ company: { country: 'US', currency: 'USD', rates: { 'Our town': 8 }, automatic: 9.5 }, rates: { currency: 'USD', tax_percent: 0, parts_tax_percent: 8, prices: PRICES.after }, setUp: { work_item: 'Labour', part_item: 'Parts', tax_code: 'Our town' } });
    expect((await shop.owner('list-quickbooks-choices')).answer).toMatchObject({ codes: ['Our town'], line_codes: null });
    books.customers.push({ Id: '5', DisplayName: 'Lola', PrimaryEmailAddr: { Address: 'lola@example.com' }, Active: true, ShipAddr: { City: 'Tucson' } }); await agreed('a');
    expect((await invoice('a')).answer).toMatchObject({ say: 'Invoice 1043 is in QuickBooks.' }); expect(books.sent('invoice')[0]).toMatchObject({ TxnTaxDetail: { TxnTaxCodeRef: { value: '2' } }, ShipAddr: {} });
  });

  it('is held to the currency and the tax of the shop’s rates', async () => {
    const { shop, settle, agreed, invoice, anna } = await shopWithBooks({ company: { currency: 'GBP' }, setUp: null });
    expect((await settle(NAMES)).errors.join()).toContain('in another currency'); expect((await shop.owner('set-repair-shop-rates', { currency: 'GBP' })).errors).toEqual([]); expect((await settle(NAMES)).errors).toEqual([]);
    await agreed('b'); expect((await invoice('b')).answer).toMatchObject({ done: true });
    expect((await shop.owner('set-repair-shop-rates', { currency: 'EUR' })).errors).toEqual([]); await agreed('a'); expect((await invoice('a')).errors.join()).toContain('in another currency by now');
    // What was made before says which money it is in, beside prices in another one. The owner reads it in Recued as well.
    expect((await anna.call('see-car', { id: 'b' })).answer.facts).toContainEqual({ name: 'invoice_total', label: 'Invoiced', value: '168.92 GBP' });
    const card = await shop.owner('show-car-visit', { id: 'b' }); expect(card.errors).toEqual([]); expect(card.raw).toContain('QuickBooks 1043'); expect(card.raw).toContain('168.92 GBP');
  });
});
