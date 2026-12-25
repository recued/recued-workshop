/** An invoice for what a driver said yes to, made in the service the shop keeps its books in. What holds whichever service that is stands
 *  here, and what one service wants is in its own folder, `quickbooks/` or `xero/`. Each of those is a pack of its own: a shop installs the
 *  one it uses, and no other shop gets it.
 *
 *  A car must never get two invoices. So the shop's own row says that one was asked for before the service is asked, and that it is there
 *  once the service has said so. When a run was cut off, or its answer never came, the next one waits until that one is over for certain,
 *  looks for its invoice in the service, and only asks for one again if there is none.
 *
 *  How much tax there is, the service works out as it does for all of a shop's books. The shop's own sum is what the driver agreed to, so both are
 *  kept with the car, and a person is told where the two are further apart than rounding makes them. */
import { ANSWER, BY, PUBLISHER, RECUED, SHOP, all, any, either, first, fresh, guard, logged, object, orElse, recipe, refuse, sure } from '../../shared/parts.mjs';
import { AGREED, C, ID, REV, SEEN, SLUG, VERSION, VISIT_REF, now, someoneFirst, staff, sumOf, theVisit, today } from './steps.mjs';

/** The shop's row for this car's invoice, if there was one before this run. */
const BEFORE = '{{step.invoice.record}}';
/** Longer than a run can take, in seconds. */
export const OVER = 120;
const BUDGET_MS = 90000;
/** What a line says on the invoice: the words the driver read, or else the shop's own, and how many hours or pieces. No word of any language is added. */
export const SAYS = { $concat: { separator: ' · ', parts: [{ $concat: { parts: ['{{item.words}}'], fallback: '{{item.what}}' } },
  { $ternary: { if: '{{item.by_hours}}', then: { $concat: { parts: ['{{item.hours | number}}', 'h'], separator: ' ' } }, else: { $ternary: { if: '{{item.several}}', then: { $concat: { parts: ['×', '{{item.quantity | number}}'], separator: ' ' } }, else: null } } } }] } };
/** What it costs without tax. */
export const NET = 'round({{item.total}} - {{item.tax}}, 2)';
/** One thing for work and another for parts, such as an account. */
export const byKind = (work, part) => ({ $ternary: { if: '{{item.is_part}}', then: part, else: work } });
/** Every try has a name of its own for the service, which does the same one only once. A reason it gave to refuse an earlier try may be gone by now. */
export const TRY = '{{step.row._record.revision}}-{{step.row.id}}';
/** Both percentages the shop's rates have. What a service is told of a tax was chosen for these, so once they change the owner has to choose again. */
export const TAXES = '{{step.rates.record.tax_percent}}/{{step.rates.record.parts_tax_percent}}';
/** What a service said, as the store takes it: as text, and nothing where it said nothing. */
export const asSaid = (from, fallback) => ({ $concat: { parts: [from], ...(fallback ? { fallback } : {}) } });
/** An amount with both its decimals. As a number, 109.50 is 109.5. */
export const amount = (from) => { const cents = `round(${from} * 100, 0)`; return { $concat: { parts: [`floor(${cents} / 100)`, '.', `floor(${cents} % 100 / 10)`, `${cents} % 10`] } }; };
/** How many cents it is from what was agreed to, less what rounding can make: half a cent for each line, and two for the parts a tax can have. Above 0 it is another tax or another price. */
export const beyond = (total) => `round(abs({{step.agreed}} - ${total}) * 100, 0) - {{step.agreed_lines.length}} / 2 - 2`;
const flag = (id, array, field, operator, right, output_field) => ({ id, transform: 'map', array, apply: 'compare', field, operator, right, output_field });
/** Whether the person a customer there is for is the one this one is for: both emails, without a difference in capitals, and what stops the run. */
export const samePerson = (service, theirs) => [
  { id: 'emails', transform: 'map', array: [{ email: theirs }, { email: '{{step.email.Address}}' }], apply: 'lowercase', field: 'email', output_field: 'email' },
  refuse('other_email', `${service} has a customer of this name with another email address. If it is the same person, say so below. If not, add something to the name, such as the number plate.`,
    '{{step.emails.0.email}} is_not_empty', '{{step.emails.1.email}} is_not_empty', '{{step.emails.0.email}} not_equal {{step.emails.1.email}}', '{{config.same_customer}} not_equal true'),
];
/** Keeps what the owner said of the service, from `step.values`, in the row that was read as `step.before`. `op` names the pack's operations and `table` is its
 *  `books`. Said again as it was, nothing changes: the store refuses a change that changes nothing. */
export const keepBooks = (op, table) => [
  { id: 'made', op: op('books.create'), skip_when: '{{step.before.record}} is_not_null', args: { id: 'shop', values: '{{step.values}}' } },
  all('same', ...table.fields.map((field) => field.maps_to).filter((name) => name !== 'id').map((name) => `{{step.values.${name}}} equal {{step.before.record.${name}}}`)), any('no_change', '{{step.before.record}} is_null', '{{step.same}} equal true'),
  { id: 'changed', op: op('books.update'), skip_when: '{{step.no_change}} equal true', args: { id: 'shop', expected_version: 1, expected_revision: '{{step.before.record._record.revision}}', set: '{{step.values}}', unset: [] } },
];

/** The recipe that makes it. `line`: one line as the service takes it, and `before_lines` the steps that this needs. `customer`: the steps that find or make the customer there, whose name is `step.name_there`, and
 *  `customer_id` where their id is then, if they have one yet. `names`: what else to know about whose name can be written. `look`: the steps that find an invoice that was
 *  asked for before, as `step.left_there`, and `for_whom` whose id that one has. `make`: the call, after any steps that need the shop's own row. `theirs`: where its answer
 *  has the invoice, `reads` where in that this finds its id, its number, what it comes to, the tax in that and its currency, and `asides` what else a person should know.
 *  `taxes_itself`: whether the service is told no percentage in any way, so that it does not matter to it when the shop's rates have another one. */
export const invoiceRecipe = ({ id, pack, service, books, core, requires, before_lines = [], line, customer, customer_id, names = `A customer ${service} has under exactly this name is used, and otherwise it makes one.`, look, for_whom, make, theirs, reads, asides = [], taxes_itself = false }) => recipe({
  id, pack, name: `Make the invoice in ${service}`, tags: ['staff', 'shop', 'invoice', service.toLowerCase()], depends_on: [`${PUBLISHER}.${pack}`, `${PUBLISHER}.${SLUG}`, SHOP, `${RECUED}.${core}`], requires, budget_ms: BUDGET_MS,
  description: `Only for the shop app: it makes one invoice in ${service} for the work and parts the driver said yes to, and keeps its number with the car. ${service} gets the name and email it is for, the car, its number plate, and each line with its price. Nothing is sent to the driver.`,
  variables: {
    id: ID, seen: SEEN, bill_to: { label: 'Invoice to', type: 'string', help: `The driver, or whoever pays. ${names}` },
    same_customer: { label: 'It is the same customer, though their email there is another', type: 'boolean', default: false },
  },
  steps: [...staff, ...theVisit, fresh('invoice', C('invoice.get'), { id: '{{step.visit.record.id}}' }),
    { id: 'there', transform: 'project', object: BEFORE, expression: { done: true, already: true, id: '{{item.id}}', say: { $concat: { parts: [{ $concat: { parts: ['This car has its invoice already:', { $concat: { parts: ['{{item.made_in}}', '{{item.number}}'], separator: ' ', fallback: 'the shop’s own' } }], separator: ' ' } }, '.'] } } },
      skip_when: '{{step.invoice.record.made}} not_equal true', stop_when: '{{step.invoice.record.made}} equal true' },
    // Whoever has got this far has a car without an invoice, so all there is to ask is whether their screen is old. Steps are counted, and this has no room for one more.
    { ...someoneFirst.at(-1), skip_when: `{{config.seen}} equal ${REV}`, stop_when: `{{config.seen}} not_equal ${REV}` }, sure(orElse('place', '{{step.invoice.record.made_in}}', service), `{{step.place}} not_equal ${service}`, 'The invoice for this car was started in another service. Finish it there.'),
    sure({ id: 'age', transform: 'date_diff', from: '{{step.invoice.record.asked_at}}', to: 'now', unit: 'seconds' }, `{{step.age}} less ${OVER}`,
      'This invoice was asked for less than two minutes ago, and it may still be on its way. Press again in two minutes: it is looked for first, so there are never two.'),
    // A car that was handed over without one can still get it.
    guard('not_cancelled', '{{step.visit.record.cancelled}} equal true', 'This visit was cancelled.'),
    sure(fresh('lines_found', C('line.search'), { filters: { visit_ref: VISIT_REF }, sort: '_record.created_at', limit: 200 }), '{{step.visit.record.waiting}} equal true',
      'The driver has a quotation they have not answered. Record the answer first, so the invoice has all of it.'),
    sure({ id: 'agreed_lines', transform: 'filter', array: '{{step.lines_found.records}}', field: 'state', operator: 'in', value: AGREED }, '{{step.agreed_lines}} is_empty', 'The driver has said yes to nothing yet, so there is nothing to put on an invoice.'),
    ...sumOf('agreed', '{{step.agreed_lines}}'),
    sure(fresh('books', books, { id: 'shop' }), '{{step.books.record}} is_null', `The owner fills this in first: in the app’s setup, under “Invoices in ${service}”.`),
    sure(fresh('rates', C('rates.get'), { id: 'shop' }), '{{step.rates.record.currency}} not_equal {{step.books.record.currency}}', `The shop’s rates are in another currency by now than ${service} is. The owner puts that right in the app’s setup.`),
    sure(either('taxes', taxes_itself, '{{step.books.record.taxes}}', TAXES), '{{step.taxes}} not_equal {{step.books.record.taxes}}', `The tax in the shop’s rates was changed, and ${service} has not been told which one it is now. The owner does that in the app’s setup, under “Invoices in ${service}”.`),
    // Their email goes along only when it is the driver who pays: whose it would be otherwise, nobody has said.
    sure({ id: 'bill_to', transform: 'trim', input: '{{config.bill_to}}' }, '{{step.bill_to}} is_empty', 'Write whom the invoice is for.'),
    // A phone writes another apostrophe than a computer does, and to a service “O’Hara” and “O'Hara” are two people.
    { id: 'name_there', transform: 'replace', input: '{{step.bill_to}}', pattern: '’', replacement: '\'', all: true },
    all('for_driver', '{{step.bill_to}} equal {{step.visit.record.customer_name}}', '{{step.visit.record.customer_email}} is_not_empty'), either('email', '{{step.for_driver}}', { Address: '{{step.visit.record.customer_email}}' }, null),
    { id: 'paid', transform: 'compare', left: '{{step.visit.record.deposit}}', operator: 'greater', right: 0 },
    { id: 'about', transform: 'project', object: '{{step.visit.record}}', expression: { title: { $concat: { parts: ['{{item.plate}}'], fallback: '{{item.car}}' } }, car: { $concat: { parts: ['{{item.plate}}', '{{item.car}}'], separator: ' ' } }, deposit: '{{item.deposit | number}}' } },
    now, today, { id: 'due_at', transform: 'date_add', date: '{{step.today}}', amount: '{{step.books.record.days}}', unit: 'days' }, { id: 'due', transform: 'date_format', date: '{{step.due_at}}', format: 'YYYY-MM-DD', time_zone: 'UTC' },
    flag('with_kind', '{{step.agreed_lines}}', 'kind', 'equal', 'part', 'is_part'), flag('with_tax', '{{step.with_kind}}', 'tax_percent', 'greater', 0, 'taxed'), flag('with_hours', '{{step.with_tax}}', 'hours', 'greater', 0, 'by_hours'), flag('with_count', '{{step.with_hours}}', 'quantity', 'greater', 1, 'several'),
    ...before_lines, { id: 'billed', transform: 'map', array: '{{step.with_count}}', expression: line },
    ...customer, ...look, all('once_more', `${BEFORE} is_not_null`, '{{step.left_there}} is_null'), all('for_another', '{{step.left_there}} is_not_null', `${for_whom} not_equal ${customer_id}`),
    { id: 'started', op: C('invoice.create'), skip_when: `${BEFORE} is_not_null`, args: { id: '{{step.visit.record.id}}', values: { visit_ref: VISIT_REF, made_in: service, number: null, their_id: null, currency: '{{step.rates.record.currency}}',
      customer_name: '{{step.bill_to}}', customer_id, agreed: '{{step.agreed}}', total: null, asked_at: '{{step.now}}', made: false, ...BY } } },
    { id: 'again', op: C('invoice.update'), skip_when: '{{step.once_more}} equal false', args: { id: '{{step.visit.record.id}}', expected_version: VERSION, expected_revision: '{{step.invoice.record._record.revision}}', unset: [],
      set: { made_in: service, customer_name: '{{step.bill_to}}', customer_id, asked_at: '{{step.now}}', ...BY } } },
    first('row', '{{step.again.record}}', '{{step.started.record}}', BEFORE),
    ...make.slice(0, -1), { ...make.at(-1), id: 'created', skip_when: '{{step.left_there}} is_not_null' }, first('made', theirs, '{{step.left_there}}'),
    sure({ id: 'theirs', transform: 'project', object: '{{step.made}}', expression: { id: reads.id, number: asSaid(reads.number), called: asSaid(reads.number, 'without a number'), total: amount(reads.total), tax: amount(reads.tax),
      beyond: beyond(reads.total), currency: asSaid(reads.currency, '{{step.rates.record.currency}}') } }, '{{step.theirs.id}} is_null', `${service} did not say that it made the invoice. Look there first.`),
    any('differs', '{{step.theirs.beyond}} greater 0', '{{step.theirs.currency}} not_equal {{step.rates.record.currency}}'),
    { id: 'words', transform: 'project', object: '{{step.theirs}}', expression: Object.fromEntries([['say', ['Invoice', '{{item.called}}', `is in ${service}.`]], ['what', ['Made invoice', '{{item.called}}', `in ${service}.`]]].map(([name, parts]) => [name, { $concat: { separator: ' ', parts: [...parts,
      ...asides, { $ternary: { if: '{{step.for_another}}', then: 'It was started for somebody else before, so look there whom it is for.', else: null } },
      { $ternary: { if: '{{step.differs}}', then: { $concat: { parts: ['It comes to', '{{item.total}}', '{{item.currency}}', 'there, and {{step.agreed}} {{step.rates.record.currency}} was agreed to.'], separator: ' ' } }, else: null } },
      { $ternary: { if: '{{step.paid}}', then: 'The deposit of {{step.about.deposit}} {{step.rates.record.currency}} is not taken off there yet.', else: null } }] } }])) },
    { id: 'finished', op: C('invoice.update'), args: { id: '{{step.row.id}}', expected_version: VERSION, expected_revision: '{{step.row._record.revision}}', unset: [], set: { made_in: service, number: '{{step.theirs.number}}', their_id: '{{step.theirs.id}}', currency: '{{step.theirs.currency}}',
      agreed: '{{step.agreed}}', total: '{{step.theirs.total}}', tax: '{{step.theirs.tax}}', made: true, ...BY } } },
    logged({ key: `${SLUG}-{{step.visit.record.id}}-invoice`, from: 'step.finished.record', industry: SLUG, thing: '{{step.visit.record.id}}', title: '{{step.about.title}}', what: '{{step.words.what}}' }),
    // Everyone's screens follow the visit. Somebody may have changed it in the seconds this took, and the invoice is there all the same.
    fresh('visit_now', C('visit.get'), { id: '{{step.visit.record.id}}' }), { id: 'told', op: C('visit.update'), args: { id: '{{step.visit.record.id}}', expected_version: VERSION, expected_revision: '{{step.visit_now.record._record.revision}}', set: { ...BY, last_change: '{{step.words.what}}' }, unset: [] } },
    object('answer', { done: true, already: false, id: '{{step.visit.record.id}}', stage: '{{step.visit.record.stage}}', number: '{{step.theirs.number}}', say: '{{step.words.say}}' })],
  output: [{ type: 'json', source: 'step.there' }, ...ANSWER],
});
