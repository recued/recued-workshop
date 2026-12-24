/** Invoices in Xero, for a repair shop that keeps its books there. An add-on to Auto Repair: the shop turns it on in the app's setup, and Recued's own
 *  Xero pack signs in and makes the calls. Here is what Xero wants of an invoice.
 *
 *  Every line names the account the money goes to, by its code, and a tax rate, and Xero works the tax out from that. Where drivers see prices with the tax in them, so
 *  does Xero, and the invoice comes to exactly what they agreed to. One sign-in can open several organisations, and then each call names the one it is for.
 *
 *  All of this has only been read in what Xero says of its API: it was never tried with a real one. */
import { CLEAR, PUBLISHER, RECUED, any, canary, entity, first, fresh, guard, numbers, object, operation, pack, recipe, refuse, settings, sure, yesNo } from '../../../shared/parts.mjs';
import { SAYS, TAXES, TRY, asSaid, byKind, invoiceRecipe, keepBooks, samePerson } from '../invoice.mjs';
import { C, SLUG as SHOP_PACK, count, is, known } from '../steps.mjs';
import { PRICES } from '../usual.mjs';

const VERSION = 1, SLUG = `${SHOP_PACK}-xero`, CORE = 'accounting-xero', SERVICE = 'Xero';
const B = (op) => `${PUBLISHER}.${SLUG}.${op}`, X = (op) => `${RECUED}.${CORE}.${op}`, requires = ['read_connection_xero'];
/** The usual is that an invoice is a draft, which somebody approves in Xero, and is due the day it is made. */
export const BOOKS = { organisation: '', work_account: '', part_account: '', tax_rate: '', parts_tax_rate: '', days: 0, approved: false };

const entities = {
  // Both percentages were as the shop's rates had them, and those are kept as `taxes`. `work_free` and `parts_free`: there is no tax on it, and the rate named for it, if any, is one of 0%.
  books: entity('books', [
    ['id', 'pk'], ['currency', 's1'], ['organisation', 's2', 'optional'], ['organisation_id', 's3', 'optional'], ['work_account', 's4'], ['part_account', 's5', 'optional'], ['tax_rate', 's6', 'optional'], ['tax_type', 's7'],
    ['parts_tax_rate', 's8', 'optional'], ['parts_tax_type', 's9'], ['days', 'n1'], ['approved', 'b1'], ['work_free', 'b2'], ['parts_free', 'b3'], ['taxes', 't1'],
  ]),
};
const operations = [
  operation(SLUG, 'books.get', 'Read how the shop’s invoices go to Xero: the organisation, the accounts, the tax rates, and when they are due.'),
  operation(SLUG, 'books.create', 'Set how the shop’s invoices go to Xero for the first time.'),
  operation(SLUG, 'books.update', 'Change how the shop’s invoices go to Xero.'),
];

/* ── The invoice ──────────────────────────────────────────────────────────────────────────────────────────────────── */

const BOOK = (field) => `{{step.books.record.${field}}}`, IN = { 'header.xero-tenant-id': BOOK('organisation_id') };
const TYPE = byKind(BOOK('tax_type'), BOOK('parts_tax_type'));
const makeInvoice = invoiceRecipe({
  id: 'make-invoice-xero', pack: SLUG, service: SERVICE, books: B('books.get'), core: CORE, requires,
  // As the driver saw it: with the tax in each price, or before tax and with the tax at the end. `less`: how often the tax comes off what they agreed to for a line.
  before_lines: [{ id: 'way', transform: 'switch', input: '{{step.rates.record.prices}}', cases: { [PRICES.after]: { amounts: 'Exclusive', less: 1 } }, default: { amounts: 'Inclusive', less: 0 } }],
  // One of each, at the price of the whole line: Xero works a line out from its price for one, and an hour's price need not come to it to the cent.
  line: { Description: SAYS, Quantity: 1, UnitAmount: 'round({{item.total}} - {{item.tax}} * {{step.way.less}}, 2)', AccountCode: byKind(BOOK('work_account'), { $concat: { parts: [BOOK('part_account')], fallback: BOOK('work_account') } }),
    TaxType: { $ternary: { if: '{{item.taxed}}', then: TYPE, else: { $ternary: { if: byKind(BOOK('work_free'), BOOK('parts_free')), then: TYPE, else: 'NONE' } } } } },
  customer: [
    // Xero has a name only once, however it is written, so it is compared that way.
    fresh('contacts', X('contact.search'), { 'query.searchTerm': '{{step.name_there}}', ...IN }), { id: 'named', transform: 'map', array: '{{step.contacts.result.Contacts}}', apply: 'lowercase', field: 'Name', output_field: 'name_low' },
    { id: 'asked_low', transform: 'lowercase', input: '{{step.name_there}}' }, { id: 'contact', transform: 'find', array: '{{step.named}}', field: 'name_low', operator: 'equal', value: '{{step.asked_low}}' },
    ...samePerson(SERVICE, '{{step.contact.EmailAddress}}'), known('there_already', '{{step.contact.ContactID}}'),
    // Of somebody it does not have yet, Xero makes a contact along with the invoice.
    { id: 'whom', transform: 'project', object: { id: '{{step.contact.ContactID}}', name: '{{step.name_there}}', email: '{{step.email.Address}}' }, expression: { id: asSaid('{{item.id}}'),
      sent: { $ternary: { if: '{{step.there_already}}', then: { ContactID: '{{item.id}}' }, else: { $ternary: { if: '{{step.for_driver}}', then: { Name: '{{item.name}}', EmailAddress: '{{item.email}}' }, else: { Name: '{{item.name}}' } } } } },
      status: { $ternary: { if: BOOK('approved'), then: 'AUTHORISED', else: 'DRAFT' } } } },
  ],
  customer_id: '{{step.whom.id}}',
  look: [
    { id: 'short', transform: 'truncate', input: '{{step.visit.record.id}}', max_length: 8, suffix: '' },
    fresh('theirs_all', X('invoice.search'), { 'query.searchTerm': '{{step.short}}', 'query.Statuses': 'DRAFT,SUBMITTED,AUTHORISED,PAID', ...IN }, { skip_when: '{{step.invoice.record}} is_null' }),
    { id: 'left_there', transform: 'find', array: '{{step.theirs_all.result.Invoices}}', field: 'Reference', operator: 'contains', value: '{{step.short}}' },
    // What the driver agreed to can have another tax than the rate there is for: the shop's of that day, or one that was only for this car.
    { id: 'other_tax', transform: 'filter', array: '{{step.with_tax}}', conditions: [{ field: 'taxed', operator: 'equal', value: true }, { field: 'tax_percent', operator: 'not_in', value: ['{{step.rates.record.tax_percent}}', '{{step.rates.record.parts_tax_percent}}'] }] },
    any('taxed_before', '{{step.other_tax}} is_not_empty'),
  ],
  for_whom: '{{step.left_there.Contact.ContactID}}',
  make: [{ op: X('invoice.create'), prompt: 'Make an invoice for {{step.bill_to}} in Xero: {{step.agreed}} {{step.rates.record.currency}}?', args: {
    'body.Type': 'ACCREC', 'body.Contact': '{{step.whom.sent}}', 'body.LineItems': '{{step.billed}}', 'body.LineAmountTypes': '{{step.way.amounts}}', 'body.Date': '{{step.today}}', 'body.DueDate': '{{step.due}}',
    'body.Reference': '{{step.about.title}} · {{step.short}}', 'body.CurrencyCode': '{{step.rates.record.currency}}', 'body.Status': '{{step.whom.status}}', 'header.idempotency-key': TRY, ...IN } }],
  theirs: '{{step.created.result.Invoices.0}}',
  reads: { id: '{{item.InvoiceID}}', number: '{{item.InvoiceNumber}}', total: '{{item.Total}}', tax: '{{item.TotalTax}}', currency: '{{item.CurrencyCode}}' },
  asides: [{ $ternary: { if: BOOK('approved'), then: null, else: 'It is a draft there until somebody approves it.' } },
    { $ternary: { if: '{{step.taxed_before}}', then: 'Some of it was agreed with another tax than the shop’s usual, so look at the tax rate there.', else: null } }],
});

/* ── The owner ────────────────────────────────────────────────────────────────────────────────────────────────────── */

/** Which organisations the sign-in opens. A “custom connection” is made for one, and may not say which. */
const organisations = [{ id: 'tenants', op: X('tenant.search'), args: {}, cache: 'fresh', optional: true }];
const opened = { id: 'opened', transform: 'filter', array: '{{step.tenants.result}}', field: 'tenantType', operator: 'equal', value: 'ORGANISATION' };
const OF = { 'header.xero-tenant-id': '{{step.organisation_id}}' }, company = fresh('company', X('organisation.read'), OF), COMPANY = '{{step.company.result.Organisations.0';
const accounts = [fresh('accounts_all', X('ledger_account.search'), OF), { id: 'accounts', transform: 'filter', array: '{{step.accounts_all.result.Accounts}}', conditions: [{ field: 'Status', operator: 'equal', value: 'ACTIVE' }, { field: 'Code', operator: 'is_not_empty' }] }];
const taxRates = [fresh('rates_all', X('tax_rate.search'), OF), { id: 'tax_rates', transform: 'filter', array: '{{step.rates_all.result.TaxRates}}', field: 'CanApplyToRevenue', operator: 'not_equal', value: false }];
/** What the form on the setup page offers to choose from. It changes nothing there. */
const choices = recipe({
  id: 'list-xero-choices', pack: SLUG, name: 'What Xero has for an invoice', tags: ['shop', 'invoices', 'xero'], depends_on: [`${PUBLISHER}.${SLUG}`, `${RECUED}.${CORE}`], requires,
  description: 'It lists what you can choose from for the shop’s invoices: the organisations your Xero opens, and of the one you chose, or else the first, its income accounts and tax rates. It only reads.',
  prefetch: organisations,
  steps: [opened, { id: 'organisation_names', transform: 'pluck', array: '{{step.opened}}', field: 'tenantName' }, fresh('before', B('books.get'), { id: 'shop' }), first('organisation_id', '{{step.before.record.organisation_id}}', '{{step.opened.0.tenantId}}', null), company, ...accounts,
    { id: 'income', transform: 'filter', array: '{{step.accounts}}', field: 'Class', operator: 'equal', value: 'REVENUE' }, { id: 'account_names', transform: 'map', array: '{{step.income}}', expression: { value: '{{item.Code}}', label: '{{item.Name}}' } },
    ...taxRates, { id: 'rate_names', transform: 'pluck', array: '{{step.tax_rates}}', field: 'Name' },
    object('answer', { company: `${COMPANY}.Name}}`, currency: `${COMPANY}.BaseCurrency}}`, organisations: '{{step.organisation_names}}', accounts: '{{step.account_names}}', rates: '{{step.rate_names}}' })],
  output: [{ type: 'json', source: 'step.answer' }],
});
const finding = (id, array, field, name) => ({ id, transform: 'find', array, field, operator: 'equal', value: `{{step.next.${name}}}` });
const setUp = recipe({
  id: 'set-up-xero-invoices', pack: SLUG, name: 'How invoices go to Xero', tags: ['shop', 'invoices', 'xero', 'tax', 'bookkeeping'], depends_on: [`${PUBLISHER}.${SLUG}`, `${PUBLISHER}.${SHOP_PACK}`, `${RECUED}.${CORE}`], requires, budget_ms: 60000,
  description: 'It sets what the shop’s invoices say in Xero: the accounts and tax rates for work and for parts, how many days there are to pay, and whether they are drafts. What you leave empty stays as it was. An invoice made before does not change.',
  variables: {
    organisation: { label: 'Organisation', type: 'string', default: '', help: 'Its name in Xero. Only if your Xero opens more than one.' },
    work_account: { label: 'Account for work', type: 'string', default: '', help: 'The code of the income account the money goes to, such as 200.' },
    part_account: { label: 'Account for parts', type: 'string', default: '', help: 'Only if it is another than for work.' },
    tax_rate: { label: 'Tax rate for work', type: 'string', default: '', help: 'Its name in Xero, the one with the percentage your rates have. Leave it empty if you charge no tax.' },
    parts_tax_rate: { label: 'Tax rate for parts', type: 'string', default: '', help: 'Only if it is another than for work.' },
    days: { label: 'Days to pay', type: 'number', optional: true, help: 'The usual is 0: due the day it is made.' },
    approved: yesNo('Approve each invoice at once', { help: 'The usual is no: it is a draft until somebody approves it in Xero.' }), clear: CLEAR,
  },
  prefetch: organisations,
  steps: [
    fresh('before', B('books.get'), { id: 'shop' }), ...settings('step.before.record', BOOKS), ...numbers({ due_days: ['{{step.next.days}}', 0] }, 'Write the days to pay as a whole number, such as 14.'), { id: 'days_n', transform: 'to_number', input: '{{step.due_days}}' },
    sure(fresh('rates', C('rates.get'), { id: 'shop' }), '{{step.rates.record}} is_null', 'Fill in “Your repair shop’s rates” first: an invoice has their currency and their tax.'),
    opened, count('opened_count', '{{step.opened}}'), finding('organisation_named', '{{step.opened}}', 'tenantName', 'organisation'),
    refuse('organisation_off', 'Your Xero does not open an organisation of exactly this name. Leave it empty if there is only one.', '{{step.next.organisation}} is_not_empty', '{{step.organisation_named}} is_null'),
    refuse('organisation_open', 'Your Xero opens more than one organisation, so write which one.', '{{step.next.organisation}} is_empty', '{{step.opened_count}} greater 1'),
    first('organisation_id', '{{step.organisation_named.tenantId}}', '{{step.opened.0.tenantId}}', null), company,
    guard('one_currency', `${COMPANY}.BaseCurrency}} not_equal {{step.rates.record.currency}}`, 'Xero keeps your books in another currency than “Your repair shop’s rates” has. They have to be the same.'),
    guard('work_needed', '{{step.next.work_account}} is_empty', 'Write the code of the account in Xero for the money for work.'), ...accounts,
    sure(finding('work_found', '{{step.accounts}}', 'Code', 'work_account'), '{{step.work_found}} is_null', 'Xero has no account with this code for work. Look in its chart of accounts.'), finding('part_found', '{{step.accounts}}', 'Code', 'part_account'),
    refuse('part_off', 'Xero has no account with this code for parts. Look in its chart of accounts.', '{{step.next.part_account}} is_not_empty', '{{step.part_found}} is_null'),
    ...taxRates, finding('rate_found', '{{step.tax_rates}}', 'Name', 'tax_rate'), refuse('rate_off', 'Xero has no tax rate for sales with exactly this name for work.', '{{step.next.tax_rate}} is_not_empty', '{{step.rate_found}} is_null'),
    finding('parts_rate_found', '{{step.tax_rates}}', 'Name', 'parts_tax_rate'), refuse('parts_rate_off', 'Xero has no tax rate for sales with exactly this name for parts.', '{{step.next.parts_tax_rate}} is_not_empty', '{{step.parts_rate_found}} is_null'),
    first('parts_rate', '{{step.parts_rate_found}}', '{{step.rate_found}}', null), first('parts_percent', '{{step.rates.record.parts_tax_percent}}', '{{step.rates.record.tax_percent}}'),
    refuse('rate_missing', 'Your rates have a tax on work, so write which tax rate in Xero it is.', '{{step.rates.record.tax_percent}} greater 0', '{{step.rate_found}} is_null'), refuse('parts_rate_missing', 'Your rates have a tax on parts, so write which tax rate in Xero it is.', '{{step.parts_percent}} greater 0', '{{step.parts_rate}} is_null'),
    refuse('rate_other', 'In Xero that tax rate for work has another percentage than “Your repair shop’s rates” have for work.', '{{step.rate_found}} is_not_null', '{{step.rate_found.EffectiveRate}} not_equal {{step.rates.record.tax_percent}}'),
    refuse('parts_rate_other', 'In Xero the tax rate for parts has another percentage than “Your repair shop’s rates” have for parts. Write the one for parts.', '{{step.parts_rate}} is_not_null', '{{step.parts_rate.EffectiveRate}} not_equal {{step.parts_percent}}'),
    first('type', '{{step.rate_found.TaxType}}', 'NONE'), first('parts_type', '{{step.parts_rate.TaxType}}', 'NONE'), is('work_free', '{{step.rates.record.tax_percent}}', 0), is('parts_free', '{{step.parts_percent}}', 0),
    object('values', { currency: '{{step.rates.record.currency}}', ...Object.fromEntries(['organisation', 'work_account', 'part_account', 'tax_rate', 'parts_tax_rate'].map((f) => [f, `{{step.next.${f}}}`])), organisation_id: '{{step.organisation_id}}', tax_type: '{{step.type}}', parts_tax_type: '{{step.parts_type}}',
      days: '{{step.days_n}}', approved: '{{step.approved_now}}', work_free: '{{step.work_free}}', parts_free: '{{step.parts_free}}', taxes: TAXES }),
    ...keepBooks(B, entities.books),
    { id: 'card', transform: 'to_summary', fields: [{ label: 'Organisation', value: `${COMPANY}.Name}}` }, { label: 'Account for work', value: '{{step.values.work_account}}' }, { label: 'Account for parts', value: '{{step.values.part_account}}' }, { label: 'Tax rate for work', value: '{{step.values.tax_rate}}' },
      { label: 'Tax rate for parts', value: '{{step.values.parts_tax_rate}}' }, { label: 'Days to pay', value: '{{step.values.days}}' }, { label: 'Approved at once', value: '{{step.values.approved}}' }] },
  ],
  output: [{ type: 'summary', source: 'step.card' }],
});

export const recipes = [makeInvoice, setUp, choices, canary(SLUG)];
export const manifest = pack({
  slug: SLUG, name: 'Auto Repair: invoices in Xero', version: VERSION,
  description: 'Use Auto Repair: invoices in Xero in Recued beside Auto Repair: once a driver has said yes and the work is done, one tap in the shop app makes the invoice in your Xero, with every line and the number plate. Xero works out the tax, and the car keeps the invoice’s number and what it comes to. It is a draft until you approve it, it is never made twice, and nothing is sent to the driver.',
  tags: ['car', 'shop', 'repair', 'garage', 'invoice', 'xero', 'accounting', 'bookkeeping', 'records', 'workflow'],
  dependencies: [{ type: 'pack', slug: SHOP_PACK, min_version: 1 }, { type: 'pack', slug: CORE, min_version: 3 }], requires,
  entities, operations, recipes: recipes.map((r) => ({ recipe_id: r.recipe_id, version: r.version, visible: ![`${SLUG}-require-records-runtime`, choices.recipe_id].includes(r.recipe_id) })),
});
