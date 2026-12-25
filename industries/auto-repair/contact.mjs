/** Who to contact, and why. The list only says who. A person at the shop sends each message or calls, and one tap notes it for everybody.
 *
 *  For a car that is ready, one that comes on the next day the shop is open, and a quotation without an answer, the reason is read from
 *  the records each time, so a card goes by itself when its reason does. What comes after a visit is written down as it ends, with the
 *  days it is for: a visit that is over changes no more. That is the work its driver said no to, the next service, and a thank-you.
 *
 *  A row of `contact` with a `how` means that somebody did it. Its id is the reason and what it is about, so there is one for each. */
import { ANSWER, BY, CLEAR, all, any, either, entity, first, fresh, guard, logged, notGone, object, operation, orElse, recipe, settings, staffOnly, sure, text } from '../../shared/parts.mjs';
import { C, DEPENDS, SLUG, VERSION, is, known, now, ops, ownThere, papersOf, printOf, staff, today } from './steps.mjs';
import { MESSAGES } from './usual.mjs';

/** `holds`: for so many days one message is enough. After them the card is back if its reason still is there: a car that stands ready a
 *  week after its driver was told. An `offer` has its own days instead. A driver can say that they want none, and nobody gets one while
 *  their car is here or booked. `from` and `to` are days after the visit, or after the day the next service is due. */
export const REASONS = [
  { id: 'ready', name: 'Ready to collect', holds: 7, offer: false }, { id: 'tomorrow', name: 'Comes next', holds: 30, offer: false }, { id: 'quotation', name: 'No answer yet', holds: 7, offer: false },
  { id: 'declined', name: 'Said no to work', holds: 0, offer: true, from: 7, to: 37 }, { id: 'due', name: 'Next service', holds: 0, offer: true, from: -30, to: 14 }, { id: 'thanks', name: 'Say thank you', holds: 0, offer: true, from: 1, to: 5 },
];
/** What a person can write about besides: the shop's own invoice, from the car's page. Nobody is put on the list for it. */
const ABOUT_INVOICE = { id: 'invoice', name: 'Invoice', holds: 7, offer: false }, KINDS = [...REASONS, ABOUT_INVOICE];
/** The columns of the screen “To contact”, each there only while something is in it. */
export const CONTACT_STAGES = [...REASONS, { id: 'done', name: 'Done today' }].map(({ id, name }) => ({ id, name, hide: true }));
/** What is written down for each way. The app's block for a message has these ways. */
const DID = { text: 'Wrote a text message', whatsapp: 'Wrote on WhatsApp', call: 'Called', skip: 'Nothing to send', never: 'Wants no more offers', undo: 'Put it back on the list' };

export const entities = {
  contact: entity('contact', [
    ['id', 'pk', 'pii:external_id'], ['reason', 's1'], ['about', 's2', 'pii:external_id'], ['how', 's3', 'optional'], ['changed_by', 's4', 'pii:name'], ['changed_by_id', 's5', 'optional', 'pii:external_id'], ['last_change', 's6', 'pii:content'],
    ['plate', 's7', 'optional', 'pii:external_id'], ['customer_name', 's8', 'optional', 'pii:name'], ['customer_phone', 's9', 'optional', 'pii:phone'], ['customer_email', 's10', 'optional', 'pii:email'],
    ['car', 't1', 'optional', 'pii:content'], ['what', 't2', 'optional', 'pii:content'], ['plate_print', 'n1', 'optional', 'pii:external_id'],
    ['from', 'd1'], ['until', 'd2'], ['day', 'd3', 'optional'], ['offer', 'b1'], ['never', 'b2'],
  ]),
  wording: entity('wording', [['id', 'pk'], ...KINDS.map(({ id }, i) => [id, `s${i + 1}`, 'optional']), ['review', 's8', 'optional']]),
};
export const operations = [
  operation(SLUG, 'contact.get', 'Read whether a driver was contacted about one thing.'),
  operation(SLUG, 'contact.search', 'List who to contact on a day, who was contacted, and who wants no offers.', { filter_fields: ['from', 'until', 'never', 'plate_print'], sort_fields: ['from'] }),
  operation(SLUG, 'contact.create', 'Note that a driver was contacted.'),
  operation(SLUG, 'contact.update', 'Note that a driver was contacted, or take that back. Nothing is written when somebody changed it since it was read.'),
  operation(SLUG, 'wording.get', 'Read the shop’s messages to drivers.'),
  operation(SLUG, 'wording.create', 'Set the shop’s messages to drivers for the first time.'),
  operation(SLUG, 'wording.update', 'Change the shop’s messages to drivers.'),
];

/* ── Shared steps ─────────────────────────────────────────────────────────────────────────────────────────────────── */

const OWNER_INSTEAD = 'In Recued, use “Whom to contact”.';
const DAY_MS = 86_400_000;
const map = (id, array, expression, more = {}) => ({ id, transform: 'map', array: Array.isArray(array) ? array : `{{step.${array}}}`, expression, ...more });
const written = (id, array, format, output_field) => ({ id, transform: 'map', array: `{{step.${array}}}`, apply: 'date_format', field: 'ms', format, time_zone: 'UTC', output_field });
/** `field` without any `sign`, as `phone_key`. */
const bare = (id, array, field, sign) => ({ id, transform: 'map', array: `{{step.${array}}}`, apply: 'replace', field, pattern: sign, replacement: '', all: true, output_field: 'phone_key' });
const joined = (parts, separator, fallback) => ({ $concat: { parts, separator, ...(fallback === undefined ? {} : { fallback }) } });
/** The shop's messages. One the owner emptied is one the shop does not send, so what they saved counts as it is. */
const messages = [fresh('wording', C('wording.get'), { id: 'shop' }), either('messages', '{{step.wording.record}}', '{{step.wording.record}}', MESSAGES)];
/** What a row keeps of the driver and the car. */
const OF_DRIVER = (from) => Object.fromEntries(['plate', 'plate_print', 'car', 'customer_name', 'customer_phone', 'customer_email'].map((f) => [f, `{{${from}.${f}}}`]));

/** What comes after a visit, for the transaction that ends it: `contact_ops` puts its driver on the list, and `older_ops` takes off what an
 *  earlier visit of the same car had put there. `on` has for each reason what it rests on, and one with nothing there is none.
 *  A visit that was cancelled says nothing about the next service, so that one stays. */
export const afterVisit = ({ on, due = '', cancelled = false }) => {
  const rows = REASONS.filter(({ id }) => on[id] !== undefined), day = (n) => `{{step.contact_days.${n}.day}}`;
  return [
    { id: 'declined_lines', transform: 'filter', array: '{{step.lines_found.records}}', field: 'state', operator: 'equal', value: 'declined' },
    { id: 'declined_names', transform: 'pluck', array: '{{step.declined_lines}}', field: 'what' }, { id: 'declined_work', transform: 'join', array: '{{step.declined_names}}', separator: ', ' },
    map('contact_ms', [...rows.flatMap(({ id, from, to }) => [from, to].map((plus) => ({ day: `${id === 'due' ? due : '{{step.today}}'}T00:00:00Z`, plus }))), { day: '{{step.today}}T00:00:00Z', plus: -1 }], '{{item.day | date_ms}}', { output_field: 'ms' }),
    map('contact_moved', 'contact_ms', `{{item.ms}} + {{item.plus}} * ${DAY_MS}`, { output_field: 'ms' }), written('contact_days', 'contact_moved', 'YYYY-MM-DD', 'day'),
    { id: 'contact_rows', transform: 'filter', field: 'on', operator: 'is_not_empty', array: rows.map(({ id }, n) => ({ on: on[id], op: { entity: 'contact', action: 'create', args: { id: `${id}.{{step.visit.record.id}}`, values: {
      reason: id, about: '{{step.visit.record.id}}', how: null, ...BY, last_change: 'Put it on the list', ...OF_DRIVER('step.visit.record'), what: id === 'declined' ? '{{step.declined_work}}' : '', from: day(n * 2), until: day(n * 2 + 1), day: id === 'due' ? due : null, offer: true, never: false } } } })) },
    { id: 'contact_ops', transform: 'pluck', array: '{{step.contact_rows}}', field: 'op' },
    any('no_older', '{{step.visit.record.plate_print}} is_null', ...(cancelled ? ['{{step.declined_work}} is_empty'] : [])),
    fresh('older_found', C('contact.search'), { filters: { plate_print: '{{step.visit.record.plate_print}}', until: { op: 'gte', value: '{{step.today}}' } }, limit: 90 }, { skip_when: '{{step.no_older}} equal true' }),
    { id: 'older', transform: 'filter', array: '{{step.older_found.records}}', field: 'reason', operator: 'not_in', value: cancelled ? ['due'] : [] }, ops('contact', 'older_ops', '{{step.older}}', { until: day(rows.length * 2) }),
  ];
};

/* ── The list ─────────────────────────────────────────────────────────────────────────────────────────────────────── */

const WHO = { title: joined(['{{item.plate}}'], '', '{{item.car}}'), car: '{{item.car}}', customer: '{{item.customer_name}}', phone: '{{item.customer_phone}}', email: '{{item.customer_email}}' };
/** One that is not from a row of its own: nobody has done it yet. */
const card = (id, stage, more) => ({ id, stage, ...WHO, what: '', day: null, since: null, ...more });

/** Who to contact now: `to_do`, with the reason of each in `stage`. */
const whoNow = [now, today, ...messages,
    { id: 'sent_ones', transform: 'filter', array: REASONS.map(({ id }) => ({ id, text: `{{step.messages.${id}}}`, needs: id === 'thanks' ? '{{step.messages.review}}' : 'nothing' })), conditions: [{ field: 'text', operator: 'is_not_empty' }, { field: 'needs', operator: 'is_not_empty' }] }, { id: 'reasons', transform: 'pluck', array: '{{step.sent_ones}}', field: 'id' },
    // The next day the shop is open: the first after today with times to bring a car in, and not closed.
    { id: 'midnight', transform: 'date_parse', input: '{{step.today}}T00:00:00', time_zone: '{{context.server.time_zone}}' }, { id: 'today_ms', transform: 'date_parse', input: '{{step.today}}T00:00:00Z' },
    map('moments', Array.from({ length: 30 }, (_, i) => ({ away: i + 1 })), { ms: `{{step.today_ms}} + {{item.away}} * ${DAY_MS}` }), written('dated', 'moments', 'YYYY-MM-DD', 'day'), written('named', 'dated', 'dddd', 'weekday'),
    fresh('hours', C('hours.get'), { id: 'shop' }), { id: 'offered', transform: 'json_parse', input: '{{step.hours.record.offered}}' }, { id: 'open_weekdays', transform: 'pluck', array: '{{step.offered}}', field: 'weekday' },
    fresh('closed_days', C('day.search'), { filters: { closed: true, day: { op: 'gte', value: '{{step.today}}' } }, sort: 'day', limit: 200 }), { id: 'closed_ids', transform: 'pluck', array: '{{step.closed_days.records}}', field: 'id' },
    { id: 'workdays', transform: 'filter', array: '{{step.named}}', conditions: [{ field: 'weekday', operator: 'in', value: '{{step.open_weekdays}}' }, { field: 'day', operator: 'not_in', value: '{{step.closed_ids}}' }] },
    // What is so now.
    { ...fresh('cars', C('visit.search'), { filters: { archived: false }, sort: '_record.created_at', limit: 200 }), pages: 'all' }, { ...fresh('booked', C('booking.search'), { filters: { open: true }, sort: 'day', limit: 200 }), pages: 'all' },
    fresh('sent', C('quotation.search'), { filters: { state: 'sent' }, sort: '_record.created_at', limit: 200 }),
    // A car's stage is a reason only where it is called the same. All others fall away below.
    map('ready', 'cars.records', card('ready.{{item.id}}', '{{item.counts_as}}', { since: '{{item._record.updated_at}}' })),
    { id: 'coming', transform: 'filter', array: '{{step.booked.records}}', conditions: [{ field: 'day', operator: 'equal', value: '{{step.workdays.0.day}}' }, { field: 'state', operator: 'equal', value: 'booked' }] }, { id: 'by_time', transform: 'sort', array: '{{step.coming}}', field: 'at', direction: 'asc' },
    map('tomorrow', 'by_time', card('tomorrow.{{item.id}}.{{item.day}}', 'tomorrow', { what: joined(['{{item.time}}', '{{item.service}}'], ' · '), day: '{{item.day}}' })),
    map('refs', 'cars.records', { ref: 'visit/{{item.id}}', about: '{{item.id}}', ...OF_DRIVER('item') }),
    { id: 'quoted', transform: 'enrich_by', array: '{{step.sent.records}}', with: '{{step.refs}}', key: 'visit_ref', with_key: 'ref', fields: { about: 'about', plate: 'plate', car: 'car', customer_name: 'customer_name', customer_phone: 'customer_phone', customer_email: 'customer_email' } },
    // The store writes 121 euros as "121.0000". It is read as text, so nothing is rounded.
    { id: 'halved', transform: 'map', array: '{{step.quoted}}', apply: 'split', field: 'total', delimiter: '.', output_field: 'amount' }, { id: 'priced', transform: 'map', array: '{{step.halved}}', apply: 'truncate', field: 'amount.1', max_length: 2, suffix: '', output_field: 'hundredths' },
    map('quotes', 'priced', card('quotation.{{item.about}}.{{item.id}}', 'quotation', { what: '{{item.amount.0}}.{{item.hundredths}} {{item.currency}}', since: '{{item._record.created_at}}', sent_ms: '{{item._record.created_at | date_ms}}' })),
    { id: 'two_days', transform: 'math', expression: `{{step.midnight}} - ${DAY_MS}` }, { id: 'unanswered', transform: 'filter', array: '{{step.quotes}}', field: 'sent_ms', operator: 'less', value: '{{step.two_days}}' },
    // What was written down when a visit ended, and who was contacted already.
    { ...fresh('rows', C('contact.search'), { filters: { from: { op: 'lte', value: '{{step.today}}' }, until: { op: 'gte', value: '{{step.today}}' } }, sort: 'from', limit: 200 }), pages: 'all' },
    { ...fresh('nevers', C('contact.search'), { filters: { never: true }, limit: 200 }), pages: 'all' },
    // Nobody gets an offer whose car is here or booked, or who wants none; and one car has one at a time. A car without a plate is only itself.
    // “+34 633 111” and “+34633-111” are one number, and an address is the same in capitals.
    { id: 'both', transform: 'flatten', array: ['{{step.rows.records}}', '{{step.nevers.records}}'] }, bare('spaced', 'both', 'customer_phone', ' '), bare('dashed', 'spaced', 'phone_key', '-'), { id: 'keyed', transform: 'map', array: '{{step.dashed}}', apply: 'lowercase', field: 'customer_email', output_field: 'email_key' },
    { id: 'offer_rows', transform: 'filter', array: '{{step.keyed}}', field: 'offer', operator: 'equal', value: true }, map('marked', 'offer_rows', joined(['{{item.plate_print}}'], '', '{{item.id}}'), { output_field: 'mark' }), { id: 'one_each', transform: 'unique', array: '{{step.marked}}', field: 'mark' },
    { id: 'around', transform: 'flatten', array: ['{{step.cars.records}}', '{{step.booked.records}}'] }, map('here_now', 'around', [joined(['{{item.plate_print}}'], '', '-')]),
    { id: 'unwilling', transform: 'filter', array: '{{step.keyed}}', field: 'never', operator: 'equal', value: true }, map('none_for', 'unwilling', ['plate_print', 'phone_key', 'email_key'].map((key) => joined([`{{item.${key}}}`], '', '-'))), { id: 'left_alone', transform: 'flatten', depth: 2, array: ['{{step.here_now}}', '{{step.none_for}}'] },
    { id: 'open_offers', transform: 'filter', array: '{{step.one_each}}', conditions: [{ field: 'how', operator: 'is_empty' }, ...['mark', 'phone_key', 'email_key'].map((field) => ({ field, operator: 'not_in', value: '{{step.left_alone}}' }))] },
    map('offers', 'open_offers', card('{{item.id}}', '{{item.reason}}', { what: '{{item.what}}', day: '{{item.day}}' })),
    { id: 'cards', transform: 'flatten', array: ['{{step.ready}}', '{{step.tomorrow}}', '{{step.unanswered}}', '{{step.offers}}'] },
    { id: 'with_row', transform: 'enrich_by', array: '{{step.cards}}', with: '{{step.rows.records}}', key: 'id', with_key: 'id', fields: { how: 'how', revision: '_record.revision' } },
    { id: 'wanted', transform: 'filter', array: '{{step.with_row}}', conditions: [{ field: 'stage', operator: 'in', value: '{{step.reasons}}' }, { field: 'how', operator: 'is_empty' }] },
    // Whoever cannot be reached is on no list.
    { id: 'reachable', transform: 'filter', array: '{{step.wanted}}', mode: 'any', conditions: [{ field: 'phone', operator: 'is_not_empty' }, { field: 'email', operator: 'is_not_empty' }] }, map('to_do', 'reachable', true, { output_field: 'todo' }),
];
const seeWho = recipe({
  id: 'see-who-to-contact', pack: SLUG, name: 'See who to contact', tags: ['staff', 'shop', 'contact', 'board'], depends_on: DEPENDS,
  description: 'Only for the shop app: the drivers somebody at the shop should write to or call today, by reason. Their car is ready, it comes on the next day the shop is open, their quotation has no answer after two days, they said no to work a week ago, the next service is due, or a thank-you. It sends nothing by itself.',
  steps: [staffOnly(OWNER_INSTEAD), ...notGone, ...whoNow,
    { id: 'contacted', transform: 'filter', array: '{{step.rows.records}}', field: 'how', operator: 'is_not_empty' }, map('done', 'contacted', { id: '{{item.id}}', stage: 'done', ...WHO, what: '{{item.changed_by}}: {{item.last_change}}', day: null, since: null, todo: false, revision: '{{item._record.revision}}', done_ms: '{{item._record.updated_at | date_ms}}' }),
    { id: 'done_today', transform: 'filter', array: '{{step.done}}', field: 'done_ms', operator: 'greater_or_equal', value: '{{step.midnight}}' }, { id: 'all_rows', transform: 'flatten', array: ['{{step.to_do}}', '{{step.done_today}}'] },
    { id: 'table', transform: 'to_table', array: '{{step.all_rows}}', columns: [{ field: 'stage', label: 'Why' }, { field: 'title', label: 'Plate' }, { field: 'car', label: 'Car' }, { field: 'customer', label: 'Driver' }, { field: 'phone', label: 'Phone' }, { field: 'what', label: 'What' }, { field: 'day', label: 'Day' }, { field: 'since', label: 'Since', format: 'date' },
      { field: 'todo', label: 'To do' }, { field: 'revision', label: 'Version' }, { field: 'id', label: 'Card' }] }],
  output: [{ type: 'table', source: 'step.table' }],
});
const listWho = recipe({
  id: 'list-who-to-contact', pack: SLUG, name: 'Whom to contact', tags: ['shop', 'contact', 'customers', 'calls', 'messages', 'follow-up', 'today'], depends_on: [DEPENDS[0]],
  description: 'It lists the drivers your people should write to or call today, and why: a car that is ready or comes next, a quotation without an answer, work they said no to, the next service, or a thank-you. It answers “who needs a call today?”. It sends nothing: your people do that in the shop app.',
  steps: [...whoNow, { id: 'in_words', transform: 'enrich_by', array: '{{step.to_do}}', with: REASONS.map(({ id, name }) => ({ id, name })), key: 'stage', with_key: 'id', fields: { why: 'name' } },
    { id: 'table', transform: 'to_table', array: '{{step.in_words}}', columns: [{ field: 'why', label: 'Why' }, { field: 'title', label: 'Plate' }, { field: 'car', label: 'Car' }, { field: 'customer', label: 'Driver' }, { field: 'phone', label: 'Phone' }, { field: 'email', label: 'Email' }, { field: 'what', label: 'What' }, { field: 'day', label: 'Day' },
      { field: 'since', label: 'Since', format: 'date' }, { field: 'id', label: 'Card' }] }],
  output: [{ type: 'table', source: 'step.table', group_by: 'why' }],
});

/* ── One driver ───────────────────────────────────────────────────────────────────────────────────────────────────── */

const ID = { label: 'Card', type: 'string', help: 'Its id, as “See who to contact” gives it.' };
const GONE = 'This is not on the list any more.', ABOUT = '{{step.parts.1}}', TITLE = '{{step.title}}';
/** A card's id says why and what it is about: a visit, or a booking and its day. What is only put on the list when a visit ends has a row. */
const theCard = [
  { id: 'parts', transform: 'split', input: '{{config.id}}', delimiter: '.' }, sure({ id: 'kind', transform: 'find', array: KINDS, field: 'id', operator: 'equal', value: '{{step.parts.0}}' }, '{{step.kind}} is_null', GONE),
  fresh('row', C('contact.get'), { id: '{{config.id}}' }), sure(all('made_up', '{{step.kind.offer}} equal true', '{{step.row.record}} is_null'), '{{step.made_up}} equal true', GONE), is('of_booking', '{{step.kind.id}}', 'tomorrow'),
  fresh('booking', C('booking.get'), { id: ABOUT }, { skip_when: '{{step.of_booking}} equal false' }), fresh('visit', C('visit.get'), { id: ABOUT }, { skip_when: '{{step.of_booking}} equal true' }),
  sure(first('thing', '{{step.booking.record}}', '{{step.visit.record}}'), '{{step.thing}} is_null', GONE), orElse('title', '{{step.thing.plate}}', '{{step.thing.car}}'), now, today,
  // What was done holds for its days. A driver's wish for no more offers holds until somebody takes it back.
  { id: 'days_left', transform: 'date_diff', from: '{{step.today}}', to: '{{step.row.record.until}}', unit: 'days' }, any('holds', '{{step.days_left}} greater_or_equal 0', '{{step.row.record.never}} equal true'), all('contacted', '{{step.row.record.how}} is_not_empty', '{{step.holds}} equal true'),
];

const fact = (name, label, value) => ({ name, label, value });
const seeMessage = recipe({
  id: 'see-message', pack: SLUG, name: 'See a message to a driver', tags: ['staff', 'shop', 'contact'], depends_on: DEPENDS,
  description: 'Only for the shop app: one driver to contact, with the reason, their phone number and email address, the shop’s message for it and what goes into it. It also says who has contacted them already.',
  variables: { id: ID },
  steps: [...staff, ...theCard, fresh('quotation', C('quotation.get'), { id: '{{step.parts.2}}' }, { skip_when: '{{step.kind.id}} not_equal quotation' }), fresh('rates', C('rates.get'), { id: 'shop' }), fresh('hours', C('hours.get'), { id: 'shop' }), ...messages,
    { id: 'message', transform: 'find', array: KINDS.map(({ id }) => ({ id, text: `{{step.messages.${id}}}` })), field: 'id', operator: 'equal', value: '{{step.kind.id}}' },
    // What an invoice comes to is what the driver pays, unless a service bills them in another currency than the shop's.
    fresh('invoice', C('invoice.get'), { id: ABOUT }, { skip_when: '{{step.of_booking}} equal true' }), ownThere, all('billed', '{{step.invoice.record.made}} equal true', '{{step.invoice.record.currency}} equal {{step.rates.record.currency}}'), either('to_pay', '{{step.billed}}', '{{step.invoice.record.total}}', '{{step.visit.record.agreed_total}}'),
    // The files of the shop's own, for the driver to open, and for an email to carry.
    fresh('pictures_found', C('picture.search'), { filters: { visit_ref: `visit/${ABOUT}` }, sort: '_record.created_at', limit: 200 }, { skip_when: '{{step.kind.id}} not_equal invoice' }), papersOf('papers', '{{step.pictures_found.records}}'), known('paper_there', '{{step.papers}}'), map('files', 'papers', { id: '{{item.id}}', kind: '{{item.kind}}', caption: '{{item.caption}}' }),
    // While the card is open its reason can pass.
    { id: 'reason', transform: 'find', field: 'id', operator: 'equal', value: '{{step.kind.id}}', array: [
      { id: 'ready', is: '{{step.visit.record.counts_as}} {{step.visit.record.archived}}', while: 'ready false', say: 'This car is not waiting to be collected any more.' }, { id: 'tomorrow', is: '{{step.booking.record.state}} {{step.booking.record.day}}', while: 'booked {{step.parts.2}}', say: 'This booking was moved or cancelled.' },
      { id: 'quotation', is: '{{step.quotation.record.state}}', while: 'sent', say: 'The driver has answered, or there is a newer quotation.' },
      { id: 'invoice', is: '{{step.own_there}} {{step.paper_there}}', while: 'true true', say: 'There is no invoice here that the driver could open. Add a photo or a PDF of it first.' }] }, all('over', '{{step.reason}} is_not_null', '{{step.reason.is}} not_equal {{step.reason.while}}'), either('why_over', '{{step.over}}', '{{step.reason.say}}', ''),
    { id: 'when', transform: 'switch', input: '{{step.kind.id}}', cases: { tomorrow: '{{step.booking.record.day}} {{step.booking.record.time}}', due: '{{step.row.record.day}}' }, default: null }, { id: 'work', transform: 'switch', input: '{{step.kind.id}}', cases: { tomorrow: '{{step.booking.record.service}}', declined: '{{step.row.record.what}}' }, default: null },
    { id: 'total', transform: 'switch', input: '{{step.kind.id}}', cases: { ready: '{{step.to_pay}}', invoice: '{{step.to_pay}}', quotation: '{{step.quotation.record.total}}' }, default: null }, { id: 'number', transform: 'switch', input: '{{step.kind.id}}', cases: { invoice: '{{step.invoice.record.number}}' }, default: null }, either('opens', '{{step.of_booking}}', 'booking', 'car'), either('told', '{{step.contacted}}', { who: '{{step.row.record.changed_by}}', what: '{{step.row.record.last_change}}', at: '{{step.row.record._record.updated_at}}' }, null), orElse('car', '{{step.thing.car}}', TITLE), orElse('revision', '{{step.row.record._record.revision}}', 0),
    { id: 'facts', transform: 'flatten', array: [[fact('customer_name', 'Driver', '{{step.thing.customer_name}}'), fact('customer_phone', 'Phone', '{{step.thing.customer_phone}}'), fact('customer_email', 'Email', '{{step.thing.customer_email}}'), fact('car', 'Car', '{{step.thing.car}}'), fact('work', 'Work', '{{step.work}}'), fact('on_day', 'When', '{{step.when}}'), fact('total', 'Total', '{{step.total}}'),
      fact('valid_until', 'Valid until', '{{step.quotation.record.valid_until}}'), fact('invoice_number', 'Invoice number', '{{step.number}}')]] },
    object('answer', { id: '{{config.id}}', title: TITLE, stage: '{{step.kind.id}}', revision: '{{step.revision}}', closed: '{{step.over}}', say: '{{step.why_over}}', phone: '{{step.thing.customer_phone}}', email: '{{step.thing.customer_email}}', text: '{{step.message.text}}', files: '{{step.files}}', facts: '{{step.facts}}', about: { screen: '{{step.opens}}', id: ABOUT }, told: '{{step.told}}', offer: '{{step.kind.offer}}',
      books: '{{step.hours.record.online}}', money: { currency: '{{step.rates.record.currency}}', mailbox: '{{step.rates.record.mailbox}}' },
      values: { customer: '{{step.thing.customer_name}}', car: '{{step.car}}', plate: '{{step.thing.plate}}', when: '{{step.when}}', work: '{{step.work}}', total: '{{step.total}}', shop: '{{step.rates.record.shop_name}}', phone: '{{step.rates.record.shop_phone}}', review: '{{step.messages.review}}' } })],
  output: [{ type: 'json', source: 'step.answer' }],
});

/** Notes that somebody contacted the driver, or takes it back. `before` runs once it is sure that nobody was first. */
export const noted = ({ how, before = [], did, say }) => [...staff, ...theCard,
  is('undo', how, 'undo'), is('mine', '{{step.row.record.changed_by_id}}', '{{step.person.record.id}}'), is('same_way', '{{step.row.record.how}}', how), all('did_it', '{{step.contacted}} equal true', '{{step.mine}} equal true', '{{step.same_way}} equal true'),
  all('not_done', '{{step.undo}} equal true', '{{step.contacted}} equal false'), any('already', '{{step.did_it}} equal true', '{{step.not_done}} equal true'), all('beaten', '{{step.contacted}} equal true', '{{step.undo}} equal false', '{{step.mine}} equal false'),
  object('refused', { done: false, why: 'first', who: '{{step.row.record.changed_by}}', what: '{{step.row.record.last_change}}', at: '{{step.row.record._record.updated_at}}', id: '{{config.id}}', revision: '{{step.row.record._record.revision}}', say: '{{step.row.record.changed_by}} was first: {{step.row.record.last_change}}.' }, { skip_when: '{{step.beaten}} equal false', stop_when: '{{step.beaten}} equal true' }),
  is('never', how, 'never'), sure(all('not_an_offer', '{{step.never}} equal true', '{{step.kind.offer}} equal false'), '{{step.not_an_offer}} equal true', 'This one is about the car as it is now, so it is no offer.'), ...before,
  either('how_now', '{{step.undo}}', null, how), did, { id: 'enough_until', transform: 'date_add', date: '{{step.today}}', amount: '{{step.kind.holds}}', unit: 'days' }, { id: 'enough_day', transform: 'date_format', date: '{{step.enough_until}}', format: 'YYYY-MM-DD', time_zone: 'UTC' }, either('until', '{{step.kind.offer}}', '{{step.row.record.until}}', '{{step.enough_day}}'),
  { id: 'made', op: C('contact.create'), skip_when: '{{step.row.record}} is_not_null', args: { id: '{{config.id}}', values: { reason: '{{step.kind.id}}', about: ABOUT, how: '{{step.how_now}}', ...BY, last_change: '{{step.did}}', ...OF_DRIVER('step.thing'), what: '', from: '{{step.today}}', until: '{{step.until}}', day: null, offer: false, never: false } } },
  any('unchanged', '{{step.row.record}} is_null', '{{step.already}} equal true'), { id: 'changed', op: C('contact.update'), skip_when: '{{step.unchanged}} equal true', args: { id: '{{config.id}}', expected_version: VERSION, expected_revision: '{{step.row.record._record.revision}}', set: { how: '{{step.how_now}}', until: '{{step.until}}', never: '{{step.never}}', ...BY, last_change: '{{step.did}}' }, unset: [] } },
  first('after', '{{step.made.record}}', '{{step.changed.record}}', '{{step.row.record}}'),
  logged({ key: `${SLUG}-contact-{{step.after.id}}-r{{step.after._record.revision}}`, from: 'step.after', industry: SLUG, thing: ABOUT, title: TITLE, what: '{{step.after.last_change}}: {{step.kind.name}}' }),
  object('answer', { done: true, already: '{{step.already}}', id: '{{config.id}}', revision: '{{step.after._record.revision}}', say }),
];
const noteContact = recipe({
  id: 'note-contact', pack: SLUG, name: 'Note that a driver was contacted', tags: ['staff', 'shop', 'contact'], depends_on: DEPENDS,
  description: 'Only for the shop app: somebody wrote to a driver or called them, so the card leaves the list for everybody and the car’s story says who did it. It can be put back. A driver who wants no more offers gets none, for this car or at this phone number or address.',
  variables: { id: ID, how: { label: 'How', type: 'enum', options: Object.keys(DID), default: 'call' } },
  steps: noted({ how: '{{config.how}}', did: { id: 'did', transform: 'switch', input: '{{config.how}}', cases: DID, default: 'Contacted the driver' }, say: '{{step.after.last_change}}.' }),
  output: ANSWER,
});
/** What an email to the driver needs, whatever it carries: a mailbox, an address and words. An address goes into the send's id as a print of it. */
export const EMAIL = { id: ID, to: { label: 'To', type: 'string', default: '', help: 'Leave it empty for the driver’s own address.' }, subject: { label: 'Subject', type: 'string' }, body: { label: 'Text', type: 'long_text' } };
export const addressed = [
  sure(fresh('rates', C('rates.get'), { id: 'shop' }), '{{step.rates.record.mailbox}} is_empty', 'The owner chooses the mailbox first, in Recued: “Your repair shop’s rates”.'), sure(orElse('to', '{{config.to}}', '{{step.thing.customer_email}}'), '{{step.to}} is_empty', 'There is no email address for this driver. Write one, or send a text message.'),
  guard('text_needed', '{{config.body}} is_empty', 'Write the message.'), { id: 'to_print', transform: 'sha256', input: '{{step.to}}' }, { id: 'to_short', transform: 'truncate', input: '{{step.to_print}}', max_length: 16, suffix: '' },
];
/** The email itself. One goes to an address once a day at most, and a tap that comes twice is one. `mark`: what makes it another one than the last, and `attachments` the files it carries. */
export const sendIt = ({ mark = '', attachments } = {}) => [
  { id: 'sent', op: 'core.mail.send', args: { sender_mail_instance: '{{step.rates.record.mailbox}}', to: ['{{step.to}}'], subject: '{{config.subject}}', body: '{{config.body}}', body_format: 'text', reconciliation_id: `${SLUG}-contact-{{config.id}}-{{step.today}}-{{step.to_short}}${mark}`, ...(attachments ? { attachments } : {}) } },
  either('said', '{{step.sent.already_sent}}', 'This email already went to {{step.to}}.', 'Emailed to {{step.to}}.'),
];
const emailMessage = recipe({
  id: 'email-message', pack: SLUG, name: 'Email a message to a driver', tags: ['staff', 'shop', 'contact', 'email'], depends_on: [...DEPENDS, 'recued'],
  description: 'Only for the shop app: it emails one message from the list “To contact” to its driver, from the mailbox chosen in “Your repair shop’s rates”, and notes that. The person’s contract also needs “Your mail”, under this recipe. One message goes to an address once a day at most, however often the phone repeats the tap.',
  variables: EMAIL, steps: noted({ how: 'email', did: text('did', 'Wrote an email'), say: '{{step.said}}', before: [...addressed, ...sendIt()] }),
  output: ANSWER,
});

/* ── The owner ────────────────────────────────────────────────────────────────────────────────────────────────────── */

const NAMES = 'Names in braces are filled in: {customer}, {car}, {plate}, {when}, {work}, {total}, {shop}, {phone}, {link} for the driver’s own page and {book} for the page to book. A line whose name has nothing to say is left out.';
const TEXTS = {
  ready: { label: 'The car is ready', help: `${NAMES} Leave a message empty, and nobody is asked to send it.` }, tomorrow: { label: 'The working day before a booking' }, quotation: { label: 'No answer to a quotation after two days' },
  declined: { label: 'Work they said no to, a week later' }, due: { label: 'The next service, a month before' }, thanks: { label: 'A thank-you, the day after', help: 'Only with an address for reviews, which {review} stands for.' },
  invoice: { label: 'Your own invoice', help: 'Somebody sends it from the car’s page, once a photo or a PDF of the invoice is there.' },
};
const setMessages = recipe({
  id: 'set-driver-messages', pack: SLUG, name: 'Your messages to drivers', tags: ['shop', 'contact', 'customers', 'messages'], depends_on: [DEPENDS[0]],
  description: 'It sets the words of the messages your people send to drivers from the list “To contact”, and where drivers can write a review. What you leave empty stays as it was. A message you empty is one nobody is asked to send. It also says which drivers want no offers, and lets one have them again.',
  variables: { ...Object.fromEntries(Object.entries(TEXTS).map(([id, field]) => [id, { type: 'long_text', default: '', ...field }])), review: { label: 'The address where drivers write reviews', type: 'string', default: '', help: 'With it, the list also reminds you to thank each driver the day after.' },
    again: { label: 'Offers again to', type: 'string', default: '', help: 'A driver who wanted no more offers and wants them after all: their number plate, phone number or email address.' }, clear: CLEAR },
  steps: [fresh('before', C('wording.get'), { id: 'shop' }), either('base', '{{step.before.record}}', '{{step.before.record}}', MESSAGES), ...settings('step.base', Object.fromEntries(Object.keys(MESSAGES).map((name) => [name, '']))),
    all('no_address', '{{step.next.review}} is_not_empty', '{{step.next.review}} not_contains ://'), guard('address_check', '{{step.no_address}} equal true', 'Write the whole address for reviews, with https:// in front.'),
    { ...fresh('nevers', C('contact.search'), { filters: { never: true }, limit: 200 }), pages: 'all' }, { id: 'again_upper', transform: 'uppercase', input: '{{config.again}}' }, ...printOf('{{step.again_upper}}'),
    { id: 'same_driver', transform: 'filter', array: '{{step.nevers.records}}', mode: 'any', conditions: [['plate_print', '{{step.plate_print}}'], ['customer_phone', '{{config.again}}'], ['customer_email', '{{config.again}}']].map(([field, value]) => ({ field, operator: 'equal', value })) }, either('willing', '{{config.again}}', '{{step.same_driver}}', []),
    sure(all('nobody', '{{config.again}} is_not_empty', '{{step.willing}} is_empty'), '{{step.nobody}} equal true', 'Nobody by this number plate, phone number or email address wanted no offers.'),
    ops('contact', 'willing_ops', '{{step.willing}}', { never: false, how: null, changed_by: 'The owner', changed_by_id: '', last_change: 'Offers again' }), { id: 'let_them', op: C('visit.batch'), skip_when: '{{step.willing}} is_empty', args: { ops: '{{step.willing_ops}}' } },
    { id: 'willing_ids', transform: 'pluck', array: '{{step.willing}}', field: 'id' }, { id: 'unwilling', transform: 'filter', array: '{{step.nevers.records}}', field: 'id', operator: 'not_in', value: '{{step.willing_ids}}' }, map('unwilling_names', 'unwilling', joined(['{{item.customer_name}}', '{{item.plate}}'], ' ', '{{item.customer_phone}}')), { id: 'want_none', transform: 'join', array: '{{step.unwilling_names}}', separator: ', ' },
    object('values', Object.fromEntries(Object.keys(MESSAGES).map((name) => [name, `{{step.next.${name}}}`]))),
    { id: 'made', op: C('wording.create'), skip_when: '{{step.before.record}} is_not_null', args: { id: 'shop', values: '{{step.values}}' } }, all('same', ...Object.keys(MESSAGES).map((name) => `{{step.values.${name}}} equal {{step.before.record.${name}}}`)), any('no_change', '{{step.before.record}} is_null', '{{step.same}} equal true'),
    { id: 'changed', op: C('wording.update'), skip_when: '{{step.no_change}} equal true', args: { id: 'shop', expected_version: VERSION, expected_revision: '{{step.before.record._record.revision}}', set: '{{step.values}}', unset: [] } },
    first('saved', '{{step.made.record}}', '{{step.changed.record}}', '{{step.before.record}}'),
    { id: 'card', transform: 'to_summary', fields: [...Object.entries(TEXTS).map(([id, { label }]) => ({ label, value: `{{step.saved.${id}}}` })), { label: 'Reviews', value: '{{step.saved.review}}' }, { label: 'Want no offers', value: '{{step.want_none}}' }] }],
  output: [{ type: 'summary', source: 'step.card' }],
});

export const recipes = [seeWho, listWho, seeMessage, noteContact, emailMessage, setMessages];
