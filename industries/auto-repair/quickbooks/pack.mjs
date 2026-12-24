/** Invoices in QuickBooks, for a repair shop that keeps its books there. An add-on to Auto Repair: the shop turns it on in the app's setup, and
 *  Recued's own QuickBooks pack signs in and makes the calls. Here is what QuickBooks wants of an invoice.
 *
 *  Every line names one of the company's products or services, or its amount counts for nothing. How it says its tax depends on the company's country: in
 *  the United States a line is taxed or not, and QuickBooks works out how much; anywhere else a line names a tax code. So what the invoice comes to is
 *  read back and held against what the driver agreed to.
 *
 *  Tried with two test companies of Intuit's in the United States on 24 December 2026: one with tax codes of its own, and one where QuickBooks works the sales
 *  tax out by itself. What it does elsewhere has only been read in what Intuit says of it. */
import { CLEAR, PUBLISHER, RECUED, all, any, canary, either, entity, first, fresh, guard, numbers, object, operation, pack, recipe, refuse, settings, sure } from '../../../shared/parts.mjs';
import { NET, SAYS, TAXES, TRY, amount, asSaid, byKind, invoiceRecipe, keepBooks, samePerson } from '../invoice.mjs';
import { C, SLUG as SHOP_PACK, count, is } from '../steps.mjs';

const VERSION = 1, SLUG = `${SHOP_PACK}-quickbooks`, CORE = 'accounting-quickbooks', SERVICE = 'QuickBooks';
const B = (op) => `${PUBLISHER}.${SLUG}.${op}`, Q = (op) => `${RECUED}.${CORE}.${op}`, requires = ['read_connection_quickbooks'];
/** Nothing is usual but that an invoice is due the day it is made: what a company sells and how it taxes that is its own. */
export const BOOKS = { work_item: '', part_item: '', tax_code: '', parts_tax_code: '', days: 0 };

const entities = {
  books: entity('books', [
    ['id', 'pk'], ['currency', 's1'], ['work_item', 's2'], ['work_item_id', 's3'], ['part_item', 's4', 'optional'], ['part_item_id', 's5'], ['tax_code', 's6', 'optional'], ['tax_code_id', 's7', 'optional'],
    ['parts_tax_code', 's8', 'optional'], ['parts_tax_code_id', 's9', 'optional'], ['tax_way', 's10', 'optional'], ['days', 'n1'], ['us', 'b1'], ['coded', 'b2'], ['one_code', 'b3'], ['by_itself', 'b4'], ['taxes', 't1'],
  ]),
};
const operations = [
  operation(SLUG, 'books.get', 'Read how the shop’s invoices go to QuickBooks: which products or services, which tax codes, and when they are due.'),
  operation(SLUG, 'books.create', 'Set how the shop’s invoices go to QuickBooks for the first time.'),
  operation(SLUG, 'books.update', 'Change how the shop’s invoices go to QuickBooks.'),
];

/* ── The invoice ──────────────────────────────────────────────────────────────────────────────────────────────────── */

/** A name in one of QuickBooks' questions stands between apostrophes, so one within it is marked. */
const inQuestion = (id, input) => ({ id, transform: 'replace', input, pattern: '\'', replacement: '\\\'', all: true });
const BOOK = (field) => `{{step.books.record.${field}}}`;
const SOLD = { value: byKind(BOOK('work_item_id'), BOOK('part_item_id')) };
const TAXED = { value: { $ternary: { if: BOOK('us'), then: { $ternary: { if: '{{item.taxed}}', then: 'TAX', else: 'NON' } }, else: byKind(BOOK('tax_code_id'), BOOK('parts_tax_code_id')) } } };
/** The shop works the tax out on each line, and QuickBooks on all taxed ones together, so with several small parts the two are a cent or more apart. In the United States it can then be told
 *  the tax that was agreed to: along with its tax code and with the lines, or it says yes and changes nothing. More than rounding explains is another percentage, and is left as it is, to be
 *  read: half a cent for each line, and two cents for the parts a tax there can have. Only the run that made the invoice does this. If it fails, the next one finds the invoice and says what
 *  it comes to, so nobody is held up by a cent. */
const AWAY = 'round(abs({{step.agreed}} - {{item.TotalAmt}}) * 100, 0)';
const toTheCent = [
  { id: 'cents', transform: 'project', object: '{{step.got}}', expression: { away: AWAY, beyond: `${AWAY} - {{step.agreed_lines.length}} / 2 - 2`, tax: 'round({{item.TxnTaxDetail.TotalTax}} + {{step.agreed}} - {{item.TotalAmt}}, 2)' } },
  all('off_by_cents', '{{step.left_there}} is_null', '{{step.got.TxnTaxDetail.TxnTaxCodeRef.value}} is_not_empty', '{{step.cents.away}} greater 0', '{{step.cents.beyond}} less_or_equal 0'),
  { id: 'settled', op: Q('invoice.update'), skip_when: '{{step.off_by_cents}} equal false', prompt: 'Change the tax on the invoice for {{step.bill_to}} in QuickBooks by a few cents, so that it comes to {{step.agreed}} {{step.rates.record.currency}} as agreed?',
    args: { 'body.Id': '{{step.got.Id}}', 'body.SyncToken': '{{step.got.SyncToken}}', 'body.sparse': true, 'body.Line': '{{step.got.Line}}', 'body.TxnTaxDetail': { TxnTaxCodeRef: { value: '{{step.got.TxnTaxDetail.TxnTaxCodeRef.value}}' }, TotalTax: '{{step.cents.tax}}' } } },
  first('made', '{{step.settled.result.Invoice}}', '{{step.got}}'),
];
const makeInvoice = invoiceRecipe({
  id: 'make-invoice-quickbooks', pack: SLUG, service: SERVICE, books: B('books.get'), core: CORE, requires,
  // Only the amount: with hours and a price for each as well, QuickBooks refuses a line where the two do not come to it to the cent.
  line: { Amount: NET, Description: SAYS, DetailType: 'SalesItemLineDetail', SalesItemLineDetail: { $ternary: { if: BOOK('coded'), then: { ItemRef: SOLD, TaxCodeRef: TAXED }, else: { ItemRef: SOLD } } } },
  customer: [
    inQuestion('asked_name', '{{step.name_there}}'), fresh('customers', Q('customer.by_name.search'), { display_name: '{{step.asked_name}}' }), ...samePerson(SERVICE, '{{step.customers.result.QueryResponse.Customer.0.PrimaryEmailAddr.Address}}'),
    // A name that a supplier has there, or somebody who works for the shop, is refused, and the person reads that.
    { id: 'new_customer', op: Q('customer.create'), skip_when: '{{step.customers.result.QueryResponse.Customer.0}} is_not_null', args: { 'body.DisplayName': '{{step.name_there}}', 'body.PrimaryEmailAddr': '{{step.email}}' } },
    sure(first('customer', '{{step.new_customer.result.Customer.Id}}', '{{step.customers.result.QueryResponse.Customer.0.Id}}'), '{{step.customer}} is_null',
      'QuickBooks did not say that it made the customer. Look there, then press again.'),
  ],
  customer_id: '{{step.customer}}', taxes_itself: BOOK('us'), names: 'If QuickBooks says the name exists already, a supplier or an employee has it: add the number plate to it.',
  look: [
    fresh('theirs_all', Q('invoice.by_customer.search'), { customer_id: '{{step.invoice.record.customer_id}}' }, { skip_when: '{{step.invoice.record}} is_null' }),
    { id: 'left_there', transform: 'find', array: '{{step.theirs_all.result.QueryResponse.Invoice}}', field: 'PrivateNote', operator: 'contains', value: '{{step.visit.record.id}}' },
    // Where QuickBooks works the sales tax out by itself, it does so for the place an invoice is shipped to. That is where the customer lives unless the invoice says otherwise, and whoever lives in
    // another state would pay no tax at all. A car is handed over at the shop, so nothing is shipped: an address with nothing in it. Without one, it is the customer's again.
    { id: 'taxed', transform: 'project', object: '{{step.books.record}}', expression: { code: { $ternary: { if: '{{item.one_code}}', then: { TxnTaxCodeRef: { value: '{{item.tax_code_id}}' } }, else: null } }, shipped: { $ternary: { if: '{{item.by_itself}}', then: {}, else: null } } } },
  ],
  for_whom: '{{step.left_there.CustomerRef.value}}',
  make: [{ id: 'try', transform: 'truncate', input: TRY, max_length: 50, suffix: '' }, { op: Q('invoice.create'), prompt: 'Make an invoice for {{step.bill_to}} in QuickBooks: {{step.agreed}} {{step.rates.record.currency}}?', args: {
    'body.CustomerRef': { value: '{{step.customer}}' }, 'body.Line': '{{step.billed}}', 'body.TxnDate': '{{step.today}}', 'body.DueDate': '{{step.due}}', 'body.BillEmail': '{{step.email}}', 'body.CustomerMemo': { value: '{{step.about.car}}' },
    'body.PrivateNote': 'From the shop app, for visit {{step.visit.record.id}}', 'body.TxnTaxDetail': '{{step.taxed.code}}', 'body.ShipAddr': '{{step.taxed.shipped}}', 'body.GlobalTaxCalculation': BOOK('tax_way'), 'query.requestid': '{{step.try}}' } }],
  theirs: '{{step.created.result.Invoice}}', settle: toTheCent,
  reads: { id: '{{item.Id}}', number: asSaid('{{item.DocNumber}}'), total: 'round({{item.TotalAmt}}, 2)', text: amount('{{item.TotalAmt}}'),
    currency: { $concat: { parts: ['{{item.CurrencyRef.value}}'], fallback: '{{step.rates.record.currency}}' } } },
});

/* ── The owner ────────────────────────────────────────────────────────────────────────────────────────────────────── */

const COUNTRY = '{{step.company.result.QueryResponse.CompanyInfo.0.Country}}', PREFERS = (what) => `{{step.preferences.result.QueryResponse.Preferences.0.${what}}}`, HOME = PREFERS('CurrencyPrefs.HomeCurrency.value');
/** What can stand for work or for parts: QuickBooks lists its categories and bundles among the items too. And of one that it counts as stock it wants to know how many
 *  were sold, which nobody can say of all parts together: it refuses every invoice that has one without. */
const sold = (id, array) => ({ id, transform: 'filter', array, field: 'Type', operator: 'in', value: ['Service', 'NonInventory'] });
/** The tax codes an invoice can have. In the United States the list has three more: two say of a line whether it is taxed, and the third QuickBooks refuses on an invoice. Where it works the sales
 *  tax out by itself, there is also one for each place it did that for. Naming one of those changes nothing there, and one that the company made counts for everybody. */
const codes = [fresh('codes', Q('tax_code.search'), {}), either('made_there', '{{step.by_itself}}', 'SYSTEM_GENERATED', 'none'), { id: 'codes_used', transform: 'filter', array: '{{step.codes.result.QueryResponse.TaxCode}}',
  conditions: [{ field: 'Active', operator: 'not_equal', value: false }, { field: 'Id', operator: 'not_in', value: ['TAX', 'NON', 'CustomSalesTax'] }, { field: 'TaxCodeConfigType', operator: 'not_equal', value: '{{step.made_there}}' }] }];
const company = [fresh('company', Q('company.read'), {}), fresh('preferences', Q('preferences.read'), {}), is('us', COUNTRY, 'US'), all('by_itself', '{{step.us}} equal true', `${PREFERS('TaxPrefs.PartnerTaxEnabled')} equal true`)];
/** What the form on the setup page offers to choose from. It changes nothing there. */
const choices = recipe({
  id: 'list-quickbooks-choices', pack: SLUG, name: 'What QuickBooks has for an invoice', tags: ['shop', 'invoices', 'quickbooks'], depends_on: [`${PUBLISHER}.${SLUG}`, `${RECUED}.${CORE}`], requires,
  description: 'It lists the names you can choose from for the shop’s invoices: the products and services your QuickBooks has, and its tax codes. It only reads.',
  steps: [...company, fresh('items', Q('item.active.search'), {}), sold('sold', '{{step.items.result.QueryResponse.Item}}'), { id: 'item_names', transform: 'pluck', array: '{{step.sold}}', field: 'Name' },
    ...codes, { id: 'code_names', transform: 'pluck', array: '{{step.codes_used}}', field: 'Name' },
    // Nothing at all, where there is nothing to say: the form leaves that question out.
    all('no_code', '{{step.by_itself}} equal true', '{{step.code_names}} is_empty'), either('for_work', '{{step.no_code}}', null, '{{step.code_names}}'), either('for_parts', '{{step.us}}', null, '{{step.code_names}}'),
    object('answer', { company: '{{step.company.result.QueryResponse.CompanyInfo.0.CompanyName}}', currency: HOME, us: '{{step.us}}', items: '{{step.item_names}}', codes: '{{step.for_work}}', parts_codes: '{{step.for_parts}}' })],
  output: [{ type: 'json', source: 'step.answer' }],
});
/** What the owner named, looked up by exactly that name. */
const looked = (id, field, none) => [
  inQuestion(`${id}_asked`, `{{step.next.${field}}}`), fresh(`${id}_found`, Q('item.by_name.search'), { name: `{{step.${id}_asked}}` }, { skip_when: `{{step.next.${field}}} is_empty` }), sold(`${id}_sold`, `{{step.${id}_found.result.QueryResponse.Item}}`), count(`${id}_count`, `{{step.${id}_sold}}`),
  refuse(`${id}_unknown`, none, `{{step.next.${field}}} is_not_empty`, `{{step.${id}_count}} not_equal 1`),
];
const coded = (id, field, none) => [
  { id: `${id}_found`, transform: 'find', array: '{{step.codes_used}}', field: 'Name', operator: 'equal', value: `{{step.next.${field}}}` },
  refuse(`${id}_unknown`, none, `{{step.next.${field}}} is_not_empty`, `{{step.${id}_found}} is_null`),
];
const setUp = recipe({
  id: 'set-up-quickbooks-invoices', pack: SLUG, name: 'How invoices go to QuickBooks', tags: ['shop', 'invoices', 'quickbooks', 'tax', 'bookkeeping'], depends_on: [`${PUBLISHER}.${SLUG}`, `${PUBLISHER}.${SHOP_PACK}`, `${RECUED}.${CORE}`], requires, budget_ms: 60000,
  description: 'It sets what the shop’s invoices say in QuickBooks: which of your products or services stand for work and for parts, their tax codes, and how many days there are to pay. What you leave empty stays as it was. An invoice made before does not change.',
  variables: {
    work_item: { label: 'Product or service for work', type: 'string', default: '', help: 'Its name, as it is in QuickBooks. What you sell there decides which income account the money goes to.' },
    part_item: { label: 'Product or service for parts', type: 'string', default: '', help: 'Only if it is another than for work. It stands for all your parts, so it cannot be one that QuickBooks counts as stock.' },
    tax_code: { label: 'Tax code for work', type: 'string', default: '', help: 'Its name in QuickBooks, the one with the percentage your rates have. In the United States leave it empty where QuickBooks works out the sales tax by itself.' },
    parts_tax_code: { label: 'Tax code for parts', type: 'string', default: '', help: 'Only if it is another than for work. In the United States there is one for the whole invoice.' },
    days: { label: 'Days to pay', type: 'number', optional: true, help: 'The usual is 0: due the day it is made.' }, clear: CLEAR,
  },
  steps: [
    fresh('before', B('books.get'), { id: 'shop' }), ...settings('step.before.record', BOOKS), ...numbers({ due_days: ['{{step.next.days}}', 0] }, 'Write the days to pay as a whole number, such as 14.'), { id: 'days_n', transform: 'to_number', input: '{{step.due_days}}' },
    sure(fresh('rates', C('rates.get'), { id: 'shop' }), '{{step.rates.record}} is_null', 'Fill in “Your repair shop’s rates” first: an invoice has their currency and their tax.'),
    ...company, guard('one_currency', `${HOME} not_equal {{step.rates.record.currency}}`, 'QuickBooks keeps your books in another currency than “Your repair shop’s rates” has. They have to be the same.'),
    guard('work_needed', '{{step.next.work_item}} is_empty', 'Write which product or service in QuickBooks stands for work.'),
    ...looked('work', 'work_item', 'QuickBooks has no product or service with exactly this name for work, or has more than one, or counts it as stock. Look under Products and services there.'), ...looked('part', 'part_item', 'QuickBooks has no product or service with exactly this name for parts, or has more than one, or counts it as stock. Look under Products and services there.'),
    ...codes, ...coded('code', 'tax_code', 'QuickBooks has no tax code with exactly this name for work. Look under Taxes there. Where it works out the sales tax by itself, leave this empty.'), ...coded('parts_code', 'parts_tax_code', 'QuickBooks has no tax code with exactly this name for parts. Look under Taxes there.'),
    // Without a tax code a company outside the United States would have to be one that charges no tax at all.
    any('taxes', '{{step.rates.record.tax_percent}} greater 0', '{{step.rates.record.parts_tax_percent}} greater 0'),
    refuse('code_missing', 'Your rates have a tax, so write which tax code in QuickBooks it is.', '{{step.us}} equal false', '{{step.taxes}} equal true', '{{step.code_found}} is_null'),
    // In the United States it takes a taxed line without one, and puts no tax on it where it does not work the sales tax out by itself.
    refuse('code_unsaid', 'Your rates have a tax, and QuickBooks does not work out the sales tax by itself in this company. Write which tax code there it is. If it has none yet, set up sales tax there first.',
      '{{step.us}} equal true', '{{step.by_itself}} equal false', '{{step.taxes}} equal true', '{{step.code_found}} is_null'), any('has_codes', '{{step.us}} equal true', '{{step.code_found}} is_not_null'), all('one_code', '{{step.us}} equal true', '{{step.code_found}} is_not_null'),
    either('way_there', '{{step.has_codes}}', 'TaxExcluded', 'NotApplicable'), either('tax_way', '{{step.us}}', null, '{{step.way_there}}'),
    first('part_id', '{{step.part_sold.0.Id}}', '{{step.work_sold.0.Id}}'), first('code_id', '{{step.code_found.Id}}', null), first('parts_code_id', '{{step.parts_code_found.Id}}', '{{step.code_found.Id}}', null),
    object('values', { currency: '{{step.rates.record.currency}}', ...Object.fromEntries(['work_item', 'part_item', 'tax_code', 'parts_tax_code'].map((f) => [f, `{{step.next.${f}}}`])), work_item_id: '{{step.work_sold.0.Id}}', part_item_id: '{{step.part_id}}',
      tax_code_id: '{{step.code_id}}', parts_tax_code_id: '{{step.parts_code_id}}', tax_way: '{{step.tax_way}}', days: '{{step.days_n}}', us: '{{step.us}}', coded: '{{step.has_codes}}', one_code: '{{step.one_code}}', by_itself: '{{step.by_itself}}', taxes: TAXES }),
    ...keepBooks(B, entities.books),
    { id: 'card', transform: 'to_summary', fields: [{ label: 'Company', value: '{{step.company.result.QueryResponse.CompanyInfo.0.CompanyName}}' }, { label: 'Work', value: '{{step.values.work_item}}' }, { label: 'Parts', value: '{{step.values.part_item}}' }, { label: 'Tax code for work', value: '{{step.values.tax_code}}' },
      { label: 'Tax code for parts', value: '{{step.values.parts_tax_code}}' }, { label: 'Days to pay', value: '{{step.values.days}}' }] },
  ],
  output: [{ type: 'summary', source: 'step.card' }],
});

export const recipes = [makeInvoice, setUp, choices, canary(SLUG)];
export const manifest = pack({
  slug: SLUG, name: 'Auto Repair: invoices in QuickBooks', version: VERSION,
  description: 'Use Auto Repair: invoices in QuickBooks in Recued beside Auto Repair: once a driver has said yes and the work is done, one tap in the shop app makes the invoice in your QuickBooks, with every line, its tax and the number plate, and the car keeps its number. It is never made twice, it says when QuickBooks comes to another total, and nothing is sent to the driver.',
  tags: ['car', 'shop', 'repair', 'garage', 'invoice', 'quickbooks', 'accounting', 'bookkeeping', 'records', 'workflow'],
  dependencies: [{ type: 'pack', slug: SHOP_PACK, min_version: 1 }, { type: 'pack', slug: CORE, min_version: 4 }], requires,
  entities, operations, recipes: recipes.map((r) => ({ recipe_id: r.recipe_id, version: r.version, visible: ![`${SLUG}-require-records-runtime`, choices.recipe_id].includes(r.recipe_id) })),
});
