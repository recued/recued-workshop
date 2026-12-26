/** The Auto Repair pack: a car is booked in, comes in, is inspected, quoted, decided on by its driver, repaired and handed over.
 *
 *  Who may do what is decided here, never in the app. A row changes only while it is as the person saw it. A send and a yes
 *  each change several rows in one transaction, all or none. And no repair starts before a yes.
 *
 *  A key may be given a recipe of at most 64 steps, so many fields are read in one step. */
import {
  ANSWER, BY, CLEAR, PUBLISHER, SHOP, all, any, asNumber, canary, either, entity, filled, first, fresh, guard, logged, notGone, numbers, object, oneOf, operation, orElse, pack,
  pageOnly, recipe, refuse, settings, staffOnly, sure,
} from '../../shared/parts.mjs';
import * as booking from './booking.mjs';
import * as contact from './contact.mjs';
import { OVER, amount, beyond } from './invoice.mjs';
import {
  AGREED, C, DEPENDS, DETAILS, ID, LINK, OURS, OWNER_INSTEAD, PAPER, REV, SEEN, SLUG, TAP, TEXTS, THING, TITLE, VERSION, VISIT_REF, amountsRead, complete, count, is, known, linkGiven, linkOp, needed, now, ops, ownThere, papersOf, printOf, priced, someoneFirst, staff,
  stays, sumOf, pricedAgain, tapped, theDoor, theVisit, today, typedDetails,
} from './steps.mjs';
import * as owner from './today.mjs';
import { PRICES, RATES } from './usual.mjs';

const entities = {
  visit: entity('visit', [
    ['id', 'pk', 'pii:external_id'], ['plate', 's1', 'optional', 'pii:external_id'], ['car', 's2', 'optional', 'pii:content'],
    ['customer_name', 's3', 'optional', 'pii:name'], ['customer_phone', 's4', 'optional', 'pii:phone'], ['customer_email', 's5', 'optional', 'pii:email'],
    ['stage', 's6'], ['counts_as', 's7'], ['changed_by', 's8', 'pii:name'], ['changed_by_id', 's9', 'optional', 'pii:external_id'], ['question', 's10', 'optional', 'pii:content'],
    ['wrong', 't1', 'optional', 'pii:content'], ['last_change', 't2', 'pii:content'], ['mileage', 'n1', 'optional'], ['plate_print', 'n2', 'optional', 'pii:external_id'], ['deposit', 'dec1', 'optional'], ['agreed_total', 'dec2', 'optional'],
    // Only of a car with a tax of its own: then both, on work and on parts. Any other goes by the shop's rates.
    ['tax_percent', 'n3', 'optional'], ['parts_tax_percent', 'n4', 'optional'],
    ['promised_on', 'd1', 'optional'], ['next_due', 'd2', 'optional'], ['closed_at', 'dt1', 'optional'], ['answered_at', 'dt2', 'optional'],
    ['archived', 'b1'], ['waiting', 'b2'], ['agreed', 'b3', 'optional'], ['cancelled', 'b4'], ['deposit_returned', 'b5', 'optional'],
  ]),
  check: entity('check', [
    ['id', 'pk', 'pii:external_id'], ['visit_ref', 'r1', 'pii:external_id'], ['checklist', 's1'], ['point', 's2', 'pii:content'], ['label', 's3', 'optional', 'pii:content'],
    ['group', 's4', 'optional', 'pii:content'], ['mark', 's5', 'optional'], ['reading', 's6', 'optional', 'pii:content'], ['changed_by', 's7', 'pii:name'], ['changed_by_id', 's8', 'optional', 'pii:external_id'],
    ['note', 't1', 'optional', 'pii:content'],
  ], 'search'),
  line: entity('line', [
    ['id', 'pk', 'pii:external_id'], ['visit_ref', 'r1', 'pii:external_id'], ['check_ref', 'r2', 'optional', 'pii:external_id'], ['quotation_ref', 'r3', 'optional', 'pii:external_id'],
    ['kind', 's1'], ['what', 's2', 'pii:content'], ['words', 's3', 'optional', 'pii:content'], ['state', 's4'], ['part', 's5', 'optional'], ['plate', 's6', 'optional', 'pii:external_id'],
    ['changed_by', 's7', 'pii:name'], ['changed_by_id', 's8', 'optional', 'pii:external_id'], ['car', 's9', 'optional', 'pii:content'], ['plate_print', 'n1', 'optional', 'pii:external_id'], ['tax_percent', 'n2', 'optional'], ['hours', 'dec1', 'optional'], ['quantity', 'dec2', 'optional'],
    ['price', 'dec3', 'optional'], ['total', 'dec4', 'optional'], ['tax', 'dec5', 'optional'], ['promised_on', 'd1', 'optional'], ['decided_at', 'dt1', 'optional'],
  ]),
  quotation: entity('quotation', [
    ['id', 'pk', 'pii:external_id'], ['visit_ref', 'r1', 'pii:external_id'], ['state', 's1'], ['title', 's2', 'optional', 'pii:content'],
    ['customer_name', 's3', 'optional', 'pii:name'], ['currency', 's4'], ['sent_by', 's5', 'pii:name'], ['answered_by', 's6', 'optional', 'pii:name'], ['how', 's7', 'optional'],
    ['lines', 't1', 'pii:content'], ['shown', 't2', 'pii:content'], ['chosen', 's8', 'optional'], ['number', 'n1'], ['total', 'dec1'],
    ['chosen_total', 'dec2', 'optional'], ['valid_until', 'd1'], ['answered_at', 'dt1', 'optional'], ['extra', 'b1'],
  ]),
  picture: entity('picture', [
    ['id', 'pk', 'pii:external_id'], ['visit_ref', 'r1', 'pii:external_id'], ['file', 's1', 'pii:external_id'], ['fingerprint', 's2'], ['kind', 's3'], ['of', 's4', 'optional', 'pii:content'],
    ['caption', 's5', 'optional', 'pii:content'], ['taken_by', 's6', 'pii:name'], ['changed_by', 's7', 'pii:name'], ['changed_by_id', 's8', 'optional', 'pii:external_id'], ['bytes', 'n1', 'optional'], ['seconds', 'n2', 'optional'], ['shown', 'b1'], ['gone', 'b2'],
  ]),
  rates: entity('rates', [
    ['id', 'pk'], ['currency', 's1'], ['shop_name', 's2', 'optional'], ['shop_phone', 's3', 'optional', 'pii:phone'], ['mailbox', 's4', 'optional'], ['tax_name', 's5'], ['prices', 's6'],
    ['hourly_rate', 'dec1'], ['tax_percent', 'n1'], ['valid_days', 'n2'], ['parts_tax_percent', 'n3', 'optional'],
  ]),
  // The invoice for a visit has the visit's id, so a visit never has two. `made_in` is the service it is in, and empty for one the shop wrote itself. Until a
  // service has made it, the row says since when it was asked for.
  invoice: entity('invoice', [
    ['id', 'pk', 'pii:external_id'], ['visit_ref', 'r1', 'pii:external_id'], ['made_in', 's1', 'optional'], ['number', 's2', 'optional'], ['their_id', 's3', 'optional', 'pii:external_id'], ['currency', 's4'],
    ['customer_name', 's5', 'optional', 'pii:name'], ['customer_id', 's6', 'optional', 'pii:external_id'], ['changed_by', 's7', 'pii:name'], ['changed_by_id', 's8', 'optional', 'pii:external_id'],
    // What the driver agreed to, and what the invoice comes to, with the tax in that where a service says it.
    ['agreed', 'dec1'], ['total', 'dec2', 'optional'], ['tax', 'dec3', 'optional'], ['asked_at', 'dt1', 'optional'], ['made', 'b1'],
  ]),
  ...booking.entities, ...contact.entities,
};

const operations = [
  operation(SLUG, 'visit.get', 'Read one car’s visit.'),
  operation(SLUG, 'visit.search', 'Page visits: the cars in the shop, or one car’s earlier visits by its number plate.',
    { filter_fields: ['archived', 'stage', 'plate_print'], sort_fields: ['_record.created_at', 'closed_at'] }),
  operation(SLUG, 'visit.update', 'Change a car’s visit. Nothing is written when somebody changed it since it was read.'),
  operation(SLUG, 'visit.batch', 'Open a visit with the driver’s link, or change it with its lines, its quotation, its invoice and what comes after it. One transaction, all or none, so an answer and the car’s new stage are stored together.',
    { allow: [{ entity: 'visit', action: 'create' }, { entity: 'link', action: 'create' }, { entity: 'visit', action: 'update' }, { entity: 'line', action: 'update' }, { entity: 'quotation', action: 'create' }, { entity: 'quotation', action: 'update' }, { entity: 'contact', action: 'create' }, { entity: 'contact', action: 'update' },
      { entity: 'invoice', action: 'create' }, { entity: 'invoice', action: 'update' }, { entity: 'picture', action: 'update' }] }),
  operation(SLUG, 'check.search', 'List what an inspection found on one car, by point.', { filter_fields: ['visit_ref', 'point', 'checklist'], sort_fields: ['_record.created_at'] }),
  operation(SLUG, 'check.create', 'Record an inspected point of a car. A point has one row, so two people marking it at once cannot both write it.', { natural_key: ['visit_ref', 'checklist', 'point'] }),
  operation(SLUG, 'check.update', 'Change an inspected point of a car. Its mark, note or reading. Nothing is written when somebody changed it since it was read.'),
  operation(SLUG, 'line.get', 'Read one line of work or parts.'),
  operation(SLUG, 'line.search', 'List work and parts: of one visit, or what a car’s driver declined before.', { filter_fields: ['visit_ref', 'state', 'plate_print'], sort_fields: ['_record.created_at', 'decided_at'] }),
  operation(SLUG, 'line.create', 'Add work or a part to a car.'),
  operation(SLUG, 'line.update', 'Change work or a part of a car. Nothing is written when somebody changed it since it was read.'),
  operation(SLUG, 'quotation.get', 'Read one version of a quotation as the customer saw it.'),
  operation(SLUG, 'quotation.search', 'List the versions of one visit’s quotation.', { filter_fields: ['state', 'visit_ref'], sort_fields: ['number', '_record.created_at'] }),
  operation(SLUG, 'picture.search', 'List the pictures and videos of one visit, and what its invoice looks like.', { filter_fields: ['visit_ref'], sort_fields: ['_record.created_at'] }),
  operation(SLUG, 'picture.create', 'Record a picture or video of a car. Its file name, fingerprint and what it shows; the file itself stays in the shop’s folder.'),
  operation(SLUG, 'picture.get', 'Read what is recorded about one picture or video.'),
  operation(SLUG, 'picture.update', 'Change a picture’s caption, who may see it, or take it off a car. The file itself stays in the shop’s folder until the app deletes it.'),
  operation(SLUG, 'invoice.get', 'Read whether a visit has an invoice yet: its number, what it comes to, and in which service it is.'),
  operation(SLUG, 'invoice.create', 'Record that an invoice for a visit is being made in the shop’s bookkeeping service, or is there.'),
  operation(SLUG, 'invoice.update', 'Record that the invoice for a visit is there, with its number and what it comes to.'),
  operation(SLUG, 'rates.get', 'Read the shop’s hourly rate, tax and the words on its quotations.'),
  operation(SLUG, 'rates.create', 'Set the shop’s hourly rate, tax and quotation settings for the first time.'),
  operation(SLUG, 'rates.update', 'Change the shop’s hourly rate, tax and quotation settings.'),
  ...booking.operations, ...contact.operations,
];

/* ── Shared steps ─────────────────────────────────────────────────────────────────────────────────────────────────── */

/** `tells` is what the driver reads on their own page meanwhile. */
export const STAGES = [
  { id: 'received', name: 'Waiting for inspection', tells: 'Your car is with us. We look at it next.' }, { id: 'inspected', name: 'Ready to quote', tells: 'We have looked at your car and are working out what it needs.' },
  { id: 'quoted', name: 'With the driver', by_hand: false, tells: 'We need your answer to go on.' }, { id: 'approved', name: 'Go ahead', tells: 'We are working on your car.' }, { id: 'ready', name: 'Ready to collect', tells: 'Your car is ready. You can collect it.' },
];
const STAGE_NAMES = Object.fromEntries(STAGES.map((s) => [s.id, s.name]));
const STAGE_IDS = Object.fromEntries(STAGES.map((s) => [s.id, s.id]));

const stillHere = guard('left', '{{step.visit.record.archived}} equal true', 'This car has left the shop, so its visit cannot change any more.');
/** The same for a picture, but a page of the shop's own invoice: that one often comes when its car is gone. */
const pictureStays = (of) => refuse('left', 'This car has left the shop, so its visit cannot change any more.', '{{step.visit.record.archived}} equal true', `${of} not_equal ${PAPER}`);
const title = orElse('title', '{{step.visit.record.plate}}', '{{step.visit.record.car}}');
const plateAndCar = (id) => ({ id, transform: 'trim', input: '{{step.visit.record.plate}} {{step.visit.record.car}}' });
const rates = sure(fresh('rates', C('rates.get'), { id: 'shop' }), '{{step.rates.record}} is_null', 'The owner sets the hourly rate and the tax first, in Recued: “Your repair shop’s rates”.');
/** How the shop shows tax to a driver: `added` at the end as a line of its own, or else inside every price. */
const taxAdded = is('tax_added', '{{step.rates.record.prices}}', PRICES.after), TAX = { name: '{{step.rates.record.tax_name}}', added: '{{step.tax_added}}' };
/** The tax in percent, on work and on parts: the shop's usual, and this car's, which is the usual one unless somebody has said another for it. */
const usualTax = filled('usual_tax', { on_work: ['{{step.rates.record.tax_percent}}'], on_parts: ['{{step.rates.record.parts_tax_percent}}', '{{step.rates.record.tax_percent}}'] });
const carTax = [usualTax, filled('car_tax', { on_work: ['{{step.visit.record.tax_percent}}', '{{step.usual_tax.on_work}}'], on_parts: ['{{step.visit.record.parts_tax_percent}}', '{{step.usual_tax.on_parts}}'] })];
/** A change to the visit, held to the version read in this run. */
const change = (set, unset = []) => ({ id: '{{step.visit.record.id}}', expected_version: VERSION, expected_revision: REV, set, unset });
const visitOp = (set) => ({ entity: 'visit', action: 'update', args: change(set) });
/** The visit as it is after the change, its line in the log, and the words for the person who tapped. */
const settled = (after, say, more = {}) => [
  first('after', after, '{{step.visit.record}}'),
  logged({ key: `${SLUG}-{{step.after.id}}-r{{step.after._record.revision}}`, from: 'step.after', industry: SLUG, thing: '{{step.after.id}}', title: TITLE, what: '{{step.after.last_change}}' }),
  object('answer', { done: true, already: '{{step.already}}', id: '{{step.after.id}}', revision: '{{step.after._record.revision}}', stage: '{{step.after.stage}}', say, ...more }),
];
const settle = (set, say, unset) => [{ id: 'saved', op: C('visit.update'), skip_when: '{{step.already}} equal true', args: change(set, unset) }, ...settled('{{step.saved.record}}', say)];
/** The visit together with other rows, all or none. `step.main_ops` holds the visit's own change first. */
const settleTogether = (lists, say, more) => [
  { id: 'ops', transform: 'flatten', array: ['{{step.main_ops}}', ...lists.map((l) => `{{step.${l}}}`)] },
  { id: 'saved', op: C('visit.batch'), skip_when: '{{step.already}} equal true', args: { ops: '{{step.ops}}' } },
  ...settled('{{step.saved.results.0.record}}', say, more),
];

/* ── What the shop has now ─────────────────────────────────────────────────────────────────────────────────────────── */

const carsInShop = [
  { ...fresh('visits', C('visit.search'), { filters: { archived: false }, sort: '_record.created_at', limit: 200 }), pages: 'all' },
  { id: 'rows', transform: 'map', array: '{{step.visits.records}}', expression: {
    id: '{{item.id}}', stage: '{{item.stage}}', plate: '{{item.plate}}', car: '{{item.car}}', customer: '{{item.customer_name}}', wrong: '{{item.wrong}}',
    promised: '{{item.promised_on}}', question: '{{item.question}}', waiting: '{{item.waiting}}', agreed: '{{item.agreed}}',
    since: '{{item._record.created_at}}', changed: '{{item._record.updated_at}}', last_change: '{{item.last_change}}', changed_by: '{{item.changed_by}}', revision: '{{item._record.revision}}' } },
];
const CAR_COLUMNS = [
  { field: 'stage', label: 'Stage' }, { field: 'plate', label: 'Plate' }, { field: 'car', label: 'Car' }, { field: 'customer', label: 'Driver' }, { field: 'wrong', label: 'What is wrong' },
  { field: 'promised', label: 'Promised' }, { field: 'question', label: 'Question' }, { field: 'waiting', label: 'With the driver' }, { field: 'agreed', label: 'Said yes' },
  { field: 'since', label: 'Came in', format: 'date' }, { field: 'changed', label: 'Changed', format: 'date' }, { field: 'last_change', label: 'Last change' }, { field: 'changed_by', label: 'By' },
  { field: 'revision', label: 'Version' }, { field: 'id', label: 'Visit' },
];
const seeCars = recipe({
  id: 'see-cars', pack: SLUG, name: 'See the cars', tags: ['staff', 'shop', 'board'], depends_on: DEPENDS,
  description: 'Only for the shop app: every car in the shop with its stage, what is wrong, who drives it and when it is promised. The app reads it every three seconds for all its screens.',
  steps: [staffOnly(OWNER_INSTEAD), ...notGone, ...carsInShop, { id: 'table', transform: 'to_table', array: '{{step.rows}}', columns: CAR_COLUMNS }],
  output: [{ type: 'table', source: 'step.table' }],
});
const ownerCars = recipe({
  id: 'list-cars-in-shop', pack: SLUG, name: 'Cars in the shop', tags: ['shop', 'workshop', 'cars', 'vehicles', 'repairs', 'customers'], depends_on: [DEPENDS[0]],
  description: 'It lists every car in the shop now: its stage, what is wrong, who drives it, when it is promised and who changed it last. Open one to read its whole visit.',
  steps: [...carsInShop,
    { id: 'openable', transform: 'map', array: '{{step.rows}}', expression: [{ kind: 'recipe.run', label: 'Open', recipe_id: 'show-car-visit', config: { id: '{{item.id}}' } }], output_field: 'actions' },
    { id: 'table', transform: 'to_table', array: '{{step.openable}}', columns: [...CAR_COLUMNS.filter((c) => c.field !== 'revision'), { field: 'actions', label: 'Actions', type: 'action' }] }],
  output: [{ type: 'table', source: 'step.table', group_by: 'stage' }],
});

const inWords = (amount) => ({ $concat: { parts: [`{{item.${amount} | number}}`, '{{item.currency}}'], separator: ' ' } }), asMoney = (amount) => ({ $ternary: { if: '{{step.our_money}}', then: `{{item.${amount}}}`, else: inWords(amount) } });
/** Everything about one visit, read once: the shape the app's page, checklist and lines are drawn from. */
const wholeVisit = [
  fresh('checks', C('check.search'), { filters: { visit_ref: VISIT_REF }, sort: '_record.created_at', limit: 200 }),
  fresh('lines_found', C('line.search'), { filters: { visit_ref: VISIT_REF }, sort: '_record.created_at', limit: 200 }),
  { id: 'lines_kept', transform: 'filter', array: '{{step.lines_found.records}}', field: 'state', operator: 'not_equal', value: 'removed' },
  fresh('pictures_found', C('picture.search'), { filters: { visit_ref: VISIT_REF }, sort: '_record.created_at', limit: 200 }),
  { id: 'pictures_kept', transform: 'filter', array: '{{step.pictures_found.records}}', field: 'gone', operator: 'equal', value: false },
  fresh('quotations_found', C('quotation.search'), { filters: { visit_ref: VISIT_REF }, sort: '-_record.created_at', limit: 50 }),
  fresh('rates', C('rates.get'), { id: 'shop' }),
  // One that was only started is not there yet, so it is not said.
  fresh('invoice', C('invoice.get'), { id: '{{step.visit.record.id}}' }),
  // What it came to stands beside what was agreed, so work agreed to after it is noticed. A company can bill a customer in another currency than its own.
  { id: 'our_money', transform: 'compare', left: '{{step.invoice.record.currency}}', operator: 'equal', right: '{{step.rates.record.currency}}' },
  { id: 'invoiced', transform: 'project', object: '{{step.invoice.record}}', expression: { $ternary: { if: '{{item.made}}', then: { name: { $concat: { parts: ['{{item.made_in}}', '{{item.number}}'], separator: ' ', fallback: 'without a number' } }, of: '{{item.total}}', total: asMoney('total'), of_tax: '{{item.tax}}', tax: asMoney('tax') }, else: null } } },
  { id: 'marks', transform: 'map', array: '{{step.checks.records}}', expression: { id: '{{item.id}}', checklist: '{{item.checklist}}', point: '{{item.point}}', label: '{{item.label}}',
    mark: '{{item.mark}}', note: '{{item.note}}', reading: '{{item.reading}}', by: '{{item.changed_by}}', at: '{{item._record.updated_at}}', revision: '{{item._record.revision}}' } },
  { id: 'lines', transform: 'map', array: '{{step.lines_kept}}', expression: { id: '{{item.id}}', kind: '{{item.kind}}', what: '{{item.what}}', words: '{{item.words}}', part: '{{item.part}}',
    hours: '{{item.hours}}', quantity: '{{item.quantity}}', price: '{{item.price}}', total: '{{item.total}}', tax: '{{item.tax}}', state: '{{item.state}}', of: '{{item.check_ref}}', promised: '{{item.promised_on}}',
    by: '{{item.changed_by}}', at: '{{item._record.updated_at}}', revision: '{{item._record.revision}}' } },
  { id: 'pictures', transform: 'map', array: '{{step.pictures_kept}}', expression: { id: '{{item.id}}', file: '{{item.file}}', kind: '{{item.kind}}', of: '{{item.of}}', caption: '{{item.caption}}',
    seconds: '{{item.seconds}}', shown: '{{item.shown}}', by: '{{item.taken_by}}', at: '{{item._record.created_at}}', revision: '{{item._record.revision}}' } },
  { id: 'quotations', transform: 'map', array: '{{step.quotations_found.records}}', expression: { id: '{{item.id}}', version: '{{item.number}}', state: '{{item.state}}', extra: '{{item.extra}}',
    total: '{{item.total}}', currency: '{{item.currency}}', valid_until: '{{item.valid_until}}', chosen: '{{item.chosen}}', chosen_total: '{{item.chosen_total}}', sent_by: '{{item.sent_by}}', answered_by: '{{item.answered_by}}',
    how: '{{item.how}}', lines: '{{item.lines}}', shown: '{{item.shown}}', sent_at: '{{item._record.created_at}}' } },
  { id: 'facts', transform: 'map', array: [
    { name: 'plate', label: 'Number plate', value: '{{step.visit.record.plate}}' }, { name: 'car', label: 'Car', value: '{{step.visit.record.car}}' },
    { name: 'mileage', label: 'Mileage', value: '{{step.visit.record.mileage}}' }, { name: 'customer_name', label: 'Driver', value: '{{step.visit.record.customer_name}}' },
    { name: 'customer_phone', label: 'Phone', value: '{{step.visit.record.customer_phone}}' }, { name: 'customer_email', label: 'Email', value: '{{step.visit.record.customer_email}}' },
    { name: 'promised_on', label: 'Promised', value: '{{step.visit.record.promised_on}}' }, { name: 'deposit', label: 'Deposit', value: '{{step.visit.record.deposit}}' },
    { name: 'agreed_total', label: 'Agreed', value: '{{step.visit.record.agreed_total}}' }, { name: 'invoice', label: 'Invoice', value: '{{step.invoiced.name}}' }, { name: 'invoice_total', label: 'Invoiced', value: '{{step.invoiced.total}}' }, { name: 'invoice_tax', label: 'Tax on the invoice', value: '{{step.invoiced.tax}}' }, { name: 'next_due', label: 'Next service or inspection', value: '{{step.visit.record.next_due}}' }], expression: '{{item}}' },
];
/** What the driver said yes to. */
const agreedLines = { id: 'agreed_lines', transform: 'filter', array: '{{step.lines_found.records}}', field: 'state', operator: 'in', value: AGREED };
/** The version of the list as a whole: how many lines there ever were, and how often each was changed. No line is deleted, one taken
 *  out is only marked so, and whatever happens to the list raises it. */
const linesVersion = (id) => [count('line_rows', '{{step.lines_found.records}}'),
  { id, transform: 'reduce', array: '{{step.lines_found.records}}', operator: 'sum', field: '_record.revision', initial: '{{step.line_rows}}' }];
/** The same car before: what was done, and what its driver declined. A part that failed again is found here too. */
const beforeThis = [
  { id: 'no_plate', transform: 'compare', left: '{{step.visit.record.plate_print}}', operator: 'is_null' },
  fresh('earlier_found', C('visit.search'), { filters: { plate_print: '{{step.visit.record.plate_print}}', archived: true }, sort: '-closed_at', limit: 10 }, { skip_when: '{{step.no_plate}} equal true' }),
  fresh('plate_lines', C('line.search'), { filters: { plate_print: '{{step.visit.record.plate_print}}' }, sort: '-_record.created_at', limit: 200 }, { skip_when: '{{step.no_plate}} equal true' }),
  { id: 'other_lines', transform: 'filter', array: '{{step.plate_lines.records}}', field: 'visit_ref', operator: 'not_equal', value: VISIT_REF },
  { id: 'earlier_lines', transform: 'map', array: '{{step.other_lines}}', expression: { what: '{{item.what}}', state: '{{item.state}}', total: '{{item.total}}', tax: '{{item.tax}}', at: '{{item._record.updated_at}}' } },
  { id: 'earlier', transform: 'map', array: '{{step.earlier_found.records}}', expression: { id: '{{item.id}}', wrong: '{{item.wrong}}', cancelled: '{{item.cancelled}}', at: '{{item.closed_at}}', mileage: '{{item.mileage}}' } },
];
const story = [
  fresh('story_found', `${SHOP}.change.search`, { filters: { industry: SLUG, thing: '{{step.visit.record.id}}' }, sort: '-_record.created_at', limit: 100 }),
  { id: 'story', transform: 'map', array: '{{step.story_found.records}}', expression: { id: '{{item.id}}', who: '{{item.who}}', what: '{{item.what}}', at: '{{item._record.created_at}}' } },
];
const seeCar = recipe({
  id: 'see-car', pack: SLUG, name: 'See a car', tags: ['staff', 'shop', 'cars'], depends_on: DEPENDS,
  description: 'Only for the shop app: one car’s whole visit. What is wrong, what the inspection found, the work and parts with prices, the pictures, the quotations sent, who did what, and what the same car had before.',
  variables: { id: ID },
  steps: [...staff, ...theVisit, plateAndCar('title'), ...wholeVisit, ...linesVersion('lines_revision'), ...beforeThis, ...story,
    // The next service said at an earlier visit is still right, unless it was what this visit is for.
    now, today, { id: 'last_said', transform: 'find', array: '{{step.earlier_found.records}}', field: 'next_due', operator: 'is_not_null' }, { id: 'days_to_it', transform: 'date_diff', from: '{{step.today}}', to: '{{step.last_said.next_due}}', unit: 'days' }, { id: 'still_far', transform: 'compare', left: '{{step.days_to_it}}', operator: 'greater', right: 30 }, either('next_due', '{{step.still_far}}', '{{step.last_said.next_due}}', null), taxAdded,
    // Which of the fields of “Set the tax for one car” there is to fill in: one for all of it, or one for work and one for parts.
    ...carTax, all('one_tax', '{{step.usual_tax.on_work}} equal {{step.usual_tax.on_parts}}', '{{step.car_tax.on_work}} equal {{step.car_tax.on_parts}}'), either('taxes', '{{step.one_tax}}', [{ field: 'tax', percent: '{{step.car_tax.on_work}}', usual: '{{step.usual_tax.on_work}}' }],
      [{ field: 'work_tax', percent: '{{step.car_tax.on_work}}', usual: '{{step.usual_tax.on_work}}' }, { field: 'parts_tax', percent: '{{step.car_tax.on_parts}}', usual: '{{step.usual_tax.on_parts}}' }]),
    // An invoice of the shop's own starts with what the driver said yes to. One that is there already starts with what is on it.
    ownThere, agreedLines, ...sumOf('agreed', '{{step.agreed_lines}}'), either('comes_to', '{{step.own_there}}', '{{step.invoice.record.total}}', '{{step.agreed_rounded}}'), ...asNumber('to_invoice', '{{step.comes_to}}'), either('own_number', '{{step.own_there}}', '{{step.invoice.record.number}}', null),
    papersOf('papers', '{{step.pictures_kept}}'), known('paper_there', '{{step.papers}}'),
    object('thing', { id: '{{step.visit.record.id}}', title: TITLE, stage: '{{step.visit.record.stage}}', counts_as: '{{step.visit.record.counts_as}}', revision: REV, closed: '{{step.visit.record.archived}}', cancelled: '{{step.visit.record.cancelled}}', has: { own_invoice: '{{step.own_there}}', invoice_file: '{{step.paper_there}}' },
      text: '{{step.visit.record.wrong}}', question: '{{step.visit.record.question}}', waiting: '{{step.visit.record.waiting}}', agreed: '{{step.visit.record.agreed}}', facts: '{{step.facts}}',
      marks: '{{step.marks}}', lines: '{{step.lines}}', lines_revision: '{{step.lines_revision}}', pictures: '{{step.pictures}}', offers: '{{step.quotations}}', story: '{{step.story}}',
      before: { visits: '{{step.earlier}}', lines: '{{step.earlier_lines}}' }, values: { next_due: '{{step.next_due}}', bill_to: '{{step.visit.record.customer_name}}', invoice_total: '{{step.to_invoice}}', invoice_number: '{{step.own_number}}' },
      money: { currency: '{{step.rates.record.currency}}', tax: TAX, taxes: '{{step.taxes}}', mailbox: '{{step.rates.record.mailbox}}' } })],
  output: [{ type: 'json', source: 'step.thing' }],
});
const ownerCar = recipe({
  id: 'show-car-visit', pack: SLUG, name: 'One car’s visit', tags: ['shop', 'cars', 'vehicles', 'repairs', 'customers', 'history'], depends_on: DEPENDS,
  description: 'It shows one car’s whole visit: what is wrong, what the inspection found, the work and parts with prices, the quotations sent and answered, and who did what, newest first.',
  variables: { id: { ...ID, help: 'The visit’s id, from “Cars in the shop”.' } },
  steps: [...theVisit, plateAndCar('title'), ...wholeVisit, ...story,
    // The store keeps four decimals ("72.6000"). The owner reads €72.60 and 1.5 hours, and nothing where there is no price yet.
    ...amountsRead('lines_money', '{{step.lines}}', ['total', 'tax']), { id: 'lines_read', transform: 'map', array: '{{step.lines_money}}', expression: { id: '{{item.id}}', what: '{{item.what}}', kind: '{{item.kind}}', hours: '{{item.hours | number}}', quantity: '{{item.quantity | number}}', total: '{{item.total_read}}', tax: '{{item.tax_read}}', state: '{{item.state}}' } },
    ...amountsRead('offers_money', '{{step.quotations}}', ['total', 'chosen_total'], { currency_field: 'currency' }), { id: 'offers_read', transform: 'map', array: '{{step.offers_money}}', expression: { id: '{{item.id}}', version: '{{item.version}}', state: '{{item.state}}', total: '{{item.total_read}}', chosen_total: '{{item.chosen_total_read}}',
      answered_by: '{{item.answered_by}}', valid_until: '{{item.valid_until}}' } },
    { id: 'card', transform: 'to_summary', fields: [{ label: 'Car', value: TITLE }, { label: 'Stage', value: '{{step.visit.record.stage}}' }, { label: 'What is wrong', value: '{{step.visit.record.wrong}}' },
      { label: 'Driver', value: '{{step.visit.record.customer_name}}' }, { label: 'Phone', value: '{{step.visit.record.customer_phone}}' }, { label: 'Promised', value: '{{step.visit.record.promised_on}}' },
      { label: 'Agreed', value: '{{step.visit.record.agreed_total:currency}}', ...OURS }, { label: 'Invoice', value: '{{step.invoiced.name}}' }, ...[['Invoiced', 'of'], ['Tax on the invoice', 'of_tax']].map(([label, amount]) => ({ label, value: `{{step.invoiced.${amount}:currency}}`, currency: '{{step.invoice.record.currency}}' })), { label: 'Next service', value: '{{step.visit.record.next_due}}' }, { label: 'Question', value: '{{step.visit.record.question}}' }] },
    { id: 'marks_table', transform: 'to_table', array: '{{step.marks}}', columns: [{ field: 'label', label: 'Point' }, { field: 'mark', label: 'Mark' }, { field: 'reading', label: 'Reading' }, { field: 'note', label: 'Note' }, { field: 'by', label: 'By' }, { field: 'id', label: 'Id' }] },
    { id: 'lines_table', transform: 'to_table', array: '{{step.lines_read}}', columns: [{ field: 'what', label: 'Work or part' }, { field: 'kind', label: 'Kind' }, { field: 'hours', label: 'Hours' }, { field: 'quantity', label: 'Quantity' },
      { field: 'total', label: 'Price with tax' }, { field: 'tax', label: 'Tax in it' }, { field: 'state', label: 'State' }, { field: 'id', label: 'Id' }] },
    { id: 'offers_table', transform: 'to_table', array: '{{step.offers_read}}', columns: [{ field: 'version', label: 'Version' }, { field: 'state', label: 'State' }, { field: 'total', label: 'Total' }, { field: 'chosen_total', label: 'Said yes to' },
      { field: 'answered_by', label: 'Answered by' }, { field: 'valid_until', label: 'Valid until' }, { field: 'id', label: 'Id' }] },
    { id: 'story_table', transform: 'to_table', array: '{{step.story}}', columns: [{ field: 'at', label: 'When', format: 'relative' }, { field: 'who', label: 'Who' }, { field: 'what', label: 'What' }, { field: 'id', label: 'Line' }] }],
  output: [{ type: 'summary', source: 'step.card' }, { type: 'table', source: 'step.marks_table', label: 'Inspection' }, { type: 'table', source: 'step.lines_table', label: 'Work and parts' },
    { type: 'table', source: 'step.offers_table', label: 'Quotations' }, { type: 'table', source: 'step.story_table', label: 'What happened' }],
});

/* ── Receive, inspect, take pictures ──────────────────────────────────────────────────────────────────────────────── */

const receiveCar = recipe({
  id: 'receive-car', pack: SLUG, name: 'Receive a car', tags: ['staff', 'shop', 'reception'], depends_on: DEPENDS,
  description: 'Only for the shop app: it opens a visit for a car that came in, with the car, its driver, what is wrong and when it is promised. The car then waits for inspection.',
  variables: { tap: TAP, link: LINK, ...DETAILS, wrong: needed(DETAILS.wrong) },
  steps: [...staff, tapped, linkGiven, ...typedDetails,
    ...complete('{{step.plate_typed}}', '{{config.car}}', '{{config.customer_name}}', '{{config.customer_phone}}', '{{config.wrong}}'),
    fresh('visit', C('visit.get'), { id: '{{config.tap}}' }), { id: 'already', transform: 'compare', left: '{{step.visit.record}}', operator: 'is_not_null' }, ...printOf('{{step.plate_typed}}'),
    ...asNumber('miles', '{{step.typed_mileage}}'), either('promised', '{{config.promised_on}}', '{{config.promised_on}}', null),
    { id: 'opened', op: C('visit.batch'), skip_when: '{{step.already}} equal true', args: { ops: [{ entity: 'visit', action: 'create', args: { id: '{{config.tap}}', values: {
      plate: '{{step.plate_typed}}', plate_print: '{{step.plate_print}}', ...Object.fromEntries(TEXTS.slice(1).map((f) => [f, `{{config.${f}}}`])), mileage: '{{step.miles}}', promised_on: '{{step.promised}}', deposit: '{{step.typed_deposit}}',
      stage: 'received', counts_as: 'received', ...BY, last_change: 'Received the car', question: '', archived: false, waiting: false, cancelled: false } } }, linkOp('{{config.tap}}')] } },
    first('after', '{{step.opened.results.0.record}}', '{{step.visit.record}}'), orElse('title', '{{step.after.plate}}', '{{step.after.car}}'),
    logged({ key: `${SLUG}-{{step.after.id}}-r{{step.after._record.revision}}`, from: 'step.after', industry: SLUG, thing: '{{step.after.id}}', title: TITLE, what: '{{step.after.last_change}}' }),
    object('answer', { done: true, already: '{{step.already}}', id: '{{step.after.id}}', revision: '{{step.after._record.revision}}', stage: '{{step.after.stage}}', say: `${TITLE} is in.` })],
  output: ANSWER,
});

const MARKS = { ok: 'OK', soon: 'soon', now: 'now' };
const saveCheck = recipe({
  id: 'save-check', pack: SLUG, name: 'Save a check', tags: ['staff', 'shop', 'inspection'], depends_on: DEPENDS,
  description: 'Only for the shop app: it records one point of a car’s inspection as OK, soon or now, with a note and a reading. Two people can inspect one car at once; if both mark the same point, the second one is told.',
  variables: {
    id: ID, seen: { ...SEEN, optional: true, help: 'The version of this point on the screen. Leave it out when the point had no mark.' },
    checklist: { label: 'Checklist', type: 'string', default: 'inspection' }, point: { label: 'Point', type: 'string' },
    label: { label: 'Point, as the shop calls it', type: 'string', default: '' }, group: { label: 'Group', type: 'string', default: '' },
    mark: { label: 'Mark', type: 'string', default: '', help: 'ok, soon or now. Empty takes the mark off.' },
    note: { label: 'Note', type: 'long_text', default: '' }, reading: { label: 'Reading', type: 'string', default: '', help: 'Such as 3 mm or 12.4 V.' },
  },
  steps: [...staff, ...theVisit, stillHere,
    { id: 'mark_ok', transform: 'compare', left: '{{config.mark}}', operator: 'in', right: ['', 'ok', 'soon', 'now'] }, guard('mark_check', '{{step.mark_ok}} equal false', 'A point is OK, soon or now.'),
    guard('point_needed', '{{config.point}} is_empty', 'Say which point this is.'), orElse('label', '{{config.label}}', '{{config.point}}'),
    fresh('found', C('check.search'), { filters: { visit_ref: VISIT_REF, checklist: '{{config.checklist}}', point: '{{config.point}}' }, limit: 1 }), first('was', '{{step.found.records.0}}', null),
    { id: 'marked_before', transform: 'compare', left: '{{step.was}}', operator: 'is_not_null' }, { id: 'new_point', transform: 'not', input: '{{step.marked_before}}' },
    all('already', '{{step.marked_before}} equal true', '{{step.was.mark}} equal {{config.mark}}', '{{step.was.note}} equal {{config.note}}', '{{step.was.reading}} equal {{config.reading}}'),
    all('beaten', '{{step.marked_before}} equal true', '{{step.already}} equal false', '{{config.seen}} not_equal {{step.was._record.revision}}'),
    { id: 'was_marked', transform: 'switch', input: '{{step.was.mark}}', cases: MARKS, default: 'without a mark' },
    object('refused', { done: false, why: 'first', who: '{{step.was.changed_by}}', what: '{{step.was.label}}: {{step.was_marked}}', at: '{{step.was._record.updated_at}}', id: '{{step.was.id}}', revision: '{{step.was._record.revision}}',
      mark: '{{step.was.mark}}', note: '{{step.was.note}}', reading: '{{step.was.reading}}', say: '{{step.was.changed_by}} marked “{{step.was.label}}” first: {{step.was_marked}}.' },
    { skip_when: '{{step.beaten}} equal false', stop_when: '{{step.beaten}} equal true' }),
    { id: 'made', op: C('check.create'), skip_when: '{{step.marked_before}} equal true', args: { values: { visit_ref: VISIT_REF, checklist: '{{config.checklist}}', point: '{{config.point}}', label: '{{step.label}}',
      group: '{{config.group}}', mark: '{{config.mark}}', note: '{{config.note}}', reading: '{{config.reading}}', ...BY } } },
    any('no_change', '{{step.new_point}} equal true', '{{step.already}} equal true'),
    { id: 'changed', op: C('check.update'), skip_when: '{{step.no_change}} equal true', args: { id: '{{step.was.id}}', expected_version: VERSION, expected_revision: '{{step.was._record.revision}}',
      set: { label: '{{step.label}}', group: '{{config.group}}', mark: '{{config.mark}}', note: '{{config.note}}', reading: '{{config.reading}}', ...BY }, unset: [] } },
    first('after', '{{step.made.record}}', '{{step.changed.record}}', '{{step.was}}'), title,
    { id: 'after_marked', transform: 'switch', input: '{{step.after.mark}}', cases: MARKS, default: 'mark taken off' },
    // A first OK without a note gets no line of its own: twenty of them would hide what needs work.
    all('plain_ok', '{{step.new_point}} equal true', '{{step.after.mark}} equal ok', '{{step.after.note}} is_empty'), any('no_line', '{{step.plain_ok}} equal true', '{{step.already}} equal true'),
    logged({ key: `${SLUG}-check-{{step.after.id}}-r{{step.after._record.revision}}`, from: 'step.after', industry: SLUG, thing: '{{step.visit.record.id}}', title: TITLE, what: '{{step.after.label}}: {{step.after_marked}}', skip_when: '{{step.no_line}} equal true' }),
    object('answer', { done: true, already: '{{step.already}}', id: '{{step.after.id}}', revision: '{{step.after._record.revision}}', mark: '{{step.after.mark}}', note: '{{step.after.note}}', reading: '{{step.after.reading}}', say: '{{step.after.label}}: {{step.after_marked}}.' })],
  output: ANSWER,
});

const addPicture = recipe({
  id: 'add-car-picture', pack: SLUG, name: 'Add a picture of a car', tags: ['staff', 'shop', 'photos'], depends_on: DEPENDS,
  description: 'Only for the shop app: it records a photo or a video the app has just saved in the shop’s folder, or a page of the shop’s own invoice, which may be a PDF. It keeps the file’s name and fingerprint, what it shows and who took it. The file itself stays in that folder.',
  variables: {
    id: ID, picture: { label: 'Picture', type: 'string', help: 'The id the phone gave it.' }, file: { label: 'File', type: 'string', help: 'Its name in the shop’s folder.' },
    fingerprint: { label: 'Fingerprint', type: 'string', help: 'It tells the file from any changed copy.' }, kind: { label: 'Kind', type: 'enum', options: ['photo', 'video', 'pdf'], default: 'photo' },
    of: { label: 'What it shows', type: 'string', default: '', help: `The checklist and point, such as “inspection/Front pads”, “reception”, or “${PAPER}” for the shop’s own.` },
    caption: { label: 'Caption', type: 'string', default: '' }, bytes: { label: 'Size', type: 'number', optional: true }, seconds: { label: 'Length', type: 'number', optional: true },
    shown: { label: 'The driver may see it', type: 'boolean', default: true },
  },
  steps: [...staff, ...theVisit, pictureStays('{{config.of}}'), is('of_paper', '{{config.of}}', PAPER), fresh('invoice', C('invoice.get'), { id: '{{step.visit.record.id}}' }, { skip_when: '{{step.of_paper}} equal false' }), ownThere,
    refuse('paper_of', 'The invoice this belongs to was taken off the car again.', '{{step.of_paper}} equal true', '{{step.own_there}} equal false'), refuse('pdf_of', 'Only an invoice can be a PDF.', '{{config.kind}} equal pdf', '{{step.of_paper}} equal false'),
    any('incomplete', '{{config.picture}} is_empty', '{{config.file}} is_empty'), guard('file_needed', '{{step.incomplete}} equal true', 'The app saves the file and names it first. This one came without a name.'),
    { id: 'print_length', transform: 'string_length', input: '{{config.fingerprint}}' }, guard('print_needed', '{{step.print_length}} not_equal 64', 'The file’s fingerprint is missing, so a changed copy could not be noticed.'),
    fresh('found', C('picture.get'), { id: '{{config.picture}}' }), { id: 'already', transform: 'compare', left: '{{step.found.record}}', operator: 'is_not_null' },
    all('taken', '{{step.already}} equal true', '{{step.found.record.fingerprint}} not_equal {{config.fingerprint}}'), guard('taken_check', '{{step.taken}} equal true', 'Another picture already has this id.'),
    filled('sizes', { bytes: ['{{config.bytes}}'], seconds: ['{{config.seconds}}'] }),
    { id: 'made', op: C('picture.create'), skip_when: '{{step.already}} equal true', args: { id: '{{config.picture}}', values: { visit_ref: VISIT_REF, file: '{{config.file}}', fingerprint: '{{config.fingerprint}}', kind: '{{config.kind}}',
      of: '{{config.of}}', caption: '{{config.caption}}', taken_by: '{{step.person.record.name}}', ...BY, bytes: '{{step.sizes.bytes}}', seconds: '{{step.sizes.seconds}}', shown: '{{config.shown}}', gone: false } } },
    first('after', '{{step.made.record}}', '{{step.found.record}}'),
    object('answer', { done: true, already: '{{step.already}}', id: '{{step.after.id}}', file: '{{step.after.file}}', revision: '{{step.after._record.revision}}', say: 'The picture is saved.' })],
  output: ANSWER,
});
const changePicture = recipe({
  id: 'change-car-picture', pack: SLUG, name: 'Change a picture of a car', tags: ['staff', 'shop', 'photos'], depends_on: DEPENDS,
  description: 'Only for the shop app: it changes a picture’s caption, whether the driver may see it, or takes it off the car. The app then deletes its file. A picture the driver was sent with a quotation stays, because what was sent never changes. A page of the shop’s own invoice can still be changed when the car is gone.',
  variables: {
    id: ID, picture: { label: 'Picture', type: 'string' }, seen: { ...SEEN, help: 'The version of this picture on the screen.' }, caption: { label: 'Caption', type: 'string', optional: true },
    shown: { label: 'The driver may see it', type: 'boolean', optional: true }, remove: { label: 'Take it off', type: 'boolean', default: false },
  },
  steps: [...staff, ...theVisit,
    fresh('found', C('picture.get'), { id: '{{config.picture}}' }), pictureStays('{{step.found.record.of}}'), guard('picture_there', `{{step.found.record.visit_ref}} not_equal ${VISIT_REF}`, 'This picture is not one of this car’s.'),
    first('caption_now', '{{config.caption}}', '{{step.found.record.caption}}'), first('shown_now', '{{config.shown}}', '{{step.found.record.shown}}'),
    any('gone', '{{config.remove}} equal true', '{{step.found.record.gone}} equal true'),
    all('already', '{{step.caption_now}} equal {{step.found.record.caption}}', '{{step.shown_now}} equal {{step.found.record.shown}}', '{{step.gone}} equal {{step.found.record.gone}}'),
    all('beaten', '{{step.already}} equal false', '{{config.seen}} not_equal {{step.found.record._record.revision}}'),
    object('refused', { done: false, why: 'first', who: '{{step.found.record.changed_by}}', what: 'Changed this picture', at: '{{step.found.record._record.updated_at}}', id: '{{step.found.record.id}}', revision: '{{step.found.record._record.revision}}',
      say: '{{step.found.record.changed_by}} changed this picture first.' }, { skip_when: '{{step.beaten}} equal false', stop_when: '{{step.beaten}} equal true' }),
    all('takes_off', '{{step.gone}} equal true', '{{step.found.record.gone}} equal false'),
    fresh('versions', C('quotation.search'), { filters: { visit_ref: VISIT_REF }, limit: 50 }, { skip_when: '{{step.takes_off}} equal false' }), { id: 'sent_with', transform: 'find', array: '{{step.versions.records}}', field: 'shown', operator: 'contains', value: '{{step.found.record.id}}' },
    guard('not_sent', '{{step.sent_with}} is_not_null', 'The driver was sent this picture with a quotation, so it stays with this visit. You can still hide it, and the next quotation goes without it.'),
    { id: 'saved', op: C('picture.update'), skip_when: '{{step.already}} equal true', args: { id: '{{step.found.record.id}}', expected_version: VERSION, expected_revision: '{{step.found.record._record.revision}}',
      set: { caption: '{{step.caption_now}}', shown: '{{step.shown_now}}', gone: '{{step.gone}}', ...BY }, unset: [] } },
    first('after', '{{step.saved.record}}', '{{step.found.record}}'), title,
    all('hidden', '{{step.shown_now}} equal false', '{{step.found.record.shown}} equal true'), all('let_see', '{{step.shown_now}} equal true', '{{step.found.record.shown}} equal false'),
    is('of_paper', '{{step.found.record.of}}', PAPER), either('noun', '{{step.of_paper}}', 'a page of the invoice', 'a picture'),
    { id: 'did', transform: 'filter', array: [{ is: '{{step.takes_off}}', what: 'Took {{step.noun}} off' }, { is: '{{step.hidden}}', what: 'Hid {{step.noun}} from the driver' }, { is: '{{step.let_see}}', what: 'Let the driver see {{step.noun}}' }, { is: true, what: 'Wrote what {{step.noun}} shows' }],
      field: 'is', operator: 'equal', value: true },
    logged({ key: `${SLUG}-picture-{{step.after.id}}-r{{step.after._record.revision}}`, from: 'step.after', industry: SLUG, thing: '{{step.visit.record.id}}', title: TITLE, what: '{{step.did.0.what}}', skip_when: '{{step.already}} equal true' }),
    object('answer', { done: true, already: '{{step.already}}', id: '{{step.after.id}}', file: '{{step.after.file}}', gone: '{{step.after.gone}}', revision: '{{step.after._record.revision}}', say: 'Saved.' })],
  output: ANSWER,
});

/* ── Work and parts ───────────────────────────────────────────────────────────────────────────────────────────────── */

const DO = { keep: 'as it is', ordered: 'ordered', done: 'done', returned: 'returned', kept: 'kept', removed: 'removed' };
const LINE_FIELDS = ['what', 'words', 'part', 'hours', 'quantity', 'price', 'promised_on'];
/** A line keeps the tax it was priced with, so nothing sent or agreed to changes when the shop's tax does. */
const MONEY_OF_LINE = { total: '{{step.money.total}}', tax: '{{step.money.tax}}', tax_percent: '{{step.tax_now.percent}}' };
const saveLine = recipe({
  id: 'save-line', pack: SLUG, name: 'Save a line of work or parts', tags: ['staff', 'shop', 'quotation'], depends_on: DEPENDS,
  description: 'Only for the shop app: it adds or changes one line of work or one part, priced with the shop’s rates. A line the driver said yes to keeps its price; a changed line has to be sent again before a yes counts.',
  variables: {
    id: ID, seen: { ...SEEN, optional: true, help: 'The version of this line on the screen. Leave it out for a new line.' },
    line: { label: 'Line', type: 'string', default: '', help: 'Leave it empty to add one.' }, tap: { ...TAP, default: '' },
    kind: { label: 'Kind', type: 'enum', options: ['work', 'part'], default: 'work' }, what: { label: 'What', type: 'string', default: '' },
    words: { label: 'In the driver’s words', type: 'long_text', default: '' }, part: { label: 'Part number', type: 'string', default: '' },
    hours: { label: 'Hours', type: 'number', optional: true }, quantity: { label: 'Quantity', type: 'number', optional: true },
    price: { label: 'Price', type: 'number', optional: true, help: 'For one hour or one part. Work takes the shop’s hourly rate when this is empty. A price without hours is for the whole job.' },
    promised_on: { label: 'Ready on', type: 'date', optional: true }, check: { label: 'From the check', type: 'string', default: '', help: 'The inspected point that asks for this.' },
    clear: CLEAR, do: { label: 'What happened to it', type: 'enum', options: Object.values(DO), default: DO.keep },
  },
  steps: [...staff, ...theVisit, stillHere, rates,
    orElse('line_id', '{{config.line}}', 'l-{{config.tap}}'), all('no_id', '{{config.line}} is_empty', '{{config.tap}} is_empty'), guard('tap_needed', '{{step.no_id}} equal true', 'The app gives each new line an id of its own, and this one came without it.'),
    fresh('line', C('line.get'), { id: '{{step.line_id}}' }), { id: 'is_new', transform: 'compare', left: '{{step.line.record}}', operator: 'is_null' },
    all('lost', '{{step.is_new}} equal true', '{{config.line}} is_not_empty'), all('other_car', '{{step.is_new}} equal false', `{{step.line.record.visit_ref}} not_equal ${VISIT_REF}`),
    any('not_here', '{{step.lost}} equal true', '{{step.other_car}} equal true'), guard('line_there', '{{step.not_here}} equal true', 'This line is not on this car.'),
    // What may happen to a line depends on what has become of it.
    { id: 'repeat', transform: 'compare', left: '{{step.line.record.state}}', operator: 'equal', right: '{{config.do}}' },
    { id: 'may', transform: 'switch', input: '{{config.do}}', cases: { [DO.keep]: ['open', 'offered'], [DO.removed]: ['open', 'offered'], [DO.ordered]: ['accepted'], [DO.done]: ['accepted', 'ordered'], [DO.returned]: ['ordered'], [DO.kept]: ['ordered'] }, default: [] },
    { id: 'state_fits', transform: 'compare', left: '{{step.line.record.state}}', operator: 'in', right: '{{step.may}}' }, any('allowed', '{{step.is_new}} equal true', '{{step.state_fits}} equal true', '{{step.repeat}} equal true'),
    is('keeps', '{{config.do}}', DO.keep), all('locked', '{{step.allowed}} equal false', '{{step.keeps}} equal true'), guard('line_open', '{{step.locked}} equal true', 'The driver has already answered this line, so it stays as it is. Add a new line for anything more.'),
    guard('line_ready', '{{step.allowed}} equal false', 'A line is ordered or done once the driver has said yes to it, and only an ordered part goes back or stays with the shop.'),
    // Each value is the one just typed, or else the one the line has. Work goes by its hours, at the shop's hourly rate unless it has a price of its own.
    // A price without hours is for the whole job, and with neither there is no price yet.
    ...numbers({ typed_hours: ['{{config.hours}}'], typed_quantity: ['{{config.quantity}}'], typed_price: ['{{config.price}}'] }, 'Write hours, quantities and prices as numbers, such as 1.5 or 12.50.'),
    either('kind', '{{step.is_new}}', '{{config.kind}}', '{{step.line.record.kind}}'), is('is_work', '{{step.kind}}', 'work'), filled('was', Object.fromEntries(LINE_FIELDS.map((f) => [f, [`{{step.line.record.${f}}}`]]))), stays('{{step.was}}'),
    first('hours_said', '{{step.typed_hours}}', '{{step.stays.hours}}'), either('hours_now', '{{step.is_work}}', '{{step.hours_said}}', null), either('usual_price', '{{step.hours_now}}', '{{step.rates.record.hourly_rate}}', null),
    filled('usual', { quantity: ['{{step.stays.quantity}}', '1'], price: ['{{step.stays.price}}', '{{step.usual_price}}'] }),
    filled('next', { what: ['{{config.what}}', '{{step.stays.what}}'], words: ['{{config.words}}', '{{step.stays.words}}'], part: ['{{config.part}}', '{{step.stays.part}}'], hours: ['{{step.hours_now}}'],
      quantity: ['{{step.typed_quantity}}', '{{step.usual.quantity}}'], price: ['{{step.typed_price}}', '{{step.usual.price}}'], promised_on: ['{{config.promised_on}}', '{{step.stays.promised_on}}'] }),
    guard('what_needed', '{{step.next.what}} is_empty', 'Write what the work or the part is.'),
    first('units', '{{step.next.hours}}', '{{step.next.quantity}}'),
    ...carTax, either('tax_now', '{{step.is_work}}', { percent: '{{step.car_tax.on_work}}', usual: '{{step.usual_tax.on_work}}' }, { percent: '{{step.car_tax.on_parts}}', usual: '{{step.usual_tax.on_parts}}' }),
    // A price that includes tax has the shop's usual one in it, whatever this car pays.
    { id: 'within', transform: 'switch', input: '{{step.rates.record.prices}}', cases: { [PRICES.inside]: '{{step.tax_now.usual}}' }, default: 0 },
    priced('worked_out', { units: '{{step.units}}', price: '{{step.next.price}}', percent: '{{step.tax_now.percent}}', within: '{{step.within}}' }), either('money', '{{step.next.price}}', '{{step.worked_out}}', { total: null, tax: null }),
    // Also when only the shop's tax has changed since, saving it again prices it again.
    all('unchanged', '{{step.is_new}} equal false', '{{step.keeps}} equal true', ...LINE_FIELDS.map((f) => `{{step.next.${f}}} equal {{step.was.${f}}}`), ...['total', 'tax'].map((f) => `{{step.money.exact.${f}}} equal {{step.line.record.${f}}}`)),
    any('already', '{{step.unchanged}} equal true', '{{step.repeat}} equal true'),
    all('beaten', '{{step.is_new}} equal false', '{{step.already}} equal false', '{{config.seen}} not_equal {{step.line.record._record.revision}}'),
    object('refused', { done: false, why: 'first', who: '{{step.line.record.changed_by}}', what: '{{step.line.record.what}}', at: '{{step.line.record._record.updated_at}}', id: '{{step.line.record.id}}', revision: '{{step.line.record._record.revision}}',
      say: '{{step.line.record.changed_by}} changed “{{step.line.record.what}}” first.' }, { skip_when: '{{step.beaten}} equal false', stop_when: '{{step.beaten}} equal true' }),
    known('has_check', '{{config.check}}'), either('check_ref', '{{step.has_check}}', 'check/{{config.check}}', null),
    { id: 'made', op: C('line.create'), skip_when: '{{step.is_new}} equal false', args: { id: '{{step.line_id}}', values: { visit_ref: VISIT_REF, check_ref: '{{step.check_ref}}', kind: '{{step.kind}}', ...Object.fromEntries(LINE_FIELDS.map((f) => [f, `{{step.next.${f}}}`])),
      ...MONEY_OF_LINE, plate: '{{step.visit.record.plate}}', plate_print: '{{step.visit.record.plate_print}}', car: '{{step.visit.record.car}}', state: 'open', ...BY } } },
    // What the driver said yes to is only moved on: its words and its price stay what they were, whatever comes along and whatever the shop asks by now.
    either('set', '{{step.keeps}}', { ...Object.fromEntries(LINE_FIELDS.map((f) => [f, `{{step.next.${f}}}`])), ...MONEY_OF_LINE, state: 'open', ...BY }, { state: '{{config.do}}', ...BY }), any('no_change', '{{step.is_new}} equal true', '{{step.already}} equal true'),
    { id: 'changed', op: C('line.update'), skip_when: '{{step.no_change}} equal true', args: { id: '{{step.line_id}}', expected_version: VERSION, expected_revision: '{{step.line.record._record.revision}}',
      set: '{{step.set}}', unset: [] } },
    first('after', '{{step.made.record}}', '{{step.changed.record}}', '{{step.line.record}}'), title,
    { id: 'verb', transform: 'switch', input: '{{config.do}}', cases: { [DO.removed]: 'Took out', [DO.ordered]: 'Ordered', [DO.done]: 'Finished', [DO.returned]: 'Sent back', [DO.kept]: 'Kept' }, default: 'Wrote' },
    logged({ key: `${SLUG}-line-{{step.after.id}}-r{{step.after._record.revision}}`, from: 'step.after', industry: SLUG, thing: '{{step.visit.record.id}}', title: TITLE, what: '{{step.verb}} “{{step.after.what}}”', skip_when: '{{step.already}} equal true' }),
    object('answer', { done: true, already: '{{step.already}}', id: '{{step.after.id}}', revision: '{{step.after._record.revision}}', state: '{{step.after.state}}', total: '{{step.after.total}}', say: '{{step.verb}} “{{step.after.what}}”.' })],
  output: ANSWER,
});

const PERCENT = { type: 'number', optional: true }, TAX_SAID = 'Set the tax for this car to {{step.percents}}{{step.usually}}';
/** The lines the car's tax makes another, of those that have a price and one of these states. */
const taxMoves = (id, states) => ({ id, transform: 'filter', array: '{{step.again}}', conditions: [{ field: 'state', operator: 'in', value: states }, { field: 'price', operator: 'is_not_null' }, { field: 'now.moved', operator: 'greater', value: 0 }] });
const setTax = recipe({
  id: 'set-car-tax', pack: SLUG, name: 'Set the tax for one car', tags: ['staff', 'shop', 'quotation', 'tax'], depends_on: DEPENDS,
  description: 'Only for the shop app: it sets another tax for one car than the shop’s usual, such as 0 for a driver who pays none, and works out again what the driver has not answered yet. That has to be sent again before a yes counts. What they said yes to stays as it was agreed.',
  variables: {
    id: ID, seen: SEEN, tax: { label: 'Tax, in percent', ...PERCENT, help: 'On work and on parts. The shop’s usual where this is empty.' },
    work_tax: { label: 'Tax on work, in percent', ...PERCENT, help: 'Only if it is another than on parts.' }, parts_tax: { label: 'Tax on parts, in percent', ...PERCENT, help: 'Only if it is another than on work.' },
  },
  steps: [...staff, ...theVisit, stillHere, rates, usualTax,
    ...numbers({ typed_tax: ['{{config.tax}}'], typed_work_tax: ['{{config.work_tax}}'], typed_parts_tax: ['{{config.parts_tax}}'] }, 'Write the tax as a percentage, such as 9.5, or 0 where there is none.'),
    filled('said', { on_work: ['{{step.typed_work_tax}}', '{{step.typed_tax}}'], on_parts: ['{{step.typed_parts_tax}}', '{{step.typed_tax}}'] }), filled('meant', { on_work: ['{{step.said.on_work}}', '{{step.usual_tax.on_work}}'], on_parts: ['{{step.said.on_parts}}', '{{step.usual_tax.on_parts}}'] }),
    { id: 'work_n', transform: 'to_number', input: '{{step.meant.on_work}}' }, { id: 'parts_n', transform: 'to_number', input: '{{step.meant.on_parts}}' },
    any('tax_off', '{{step.work_n}} greater 100', '{{step.parts_n}} greater 100'), guard('tax_check', '{{step.tax_off}} equal true', 'Tax is a percentage between 0 and 100. Write 0 where there is none.'),
    // A car that has the usual on both has no tax of its own, so it goes on following the shop's rates.
    all('as_usual', '{{step.work_n}} equal {{step.usual_tax.on_work}}', '{{step.parts_n}} equal {{step.usual_tax.on_parts}}'), either('own', '{{step.as_usual}}', { on_work: null, on_parts: null }, { on_work: '{{step.work_n}}', on_parts: '{{step.parts_n}}' }),
    all('same_tax', '{{step.own.on_work}} equal {{step.visit.record.tax_percent}}', '{{step.own.on_parts}} equal {{step.visit.record.parts_tax_percent}}'),
    // Every line is worked out again as if it were saved now. Of those that come to something else, the driver has not answered some, and the others keep what was agreed to.
    fresh('lines_found', C('line.search'), { filters: { visit_ref: VISIT_REF }, sort: '_record.created_at', limit: 200 }), is('inside', '{{step.rates.record.prices}}', PRICES.inside), either('within', '{{step.inside}}', '{{step.usual_tax}}', { on_work: 0, on_parts: 0 }),
    { id: 'with_tax', transform: 'enrich_by', array: '{{step.lines_found.records}}', key: 'kind', with: [{ kind: 'work', percent: '{{step.work_n}}', within: '{{step.within.on_work}}' }, { kind: 'part', percent: '{{step.parts_n}}', within: '{{step.within.on_parts}}' }], fields: { percent: 'percent', within: 'within' } },
    { id: 'with_units', transform: 'map', array: '{{step.with_tax}}', expression: { $concat: { parts: ['{{item.hours}}'], fallback: '{{item.quantity}}' } }, output_field: 'units' }, pricedAgain('again', '{{step.with_units}}'),
    taxMoves('to_change', ['open', 'offered']), taxMoves('agreed_before', ['accepted', 'ordered', 'done']),
    all('already', '{{step.same_tax}} equal true', '{{step.to_change}} is_empty'), ...someoneFirst, title,
    is('one_for_all', '{{step.work_n}}', '{{step.parts_n}}'), either('percents', '{{step.one_for_all}}', '{{step.work_n}}%', '{{step.work_n}}% on work and {{step.parts_n}}% on parts'), either('usually', '{{step.as_usual}}', ', as usual', ''),
    any('some_agreed', '{{step.agreed_before}} is_not_empty'), either('besides', '{{step.some_agreed}}', ' What the driver said yes to stays as it was agreed.', ''),
    ops('line', 'line_ops', '{{step.to_change}}', { total: '{{item.now.total}}', tax: '{{item.now.tax}}', tax_percent: '{{item.percent}}', state: 'open', ...BY }),
    // The car may have this tax already and a line not: one that was saved at the same moment, or before the shop's rates changed. Then only lines change, since the store refuses a change that changes nothing.
    either('main_ops', '{{step.same_tax}}', [], [visitOp({ tax_percent: '{{step.own.on_work}}', parts_tax_percent: '{{step.own.on_parts}}', ...BY, last_change: TAX_SAID })]),
    { id: 'ops', transform: 'flatten', array: ['{{step.main_ops}}', '{{step.line_ops}}'] }, { id: 'saved', op: C('visit.batch'), skip_when: '{{step.already}} equal true', args: { ops: '{{step.ops}}' } },
    logged({ key: `${SLUG}-{{step.saved.results.0.record.id}}-r{{step.saved.results.0.record._record.revision}}-tax`, from: 'step.saved.results.0.record', industry: SLUG, thing: '{{step.visit.record.id}}', title: TITLE, what: TAX_SAID, skip_when: '{{step.already}} equal true' }),
    either('after', '{{step.same_tax}}', '{{step.visit.record}}', '{{step.saved.results.0.record}}'),
    object('answer', { done: true, already: '{{step.already}}', id: '{{step.after.id}}', revision: '{{step.after._record.revision}}', stage: '{{step.after.stage}}', say: 'The tax for this car is now {{step.percents}}{{step.usually}}.{{step.besides}}' })],
  output: ANSWER,
});

const customerWords = recipe({
  id: 'put-in-customer-words', pack: SLUG, name: 'Put it in the driver’s words', tags: ['staff', 'shop', 'quotation', 'ai'], depends_on: DEPENDS, budget_ms: 60000,
  description: 'Only for the shop app: an AI writes one plain sentence for each line that has no words for the driver yet, from the mechanic’s note. It writes no prices. The front desk reads them before sending.',
  variables: { id: ID },
  steps: [...staff, ...theVisit, stillHere,
    fresh('lines_found', C('line.search'), { filters: { visit_ref: VISIT_REF, state: 'open' }, sort: '_record.created_at', limit: 50 }),
    { id: 'wordless', transform: 'filter', array: '{{step.lines_found.records}}', field: 'words', operator: 'is_empty' },
    object('refused', { done: true, already: true, count: 0, say: 'Every line has words for the driver.' }, { skip_when: '{{step.wordless}} is_not_empty', stop_when: '{{step.wordless}} is_empty' }),
    fresh('checks_found', C('check.search'), { filters: { visit_ref: VISIT_REF }, limit: 200 }),
    { id: 'notes', transform: 'map', array: '{{step.checks_found.records}}', expression: { ref: 'check/{{item.id}}', note: '{{item.note}}', reading: '{{item.reading}}', label: '{{item.label}}' } },
    { id: 'noted', transform: 'enrich_by', array: '{{step.wordless}}', with: '{{step.notes}}', key: 'check_ref', with_key: 'ref', fields: { note: 'note', reading: 'reading', point: 'label' } },
    { id: 'to_write', transform: 'map', array: '{{step.noted}}', expression: { id: '{{item.id}}', kind: '{{item.kind}}', what: '{{item.what}}', point: '{{item.point}}', mechanic_note: '{{item.note}}', reading: '{{item.reading}}' } },
    { id: 'written', op: 'core.ai.rewrite', args: { 'llm.data': '{{step.to_write}}', 'llm.id_field': 'id', 'llm.style': 'one plain, friendly sentence for a driver who knows nothing about cars',
      'llm.instructions': 'Each item is one line of a repair quotation: work to do or a part to fit, the point that was inspected, what the mechanic noted and a reading. Write one sentence that says what is wrong and what the shop will do about it, in the language of that item’s “what” and note, whatever language the other items or this instruction are in. Write to the driver as “you”, and name nobody. Say why it matters only if the note says so. Never write a price, a time, a promise, or anything the item does not say.',
      'llm.model_hint': 'fast', 'llm.pii_fields': { what: 'content', mechanic_note: 'content' } } },
    { id: 'short', transform: 'map', array: '{{step.written}}', apply: 'truncate', field: 'rewritten', max_length: 600, suffix: '', output_field: 'rewritten' },
    { id: 'rows', transform: 'enrich_by', array: '{{step.short}}', with: '{{step.wordless}}', key: 'id', fields: { revision: '_record.revision' } },
    { id: 'usable', transform: 'filter', array: '{{step.rows}}', conditions: [{ field: 'rewritten', operator: 'is_not_empty' }, { field: 'revision', operator: 'is_not_null' }] }, count('usable_count', '{{step.usable}}'),
    guard('ai_answered', '{{step.usable_count}} equal 0', 'The AI wrote nothing usable. Try again, or write the words yourself.'),
    { id: 'word_ops', transform: 'map', array: '{{step.usable}}', expression: { entity: 'line', action: 'update', args: { id: '{{item.id}}', expected_version: VERSION, expected_revision: '{{item.revision}}', set: { words: '{{item.rewritten}}', ...BY } } } },
    { id: 'saved', op: C('visit.batch'), args: { ops: '{{step.word_ops}}' } },
    { id: 'word_keys', transform: 'map', array: '{{step.usable}}', expression: '{{item.id}}-r{{item.revision}}' }, { id: 'word_text', transform: 'json_stringify', input: '{{step.word_keys}}' }, { id: 'word_print', transform: 'sha256', input: '{{step.word_text}}' }, title,
    object('by_person', BY), logged({ key: `${SLUG}-words-{{step.word_print}}`, from: 'step.by_person', industry: SLUG, thing: '{{step.visit.record.id}}', title: TITLE, what: 'Had an AI write {{step.usable_count}} lines in the driver’s words' }),
    object('answer', { done: true, already: false, count: '{{step.usable_count}}', say: 'Read the words before you send them.' })],
  output: ANSWER,
});

/* ── The quotation and the answer ─────────────────────────────────────────────────────────────────────────────────── */

const SENT = { skip_when: '{{step.already}} equal true' };
const MONEY = '{{step.total:currency}}';
const sendQuotation = recipe({
  id: 'send-quotation', ...OURS, pack: SLUG, name: 'Send the quotation', tags: ['staff', 'shop', 'quotation'], depends_on: DEPENDS,
  description: 'Only for the shop app: it keeps the undecided work and parts, with their prices and the pictures chosen, as one version the driver can open and answer, and moves the car to “With the driver”. A later change is a new version at the same link.',
  variables: {
    id: ID, seen: SEEN, lines_seen: { label: 'The list on the screen', type: 'number', help: 'The version of all lines together, as “See a car” gives it. The app sends it, so no line goes out that this person has not seen.' }, tap: TAP, link: LINK,
    pictures: { label: 'Pictures to show', type: 'array', default: [], help: 'The ids of the pictures the driver sees with it.' },
    note: { label: 'A word to the driver', type: 'long_text', default: '' }, valid_until: { label: 'Valid until', type: 'date', optional: true },
  },
  steps: [...staff, ...theVisit, stillHere, rates, taxAdded, tapped, linkGiven, now, today,
    fresh('versions', C('quotation.search'), { filters: { visit_ref: VISIT_REF }, sort: '-number', limit: 50 }), { id: 'this_version', transform: 'find', array: '{{step.versions.records}}', field: 'id', operator: 'equal', value: 'q-{{config.tap}}' },
    { id: 'already', transform: 'compare', left: '{{step.this_version}}', operator: 'is_not_null' }, ...someoneFirst,
    fresh('lines_found', C('line.search'), { filters: { visit_ref: VISIT_REF }, sort: '_record.created_at', limit: 200 }),
    { id: 'to_send', transform: 'filter', array: '{{step.lines_found.records}}', field: 'state', operator: 'in', value: ['open', 'offered'] },
    ...linesVersion('lines_now'), { id: 'newest', transform: 'max_by', array: '{{step.lines_found.records}}', field: '_record.updated_at' }, all('lines_moved', '{{step.already}} equal false', '{{config.lines_seen}} not_equal {{step.lines_now}}'),
    object('refused_lines', { done: false, why: 'first', who: '{{step.newest.changed_by}}', what: '“{{step.newest.what}}” is not as it was on this screen', at: '{{step.newest._record.updated_at}}', id: '{{step.visit.record.id}}', revision: REV,
      say: '{{step.newest.changed_by}} changed “{{step.newest.what}}” first.' }, { skip_when: '{{step.lines_moved}} equal false', stop_when: '{{step.lines_moved}} equal true' }),
    // A tap sent again finds its lines sent, or answered by now: that is no reason to refuse it.
    { ...count('line_count', '{{step.to_send}}'), ...SENT }, { id: 'unpriced', transform: 'filter', array: '{{step.to_send}}', field: 'total', operator: 'is_null', ...SENT },
    guard('something', '{{step.line_count}} equal 0', 'There is nothing to send. Add work or a part first.'), guard('priced', '{{step.unpriced}} is_not_empty', 'Every line needs a price before it goes to the driver.'),
    guard('short_enough', '{{step.line_count}} greater 80', 'A quotation holds at most 80 lines.'),
    // What the driver reads: the words written for them, or else the line as the shop wrote it.
    { id: 'worded', transform: 'partition', array: '{{step.to_send}}', field: 'words', operator: 'is_not_empty' },
    ...['matched', 'unmatched'].map((side, i) => ({ id: `side_${i}`, transform: 'map', array: `{{step.worded.${side}}}`, expression: { id: '{{item.id}}', at: '{{item._record.created_at}}', kind: '{{item.kind}}', what: i === 0 ? '{{item.words}}' : '{{item.what}}',
      hours: '{{item.hours}}', quantity: '{{item.quantity}}', price: '{{item.price}}', total: '{{item.total}}', tax: '{{item.tax}}', promised: '{{item.promised_on}}' } })),
    { id: 'sides', transform: 'flatten', array: ['{{step.side_0}}', '{{step.side_1}}'] }, { id: 'version_lines', transform: 'sort', array: '{{step.sides}}', fields: [{ field: 'at', direction: 'asc' }, { field: 'id', direction: 'asc' }] },
    { id: 'lines_text', transform: 'json_stringify', input: '{{step.version_lines}}' }, ...sumOf('total', '{{step.version_lines}}'),
    fresh('pictures_found', C('picture.search'), { filters: { visit_ref: VISIT_REF }, sort: '_record.created_at', limit: 200 }),
    { id: 'pictures', transform: 'filter', array: '{{step.pictures_found.records}}', conditions: [{ field: 'id', operator: 'in', value: '{{config.pictures}}' }, { field: 'shown', operator: 'equal', value: true }, { field: 'gone', operator: 'equal', value: false }, { field: 'of', operator: 'not_equal', value: PAPER }] },
    { id: 'picture_rows', transform: 'map', array: '{{step.pictures}}', expression: { id: '{{item.id}}', kind: '{{item.kind}}', of: '{{item.of}}', caption: '{{item.caption}}', seconds: '{{item.seconds}}' } },
    { id: 'shown_text', transform: 'json_stringify', input: { pictures: '{{step.picture_rows}}', note: '{{config.note}}', shop: '{{step.rates.record.shop_name}}', phone: '{{step.rates.record.shop_phone}}', tax: TAX } },
    orElse('last_number', '{{step.versions.records.0.number}}', 0), { id: 'number', transform: 'math', expression: '{{step.last_number}} + 1' },
    { id: 'open_versions', transform: 'filter', array: '{{step.versions.records}}', field: 'state', operator: 'equal', value: 'sent' },
    { id: 'usual_until', transform: 'date_add', date: '{{step.today}}', amount: '{{step.rates.record.valid_days}}', unit: 'days' }, { id: 'usual_day', transform: 'date_format', date: '{{step.usual_until}}', format: 'YYYY-MM-DD', time_zone: 'UTC' }, orElse('valid_until', '{{config.valid_until}}', '{{step.usual_day}}'),
    { id: 'days_valid', transform: 'date_diff', from: '{{step.today}}', to: '{{step.valid_until}}', unit: 'days' }, guard('not_over', '{{step.days_valid}} less 0', 'The day it is valid until has already passed.'),
    // Work found once the driver has said yes is a quotation of its own: the car goes on, and the extra waits for its own yes.
    is('extra', '{{step.visit.record.agreed}}', true), either('place', '{{step.extra}}', { stage: '{{step.visit.record.stage}}', counts_as: '{{step.visit.record.counts_as}}', words: 'Sent a quotation for extra work' }, { stage: 'quoted', counts_as: 'quoted', words: 'Sent the quotation' }),
    title, plateAndCar('full_title'),
    ops('line', 'line_ops', '{{step.to_send}}', { state: 'offered', quotation_ref: 'quotation/q-{{config.tap}}', ...BY }), ops('quotation', 'old_ops', '{{step.open_versions}}', { state: 'replaced' }),
    { id: 'main_ops', transform: 'flatten', array: [[visitOp({ stage: '{{step.place.stage}}', counts_as: '{{step.place.counts_as}}', waiting: true, ...BY, last_change: `{{step.place.words}}: ${MONEY}` })],
      [{ entity: 'quotation', action: 'create', args: { id: 'q-{{config.tap}}', values: { visit_ref: VISIT_REF, state: 'sent', title: '{{step.full_title}}', customer_name: '{{step.visit.record.customer_name}}', currency: '{{step.rates.record.currency}}', sent_by: '{{step.person.record.name}}',
        lines: '{{step.lines_text}}', shown: '{{step.shown_text}}', number: '{{step.number}}', total: '{{step.total}}', valid_until: '{{step.valid_until}}', extra: '{{step.extra}}' } } }, linkOp('{{step.visit.record.id}}')]] },
    ...settleTogether(['line_ops', 'old_ops'], `{{step.place.words}}: ${MONEY}. Now give the driver the link.`, { offer: 'q-{{config.tap}}' })],
  output: [ANSWER[0], { type: 'json', source: 'step.refused_lines' }, ANSWER[1]],
});

const emailQuotation = recipe({
  id: 'email-quotation', pack: SLUG, name: 'Email the quotation', tags: ['staff', 'shop', 'quotation', 'email'], depends_on: [...DEPENDS, 'recued'],
  description: 'Only for the shop app: it emails the driver the link to their quotation, from the mailbox chosen in “Your repair shop’s rates”. The person’s contract also needs “Your mail”, under this recipe. One tap is one email, however often the phone repeats it. The link is then in that email, and in what Recued keeps of this run.',
  variables: {
    id: ID, tap: TAP, offer: { label: 'Quotation', type: 'string' }, secret: { label: 'The secret in the link', type: 'string', help: 'It is checked against the quotation before anything goes out.' },
    url: { label: 'The link', type: 'url' }, to: { label: 'To', type: 'string', default: '', help: 'Leave it empty for the driver’s own address.' },
    subject: { label: 'Subject', type: 'string' }, body: { label: 'Text', type: 'long_text', help: 'The app writes it in the shop’s words. It must hold the link.' },
  },
  steps: [...staff, tapped, ...theVisit, stillHere, rates,
    fresh('quotation', C('quotation.get'), { id: '{{config.offer}}' }), guard('quotation_here', `{{step.quotation.record.visit_ref}} not_equal ${VISIT_REF}`, 'This quotation is not one of this car’s.'),
    { id: 'print', transform: 'sha256', input: '{{config.secret}}' }, fresh('door', C('link.get'), { id: '{{step.print}}' }),
    any('not_this_link', `${THING} not_equal {{step.visit.record.id}}`, '{{config.body}} not_contains {{config.url}}', '{{config.url}} not_contains {{config.secret}}'), guard('link_right', '{{step.not_this_link}} equal true', 'This link does not open this quotation, so it was not sent.'),
    guard('mailbox_set', '{{step.rates.record.mailbox}} is_empty', 'The owner chooses the mailbox first, in Recued: “Your repair shop’s rates”.'),
    orElse('to', '{{config.to}}', '{{step.visit.record.customer_email}}'), guard('to_needed', '{{step.to}} is_empty', 'There is no email address for this driver. Write one, or share the link by text message.'),
    { id: 'to_print', transform: 'sha256', input: '{{step.to}}' }, { id: 'to_short', transform: 'truncate', input: '{{step.to_print}}', max_length: 16, suffix: '' },
    { id: 'sent', op: 'core.mail.send', args: { sender_mail_instance: '{{step.rates.record.mailbox}}', to: ['{{step.to}}'], subject: '{{config.subject}}', body: '{{config.body}}', body_format: 'text', reconciliation_id: `${SLUG}-{{config.tap}}-{{step.to_short}}` } },
    title, object('by_person', BY), logged({ key: `${SLUG}-mail-{{config.tap}}-{{step.to_short}}`, from: 'step.by_person', industry: SLUG, thing: '{{step.visit.record.id}}', title: TITLE, what: 'Emailed the quotation to {{step.to}}' }),
    either('said', '{{step.sent.already_sent}}', 'This email already went to {{step.to}}.', 'Emailed to {{step.to}}.'), object('answer', { done: true, already: '{{step.sent.already_sent}}', say: '{{step.said}}' })],
  output: ANSWER,
});

/** One answer, one write: the chosen lines, the quotation and the car's stage change together, or nothing does. `who` said it
 *  or wrote it down, and `how`. The log's line starts with `words`, and `where` follows the yes or no. */
const decide = ({ who, how, words, where = '', say }) => [
  guard('visit_open', '{{step.visit.record.archived}} equal true', 'This visit is over, so its quotation cannot be answered any more.'), now, today,
  { id: 'version_lines', transform: 'json_parse', input: '{{step.quotation.record.lines}}' }, either('wanted', '{{config.yes}}', 'accepted', 'declined'), either('asked_for', '{{config.yes}}', '{{config.chosen}}', []),
  { id: 'picked', transform: 'filter', array: '{{step.version_lines}}', field: 'id', operator: 'in', value: '{{step.asked_for}}' }, { id: 'chosen', transform: 'pluck', array: '{{step.picked}}', field: 'id' }, { id: 'chosen_text', transform: 'json_stringify', input: '{{step.chosen}}' },
  ...sumOf('chosen_total', '{{step.picked}}'), { id: 'screen_total', transform: 'decimal_math', left: '{{config.total}}', operator: 'add', right: 0, decimal_places: 2 },
  count('chosen_count', '{{step.chosen}}'), count('asked_count', '{{step.asked_for}}'), count('line_count', '{{step.version_lines}}'),
  all('nothing_picked', '{{config.yes}} equal true', '{{step.chosen_count}} equal 0'), guard('pick_one', '{{step.nothing_picked}} equal true', 'Choose at least one line, or say no to all of them.'),
  fresh('offered', C('line.search'), { filters: { visit_ref: '{{step.quotation.record.visit_ref}}', state: 'offered' }, limit: 200 }),
  { id: 'its_lines', transform: 'filter', array: '{{step.offered.records}}', field: 'quotation_ref', operator: 'equal', value: 'quotation/{{step.quotation.record.id}}' },
  { id: 'split', transform: 'partition', array: '{{step.its_lines}}', field: 'id', operator: 'in', value: '{{step.chosen}}' }, count('live_count', '{{step.split.matched}}'),
  // Why an answer is not kept: answered another way, a newer version, too late, a price that is not the price, a change under way.
  { id: 'answered', transform: 'compare', left: '{{step.quotation.record.state}}', operator: 'in', right: ['accepted', 'declined'] }, all('already', '{{step.quotation.record.state}} equal {{step.wanted}}', '{{step.quotation.record.chosen}} equal {{step.chosen_text}}'),
  all('other_answer', '{{step.answered}} equal true', '{{step.already}} equal false'), all('to_check', '{{step.answered}} equal false', '{{config.yes}} equal true'),
  { id: 'days_left', transform: 'date_diff', from: '{{step.today}}', to: '{{step.quotation.record.valid_until}}', unit: 'days' }, all('expired', '{{step.answered}} equal false', '{{step.days_left}} less 0'),
  any('screen_off', '{{step.chosen_total}} not_equal {{step.screen_total}}', '{{step.chosen_count}} not_equal {{step.asked_count}}'),
  all('price_wrong', '{{step.to_check}} equal true', '{{step.screen_off}} equal true'), all('changing', '{{step.to_check}} equal true', '{{step.live_count}} not_equal {{step.chosen_count}}'),
  { id: 'reasons', transform: 'filter', array: [
    { is: '{{step.other_answer}}', why: 'answered', say: 'This quotation was already answered.' },
    { is: '{{step.quotation.record.state}}', why: 'newer', say: 'The shop has sent a newer quotation. Nothing was kept from this one.' },
    { is: '{{step.expired}}', why: 'expired', say: 'This quotation is no longer valid. Ask the shop for a new one.' },
    { is: '{{step.price_wrong}}', why: 'price', say: 'The price has changed since this page was opened. Nothing was kept. Here is the price now.' },
    { is: '{{step.changing}}', why: 'changing', say: 'The shop is changing this quotation. Nothing was kept; the new one comes at the same link.' }], field: 'is', operator: 'in', value: [true, 'replaced'] },
  object('refused', { done: false, why: '{{step.reasons.0.why}}', say: '{{step.reasons.0.say}}', state: '{{step.quotation.record.state}}' }, { skip_when: '{{step.reasons}} is_empty', stop_when: '{{step.reasons}} is_not_empty' }),
  // A yes to extra work leaves the car where it is, unless it was already ready to go. The total agreed grows by it.
  is('extra', '{{step.quotation.record.extra}}', true), any('agreed', '{{config.yes}} equal true', '{{step.extra}} equal true'), all('back_to_work', '{{step.extra}} equal true', '{{step.visit.record.counts_as}} equal ready'),
  any('goes_ahead', '{{step.extra}} equal false', '{{step.back_to_work}} equal true'), all('moves', '{{config.yes}} equal true', '{{step.goes_ahead}} equal true'),
  either('place', '{{step.moves}}', { stage: 'approved', counts_as: 'approved' }, { stage: '{{step.visit.record.stage}}', counts_as: '{{step.visit.record.counts_as}}' }),
  either('agreed_before', '{{step.extra}}', '{{step.visit.record.agreed_total}}', '0'), { id: 'agreed_total', transform: 'decimal_math', left: '{{step.agreed_before}}', operator: 'add', right: '{{step.chosen_total}}', decimal_places: 4 },
  either('said', '{{config.yes}}', `${words} yes${where} to {{step.chosen_count}} of {{step.line_count}} lines, {{step.chosen_total:currency}}`, `${words} no${where}`),
  ops('line', 'yes_ops', '{{step.split.matched}}', { state: 'accepted', decided_at: '{{step.now}}', ...who }), ops('line', 'no_ops', '{{step.split.unmatched}}', { state: 'declined', decided_at: '{{step.now}}', ...who }), title,
  { id: 'main_ops', transform: 'flatten', array: [[visitOp({ stage: '{{step.place.stage}}', counts_as: '{{step.place.counts_as}}', waiting: false, agreed: '{{step.agreed}}', agreed_total: '{{step.agreed_total}}', answered_at: '{{step.now}}', ...who, last_change: '{{step.said}}' })],
    [{ entity: 'quotation', action: 'update', args: { id: '{{step.quotation.record.id}}', expected_version: VERSION, expected_revision: '{{step.quotation.record._record.revision}}', set: { state: '{{step.wanted}}', chosen: '{{step.chosen_text}}', chosen_total: '{{step.chosen_total}}', answered_by: who.changed_by, how, answered_at: '{{step.now}}' } } }]] },
  ...settleTogether(['yes_ops', 'no_ops'], say),
];
/** An answer is in the currency its quotation was sent in. */
const QUOTED = { currency: '{{step.quotation.record.currency}}' };
const CHOSEN = { label: 'Lines', type: 'array', default: [], help: 'The ids of the lines that were left in, as the quotation shows them.' };
const recordAnswer = recipe({
  id: 'record-answer', ...QUOTED, pack: SLUG, name: 'Record an answer given in person', tags: ['staff', 'shop', 'quotation'], depends_on: DEPENDS,
  description: 'Only for the shop app: it keeps a driver’s answer to a quotation given at the counter or by phone, with who took it. It follows the same rules as an answer on the driver’s own page: an old price is refused, and the car moves on with the yes.',
  variables: { id: ID, offer: { label: 'Quotation', type: 'string' }, yes: { label: 'The driver said yes', type: 'boolean' }, chosen: CHOSEN, total: { label: 'The total on the screen', type: 'string', default: '0' },
    how: { label: 'How they said it', type: 'enum', options: ['at the counter', 'by phone'], default: 'at the counter' } },
  steps: [...staff, ...theVisit,
    fresh('quotation', C('quotation.get'), { id: '{{config.offer}}' }), guard('quotation_here', `{{step.quotation.record.visit_ref}} not_equal ${VISIT_REF}`, 'This quotation is not one of this car’s.'),
    ...decide({ who: BY, how: '{{config.how}}', words: 'The driver said', where: ' {{config.how}}', say: '{{step.said}}.' })],
  output: ANSWER,
});

/** The driver's page finds everything by the link alone. An id that belongs to another car opens as little as one that does not exist. */
const thePageVisit = [pageOnly, ...theDoor, fresh('visit', C('visit.get'), { id: THING }), orElse('driver', '{{step.visit.record.customer_name}}', 'The driver')];
const DRIVER = { changed_by: '{{step.driver}}', changed_by_id: '' };
const answerQuotation = recipe({
  id: 'answer-quotation', ...QUOTED, pack: SLUG, name: 'Answer a quotation', tags: ['customer', 'shop', 'quotation'], depends_on: DEPENDS,
  description: 'Only for the shop app’s customer page: it takes the driver’s answer to the quotation they opened: the lines they chose, yes or no, and the name they typed under it. It checks the total against the stored lines, so an old price is refused, and moves the car on with the yes.',
  variables: { link: LINK, offer: { label: 'Quotation', type: 'string' }, yes: { label: 'Yes', type: 'boolean' }, chosen: CHOSEN, total: { label: 'The total on the page', type: 'string', default: '0' },
    name: { label: 'Their name', type: 'string', default: '', help: 'As they typed it. A yes needs one.' } },
  steps: [...thePageVisit, fresh('quotation', C('quotation.get'), { id: '{{config.offer}}' }), guard('opens', `{{step.quotation.record.visit_ref}} not_equal visit/${THING}`, 'This link does not open that quotation.'), { id: 'name_typed', transform: 'trim', input: '{{config.name}}' }, either('signed', '{{config.yes}}', '{{step.name_typed}}', '{{step.driver}}'),
    guard('name_needed', '{{step.signed}} is_empty', 'Type your name, so the shop knows who said yes.'),
    either('thanks', '{{config.yes}}', 'Thank you. The shop starts with it now.', 'Thank you. The shop will be in touch.'),
    ...decide({ who: { changed_by: '{{step.signed}}', changed_by_id: '' }, how: 'on the page', words: 'Said', say: '{{step.thanks}}' })],
  output: ANSWER,
});
const askShop = recipe({
  id: 'ask-the-shop', pack: SLUG, name: 'Ask the shop', tags: ['customer', 'shop', 'quotation'], depends_on: DEPENDS,
  description: 'Only for the shop app’s page for drivers: it leaves the driver’s question on their car, where the front desk sees it on the board. A quotation stays open to answer.',
  variables: { link: LINK, question: { label: 'Question', type: 'long_text' } },
  steps: [...thePageVisit, guard('visit_open', '{{step.visit.record.archived}} not_equal false', 'There is no car in the shop to ask about. Call the shop instead.'), guard('question_needed', '{{config.question}} is_empty', 'Write your question.'),
    { id: 'question', transform: 'truncate', input: '{{config.question}}', max_length: 500, suffix: '…' }, is('already', '{{step.visit.record.question}}', '{{step.question}}'), title,
    ...settle({ question: '{{step.question}}', ...DRIVER, last_change: 'Asked a question' }, 'Sent. The shop will answer you.')],
  output: ANSWER,
});
const seeMine = recipe({
  id: 'see-my-visit', pack: SLUG, name: 'See my visit', tags: ['customer', 'shop', 'booking', 'quotation'], depends_on: [DEPENDS[0]],
  description: 'Only for the shop app’s page for drivers: what is behind one link. First the booking, then where the car is, and the quotation as it was sent: lines, prices, pictures, until when it is valid, and what was answered. The shop’s own invoice is there too, once it has a photo or a PDF of it. It finds nothing without the link.',
  variables: { link: LINK },
  steps: [pageOnly, ...theDoor, now, today, fresh('rates', C('rates.get'), { id: 'shop' }), fresh('hours', C('hours.get'), { id: 'shop' }), fresh('booking', C('booking.get'), { id: THING }), fresh('visit', C('visit.get'), { id: THING }),
    sure(first('thing', '{{step.visit.record}}', '{{step.booking.record}}'), '{{step.thing}} is_null', 'This link does not open anything.'), { id: 'title', transform: 'trim', input: '{{step.thing.plate}} {{step.thing.car}}' },
    { id: 'starts_at', transform: 'date_parse', input: '{{step.booking.record.day}}T{{step.booking.record.time}}:00', time_zone: '{{context.server.time_zone}}', skip_when: '{{step.booking.record}} is_null' },
    ...booking.plusTax,
    // Once the car is in the shop its visit goes on where the booking ended.
    either('booked', '{{step.visit.record}}', null, { state: '{{step.booking.record.state}}', open: '{{step.booking.record.open}}', when: '{{step.booking.record.day}} {{step.booking.record.time}}', starts_at: '{{step.starts_at}}', service: '{{step.booking.record.service}}', ref: '{{step.booking.record.service_ref}}', price: '{{step.booking.record.price}}', price_from: '{{step.booking.record.price_from}}', plus: '{{step.plus}}', currency: '{{step.rates.record.currency}}', wrong: '{{step.booking.record.wrong}}' }),
    either('visited', '{{step.visit.record}}', { stage: '{{step.visit.record.stage}}', counts_as: '{{step.visit.record.counts_as}}', promised: '{{step.visit.record.promised_on}}', closed: '{{step.visit.record.archived}}', cancelled: '{{step.visit.record.cancelled}}' }, null),
    fresh('versions', C('quotation.search'), { filters: { visit_ref: `visit/${THING}` }, sort: '-number', limit: 50 }),
    { id: 'open_ones', transform: 'filter', array: '{{step.versions.records}}', field: 'state', operator: 'equal', value: 'sent' }, { id: 'answered_ones', transform: 'filter', array: '{{step.versions.records}}', field: 'state', operator: 'in', value: ['accepted', 'declined'] },
    first('current', '{{step.open_ones.0}}', '{{step.answered_ones.0}}', '{{step.versions.records.0}}'),
    { id: 'lines', transform: 'json_parse', input: '{{step.current.lines}}' }, { id: 'shown', transform: 'json_parse', input: '{{step.current.shown}}' }, { id: 'chosen', transform: 'json_parse', input: '{{step.current.chosen}}' },
    { id: 'days_left', transform: 'date_diff', from: '{{step.today}}', to: '{{step.current.valid_until}}', unit: 'days', skip_when: '{{step.current}} is_null' }, { id: 'over', transform: 'compare', left: '{{step.days_left}}', operator: 'less', right: 0 },
    fresh('offered', C('line.search'), { filters: { visit_ref: `visit/${THING}`, state: 'offered' }, limit: 200 }), { id: 'still_offered', transform: 'filter', array: '{{step.offered.records}}', field: 'quotation_ref', operator: 'equal', value: 'quotation/{{step.current.id}}' },
    count('still_count', '{{step.still_offered}}'), count('sent_count', '{{step.lines}}'), all('changing', '{{step.current.state}} equal sent', '{{step.still_count}} less {{step.sent_count}}'),
    // An invoice the shop wrote itself is there to be opened. One in a service is the service's to send.
    fresh('invoice', C('invoice.get'), { id: THING }), ownThere, fresh('pictures_found', C('picture.search'), { filters: { visit_ref: `visit/${THING}` }, sort: '_record.created_at', limit: 200 }, { skip_when: '{{step.own_there}} equal false' }), papersOf('files', '{{step.pictures_found.records}}'),
    { id: 'file_rows', transform: 'map', array: '{{step.files}}', expression: { id: '{{item.id}}', kind: '{{item.kind}}', caption: '{{item.caption}}' } }, either('papers', '{{step.file_rows.length}}', [{ of: PAPER, number: '{{step.invoice.record.number}}', total: '{{step.invoice.record.total}}', currency: '{{step.invoice.record.currency}}', files: '{{step.file_rows}}' }], []),
    object('answer', { done: true, title: '{{step.title}}', customer: '{{step.thing.customer_name}}', shop: '{{step.rates.record.shop_name}}', phone: '{{step.rates.record.shop_phone}}', booking: '{{step.booked}}', visit: '{{step.visited}}', asked: '{{step.visit.record.question}}',
      offer: '{{step.current.id}}', version: '{{step.current.number}}', state: '{{step.current.state}}', lines: '{{step.lines}}', total: '{{step.current.total}}', currency: '{{step.current.currency}}',
      valid_until: '{{step.current.valid_until}}', over: '{{step.over}}', changing: '{{step.changing}}', extra: '{{step.current.extra}}', chosen: '{{step.chosen}}', chosen_total: '{{step.current.chosen_total}}', answered_at: '{{step.current.answered_at}}',
      shown: '{{step.shown}}', papers: '{{step.papers}}', closed: '{{step.visit.record.archived}}', books: '{{step.hours.record.online}}' })],
  output: ANSWER,
});

/* ── Moving on, corrections, and the end of a visit ───────────────────────────────────────────────────────────────── */

const moveCar = recipe({
  id: 'move-car', pack: SLUG, name: 'Move a car', tags: ['staff', 'shop', 'board'], depends_on: DEPENDS,
  description: 'Only for the shop app: it moves a car to another stage. “With the driver” comes from sending the quotation, and “Go ahead” needs the driver’s yes. A stage the shop added follows the rule of the stage it comes after.',
  variables: { id: ID, seen: SEEN, stage: { label: 'Stage', type: 'string', help: 'The stage’s id, from the layout.' } },
  steps: [...staff, ...theVisit, stillHere,
    fresh('layout', `${SHOP}.layout.get`, { id: SLUG }), { id: 'layout_changes', transform: 'json_parse', input: '{{step.layout.record.changes}}' }, orElse('shop_stages', '{{step.layout_changes.stages}}', []),
    { id: 'shop_stage', transform: 'find', array: '{{step.shop_stages}}', field: 'id', operator: 'equal', value: '{{config.stage}}' },
    { id: 'pack_name', transform: 'switch', input: '{{config.stage}}', cases: STAGE_NAMES, default: '' }, known('of_pack', '{{step.pack_name}}'), { id: 'after_pack', transform: 'switch', input: '{{step.shop_stage.after}}', cases: STAGE_IDS, default: '' },
    either('counts_as', '{{step.of_pack}}', '{{config.stage}}', '{{step.after_pack}}'), guard('stage_known', '{{step.counts_as}} is_empty', 'The shop has no such stage. Look again; the layout may have changed.'),
    filled('names', { shop: ['{{step.shop_stage.name}}', '{{step.pack_name}}'] }), orElse('stage_name', '{{step.names.shop}}', '{{config.stage}}'),
    is('already', '{{step.visit.record.stage}}', '{{config.stage}}'), ...someoneFirst,
    all('needs_sending', '{{step.counts_as}} equal quoted', '{{step.visit.record.waiting}} not_equal true'), guard('sent_first', '{{step.needs_sending}} equal true', 'A car goes to the driver by sending its quotation.'),
    all('needs_yes', '{{step.counts_as}} equal approved', '{{step.visit.record.agreed}} not_equal true'), guard('yes_first', '{{step.needs_yes}} equal true', 'The driver has not said yes yet. Send the quotation, or record the answer they gave you.'),
    all('needs_answer', '{{step.counts_as}} equal ready', '{{step.visit.record.waiting}} equal true'), guard('answer_first', '{{step.needs_answer}} equal true', 'The driver has a quotation they have not answered. Record the answer first.'), title,
    ...settle({ stage: '{{config.stage}}', counts_as: '{{step.counts_as}}', ...BY, last_change: 'Moved it to “{{step.stage_name}}”' }, `${TITLE} is now at “{{step.stage_name}}”.`)],
  output: ANSWER,
});

const correctCar = recipe({
  id: 'correct-car', pack: SLUG, name: 'Correct a car’s details', tags: ['staff', 'shop', 'cars'], depends_on: DEPENDS,
  description: 'Only for the shop app: it corrects the car, its driver, what is wrong, the promised day or the deposit, and clears a question the driver asked. This visit’s work and parts follow a corrected plate, so what was declined is found later. A field not sent keeps what was there; one named in “Fields to empty” is emptied.',
  variables: { id: ID, seen: SEEN, ...DETAILS, clear: CLEAR, answered: { label: 'The question is answered', type: 'boolean', default: false } },
  steps: [...staff, ...theVisit, stillHere, ...typedDetails,
    filled('was', Object.fromEntries([...TEXTS, 'question'].map((f) => [f, [`{{step.visit.record.${f}}}`, '']]))), stays('{{step.visit.record}}'), filled('kept', Object.fromEntries(TEXTS.map((f) => [f, [`{{step.stays.${f}}}`, '']]))),
    { id: 'deposit_was', transform: 'to_number', input: '{{step.visit.record.deposit}}' }, { id: 'deposit_kept', transform: 'to_number', input: '{{step.stays.deposit}}' }, { id: 'deposit_read', transform: 'to_number', input: '{{step.typed_deposit}}' },
    { id: 'miles_read', transform: 'to_number', input: '{{step.typed_mileage}}' }, either('miles', '{{step.typed_mileage}}', '{{step.miles_read}}', '{{step.stays.mileage}}'), either('deposit_now', '{{step.typed_deposit}}', '{{step.deposit_read}}', '{{step.deposit_kept}}'),
    either('question_now', '{{config.answered}}', '', '{{step.was.question}}'),
    filled('next', { plate: ['{{step.plate_typed}}', '{{step.kept.plate}}'], ...Object.fromEntries(TEXTS.slice(1).map((f) => [f, [`{{config.${f}}}`, `{{step.kept.${f}}}`]])), promised_on: ['{{config.promised_on}}', '{{step.stays.promised_on}}'], deposit: ['{{step.typed_deposit}}', '{{step.stays.deposit}}'] }),
    ...complete('{{step.next.plate}}', '{{step.next.car}}', '{{step.next.customer_name}}', '{{step.next.customer_phone}}', '{{step.next.wrong}}'),
    all('already', ...TEXTS.map((f) => `{{step.next.${f}}} equal {{step.was.${f}}}`), '{{step.next.promised_on}} equal {{step.visit.record.promised_on}}', '{{step.question_now}} equal {{step.was.question}}', '{{step.miles}} equal {{step.visit.record.mileage}}', '{{step.deposit_now}} equal {{step.deposit_was}}'),
    ...someoneFirst, title, ...printOf('{{step.next.plate}}'),
    all('same_car', '{{step.next.plate}} equal {{step.was.plate}}', '{{step.next.car}} equal {{step.was.car}}'),
    // One change is at most 100 rows: this visit, and its lines. No visit has so many.
    fresh('its_lines', C('line.search'), { filters: { visit_ref: VISIT_REF }, limit: 99 }, { skip_when: '{{step.same_car}} equal true' }), ops('line', 'line_ops', '{{step.its_lines.records}}', { plate: '{{step.next.plate}}', plate_print: '{{step.plate_print}}', car: '{{step.next.car}}', ...BY }),
    { id: 'main_ops', transform: 'flatten', array: [[visitOp({ ...Object.fromEntries([...TEXTS, 'promised_on', 'deposit'].map((f) => [f, `{{step.next.${f}}}`])), plate_print: '{{step.plate_print}}', mileage: '{{step.miles}}', question: '{{step.question_now}}', ...BY, last_change: 'Corrected the details' })]] },
    ...settleTogether(['line_ops'], 'Saved.')],
  output: ANSWER,
});

const handOver = recipe({
  id: 'hand-over-car', pack: SLUG, name: 'Hand over a car', tags: ['staff', 'shop', 'cars'], depends_on: DEPENDS,
  description: 'Only for the shop app: it closes the visit when the driver takes the car, marks the agreed work and parts as done, and takes the car off the board. Its visit, pictures and what was declined stay for the next time. With the day of the next service or inspection, the list “To contact” has its driver a month before.',
  variables: { id: ID, seen: SEEN, mileage: { label: 'Mileage', type: 'number', optional: true }, next_due: { label: 'Next service or inspection', type: 'date', optional: true } },
  steps: [...staff, ...theVisit, now, today, is('gone', '{{step.visit.record.archived}}', true), all('already', '{{step.gone}} equal true', '{{step.visit.record.cancelled}} equal false'),
    all('was_cancelled', '{{step.gone}} equal true', '{{step.already}} equal false'), guard('not_cancelled', '{{step.was_cancelled}} equal true', 'This visit was cancelled.'), ...someoneFirst,
    guard('answered_first', '{{step.visit.record.waiting}} equal true', 'The driver has a quotation they have not answered. Record the answer, or cancel the visit.'),
    ...numbers({ typed_mileage: ['{{config.mileage}}', 0] }, 'Write the mileage as a whole number.'), { id: 'miles_read', transform: 'to_number', input: '{{step.typed_mileage}}' }, either('miles', '{{step.typed_mileage}}', '{{step.miles_read}}', '{{step.visit.record.mileage}}'),
    sure({ id: 'days_to_next', transform: 'date_diff', from: '{{step.today}}', to: '{{config.next_due}}', unit: 'days' }, '{{step.days_to_next}} less 1', 'Write a day to come for the next service or inspection, or leave it empty.'), either('next_due', '{{config.next_due}}', '{{config.next_due}}', null), either('thankful', '{{step.visit.record.agreed}}', 'yes', ''),
    fresh('lines_found', C('line.search'), { filters: { visit_ref: VISIT_REF }, limit: 200 }), ...contact.afterVisit({ on: { declined: '{{step.declined_work}}', due: '{{step.next_due}}', thanks: '{{step.thankful}}' }, due: '{{step.next_due}}' }), { id: 'agreed_lines', transform: 'filter', array: '{{step.lines_found.records}}', field: 'state', operator: 'in', value: ['accepted', 'ordered'] }, ops('line', 'line_ops', '{{step.agreed_lines}}', { state: 'done', ...BY }), title,
    { id: 'main_ops', transform: 'flatten', array: [[visitOp({ archived: true, closed_at: '{{step.now}}', mileage: '{{step.miles}}', next_due: '{{step.next_due}}', ...BY, last_change: 'Handed over the car' })]] },
    ...settleTogether(['line_ops', 'older_ops', 'contact_ops'], `${TITLE} is handed over.`)],
  output: ANSWER,
});

const cancelVisit = recipe({
  id: 'cancel-visit', pack: SLUG, name: 'Cancel a visit', tags: ['staff', 'shop', 'cars'], depends_on: DEPENDS,
  description: 'Only for the shop app: it cancels a visit and takes the car off the board. It asks what happened to the deposit, and every part already ordered needs an answer first: sent back, or kept. What its driver said no to is on the list “To contact” a week later.',
  variables: { id: ID, seen: SEEN, deposit: { label: 'The deposit', type: 'enum', options: ['there was none', 'given back', 'kept'], default: 'there was none' }, reason: { label: 'Why', type: 'string', default: '' } },
  steps: [...staff, ...theVisit, now, today, all('already', '{{step.visit.record.archived}} equal true', '{{step.visit.record.cancelled}} equal true'), all('handed_over', '{{step.visit.record.archived}} equal true', '{{step.already}} equal false'),
    guard('not_gone', '{{step.handed_over}} equal true', 'This car was already handed over.'), ...someoneFirst,
    { id: 'has_deposit', transform: 'compare', left: '{{step.visit.record.deposit}}', operator: 'greater', right: 0 }, all('deposit_open', '{{step.already}} equal false', '{{step.has_deposit}} equal true', '{{config.deposit}} equal there was none'),
    guard('deposit_said', '{{step.deposit_open}} equal true', 'The driver paid a deposit. Say whether it was given back or kept.'),
    fresh('lines_found', C('line.search'), { filters: { visit_ref: VISIT_REF }, limit: 200 }), { id: 'on_order', transform: 'filter', array: '{{step.lines_found.records}}', field: 'state', operator: 'equal', value: 'ordered' }, all('parts_open', '{{step.already}} equal false', '{{step.on_order}} is_not_empty'),
    guard('parts_said', '{{step.parts_open}} equal true', 'A part was ordered for this car. Mark on its line whether it was sent back or kept, then cancel.'),
    fresh('open_versions', C('quotation.search'), { filters: { visit_ref: VISIT_REF, state: 'sent' }, limit: 50 }), ops('quotation', 'version_ops', '{{step.open_versions.records}}', { state: 'replaced' }),
    known('why_given', '{{config.reason}}'), either('last_change', '{{step.why_given}}', 'Cancelled the visit: {{config.reason}}', 'Cancelled the visit'), is('returned', '{{config.deposit}}', 'given back'), either('deposit_returned', '{{step.has_deposit}}', '{{step.returned}}', null), title,
    { id: 'main_ops', transform: 'flatten', array: [[visitOp({ archived: true, cancelled: true, waiting: false, deposit_returned: '{{step.deposit_returned}}', closed_at: '{{step.now}}', ...BY, last_change: '{{step.last_change}}' })]] },
    ...contact.afterVisit({ on: { declined: '{{step.declined_work}}' }, cancelled: true }), ...settleTogether(['version_ops', 'older_ops', 'contact_ops'], `${TITLE} is cancelled.`)],
  output: ANSWER,
});

/* ── An invoice the shop wrote itself ─────────────────────────────────────────────────────────────────────────────── */

const sentence = (...parts) => ({ $concat: { parts, separator: ' ' } }), when = (condition, then, otherwise = null) => ({ $ternary: { if: condition, then, else: otherwise } }), OFF = '{{config.remove}}';
const OWN = { number: '{{step.number_now}}', total: '{{step.next.invoice_total}}', currency: '{{step.rates.record.currency}}', agreed: '{{step.agreed}}' };
/** On paper, or in a program of the shop's own. How it is numbered and taxed is settled there, so all that is kept is its number and what it comes to, and its pages are pictures.
 *  One that is in a service is changed in that service, never here. One that a service was asked for, and never said it made, gives way: the person is told to look there, or the
 *  driver may get two. */
const saveInvoice = recipe({
  id: 'save-own-invoice', ...OURS, pack: SLUG, name: 'Add your own invoice', tags: ['staff', 'shop', 'invoice'], depends_on: DEPENDS,
  description: 'Only for the shop app: it keeps the number and the total of an invoice the shop wrote itself, on paper or in its own program, with the car it is for. It says so where the total is not what the driver agreed to. It also changes such an invoice, or takes it off with its pages, and works for a car that has left.',
  variables: {
    id: ID, seen: SEEN, invoice_total: { label: 'Invoice total', type: 'number', optional: true, help: 'What the driver pays, with tax. Leave it out to keep what was there.' }, invoice_number: { label: 'Invoice number', type: 'string', default: '', help: 'As it stands on the invoice. One without a number is fine.' },
    remove: { label: 'Take it off', type: 'boolean', default: false }, clear: CLEAR,
  },
  steps: [...staff, ...theVisit, guard('not_cancelled', '{{step.visit.record.cancelled}} equal true', 'This visit was cancelled.'),
    fresh('invoice', C('invoice.get'), { id: '{{step.visit.record.id}}' }), known('of_service', '{{step.invoice.record.made_in}}'),
    ...numbers({ typed_total: ['{{config.invoice_total}}', 2] }, 'Write what the invoice comes to as a number, with two decimals at most, such as 168.90.'), { id: 'typed_number', transform: 'trim', input: '{{config.invoice_number}}' },
    filled('was', { invoice_number: ['{{step.invoice.record.number}}', ''], invoice_total: ['{{step.invoice.record.total}}'] }), stays('{{step.was}}'),
    filled('next', { invoice_number: ['{{step.typed_number}}', '{{step.stays.invoice_number}}'], invoice_total: ['{{step.typed_total}}', '{{step.stays.invoice_total}}'] }), orElse('number_now', '{{step.next.invoice_number}}', ''),
    refuse('total_needed', 'Write what the invoice comes to.', `${OFF} equal false`, '{{step.next.invoice_total}} is_null'),
    // The store writes 168.9 as “168.9000”, so the two are held against each other as numbers.
    { id: 'total_was', transform: 'to_number', input: '{{step.was.invoice_total}}' }, { id: 'total_now', transform: 'to_number', input: '{{step.next.invoice_total}}' },
    all('kept', `${OFF} equal false`, '{{step.invoice.record.made}} equal true', '{{step.number_now}} equal {{step.was.invoice_number}}', '{{step.total_now}} equal {{step.total_was}}'),
    all('off', `${OFF} equal true`, '{{step.invoice.record.made}} not_equal true'), any('already', '{{step.kept}} equal true', '{{step.off}} equal true'), ...someoneFirst,
    refuse('in_service', 'The invoice for this car is in the service your shop keeps its books in, so it is changed there.', '{{step.of_service}} equal true', '{{step.invoice.record.made}} equal true'),
    { id: 'age', transform: 'date_diff', from: '{{step.invoice.record.asked_at}}', to: 'now', unit: 'seconds' },
    refuse('on_its_way', 'Somebody asked your bookkeeping service for this invoice less than two minutes ago, and it may still be on its way. Look again in two minutes.', '{{step.of_service}} equal true', `{{step.age}} less ${OVER}`),
    rates, fresh('lines_found', C('line.search'), { filters: { visit_ref: VISIT_REF }, sort: '_record.created_at', limit: 200 }), agreedLines, ...sumOf('agreed', '{{step.agreed_lines}}'),
    { id: 'sums', transform: 'project', object: { total: '{{step.total_now}}' }, expression: { total: amount('{{item.total}}'), beyond: beyond('{{item.total}}') } }, all('differs', '{{step.agreed_lines}} is_not_empty', '{{step.sums.beyond}} greater 0'),
    known('numbered', '{{step.number_now}}'), either('called', '{{step.numbered}}', { first: 'Invoice {{step.number_now}}', then: 'invoice {{step.number_now}}' }, { first: 'The invoice', then: 'the invoice' }),
    { id: 'comes_to', transform: 'project', object: '{{step.sums}}', expression: { short: when('{{step.differs}}', '{{step.sums.total:currency}}, and {{step.agreed:currency}} was agreed to.', '{{step.sums.total:currency}}.') } },
    { id: 'words', transform: 'project', object: '{{step.called}}', expression: {
      say: when(OFF, '{{step.called.first}} is taken off.', sentence('{{step.called.first}} is saved.', when('{{step.differs}}', 'It comes to {{step.comes_to.short}}'), when('{{step.of_service}}', 'One was also asked for in {{step.invoice.record.made_in}}, which never said that it is there. Look there, or the driver may get two.'))),
      what: when(OFF, 'Took {{step.called.then}} off', sentence(when('{{step.invoice.record.made}}', 'Changed {{step.called.then}}.', 'Added {{step.called.then}}.'), 'It comes to {{step.comes_to.short}}')) } },
    // Its pages go with it. A tap sent again names them again, so the app deletes any it still has.
    fresh('pictures_found', C('picture.search'), { filters: { visit_ref: VISIT_REF }, sort: '_record.created_at', limit: 200 }, { skip_when: `${OFF} equal false` }), { id: 'pages', transform: 'filter', array: '{{step.pictures_found.records}}', field: 'of', operator: 'equal', value: PAPER },
    { id: 'page_ids', transform: 'pluck', array: '{{step.pages}}', field: 'id' }, { id: 'pages_left', transform: 'filter', array: '{{step.pages}}', field: 'gone', operator: 'equal', value: false }, ops('picture', 'picture_ops', '{{step.pages_left}}', { gone: true, ...BY }), title,
    either('invoice_change', OFF, { set: { made: false, ...BY }, unset: ['number', 'total'] }, { set: { made: true, ...OWN, ...BY }, unset: ['made_in', 'asked_at'] }),
    either('invoice_op', '{{step.invoice.record}}', { entity: 'invoice', action: 'update', args: { id: '{{step.visit.record.id}}', expected_version: VERSION, expected_revision: '{{step.invoice.record._record.revision}}', set: '{{step.invoice_change.set}}', unset: '{{step.invoice_change.unset}}' } },
      { entity: 'invoice', action: 'create', args: { id: '{{step.visit.record.id}}', values: { visit_ref: VISIT_REF, made: true, ...OWN, ...BY } } }),
    { id: 'main_ops', transform: 'flatten', array: [[visitOp({ ...BY, last_change: '{{step.words.what}}' }), '{{step.invoice_op}}']] },
    ...settleTogether(['picture_ops'], '{{step.words.say}}', { gone: '{{step.page_ids}}' })],
  output: ANSWER,
});

/* ── The owner ────────────────────────────────────────────────────────────────────────────────────────────────────── */

const WAYS = oneOf('The prices you type', Object.values(PRICES));
const setRates = recipe({
  id: 'set-repair-shop-rates', pack: SLUG, name: 'Your repair shop’s rates', tags: ['shop', 'prices', 'rates', 'tax', 'vat', 'quotations'], depends_on: [DEPENDS[0]],
  description: 'It sets what every quotation is worked out with: the hourly rate, the tax on work and on parts, whether your prices include it, how long a quotation is valid, and the mailbox and phone number the driver sees. What you leave empty stays as it was. Lines already saved keep their price.',
  variables: {
    hourly_rate: { label: 'Hourly rate', type: 'number', optional: true }, currency: { label: 'Currency', type: 'string', default: '', help: `Its three letters. The usual is ${RATES.currency}.` },
    tax_name: { label: 'What the tax is called', type: 'string', default: '', help: 'Such as VAT, IVA, GST or Sales tax. Drivers read it on a quotation.' }, tax_percent: { label: 'Tax on work, in percent', type: 'number', optional: true, help: `The usual is ${RATES.tax_percent}. Write 0 where work is not taxed.` },
    parts_tax_percent: { label: 'Tax on parts, in percent', type: 'number', optional: true, help: 'Only if it is another than on work.' }, prices: WAYS, valid_days: { label: 'A quotation is valid for how many days', type: 'number', optional: true, help: `The usual is ${RATES.valid_days}.` },
    shop_name: { label: 'Shop name', type: 'string', default: '' }, shop_phone: { label: 'Shop phone', type: 'string', default: '' }, mailbox: { label: 'Send emails from', type: 'string', default: '', help: 'A mailbox set up in Recued that can send. Without one, links go out by text message only.' }, clear: CLEAR,
  },
  steps: [
    fresh('before', C('rates.get'), { id: 'shop' }), ...settings('step.before.record', RATES, { prices: WAYS }),
    ...numbers({ hourly: ['{{step.next.hourly_rate}}'], tax: ['{{step.next.tax_percent}}'], parts_tax: ['{{step.next.parts_tax_percent}}'], days: ['{{step.next.valid_days}}', 0] }, 'Write the hourly rate, the tax and the days as numbers, the days as a whole number.'),
    guard('hourly_needed', '{{step.hourly}} is_null', 'Write the hourly rate, such as 65.'), { id: 'tax_n', transform: 'to_number', input: '{{step.tax}}' }, ...asNumber('parts_n', '{{step.parts_tax}}'), { id: 'days_n', transform: 'to_number', input: '{{step.days}}' },
    any('tax_off', '{{step.tax}} is_null', '{{step.tax_n}} greater 100', '{{step.parts_n}} greater 100'), guard('tax_check', '{{step.tax_off}} equal true', 'Tax is a percentage between 0 and 100. Write 0 where there is none.'),
    guard('tax_named', '{{step.next.tax_name}} is_empty', 'Write what the tax is called, such as VAT or Sales tax.'), guard('days_needed', '{{step.days}} is_null', 'Write for how many days a quotation is valid.'),
    { id: 'currency_code', transform: 'uppercase', input: '{{step.next.currency}}' }, { id: 'currency_length', transform: 'string_length', input: '{{step.currency_code}}' }, guard('currency_check', '{{step.currency_length}} not_equal 3', 'Write the currency’s three letters, such as EUR.'),
    object('values', { currency: '{{step.currency_code}}', ...Object.fromEntries(['shop_name', 'shop_phone', 'mailbox', 'tax_name'].map((f) => [f, `{{step.next.${f}}}`])), hourly_rate: '{{step.hourly}}', tax_percent: '{{step.tax_n}}', parts_tax_percent: '{{step.parts_n}}', prices: '{{step.prices_now}}', valid_days: '{{step.days_n}}' }),
    { id: 'made', op: C('rates.create'), skip_when: '{{step.before.record}} is_not_null', args: { id: 'shop', values: '{{step.values}}' } },
    { id: 'rate_was', transform: 'to_number', input: '{{step.before.record.hourly_rate}}' }, { id: 'rate_now', transform: 'to_number', input: '{{step.hourly}}' },
    all('same', '{{step.rate_was}} equal {{step.rate_now}}', ...Object.keys(RATES).filter((f) => f !== 'hourly_rate').map((f) => `{{step.values.${f}}} equal {{step.before.record.${f}}}`)), any('no_change', '{{step.before.record}} is_null', '{{step.same}} equal true'),
    { id: 'changed', op: C('rates.update'), skip_when: '{{step.no_change}} equal true', args: { id: 'shop', expected_version: VERSION, expected_revision: '{{step.before.record._record.revision}}', set: '{{step.values}}', unset: [] } },
    first('rates', '{{step.made.record}}', '{{step.changed.record}}', '{{step.before.record}}'),
    first('parts_shown', '{{step.rates.parts_tax_percent}}', '{{step.rates.tax_percent}}'),
    { id: 'card', transform: 'to_summary', fields: [{ label: 'Hourly rate', value: '{{step.rates.hourly_rate:currency}}', currency: '{{step.rates.currency}}' }, { label: 'Tax on work', value: '{{step.rates.tax_percent}} % {{step.rates.tax_name}}' }, { label: 'Tax on parts', value: '{{step.parts_shown}} % {{step.rates.tax_name}}' }, { label: 'The prices you type', value: '{{step.rates.prices}}' },
      { label: 'Quotations valid', value: '{{step.rates.valid_days}} days' }, { label: 'Shop', value: '{{step.rates.shop_name}}' }, { label: 'Phone', value: '{{step.rates.shop_phone}}' }, { label: 'Mailbox', value: '{{step.rates.mailbox}}' }] },
  ],
  output: [{ type: 'summary', source: 'step.card' }],
});
const declinedWork = recipe({
  id: 'list-declined-work', pack: SLUG, name: 'Work drivers declined', tags: ['shop', 'quotations', 'cars', 'customers', 'follow-up'], depends_on: [DEPENDS[0]],
  description: 'It lists the work and parts drivers said no to, newest first, or those of one car by its number plate, with the price it was offered at. Offer it again when the car is back.',
  variables: { plate: { label: 'Number plate', type: 'string', default: '', help: 'Leave it empty for every car.' }, cursor: '' },
  steps: [
    { id: 'plate_upper', transform: 'uppercase', input: '{{config.plate}}' }, ...printOf('{{step.plate_upper}}'), known('one_plate', '{{step.plate_print}}'),
    either('by_plate', '{{step.one_plate}}', { plate_print: '{{step.plate_print}}' }, {}), { id: 'filters', transform: 'merge', sources: [{ state: 'declined' }, '{{step.by_plate}}'] },
    fresh('page', C('line.search'), { filters: '{{step.filters}}', sort: '-decided_at', cursor: '{{config.cursor}}', limit: 50 }),
    fresh('rates', C('rates.get'), { id: 'shop' }), ...amountsRead('priced', '{{step.page.records}}', ['total']),
    { id: 'rows', transform: 'map', array: '{{step.priced}}', expression: { id: '{{item.id}}', at: '{{item.decided_at}}', plate: '{{item.plate}}', car: '{{item.car}}', what: '{{item.what}}', total: '{{item.total_read}}' } },
    { id: 'table', transform: 'to_table', array: '{{step.rows}}', columns: [{ field: 'at', label: 'Declined', format: 'date' }, { field: 'plate', label: 'Plate' }, { field: 'car', label: 'Car' }, { field: 'what', label: 'Work or part' }, { field: 'total', label: 'Price' }, { field: 'id', label: 'Line' }] },
  ],
  output: [{ type: 'table', source: 'step.table' }, { type: 'filter', source: 'step.page', label: 'Show only', fields: ['plate'], hidden: ['cursor'], submit: 'Show' }],
});

/* ── The layout the app draws from ───────────────────────────────────────────────────────────────────── */

/** The format is in the app's `LAYOUT.md`. A name in `from` or `runs` is one of this pack's recipes. The app fills an argument
 *  called `id`, `seen` or `tap`; a field of a form takes its first value from the fact of the same name. */
export const LAYOUT = {
  layout: 1,
  name: 'Auto repair',
  words: { thing: 'car', things: 'cars', customer: 'driver', offer: 'quotation' },
  look: { accent: '#0b5fa5', corners: 'soft', font: 'system' },
  stages: STAGES,
  pictures: { runs: 'add-car-picture', changes: 'change-car-picture', keep_video_days: 90, papers: { [PAPER]: 'Invoice' } },
  fields: {
    plate: { label: 'Number plate', capitals: true }, car: { label: 'Car', help: 'Make, model and colour, as the shop would say it.' }, mileage: 'Mileage',
    customer_name: 'Driver', customer_phone: { label: 'Phone', keyboard: 'tel' }, customer_email: { label: 'Email', keyboard: 'email' },
    wrong: { label: 'What is wrong', long: true, help: 'In the driver’s words.' }, promised_on: 'Promised for', deposit: { label: 'Deposit', money: true }, agreed_total: 'Agreed',
    next_due: { label: 'Next service or inspection', help: 'If you know the day. A month before it, the driver is on the list “To contact”.' }, work: 'Work', on_day: 'When', total: 'Total', valid_until: 'Valid until',
    what: 'What', hours: 'Hours', quantity: 'Quantity', price: { label: 'Price', money: true, help: 'For one hour or one part, or for the whole job when you leave the hours empty. Without a price, work goes by the shop’s hourly rate.' },
    words: { label: 'In the driver’s words', long: true, help: 'This is what the driver reads. Leave it empty to show the line as you wrote it.' }, part: 'Part number',
    tax: 'In percent', work_tax: 'Work', parts_tax: 'Parts', stage: 'Stage', reason: 'Why', how: 'How did they say it?', bill_to: 'Invoice to', same_customer: 'Same person, although the email there is another one',
    invoice_total: { label: 'Invoice total', money: true, help: 'What the driver pays, with tax.' }, invoice_number: { label: 'Invoice number', help: 'As it stands on the invoice. Leave it empty if it has none.' },
    service: { label: 'What for', choices: 'see-free-times' }, when: { label: 'Day and time', times: 'see-free-times', of: 'service', over: 'anyway' }, anyway: 'Also when it is full or closed',
  },
  screens: [
    { id: 'cars', name: 'Cars', block: 'board', from: 'see-cars', on: ['phone', 'desk', 'wall'], opens: 'car',
      card: { title: 'plate', lines: ['car', 'customer', 'wrong'], alert: 'question', due: 'promised', since: 'changed' } },
    { id: 'bookings', name: 'Bookings', block: 'board', from: 'see-bookings', on: ['phone', 'desk'], opens: 'booking', stages: booking.BOOKING_STAGES, every: 15, counts: 'todo',
      card: { title: 'title', lines: ['car', 'work', 'customer'], alert: 'news', due: 'day' } },
    { id: 'contact', name: 'To contact', block: 'board', from: 'see-who-to-contact', on: ['phone', 'desk'], opens: 'message', stages: contact.CONTACT_STAGES, every: 30, counts: 'todo', empty: 'Nobody to contact now.',
      card: { title: 'title', lines: ['customer', 'car', 'what'], due: 'day', since: 'since' } },
    { id: 'receive', name: 'Receive a car', block: 'form', runs: 'receive-car', on: ['phone', 'desk'], opens: 'car', pictures: 'reception',
      groups: [{ name: 'The car', fields: ['plate', 'car', 'mileage'] }, { name: 'The driver', fields: ['customer_name', 'customer_phone', 'customer_email'] }, { name: 'What it needs', fields: ['wrong', 'promised_on', 'deposit'] }] },
    { id: 'book', name: 'Book a car in', block: 'form', runs: 'book-car', on: ['phone', 'desk'], opens: 'booking', button: 'Book it in',
      groups: [{ name: 'What it needs', fields: ['service', 'wrong'], needs_one: true }, { name: 'When it comes', fields: ['when', 'anyway'] }, { name: 'The car', fields: ['plate', 'car'], needs_one: true }, { name: 'The driver', fields: ['customer_name', 'customer_phone', 'customer_email'], needs_one: true }] },
    { id: 'booking', name: 'Booking', block: 'page', from: 'see-booking', link: 'Here is your booking at {shop}. If you cannot come, please say so there: {link}', answers: { runs: 'notice-booking', name: 'Seen', title: 'New from the driver' }, actions: [
      { name: 'The car is here', runs: 'receive-booked-car', opens: 'car', fields: ['mileage', 'promised_on'], stages: booking.OPEN, main: ['today', 'missed'] },
      { name: 'Confirm', runs: 'change-booking', sets: { confirm: true }, fields: [], stages: ['asked'], main: ['asked'] },
      { name: 'Choose another time', runs: 'change-booking', fields: ['when', 'anyway'], stages: booking.OPEN },
      { name: 'It did not come', runs: 'end-booking', sets: { how: 'did not come' }, fields: [], stages: ['missed', 'today'], confirm: 'Did this car not come?' },
      { name: 'Correct details', runs: 'change-booking', quiet: true, fields: ['service', 'wrong', 'plate', 'car', 'customer_name', 'customer_phone', 'customer_email'], stages: booking.OPEN },
      { name: 'Cancel the booking', runs: 'end-booking', quiet: true, fields: ['reason'], stages: booking.OPEN, confirm: 'Cancel this booking?' }] },
    { id: 'car', name: 'Car', block: 'page', from: 'see-car', link: 'Here you can see how your car is doing at {shop}: {link}', answers: { runs: 'correct-car', sets: { answered: true } }, actions: [
      { name: 'Inspect', opens: 'inspect', stages: ['received', 'inspected', 'approved'], main: ['received'] },
      { name: 'Work and parts', opens: 'quotation', main: ['inspected', 'quoted'] },
      { name: 'Move on', runs: 'move-car', stage: 'next', stages: ['received', 'approved'], main: ['approved'] },
      // Only for whose key has one of them: each comes with a pack of its own, which the owner turns on in the app's setup.
      ...['QuickBooks', 'Xero'].map((service) => ({ name: `Invoice in ${service}`, runs: `make-invoice-${service.toLowerCase()}`, stages: ['ready'], main: ['ready'], until: 'invoice', closed: true, fields: ['bill_to', 'same_customer'], confirm: `Make the invoice in ${service}?` })),
      { name: 'Hand over', runs: 'hand-over-car', stages: ['ready'], main: ['ready'], fields: ['mileage', 'next_due'], confirm: 'Hand over this car?' },
      // For a shop that writes its invoices itself. Whoever makes them in a service finds this among the small buttons.
      { name: 'Add your invoice', opens: 'own-invoice', stages: ['ready'], until: 'invoice', closed: true, quiet: ['make-invoice-quickbooks', 'make-invoice-xero'] },
      { name: 'Send the invoice', opens: 'message', about: 'invoice.{id}', once: 'invoice_file', closed: true },
      { name: 'Change the invoice', opens: 'own-invoice', quiet: true, once: 'own_invoice', closed: true },
      { name: 'Take the invoice off', runs: 'save-own-invoice', quiet: true, sets: { remove: true }, fields: [], once: 'own_invoice', closed: true, confirm: 'Take the invoice off this car, with its pages?' },
      { name: 'Correct details', runs: 'correct-car', quiet: true, fields: ['plate', 'car', 'mileage', 'customer_name', 'customer_phone', 'customer_email', 'wrong', 'promised_on', 'deposit'] },
      { name: 'Move to another stage', runs: 'move-car', quiet: true, fields: ['stage'] },
      { name: 'Cancel the visit', runs: 'cancel-visit', quiet: true, fields: ['deposit', 'reason'], confirm: 'Cancel this visit?' }] },
    { id: 'inspect', name: 'Inspect', block: 'checklist', from: 'see-car', runs: 'save-check', checklist: 'inspection', pictures: true,
      marks: [{ value: 'ok', name: 'OK', tone: 'success' }, { value: 'soon', name: 'Soon', tone: 'warning' }, { value: 'now', name: 'Now', tone: 'danger' }],
      then: { name: 'Ready to quote', runs: 'move-car', stage: 'inspected', stages: ['received'] } },
    { id: 'quotation', name: 'Work and parts', block: 'lines', from: 'see-car', runs: 'save-line',
      kinds: [{ value: 'work', name: 'Work', fields: ['what', 'hours', 'price', 'words', 'promised_on'] }, { value: 'part', name: 'Part', fields: ['what', 'part', 'quantity', 'price', 'words', 'promised_on'] }],
      words: 'put-in-customer-words', taxes: 'set-car-tax', sends: 'send-quotation', emails: 'email-quotation', records: 'record-answer', remove: DO.removed,
      follow: [{ do: DO.ordered, name: 'Ordered', states: ['accepted'], kinds: ['part'] }, { do: DO.done, name: 'Done', states: ['accepted', 'ordered'] },
        { do: DO.returned, name: 'Sent back', states: ['ordered'] }, { do: DO.kept, name: 'Kept', states: ['ordered'] }] },
    { id: 'own-invoice', name: 'Your invoice', block: 'form', from: 'see-car', runs: 'save-own-invoice', opens: 'car', pictures: PAPER, groups: [{ name: 'What it says', fields: ['invoice_total', 'invoice_number'] }] },
    { id: 'message', name: 'Message', block: 'message', from: 'see-message', runs: 'note-contact', emails: 'email-message', carries: 'email-invoice' },
    { id: 'offer', name: 'For you', block: 'offer', on: ['customer'], from: 'see-my-visit', runs: 'answer-quotation', asks: 'ask-the-shop', changes: 'change-my-booking', times: 'see-free-times' },
    { id: 'booking-page', name: 'Book a time', block: 'book', on: ['customer'], from: 'see-free-times', runs: 'book-online',
      groups: [{ name: 'What does your car need?', fields: ['service', 'wrong'], needs_one: true }, { name: 'When will you bring it?', fields: ['when'] }, { name: 'Your car', fields: ['plate', 'car'], needs_one: true }, { name: 'You', fields: ['customer_name', 'customer_phone', 'customer_email'] }],
      fields: { wrong: { label: 'In your own words', long: true, help: 'Such as a noise, a smell or a warning light.' }, car: { label: 'Car', help: 'Make, model and colour.' }, customer_name: 'Your name', customer_phone: { label: 'Phone', help: 'The shop calls you here if something changes.' }, customer_email: { label: 'Email', help: 'Only if you want.' } } },
  ],
  checklists: { inspection: [
    { group: 'Brakes', points: ['Front pads', 'Front discs', 'Rear pads', 'Rear discs', 'Brake fluid', 'Handbrake'] },
    { group: 'Tyres', points: ['Front left tyre', 'Front right tyre', 'Rear left tyre', 'Rear right tyre'] },
    { group: 'Lights', points: ['Headlights', 'Brake lights', 'Indicators', 'Number plate light'] },
    { group: 'Under the bonnet', points: ['Engine oil', 'Coolant', 'Battery', 'Belts', 'Air filter'] },
    { group: 'Under the car', points: ['Suspension', 'Exhaust', 'Leaks'] },
  ] },
};
const layoutRecipe = recipe({
  id: 'auto-repair-layout', pack: SLUG, name: 'The repair shop’s layout', tags: ['shop', 'layout'], depends_on: [DEPENDS[0]],
  description: 'It hands over the layout the shop app draws a repair shop from: its words, stages, screens and the points of an inspection. Read it before you change the layout, so your changes name stages and points that exist.',
  steps: [object('answer', LAYOUT)],
  output: [{ type: 'json', source: 'step.answer' }],
});

export const recipes = [seeCars, seeCar, receiveCar, saveCheck, addPicture, changePicture, saveLine, setTax, customerWords, sendQuotation, emailQuotation, recordAnswer, moveCar, correctCar, handOver, cancelVisit, saveInvoice,
  seeMine, answerQuotation, askShop, setRates, ownerCars, ownerCar, declinedWork, ...booking.recipes, ...contact.recipes, ...owner.recipes, layoutRecipe, canary(SLUG)];

const HIDDEN = new Set(['see-my-visit', 'answer-quotation', 'ask-the-shop', ...booking.HIDDEN, 'auto-repair-layout', `${SLUG}-require-records-runtime`]);
export const manifest = pack({
  slug: SLUG, name: 'Auto Repair', version: VERSION,
  description: 'Use Auto Repair in Recued for the day of a repair shop: let drivers book a time, receive the car, inspect it with photos and video, quote it, let the driver choose the lines and say yes from a link, repair it, hand it over, and know whom to write to and why. Each person in the shop uses it from a phone with a key of their own, in the shop app. No repair starts before a yes, no time is given twice, and no message goes out by itself.',
  tags: ['car', 'shop', 'repair', 'garage', 'booking', 'quotation', 'inspection', 'records', 'local-first', 'workflow'],
  dependencies: [{ type: 'pack', slug: 'shop-app', min_version: 1 }], requires: ['mail_send', 'notification_send'],
  entities, operations,
  recipes: recipes.map((r) => ({ recipe_id: r.recipe_id, version: r.version, visible: !HIDDEN.has(r.recipe_id) })),
});
