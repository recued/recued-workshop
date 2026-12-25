/** Bookings: the times a car can be brought in, who comes when, and the moment a booked car is here.
 *
 *  A booking takes a place on its day. Whatever takes one also changes the row of that day, held to the version read in the same run, in
 *  one transaction. So of two that take the last place at the same moment, the store refuses one. The app runs that one again, and then
 *  it reads that the place is gone. Counting alone would not do: both would count the same.
 *
 *  A booking and the visit it becomes have one id, so the driver's link and the story go on from one to the other. */
import {
  ANSWER, BY, CLEAR, SHOP, all, any, asNumber, either, entity, filled, first, fresh, guard, logged, notGone, numbers, object, operation, orElse, pageOnly, recipe, settings, staffOnly, sure, text, yesNo,
} from '../../shared/parts.mjs';
import { C, DEPENDS, DETAILS, LINK, OURS, SEEN, SLUG, TAP, THING, VERSION, amountsRead, count, is, linkGiven, linkOp, needed, now, priced, printOf, staff, stays, tapped, theDoor, today } from './steps.mjs';
import { NEW_SERVICE, PRICES, TIMES } from './usual.mjs';

/* ── The tables ───────────────────────────────────────────────────────────────────────────────────────────────────── */

export const entities = {
  /** `open` takes a place. `listed` is on the front desk's screen: also one its driver has just cancelled, until somebody there has seen it. `price` and
   *  `price_from` are what its service cost when it was booked. That is what its driver was told, so it stays when the shop asks more. */
  booking: entity('booking', [
    ['id', 'pk', 'pii:external_id'], ['day', 'd1'], ['time', 's1'], ['at', 'n1'], ['state', 's2'], ['service_ref', 'r1', 'optional'], ['service', 's3', 'optional'], ['price', 'dec1', 'optional'], ['price_from', 'b5', 'optional'],
    ['plate', 's4', 'optional', 'pii:external_id'], ['car', 's5', 'optional', 'pii:content'], ['customer_name', 's6', 'optional', 'pii:name'], ['customer_phone', 's7', 'optional', 'pii:phone'],
    ['customer_email', 's8', 'optional', 'pii:email'], ['changed_by', 's9', 'pii:name'], ['changed_by_id', 's10', 'optional', 'pii:external_id'], ['wrong', 't1', 'optional', 'pii:content'], ['last_change', 't2', 'pii:content'],
    ['plate_print', 'n2', 'optional', 'pii:external_id'], ['open', 'b1'], ['listed', 'b2'], ['online', 'b3'], ['news', 'b4'],
  ]),
  /** Whether the shop is closed that day, and the lock on its places: `last` is the last change that took one. */
  day: entity('day', [['id', 'pk'], ['day', 'd1'], ['closed', 'b1'], ['why', 's1', 'optional'], ['last', 's2', 'optional', 'pii:external_id']]),
  service: entity('service', [
    ['id', 'pk'], ['name', 's1'], ['help', 't1', 'optional'], ['price', 'dec1', 'optional'], ['price_from', 'b1'], ['a_day', 'n1', 'optional'], ['until', 's2', 'optional'], ['until_at', 'n2', 'optional'], ['asks_first', 'b2'], ['off', 'b3'],
  ]),
  hours: entity('hours', [
    ['id', 'pk'], ['weekdays', 's1', 'optional'], ['saturday', 's2', 'optional'], ['sunday', 's3', 'optional'], ['offered', 't1'], ['note', 't2', 'optional'], ['at_once', 'n1'], ['a_day', 'n2'], ['days_before', 'n3'], ['days_ahead', 'n4'], ['confirms', 'b1'], ['online', 'b2'],
  ]),
  /** Which visit a driver's link is for. Its id is the link's fingerprint, so whoever has only an id finds nothing. */
  link: entity('link', [['id', 'pk', 'pii:external_id'], ['thing', 's1', 'pii:external_id']]),
};

const may = (entity_, ...actions) => actions.map((action) => ({ entity: entity_, action }));
export const operations = [
  operation(SLUG, 'booking.get', 'Read one booking.'),
  operation(SLUG, 'booking.search', 'Page bookings: those that take a place on a day, those on the front desk’s screen, or one car’s.', { filter_fields: ['open', 'listed', 'day', 'plate_print'], sort_fields: ['day', '_record.created_at'] }),
  operation(SLUG, 'booking.update', 'Change a booking that keeps its place, or give its place back. Nothing is written when somebody changed it since it was read.'),
  operation(SLUG, 'booking.batch', 'Take a place: the booking, the row of its day and the driver’s link. Or make a booking a visit. One transaction, all or none, so no place is given twice.',
    { allow: [...may('booking', 'create', 'update'), ...may('day', 'create', 'update'), ...may('link', 'create'), ...may('visit', 'create'), ...may('line', 'create')] }),
  operation(SLUG, 'day.get', 'Read whether the shop is closed on a day, and the version a booking on it is held to.'),
  operation(SLUG, 'day.search', 'List the days the shop is closed.', { filter_fields: ['closed', 'day'], sort_fields: ['day'] }),
  operation(SLUG, 'day.batch', 'Close days for bookings, or open them again. One transaction, all or none.', { allow: may('day', 'create', 'update') }),
  operation(SLUG, 'service.get', 'Read one service that can be booked.'),
  operation(SLUG, 'service.search', 'List the services that can be booked.', { filter_fields: ['off'], sort_fields: ['_record.created_at'] }),
  operation(SLUG, 'service.create', 'Add a service that can be booked.'),
  operation(SLUG, 'service.update', 'Change a service that can be booked, or stop offering it.'),
  operation(SLUG, 'hours.get', 'Read the times a car can be brought in, and how many.'),
  operation(SLUG, 'hours.batch', 'Set the times a car can be brought in, and with the first ones a few services to start with.', { allow: [...may('hours', 'create', 'update'), ...may('service', 'create')] }),
  operation(SLUG, 'link.get', 'Find the visit behind a driver’s link, by its fingerprint.'),
];

/* ── Shared steps ─────────────────────────────────────────────────────────────────────────────────────────────────── */

const OWNER_INSTEAD = 'In Recued, use “Who comes in”.';
const WHEN = { label: 'Day and time', type: 'string', help: 'One of the free times, such as “2026-12-28 08:30”.' };
const SERVICE = { label: 'What for', type: 'string', default: '', help: 'The id of a service, as “See the free times” gives it. Leave it empty for anything else.' };
const ANYWAY = { label: 'Also when it is full or closed', type: 'boolean', default: false };
const hoursSet = sure(fresh('hours', C('hours.get'), { id: 'shop' }), '{{step.hours.record}} is_null', 'The owner fills in “Your booking times” first.');
/** The service, and how a booking keeps it. Anything else the car needs has none: the store takes no field that is missing, so that is a null. */
const theService = (id) => [fresh('service', C('service.get'), { id }, { skip_when: `${id} is_empty` }), either('service_ref', '{{step.service.record.id}}', 'service/{{step.service.record.id}}', null), first('service_name', '{{step.service.record.name}}')];
/** What it costs, as the booking keeps it: from the service itself, or from the booking as it was. */
const priceOf = (row) => filled('agreed', { price: [`{{step.${row}.price}}`], price_from: [`{{step.${row}.price_from}}`, false] }), PRICE = { price: '{{step.agreed.price}}', price_from: '{{step.agreed.price_from}}' };
const printed = (id, format) => ({ id, transform: 'date_format', date: '{{step.when_ms}}', format, time_zone: 'UTC' });
/** One “day and time” in its parts. Reading a date is forgiving, so it counts only when it is written again as it was sent. A time is
 *  compared as its minutes after midnight: as text it has no order, here or in the store. */
const whenOf = (when) => [
  { id: 'when_parts', transform: 'split', input: when, delimiter: ' ' }, { id: 'when_ms', transform: 'date_parse', input: '{{step.when_parts.0}}T{{step.when_parts.1}}:00Z' }, printed('day', 'YYYY-MM-DD'), printed('time', 'HH:mm'),
  sure(is('when_read', when, '{{step.day}} {{step.time}}'), '{{step.when_read}} equal false', 'Choose a day and a time.'), printed('slot', 'dddd HH:mm'), { id: 'at', transform: 'date_diff', from: '{{step.day}}T00:00:00Z', to: '{{step.when_ms}}', unit: 'minutes' }, printed('day_words', 'dddd DD MMM'),
];
const WHEN_WORDS = '{{step.day_words}}, {{step.time}}';
/** The day and time it is in the shop. */
const clockNow = { id: 'clock', transform: 'date_format', date: '{{step.now}}', format: 'YYYY-MM-DDTHH:mm', time_zone: '{{context.server.time_zone}}' };
/** A service without a limit of its own has this one. */
const NO_LIMIT = 100_000;

const NO_MORE = 'The shop does not offer this any more. Choose something else.';
/** Whether there is a place on that day at that time, apart from the booking `own`. `step.over` lists why not, in words for whoever asks,
 *  with the one to say first. Each limit is a row, and one that comes to nothing left is a reason. `before` are rows of whoever asks. */
const place = ({ own, online, before = [] }) => [
  ...(online ? [clockNow, { id: 'minutes_ahead', transform: 'date_diff', from: '{{step.clock}}:00Z', to: '{{step.when_ms}}', unit: 'minutes' }] : []),
  { id: 'offered', transform: 'compare', left: '{{step.hours.record.offered}}', operator: 'contains', right: '"{{step.slot}}"' }, { id: 'days_away', transform: 'date_diff', from: '{{step.today}}', to: '{{step.day}}', unit: 'days' },
  fresh('day_row', C('day.get'), { id: '{{step.day}}' }), { ...fresh('on_day', C('booking.search'), { filters: { open: true, day: '{{step.day}}' }, sort: '_record.created_at', limit: 200 }), pages: 'all' },
  { id: 'others', transform: 'filter', array: '{{step.on_day.records}}', field: 'id', operator: 'not_equal', value: own }, count('day_count', '{{step.others}}'),
  { id: 'at_time', transform: 'filter', array: '{{step.others}}', field: 'at', operator: 'equal', value: '{{step.at}}' }, count('time_count', '{{step.at_time}}'),
  { id: 'for_service', transform: 'filter', array: '{{step.others}}', field: 'service_ref', operator: 'equal', value: 'service/{{step.service.record.id}}' }, count('service_count', '{{step.for_service}}'),
  filled('limits', { most: ['{{step.service.record.a_day}}', NO_LIMIT], last: ['{{step.service.record.until_at}}', NO_LIMIT] }),
  { id: 'room', transform: 'map', output_field: 'left', expression: '{{item.of}} + {{item.plus}} - {{item.taken}}', array: [
    ...before, { of: '{{step.days_away}}', plus: 1, why: 'past', say: 'That day is over. Choose another one.' },
    { plus: 1, taken: '{{step.day_row.record.closed}}', why: 'closed', say: 'The shop is closed that day. Choose another one.' },
    { of: '{{step.offered}}', why: 'time', say: 'The shop takes no cars in at that time. Choose one of the free times.' },
    ...(online ? [{ of: '{{step.hours.record.online}}', why: 'offline', say: 'The shop takes no bookings here now. Please call.' }, { of: '{{step.days_away}}', plus: 1, taken: '{{step.hours.record.days_before}}', why: 'soon', say: 'That is too soon to book here. Call the shop, or choose a later day.' }, { of: '{{step.minutes_ahead}}', why: 'past', say: 'That time is over. Choose a later one.' },
      { of: '{{step.hours.record.days_ahead}}', plus: 1, taken: '{{step.days_away}}', why: 'late', say: 'That is too far ahead to book. Choose an earlier day.' }] : []),
    { of: '{{step.limits.last}}', plus: 1, taken: '{{step.at}}', why: 'until', say: 'That is too late in the day for this work. Choose an earlier time.' },
    { of: '{{step.hours.record.a_day}}', taken: '{{step.day_count}}', why: 'full', say: 'That day is full. Choose another one.' },
    { of: '{{step.limits.most}}', taken: '{{step.service_count}}', why: 'full', say: 'There is no place left for this work on that day. Choose another one.' },
    { of: '{{step.hours.record.at_once}}', taken: '{{step.time_count}}', why: 'full', say: 'That time is taken. Choose another one.' }] },
  { id: 'over', transform: 'filter', array: '{{step.room}}', field: 'left', operator: 'less_or_equal', value: 0 },
];
/** The row of the day, changed by whatever takes a place on it. Two that make it at the same moment write different words in it, so one is
 *  refused: the store takes the same words twice for one thing done twice. So each change has words of its own: the booking's id with what it was
 *  before, which is `new` for one that was not there. */
const dayTaken = (by) => either('day_op', '{{step.day_row.record.id}}', { entity: 'day', action: 'update', args: { id: '{{step.day}}', expected_version: VERSION, expected_revision: '{{step.day_row.record._record.revision}}', set: { last: by }, unset: [] } },
  { entity: 'day', action: 'create', args: { id: '{{step.day}}', values: { day: '{{step.day}}', closed: false, last: by } } });
/** A place that is not there is an answer, with the reason, and not a failure: the page shows the free times again. */
const noPlace = (reasons) => object('refused', { done: false, why: `{{step.${reasons}.0.why}}`, say: `{{step.${reasons}.0.say}}` }, { skip_when: '{{step.stops}} equal false', stop_when: '{{step.stops}} equal true' });

const REV = '{{step.booking.record._record.revision}}', WAS = '{{step.booking.record.day}} {{step.booking.record.time}}';
const TITLE = '{{step.title}}';
const ID = { label: 'Booking', type: 'string', help: 'The booking’s id, as “See the bookings” gives it.' };
const theBooking = sure(fresh('booking', C('booking.get'), { id: '{{config.id}}' }), '{{step.booking.record}} is_null', 'This booking is not on the shop’s list.');
const someoneFirst = [
  all('beaten', '{{step.already}} equal false', `{{config.seen}} not_equal ${REV}`),
  object('refused', { done: false, why: 'first', who: '{{step.booking.record.changed_by}}', what: '{{step.booking.record.last_change}}', at: '{{step.booking.record._record.updated_at}}', id: '{{step.booking.record.id}}', revision: REV,
    say: '{{step.booking.record.changed_by}} was first: {{step.booking.record.last_change}}.' }, { skip_when: '{{step.beaten}} equal false', stop_when: '{{step.beaten}} equal true' }),
];
const change = (set, unset = []) => ({ id: '{{step.booking.record.id}}', expected_version: VERSION, expected_revision: REV, set, unset });
const together = (...lists) => [{ id: 'ops', transform: 'flatten', array: lists }, { id: 'saved', op: C('booking.batch'), skip_when: '{{step.already}} equal true', args: { ops: '{{step.ops}}' } }];
/** The booking as it is after the change, its line in the log, and the words for whoever tapped. */
const settled = (saved, say, more = {}) => [
  first('after', saved, '{{step.booking.record}}'), orElse('title', '{{step.after.plate}}', '{{step.after.car}}'),
  logged({ key: `${SLUG}-booking-{{step.after.id}}-r{{step.after._record.revision}}`, from: 'step.after', industry: SLUG, thing: '{{step.after.id}}', title: TITLE, what: '{{step.after.last_change}}' }),
  object('answer', { done: true, already: '{{step.already}}', id: '{{step.after.id}}', revision: '{{step.after._record.revision}}', state: '{{step.after.state}}', when: '{{step.after.day}} {{step.after.time}}', say, ...more }),
];

/* ── The free times ───────────────────────────────────────────────────────────────────────────────────────────────── */

const DAYS_AHEAD = 60, DAY_MS = 86_400_000;
const upTo = (n) => Array.from({ length: n + 1 }, (_, i) => i);
const map = (id, array, expression) => ({ id, transform: 'map', array: `{{step.${array}}}`, expression });
const join = (id, array, with_, key, with_key, fields) => ({ id, transform: 'enrich_by', array: `{{step.${array}}}`, with: Array.isArray(with_) ? with_ : `{{step.${with_}}}`, key, ...(with_key === key ? {} : { with_key }), fields });
const group = (id, array, field, aggregate) => ({ id, transform: 'group_by', array: `{{step.${array}}}`, field, aggregate });
const CARS = { operator: 'count' };
/** What a driver reads next to a price that does not have the tax in it yet. A service is work, so it is the tax on work. */
export const plusTax = [is('tax_added', '{{step.rates.record.prices}}', PRICES.after), all('more_to_pay', '{{step.tax_added}} equal true', '{{step.rates.record.tax_percent}} greater 0'), either('plus', '{{step.more_to_pay}}', '{{step.rates.record.tax_name}}', '')];

const seeFreeTimes = recipe({
  id: 'see-free-times', pack: SLUG, name: 'See the free times', tags: ['customer', 'staff', 'shop', 'booking'], depends_on: [DEPENDS[0]],
  description: 'Only for the shop app and its page for drivers: the days a car can be brought in, with the times of each and which of them are full, and the services the shop offers. It names nobody.',
  variables: { link: { ...LINK, label: 'The link of a booking not to count', default: '', help: 'Of the one that is being moved, since its own place will be free.' } },
  steps: [
    staffOnly(OWNER_INSTEAD), fresh('hours', C('hours.get'), { id: 'shop' }),
    object('refused', { done: true, open: false, days: [], rows: [], say: 'The shop takes no bookings here yet.' }, { skip_when: '{{step.hours.record}} is_not_null', stop_when: '{{step.hours.record}} is_null' }),
    now, today, clockNow, fresh('rates', C('rates.get'), { id: 'shop' }), fresh('door', C('link.get'), { id: '{{config.link}}' }, { skip_when: '{{config.link}} is_empty' }), orElse('own', THING, '-'),
    // Each day from today on with its weekday, and the times of that weekday. A day of the week without times is left out.
    { id: 'today_ms', transform: 'date_parse', input: '{{step.today}}T00:00:00Z' }, { id: 'moments', transform: 'map', array: upTo(DAYS_AHEAD).map((away) => ({ away })), expression: { away: '{{item.away}}', ms: `{{step.today_ms}} + {{item.away}} * ${DAY_MS}` } },
    ...[['dated', 'moments', 'YYYY-MM-DD', 'day'], ['named', 'dated', 'dddd', 'weekday']].map(([id, array, format, output_field]) => ({ id, transform: 'map', array: `{{step.${array}}}`, apply: 'date_format', field: 'ms', format, time_zone: 'UTC', output_field })),
    { id: 'offered', transform: 'json_parse', input: '{{step.hours.record.offered}}' }, group('by_weekday', 'offered', 'weekday', { times: { operator: 'values', field: 'time' } }),
    join('with_times', 'named', 'by_weekday', 'weekday', 'weekday', { times: 'times' }), { id: 'workdays', transform: 'filter', array: '{{step.with_times}}', field: 'times', operator: 'is_not_null' },
    fresh('closed_days', C('day.search'), { filters: { closed: true, day: { op: 'gte', value: '{{step.today}}' } }, sort: 'day', limit: 200 }),
    // What is taken: on a day, at one time of it, and for one service on it.
    { ...fresh('booked', C('booking.search'), { filters: { open: true, day: { op: 'gte', value: '{{step.today}}' } }, sort: 'day', limit: 200 }), pages: 'all' }, { id: 'others', transform: 'filter', array: '{{step.booked.records}}', field: 'id', operator: 'not_equal', value: '{{step.own}}' },
    map('taken', 'others', { day: '{{item.day}}', time: '{{item.time}}', slot: '{{item.day}} {{item.time}}', service: '{{item.service_ref}}', service_day: '{{item.day}} {{item.service_ref}}' }),
    group('by_day', 'taken', 'day', { cars: CARS }), group('by_slot', 'taken', 'slot', { cars: CARS, day: { operator: 'first', field: 'day' }, time: { operator: 'first', field: 'time' } }),
    { id: 'full_slots', transform: 'filter', array: '{{step.by_slot}}', field: 'cars', operator: 'greater_or_equal', value: '{{step.hours.record.at_once}}' }, group('full_by_day', 'full_slots', 'day', { full: { operator: 'values', field: 'time' } }),
    join('with_closed', 'workdays', 'closed_days.records', 'day', 'id', { closed: 'closed', why: 'why' }), join('with_cars', 'with_closed', 'by_day', 'day', 'day', { cars: 'cars' }), join('with_full', 'with_cars', 'full_by_day', 'day', 'day', { full: 'full' }),
    map('days', 'with_full', { day: '{{item.day}}', away: '{{item.away}}', closed: '{{item.closed}}', why: '{{item.why}}', times: '{{item.times}}', full: '{{item.full}}', left: '{{step.hours.record.a_day}} - {{item.cars}}' }),
    // A service can have limits of its own: the days that have no place left for it, and its last time of the day.
    fresh('services', C('service.search'), { filters: { off: false }, sort: '_record.created_at', limit: 100 }),
    map('offers', 'services.records', { id: '{{item.id}}', ref: 'service/{{item.id}}', name: '{{item.name}}', help: '{{item.help}}', price: '{{item.price}}', price_from: '{{item.price_from}}', until: '{{item.until}}', most: '{{item.a_day}}', asks_first: '{{item.asks_first}}' }),
    group('by_service_day', 'taken', 'service_day', { cars: CARS, day: { operator: 'first', field: 'day' }, service: { operator: 'first', field: 'service' } }), join('with_most', 'by_service_day', 'offers', 'service', 'ref', { most: 'most' }),
    { id: 'with_room', transform: 'map', array: '{{step.with_most}}', expression: '{{item.most}} - {{item.cars}}', output_field: 'left' }, { id: 'service_full', transform: 'filter', array: '{{step.with_room}}', conditions: [{ field: 'most', operator: 'is_not_null' }, { field: 'left', operator: 'less_or_equal', value: 0 }] },
    group('full_by_service', 'service_full', 'service', { full: { operator: 'values', field: 'day' } }), join('rows', 'offers', 'full_by_service', 'ref', 'service', { full: 'full' }),
    ...plusTax,
    object('answer', { done: true, open: true, today: '{{step.today}}', clock: '{{step.clock}}', days_before: '{{step.hours.record.days_before}}', days_ahead: '{{step.hours.record.days_ahead}}', days: '{{step.days}}', rows: '{{step.rows}}', note: '{{step.hours.record.note}}', confirms: '{{step.hours.record.confirms}}', books: '{{step.hours.record.online}}',
      currency: '{{step.rates.record.currency}}', plus: '{{step.plus}}', shop: '{{step.rates.record.shop_name}}', phone: '{{step.rates.record.shop_phone}}' })],
  output: ANSWER,
});

/* ── Taking a place ───────────────────────────────────────────────────────────────────────────────────────────────── */

const WHO = ['plate', 'car', 'customer_name', 'customer_phone', 'customer_email', 'wrong'];
const missing = (value, say) => ({ value, why: 'missing', say });
/** One way to book, whoever does it: the page for drivers, or the front desk for somebody who calls. `more` are steps with reasons of its own
 *  to say no, `reasons` the lists of them. */
const booked = ({ who, online, who_needed, more = [], reasons, say }) => [
  tapped, linkGiven, now, today, fresh('booking', C('booking.get'), { id: '{{config.tap}}' }), { id: 'already', transform: 'compare', left: '{{step.booking.record}}', operator: 'is_not_null' },
  sure({ id: 'typed_length', transform: 'string_length', input: WHO.map((f) => `{{config.${f}}}`).join(' ') }, '{{step.typed_length}} greater 3000', 'That is too long. Write what the car needs in a few sentences.'),
  { id: 'plate_upper', transform: 'uppercase', input: '{{config.plate}}' }, { id: 'plate_typed', transform: 'trim', input: '{{step.plate_upper}}' }, ...printOf('{{step.plate_typed}}'), hoursSet, ...theService('{{config.service}}'), priceOf('service.record'),
  // The page may be older than the owner's list. What is booked already goes on with a service that is no longer offered.
  ...whenOf('{{config.when}}'), ...place({ own: '{{config.tap}}', online, before: [{ plus: 1, taken: '{{step.service.record.off}}', why: 'service', say: NO_MORE }] }), ...more,
  { id: 'missing', transform: 'filter', array: [...who_needed, missing('{{config.plate}}{{config.car}}', 'Write the number plate, or what car it is.'), missing('{{step.service.record.name}}{{config.wrong}}', 'Say what the car needs.')], field: 'value', operator: 'is_empty' },
  { id: 'reasons', transform: 'flatten', array: ['{{step.missing}}', ...reasons] }, all('stops', '{{step.already}} equal false', '{{step.reasons}} is_not_empty'), noPlace('reasons'),
  any('asks_first', '{{step.hours.record.confirms}} equal true', '{{step.service.record.asks_first}} equal true'), ...(online ? [either('state', '{{step.asks_first}}', 'asked', 'booked')] : []), dayTaken('{{config.tap}}-new'),
  ...together([{ entity: 'booking', action: 'create', args: { id: '{{config.tap}}', values: { day: '{{step.day}}', time: '{{step.time}}', at: '{{step.at}}', state: online ? '{{step.state}}' : 'booked', service_ref: '{{step.service_ref}}', service: '{{step.service_name}}', ...PRICE,
    plate: '{{step.plate_typed}}', plate_print: '{{step.plate_print}}', ...Object.fromEntries(WHO.slice(1).map((f) => [f, `{{config.${f}}}`])), open: true, listed: true, online, news: false, ...who, last_change: `Booked ${WHEN_WORDS}` } } }],
  ['{{step.day_op}}'], [linkOp('{{config.tap}}')]),
  ...settled('{{step.saved.results.0.record}}', say),
];

const bookOnline = recipe({
  id: 'book-online', pack: SLUG, name: 'Book online', tags: ['customer', 'shop', 'booking'], depends_on: DEPENDS,
  description: 'Only for the shop app’s page for drivers: it books a free time for a driver’s car. It holds to every limit in “Your booking times” and never gives a place twice, and one car can have three bookings open. Where the shop confirms bookings first, it only asks for the time.',
  variables: { tap: TAP, link: LINK, when: WHEN, service: SERVICE, plate: DETAILS.plate, car: DETAILS.car, customer_name: needed({ ...DETAILS.customer_name, label: 'Your name' }), customer_phone: needed(DETAILS.customer_phone), customer_email: DETAILS.customer_email, wrong: DETAILS.wrong },
  steps: [pageOnly, ...booked({ who: { changed_by: '{{config.customer_name}}', changed_by_id: '' }, online: true, say: 'Booked.', who_needed: [missing('{{config.customer_name}}', 'Write your name.'), missing('{{config.customer_phone}}', 'Write a phone number.')], more: [
    fresh('its_bookings', C('booking.search'), { filters: { plate_print: '{{step.plate_print}}', open: true }, limit: 3 }, { skip_when: '{{step.plate_print}} is_null' }), count('its_count', '{{step.its_bookings.records}}'),
    { id: 'enough', transform: 'filter', array: [{ of: '{{step.its_count}}', why: 'enough', say: 'This car has three bookings already. Call the shop.' }], field: 'of', operator: 'greater_or_equal', value: 3 }], reasons: ['{{step.over}}', '{{step.enough}}'] })],
  output: ANSWER,
});
const bookCar = recipe({
  id: 'book-car', pack: SLUG, name: 'Book a car in', tags: ['staff', 'shop', 'booking', 'reception'], depends_on: DEPENDS,
  description: 'Only for the shop app: the front desk books a time for a driver who calls, on the same days and times the drivers’ own page shows. For a time that is full or a day that is closed, it needs a word that it is meant.',
  variables: { tap: TAP, link: LINK, service: SERVICE, when: WHEN, anyway: ANYWAY, ...Object.fromEntries(WHO.map((f) => [f, DETAILS[f]])) },
  steps: [...staff, ...booked({ who: BY, online: false, say: `Booked: ${WHEN_WORDS}.`, who_needed: [missing('{{config.customer_name}}{{config.customer_phone}}', 'Write who the driver is: a name or a phone number.')], more: [either('refusing', '{{config.anyway}}', [], '{{step.over}}')], reasons: ['{{step.refusing}}'] })],
  output: ANSWER,
});

/* ── The front desk ───────────────────────────────────────────────────────────────────────────────────────────────── */

/** The columns of the screen “Bookings”. Most follow from the day of a booking. */
export const BOOKING_STAGES = [
  { id: 'asked', name: 'To confirm' }, { id: 'cancelled', name: 'Cancelled by the driver', hide: true }, { id: 'missed', name: 'Not come yet' }, { id: 'today', name: 'Today' }, { id: 'tomorrow', name: 'Tomorrow' }, { id: 'later', name: 'Later' },
];
/** Those in which it still has its place. */
export const OPEN = ['asked', 'missed', 'today', 'tomorrow', 'later'];
/** `ago` is how many days ago its day was, and `near` the same without going further than the columns do. */
const staged = (rows) => [
  { id: 'aged', transform: 'map', array: rows, apply: 'date_diff', field: 'day', to: '{{step.today}}', unit: 'days', output_field: 'ago' }, { id: 'nearer', transform: 'map', array: '{{step.aged}}', expression: 'min(1, max(-2, {{item.ago}}))', output_field: 'near' },
  join('by_day', 'nearer', [{ near: -2, stage: 'later' }, { near: -1, stage: 'tomorrow' }, { near: 0, stage: 'today' }, { near: 1, stage: 'missed' }], 'near', 'near', { day_stage: 'stage' }),
  join('by_state', 'by_day', [{ state: 'asked', stage: 'asked', todo: true }, { state: 'cancelled', stage: 'cancelled' }], 'state', 'state', { own_stage: 'stage', own_todo: 'todo' }),
  map('rows', 'by_state', { id: '{{item.id}}', stage: { $concat: { parts: ['{{item.own_stage}}'], fallback: '{{item.day_stage}}' } }, day: '{{item.day}}', time: '{{item.time}}', plate: '{{item.plate}}', car: '{{item.car}}', customer: '{{item.customer_name}}', phone: '{{item.customer_phone}}',
    title: { $concat: { parts: ['{{item.time}}', '{{item.plate}}'], separator: ' · ' } }, work: { $concat: { parts: ['{{item.service}}', '{{item.wrong}}'], separator: ': ' } }, news: { $ternary: { if: '{{item.news}}', then: '{{item.changed_by}}: {{item.last_change}}', else: '' } },
    // Somebody at the shop has to say yes to it, or to take note of what its driver changed.
    todo: { $ternary: { if: '{{item.news}}', then: true, else: { $ternary: { if: '{{item.own_todo}}', then: true, else: false } } } },
    last_change: '{{item.last_change}}', changed_by: '{{item.changed_by}}', revision: '{{item._record.revision}}' }),
];
const listed = (filters) => [{ ...fresh('found', C('booking.search'), { filters, sort: 'day', limit: 200 }), pages: 'all' }, { id: 'ordered', transform: 'sort', array: '{{step.found.records}}', fields: [{ field: 'day', direction: 'asc' }, { field: 'at', direction: 'asc' }] }, ...staged('{{step.ordered}}')];
const COLUMNS = [{ field: 'stage', label: 'When' }, { field: 'day', label: 'Day' }, { field: 'time', label: 'Time' }, { field: 'plate', label: 'Plate' }, { field: 'car', label: 'Car' }, { field: 'work', label: 'What for' }, { field: 'customer', label: 'Driver' }, { field: 'phone', label: 'Phone' }];

const seeBookings = recipe({
  id: 'see-bookings', pack: SLUG, name: 'See the bookings', tags: ['staff', 'shop', 'booking', 'board'], depends_on: DEPENDS,
  description: 'Only for the shop app: every car that is booked in, by day, with what it needs and who drives it. First those that wait for the shop’s word, then those that did not come. It also shows what a driver changed, until somebody at the shop has seen it.',
  steps: [staffOnly(OWNER_INSTEAD), ...notGone, now, today, ...listed({ listed: true }),
    { id: 'table', transform: 'to_table', array: '{{step.rows}}', columns: [...COLUMNS, { field: 'title', label: 'Title' }, { field: 'news', label: 'New' }, { field: 'todo', label: 'To do' }, { field: 'last_change', label: 'Last change' }, { field: 'changed_by', label: 'By' }, { field: 'revision', label: 'Version' }, { field: 'id', label: 'Booking' }] }],
  output: [{ type: 'table', source: 'step.table' }],
});
const fact = (name, label, value = `{{step.booking.record.${name}}}`) => ({ name, label, value });
const seeBooking = recipe({
  id: 'see-booking', pack: SLUG, name: 'See a booking', tags: ['staff', 'shop', 'booking'], depends_on: DEPENDS,
  description: 'Only for the shop app: one booking with its day and time, what the car needs, who drives it, and who changed what.',
  variables: { id: ID },
  steps: [...staff, theBooking, now, today, ...staged(['{{step.booking.record}}']), { id: 'title', transform: 'trim', input: '{{step.booking.record.plate}} {{step.booking.record.car}}' }, all('closed', '{{step.booking.record.open}} equal false', '{{step.booking.record.news}} equal false'),
    { id: 'service_parts', transform: 'split', input: '{{step.booking.record.service_ref}}', delimiter: '/' }, text('when', WAS), fresh('rates', C('rates.get'), { id: 'shop' }), either('price', '{{step.booking.record.price_from}}', fact('price_from', 'Price from', '{{step.booking.record.price}}'), fact('price', 'Price')), { id: 'facts', transform: 'flatten', array: [[fact('when', 'Day and time', '{{step.when}}'), fact('service', 'What for'), '{{step.price}}', fact('plate', 'Number plate'), fact('car', 'Car'), fact('customer_name', 'Driver'), fact('customer_phone', 'Phone'), fact('customer_email', 'Email')]] },
    fresh('story_found', `${SHOP}.change.search`, { filters: { industry: SLUG, thing: '{{step.booking.record.id}}' }, sort: '-_record.created_at', limit: 100 }), map('story', 'story_found.records', { id: '{{item.id}}', who: '{{item.who}}', what: '{{item.what}}', at: '{{item._record.created_at}}' }),
    // `values` are what a form about this booking starts with, where the page shows it in other words.
    object('thing', { id: '{{step.booking.record.id}}', title: TITLE, stage: '{{step.rows.0.stage}}', counts_as: '{{step.booking.record.state}}', revision: REV, closed: '{{step.closed}}', question: '{{step.rows.0.news}}', text: '{{step.booking.record.wrong}}', facts: '{{step.facts}}', story: '{{step.story}}', money: { currency: '{{step.rates.record.currency}}' },
      values: { service: '{{step.service_parts.1}}', wrong: '{{step.booking.record.wrong}}' } })],
  output: [{ type: 'json', source: 'step.thing' }],
});

const changeBooking = recipe({
  id: 'change-booking', pack: SLUG, name: 'Change a booking', tags: ['staff', 'shop', 'booking'], depends_on: DEPENDS,
  description: 'Only for the shop app: it moves a booking to another free time, corrects its car, its driver or what is needed, or confirms one that waits for the shop’s word. A field not sent keeps what was there; one named in “Fields to empty” is emptied.',
  variables: { id: ID, seen: SEEN, when: { ...WHEN, default: '' }, service: SERVICE, anyway: ANYWAY, ...Object.fromEntries(WHO.map((f) => [f, DETAILS[f]])), clear: CLEAR, confirm: { label: 'Confirm it', type: 'boolean', default: false } },
  steps: [...staff, sure(theBooking, '{{step.booking.record.open}} not_equal true', 'This booking is over: the car is here, or it was cancelled. Or it is not on the shop’s list.'), now, today,
    { id: 'service_parts', transform: 'split', input: '{{step.booking.record.service_ref}}', delimiter: '/' }, { id: 'before', transform: 'merge', sources: ['{{step.booking.record}}', { service: '{{step.service_parts.1}}' }] }, stays('{{step.before}}'), { id: 'plate_upper', transform: 'uppercase', input: '{{config.plate}}' },
    filled('next', { plate: ['{{step.plate_upper}}', '{{step.stays.plate}}'], ...Object.fromEntries(WHO.slice(1).map((f) => [f, [`{{config.${f}}}`, `{{step.stays.${f}}}`]])), service_id: ['{{config.service}}', '{{step.stays.service}}'], next_when: ['{{config.when}}', WAS] }), hoursSet, ...theService('{{step.next.service_id}}'),
    is('same_time', '{{step.next.next_when}}', WAS), is('same_service', '{{step.next.service_id}}', '{{step.before.service}}'), either('priced_by', '{{step.same_service}}', '{{step.booking.record}}', '{{step.service.record}}'), priceOf('priced_by'), all('same_place', '{{step.same_time}} equal true', '{{step.same_service}} equal true'), either('state', '{{config.confirm}}', 'booked', '{{step.booking.record.state}}'),
    all('already', '{{step.same_place}} equal true', '{{step.booking.record.news}} equal false', '{{step.state}} equal {{step.booking.record.state}}', ...WHO.map((f) => `{{step.next.${f}}} equal {{step.booking.record.${f}}}`)), ...someoneFirst,
    // It keeps a service that is no longer offered, and gets no other one that is not.
    ...whenOf('{{step.next.next_when}}'), ...place({ own: '{{step.booking.record.id}}', online: false, before: [{ of: '{{step.same_service}}', plus: 1, taken: '{{step.service.record.off}}', why: 'service', say: NO_MORE }] }), all('stops', '{{step.same_place}} equal false', '{{config.anyway}} equal false', '{{step.over}} is_not_empty'), { ...noPlace('over'), id: 'refused_place' }, ...printOf('{{step.next.plate}}'),
    { id: 'did', transform: 'filter', array: [{ no: '{{step.same_time}}', what: `Moved it to ${WHEN_WORDS}` }, { yes: '{{config.confirm}}', what: `Confirmed it: ${WHEN_WORDS}` }, { yes: true, what: 'Corrected the booking' }], mode: 'any', conditions: [{ field: 'yes', operator: 'equal', value: true }, { field: 'no', operator: 'equal', value: false }] },
    dayTaken(`{{step.booking.record.id}}-r${REV}`), either('day_ops', '{{step.same_place}}', [], ['{{step.day_op}}']),
    ...together([{ entity: 'booking', action: 'update', args: change({ day: '{{step.day}}', time: '{{step.time}}', at: '{{step.at}}', state: '{{step.state}}', service_ref: '{{step.service_ref}}', service: '{{step.service_name}}', ...PRICE, plate_print: '{{step.plate_print}}', ...Object.fromEntries(WHO.map((f) => [f, `{{step.next.${f}}}`])),
      news: false, ...BY, last_change: '{{step.did.0.what}}' }) }], '{{step.day_ops}}'), ...settled('{{step.saved.results.0.record}}', '{{step.after.last_change}}.')],
  output: [ANSWER[0], { type: 'json', source: 'step.refused_place' }, ANSWER[1]],
});
const settle = (set, say) => [{ id: 'saved', op: C('booking.update'), skip_when: '{{step.already}} equal true', args: change({ news: false, ...BY, ...set }) }, ...settled('{{step.saved.record}}', say)];
const noticeBooking = recipe({
  id: 'notice-booking', pack: SLUG, name: 'Take note of a driver’s change', tags: ['staff', 'shop', 'booking'], depends_on: DEPENDS,
  description: 'Only for the shop app: somebody at the shop has seen that a driver moved or cancelled their booking, so it is no longer marked as new.',
  variables: { id: ID, seen: SEEN },
  steps: [...staff, theBooking, is('already', '{{step.booking.record.news}}', false), ...someoneFirst, ...settle({ listed: '{{step.booking.record.open}}', last_change: 'Took note of the change' }, 'Noted.')],
  output: ANSWER,
});
const endBooking = recipe({
  id: 'end-booking', pack: SLUG, name: 'Cancel a booking', tags: ['staff', 'shop', 'booking'], depends_on: DEPENDS,
  description: 'Only for the shop app: it cancels a booking, or writes down that the car did not come. Its place is free again.',
  variables: { id: ID, seen: SEEN, how: { label: 'What happened', type: 'enum', options: ['cancelled', 'did not come'], default: 'cancelled' }, reason: { label: 'Why', type: 'string', default: '' } },
  steps: [...staff, sure(theBooking, '{{step.booking.record.state}} equal here', 'This car is in the shop already. Cancel its visit instead.'), guard('known', '{{step.booking.record}} is_null', 'This booking is not on the shop’s list.'),
    { id: 'state', transform: 'switch', input: '{{config.how}}', cases: { 'did not come': 'missed' }, default: 'cancelled' }, all('already', '{{step.booking.record.open}} equal false', '{{step.booking.record.state}} equal {{step.state}}'), ...someoneFirst,
    { id: 'words', transform: 'switch', input: '{{step.state}}', cases: { missed: 'The car did not come' }, default: 'Cancelled the booking' }, either('last_change', '{{config.reason}}', '{{step.words}}: {{config.reason}}', '{{step.words}}'), ...settle({ state: '{{step.state}}', open: false, listed: false, last_change: '{{step.last_change}}' }, '{{step.after.last_change}}.')],
  output: ANSWER,
});

const receiveBooked = recipe({
  id: 'receive-booked-car', pack: SLUG, name: 'A booked car is here', tags: ['staff', 'shop', 'booking', 'reception'], depends_on: DEPENDS,
  description: 'Only for the shop app: the car of a booking has come in. It opens the car’s visit with everything the booking says, so nothing is typed twice, and a service with a fixed price becomes its first line of work, at the price it was booked at. The driver’s link stays the same.',
  variables: { id: ID, seen: SEEN, mileage: DETAILS.mileage, promised_on: DETAILS.promised_on },
  steps: [...staff, theBooking, is('already', '{{step.booking.record.state}}', 'here'), any('can', '{{step.already}} equal true', '{{step.booking.record.open}} equal true'), guard('not_over', '{{step.can}} equal false', 'This booking was cancelled. Book the car in again, or receive it without a booking.'), ...someoneFirst,
    ...numbers({ typed_mileage: ['{{config.mileage}}', 0] }, 'Write the mileage as a whole number.'), ...asNumber('miles', '{{step.typed_mileage}}'), either('promised', '{{config.promised_on}}', '{{config.promised_on}}', null),
    fresh('rates', C('rates.get'), { id: 'shop' }),
    { id: 'needs', transform: 'map', array: ['{{step.booking.record}}'], expression: { $concat: { parts: ['{{item.service}}', '{{item.wrong}}'], separator: ': ' } } },
    // A line needs the shop's rates, and a price that is only the lowest one is no price yet.
    all('fixed_price', '{{step.booking.record.price}} is_not_null', '{{step.booking.record.price_from}} equal false', '{{step.rates.record}} is_not_null'),
    // The driver was told this price: with the tax in it, or before tax where that is added at the end. The line's own price is as the shop types its prices.
    { id: 'within', transform: 'switch', input: '{{step.rates.record.prices}}', cases: { [PRICES.after]: 0 }, default: '{{step.rates.record.tax_percent}}' }, { id: 'before', transform: 'switch', input: '{{step.rates.record.prices}}', cases: { [PRICES.shown]: '{{step.rates.record.tax_percent}}' }, default: 0 },
    priced('money', { units: 1, price: '{{step.booking.record.price}}', percent: '{{step.rates.record.tax_percent}}', within: '{{step.within}}', before: '{{step.before}}' }),
    either('line_ops', '{{step.fixed_price}}', [{ entity: 'line', action: 'create', args: { id: '{{step.booking.record.id}}-service', values: { visit_ref: 'visit/{{step.booking.record.id}}', kind: 'work', what: '{{step.booking.record.service}}', state: 'open', plate: '{{step.booking.record.plate}}', plate_print: '{{step.booking.record.plate_print}}', car: '{{step.booking.record.car}}',
      quantity: '1', price: '{{step.money.price}}', total: '{{step.money.total}}', tax: '{{step.money.tax}}', tax_percent: '{{step.rates.record.tax_percent}}', ...BY } } }], []),
    ...together([{ entity: 'booking', action: 'update', args: change({ state: 'here', open: false, listed: false, news: false, ...BY, last_change: 'The car is here' }) }],
      [{ entity: 'visit', action: 'create', args: { id: '{{step.booking.record.id}}', values: { ...Object.fromEntries(['plate', 'plate_print', 'car', 'customer_name', 'customer_phone', 'customer_email'].map((f) => [f, `{{step.booking.record.${f}}}`])), wrong: '{{step.needs.0}}', mileage: '{{step.miles}}', promised_on: '{{step.promised}}',
        stage: 'received', counts_as: 'received', ...BY, last_change: 'Received the car', question: '', archived: false, waiting: false, cancelled: false } } }], '{{step.line_ops}}'), ...settled('{{step.saved.results.0.record}}', `${TITLE} is in.`)],
  output: ANSWER,
});

/* ── The driver, behind their link ────────────────────────────────────────────────────────────────────────────────── */

const changeMine = recipe({
  id: 'change-my-booking', pack: SLUG, name: 'Move or cancel my booking', tags: ['customer', 'shop', 'booking'], depends_on: DEPENDS,
  description: 'Only for the shop app’s page for drivers: it moves the booking behind one link to another free time, or cancels it. The front desk sees it marked as new. Nothing changes when the shop has moved the booking since the page was opened. It finds nothing without the link.',
  variables: { link: LINK, do: { label: 'What to do', type: 'enum', options: ['move', 'cancel'], default: 'move' }, when: { ...WHEN, default: '' }, was: { label: 'The time on the page', type: 'string', default: '', help: 'The app sends it, so nobody changes a booking that the shop has moved meanwhile.' } },
  steps: [pageOnly, ...theDoor, sure(fresh('booking', C('booking.get'), { id: THING }), '{{step.booking.record}} is_null', 'There is no booking behind this link.'),
    is('cancels', '{{config.do}}', 'cancel'), orElse('next_when', '{{config.when}}', WAS), all('gone', '{{step.cancels}} equal true', '{{step.booking.record.state}} equal cancelled'), all('stayed', '{{step.cancels}} equal false', `{{step.next_when}} equal ${WAS}`), any('already', '{{step.gone}} equal true', '{{step.stayed}} equal true'),
    sure(all('too_late', '{{step.booking.record.open}} equal false', '{{step.already}} equal false'), '{{step.too_late}} equal true', 'This booking is over. Call the shop, or book again.'),
    all('beaten', '{{step.already}} equal false', '{{config.was}} is_not_empty', `{{config.was}} not_equal ${WAS}`), now, today, hoursSet, { id: 'service_parts', transform: 'split', input: '{{step.booking.record.service_ref}}', delimiter: '/' }, ...theService('{{step.service_parts.1}}'), ...whenOf('{{step.next_when}}'), ...place({ own: '{{step.booking.record.id}}', online: true, before: [{ plus: 1, taken: '{{step.beaten}}', why: 'first', say: `The shop has moved this booking meanwhile: ${WAS}. Nothing was changed.` }] }),
    all('no_place', '{{step.already}} equal false', '{{step.cancels}} equal false', '{{step.over}} is_not_empty'), any('stops', '{{step.beaten}} equal true', '{{step.no_place}} equal true'), noPlace('over'),
    any('asks_first', '{{step.hours.record.confirms}} equal true', '{{step.service.record.asks_first}} equal true'), either('moved_state', '{{step.asks_first}}', 'asked', 'booked'), either('state', '{{step.cancels}}', 'cancelled', '{{step.moved_state}}'), { id: 'open', transform: 'not', input: '{{step.cancels}}' },
    orElse('driver', '{{step.booking.record.customer_name}}', 'The driver'), either('last_change', '{{step.cancels}}', 'Cancelled it', `Moved it to ${WHEN_WORDS}`), dayTaken(`{{step.booking.record.id}}-r${REV}`), either('day_ops', '{{step.cancels}}', [], ['{{step.day_op}}']),
    ...together([{ entity: 'booking', action: 'update', args: change({ day: '{{step.day}}', time: '{{step.time}}', at: '{{step.at}}', state: '{{step.state}}', open: '{{step.open}}', listed: true, news: true, changed_by: '{{step.driver}}', changed_by_id: '', last_change: '{{step.last_change}}' }) }], '{{step.day_ops}}'),
    ...settled('{{step.saved.results.0.record}}', 'Saved.')],
  output: ANSWER,
});

/* ── The owner ────────────────────────────────────────────────────────────────────────────────────────────────────── */

const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], two = (n) => String(n).padStart(2, '0');
/** Every time that can be written, five minutes apart from 5:00 to 22:55, with and without the zero in front, and a whole hour also as “8”. */
const clock = [
  { id: 'clock_hours', transform: 'map', array: upTo(17).map((i) => i + 5).flatMap((hour) => [...new Set([two(hour), String(hour)])].map((typed) => ({ typed, hour: two(hour), from: hour * 60 }))),
    expression: [{ typed: '{{item.typed}}', time: '{{item.hour}}:00', at: '{{item.from}}' }, ...upTo(11).map((i) => ({ typed: `{{item.typed}}:${two(i * 5)}`, time: `{{item.hour}}:${two(i * 5)}`, at: `{{item.from}} + ${i * 5}` }))] },
  { id: 'clock', transform: 'flatten', array: '{{step.clock_hours}}' },
];
/** Typed times as the clock has them: “8.30” and “8h30” are 8:30. */
const asClock = (id, input) => [{ id: `${id}_low`, transform: 'lowercase', input }, { id: `${id}_dots`, transform: 'replace', input: `{{step.${id}_low}}`, pattern: '.', replacement: ':', all: true }, { id, transform: 'replace', input: `{{step.${id}_dots}}`, pattern: 'h', replacement: ':', all: true }];
const DAY_KINDS = ['weekdays', 'saturday', 'sunday'];
// In the order of their ids, which is how rows made in the same instant are sorted. So every shop's page has them in this order.
const STARTERS = [['brakes', 'Brakes'], ['inspection', 'Check before the official inspection'], ['service', 'Service with oil change'], ['tyres', 'Tyres'], ['unknown', 'Something is wrong, please find out']];
/** Whether `step.values` is what `step.before` has already. The store refuses a change that changes nothing. */
const asItWas = (fields, ...more) => all('same', ...fields.map((f) => `{{step.values.${f}}} equal {{step.before.record.${f}}}`), ...more);
const amount = (name, label, help) => ({ [name]: { label, type: 'number', optional: true, help: `${help ? `${help} ` : ''}The usual is ${TIMES[name]}.` } });
const setTimes = recipe({
  id: 'set-booking-times', pack: SLUG, name: 'Your booking times', tags: ['shop', 'bookings', 'opening-hours', 'schedule'], depends_on: [DEPENDS[0]],
  description: 'It sets when a car can be brought in, for the drivers’ own page and the front desk: the times of a weekday, a Saturday and a Sunday, how many cars at the same time and a day, and how far ahead. What you leave empty stays as it was. Nothing can be booked before this is saved once.',
  variables: {
    weekdays: { label: 'Monday to Friday', type: 'string', default: '', help: `The times a car can be brought in, with commas between them. The usual is ${TIMES.weekdays}.` }, saturday: { label: 'Saturday', type: 'string', default: '', help: 'The same for a Saturday. Write “closed” to take no cars in.' }, sunday: { label: 'Sunday', type: 'string', default: '' },
    ...amount('at_once', 'Cars at the same time'), ...amount('a_day', 'Cars a day'), ...amount('days_before', 'Drivers book at least so many days before', '1 is from tomorrow on. The front desk can book any day.'), ...amount('days_ahead', 'And at most so many days ahead'),
    online: yesNo('Drivers can book online', { help: 'If not, only the front desk books. A driver can still cancel on their own page.' }), confirms: yesNo('The shop confirms each booking first'), note: { label: 'What drivers read above the times', type: 'long_text', default: '' }, clear: CLEAR,
  },
  steps: [
    fresh('before', C('hours.get'), { id: 'shop' }), ...settings('step.before.record', TIMES),
    // One list of all times typed, each with the kind of day it was typed for.
    ...DAY_KINDS.map((days) => ({ id: `${days}_marked`, transform: 'replace', input: `{{step.next.${days}}}`, pattern: ',', replacement: `,${days}|`, all: true })), ...asClock('typed_all', DAY_KINDS.map((days) => `${days}|{{step.${days}_marked}}`).join(',')), { id: 'pieces', transform: 'split', input: '{{step.typed_all}}', delimiter: ',' },
    map('piece_rows', 'pieces', { text: '{{item}}' }), { id: 'halves', transform: 'map', array: '{{step.piece_rows}}', apply: 'split', field: 'text', delimiter: '|', output_field: 'parts' }, map('named', 'halves', { days: '{{item.parts.0}}', typed: '{{item.parts.1}}' }), { id: 'trimmed', transform: 'map', array: '{{step.named}}', apply: 'trim', field: 'typed', output_field: 'typed' },
    { id: 'written', transform: 'filter', array: '{{step.trimmed}}', conditions: [{ field: 'typed', operator: 'is_not_empty' }, { field: 'typed', operator: 'not_equal', value: 'closed' }] },
    ...clock, join('read', 'written', 'clock', 'typed', 'typed', { time: 'time', at: 'at' }), sure({ id: 'unread', transform: 'filter', array: '{{step.read}}', field: 'at', operator: 'is_null' }, '{{step.unread}} is_not_empty', 'Write each time like 8:30, in steps of five minutes from 5:00 to 22:55, with commas between them.'),
    guard('some_time', '{{step.read}} is_empty', 'Write at least one time a car can be brought in.'),
    map('each_day', 'read', [...WEEK, 'Saturday', 'Sunday'].map((weekday) => ({ fits: `{{item.days}} ${weekday}`, weekday, slot: `${weekday} {{item.time}}`, time: '{{item.time}}', at: '{{item.at}}' }))), { id: 'all_days', transform: 'flatten', array: '{{step.each_day}}' },
    { id: 'its_days', transform: 'filter', array: '{{step.all_days}}', field: 'fits', operator: 'in', value: [...WEEK.map((day) => `weekdays ${day}`), 'saturday Saturday', 'sunday Sunday'] }, { id: 'once', transform: 'unique', array: '{{step.its_days}}', field: 'slot' }, { id: 'in_order', transform: 'sort', array: '{{step.once}}', field: 'at', direction: 'asc' },
    map('offered', 'in_order', { weekday: '{{item.weekday}}', slot: '{{item.slot}}', time: '{{item.time}}', at: '{{item.at}}' }), { id: 'offered_text', transform: 'json_stringify', input: '{{step.offered}}' },
    ...['at_once', 'a_day', 'days_before', 'days_ahead'].map((name) => ({ id: `${name}_n`, transform: 'math', expression: `floor({{step.next.${name}}})` })),
    any('too_small', ...['at_once', 'a_day', 'days_before', 'days_ahead'].flatMap((name) => [`{{step.${name}_n}} is_null`, `{{step.${name}_n}} less ${name === 'days_before' ? 0 : 1}`])), guard('numbers_right', '{{step.too_small}} equal true', 'Write whole numbers from 1 on. Only the first day to book can be 0, for the same day.'),
    any('days_wrong', '{{step.days_ahead_n}} less {{step.days_before_n}}', `{{step.days_ahead_n}} greater ${DAYS_AHEAD}`), guard('days_right', '{{step.days_wrong}} equal true', `Drivers can look at most ${DAYS_AHEAD} days ahead, and at least as far as the first day they can book.`),
    object('values', { ...Object.fromEntries([...DAY_KINDS, 'note'].map((f) => [f, `{{step.next.${f}}}`])), offered: '{{step.offered_text}}', at_once: '{{step.at_once_n}}', a_day: '{{step.a_day_n}}', days_before: '{{step.days_before_n}}', days_ahead: '{{step.days_ahead_n}}', confirms: '{{step.confirms_now}}', online: '{{step.online_now}}' }),
    asItWas([...DAY_KINDS, 'note', 'offered', 'at_once', 'a_day', 'days_before', 'days_ahead', 'confirms', 'online']),
    either('main_op', '{{step.before.record.id}}', { entity: 'hours', action: 'update', args: { id: 'shop', expected_version: VERSION, expected_revision: '{{step.before.record._record.revision}}', set: '{{step.values}}', unset: [] } }, { entity: 'hours', action: 'create', args: { id: 'shop', values: '{{step.values}}' } }), either('main_ops', '{{step.same}}', [], ['{{step.main_op}}']),
    // The first time, a shop gets a few services to change or to stop offering, so its page is not empty.
    fresh('any_service', C('service.search'), { limit: 1 }), any('no_starters', '{{step.before.record}} is_not_null', '{{step.any_service.records}} is_not_empty'),
    either('starters', '{{step.no_starters}}', [], STARTERS.map(([id, name]) => ({ entity: 'service', action: 'create', args: { id, values: { name, help: '', price_from: false, asks_first: false, off: false } } }))),
    { id: 'ops', transform: 'flatten', array: ['{{step.main_ops}}', '{{step.starters}}'] }, { id: 'saved', op: C('hours.batch'), skip_when: '{{step.ops}} is_empty', args: { ops: '{{step.ops}}' } }, count('time_count', '{{step.offered}}'),
    { id: 'card', transform: 'to_summary', fields: [{ label: 'Monday to Friday', value: '{{step.next.weekdays}}' }, { label: 'Saturday', value: '{{step.next.saturday}}' }, { label: 'Sunday', value: '{{step.next.sunday}}' }, { label: 'Cars at the same time', value: '{{step.at_once_n}}' }, { label: 'Cars a day', value: '{{step.a_day_n}}' },
      { label: 'Drivers book', value: '{{step.days_before_n}} to {{step.days_ahead_n}} days ahead' }, { label: 'Drivers can book online', value: '{{step.online_now}}' }, { label: 'The shop confirms first', value: '{{step.confirms_now}}' }, { label: 'Times a week', value: '{{step.time_count}}' }] }],
  output: [{ type: 'summary', source: 'step.card' }],
});

const saveService = recipe({
  id: 'save-booking-service', pack: SLUG, name: 'What drivers can book', tags: ['shop', 'bookings', 'services', 'prices'], depends_on: [DEPENDS[0]],
  description: 'It adds or changes one service on the drivers’ booking page: its name, what it includes, its price, and limits of its own, such as four a day and only until noon. What you leave empty stays as it was. A fixed price becomes the first line of work when the car comes in.',
  variables: {
    service: { label: 'Service', type: 'string', default: '', help: 'Its id, from “Services drivers can book”. Leave it empty to add one, or to change the one with this name.' }, name: { label: 'Name', type: 'string', default: '' }, help: { label: 'What it includes', type: 'long_text', default: '' },
    price: { label: 'Price', type: 'number', optional: true, help: 'With the tax in it, or before tax where yours is added at the end. Without a price, drivers read that it depends on the car.' }, price_from: yesNo('This is the lowest price'), a_day: { label: 'At most so many a day', type: 'number', optional: true }, until: { label: 'Only until', type: 'string', default: '', help: 'The last time of the day for this work, such as 12:00.' },
    asks_first: yesNo('The shop confirms it first'), off: yesNo('Stop offering it'), clear: CLEAR,
  },
  steps: [
    // Without its id a service goes by its name, so “brakes cost 99 now” changes that one. No service is ever deleted, so how many there are makes the id of the
    // next one its own, also when it is called what another one was called before.
    fresh('known', C('service.search'), { sort: '_record.created_at', limit: 100 }), { id: 'names', transform: 'map', array: '{{step.known.records}}', apply: 'lowercase', field: 'name', output_field: 'low' }, { id: 'name_given', transform: 'trim', input: '{{config.name}}' }, { id: 'name_low', transform: 'lowercase', input: '{{step.name_given}}' },
    { id: 'namesake', transform: 'find', array: '{{step.names}}', field: 'low', operator: 'equal', value: '{{step.name_low}}' }, sure(all('taken', '{{config.service}} is_not_empty', '{{step.namesake}} is_not_null', '{{step.namesake.id}} not_equal {{config.service}}'), '{{step.taken}} equal true', 'Another service has that name.'),
    count('so_many', '{{step.known.records}}'), { id: 'name_sha', transform: 'sha256', input: '{{step.so_many}} {{step.name_low}}' }, { id: 'name_short', transform: 'truncate', input: '{{step.name_sha}}', max_length: 12, suffix: '' },
    orElse('named', '{{config.service}}', '{{step.namesake.id}}'), orElse('service_id', '{{step.named}}', 's-{{step.name_short}}'),
    fresh('before', C('service.get'), { id: '{{step.service_id}}' }), sure(all('lost', '{{config.service}} is_not_empty', '{{step.before.record}} is_null'), '{{step.lost}} equal true', 'There is no such service. Look again at “Services drivers can book”.'),
    // The store gives a price back with four decimals, and a person types two at most.
    ...asNumber('price_was', '{{step.before.record.price}}'), { id: 'stored', transform: 'merge', sources: ['{{step.before.record}}', { price: '{{step.price_was}}' }] },
    ...settings('step.stored', NEW_SERVICE), all('by_name', '{{config.service}} is_empty', '{{step.namesake}} is_not_null'), either('name_meant', '{{step.by_name}}', '{{step.namesake.name}}', '{{step.next.name}}'), sure({ id: 'name_typed', transform: 'trim', input: '{{step.name_meant}}' }, '{{step.name_typed}} is_empty', 'Give the service a name.'),
    ...numbers({ price_read: ['{{step.next.price}}', 2], many: ['{{step.next.a_day}}', 0] }, 'Write the price as a number such as 89 or 89.90, and how many a day as a whole number.'), ...asNumber('many_now', '{{step.many}}'),
    fresh('rates', C('rates.get'), { id: 'shop' }), sure(all('no_rates', '{{step.price_read}} is_not_empty', '{{step.rates.record}} is_null'), '{{step.no_rates}} equal true', 'Fill in “Your repair shop’s rates” first. A price needs its currency and its tax.'),
    guard('some_a_day', '{{step.many_now}} less 1', 'At most none a day means not at all: use “Stop offering it” instead.'), ...clock, ...asClock('until_typed', '{{step.next.until}}'), { id: 'until_trimmed', transform: 'trim', input: '{{step.until_typed}}' }, { id: 'until_row', transform: 'find', array: '{{step.clock}}', field: 'typed', operator: 'equal', value: '{{step.until_trimmed}}' },
    sure(all('until_unread', '{{step.until_trimmed}} is_not_empty', '{{step.until_row}} is_null'), '{{step.until_unread}} equal true', 'Write the last time like 12:00, in steps of five minutes.'), filled('last', { last_time: ['{{step.until_row.time}}'], last_at: ['{{step.until_row.at}}'] }),
    object('values', { name: '{{step.name_typed}}', help: '{{step.next.help}}', price: '{{step.price_read}}', price_from: '{{step.price_from_now}}', a_day: '{{step.many_now}}', until: '{{step.last.last_time}}', until_at: '{{step.last.last_at}}', asks_first: '{{step.asks_first_now}}', off: '{{step.off_now}}' }),
    { id: 'made', op: C('service.create'), skip_when: '{{step.before.record}} is_not_null', args: { id: '{{step.service_id}}', values: '{{step.values}}' } },
    ...asNumber('price_now', '{{step.price_read}}'), asItWas(['name', 'help', 'price_from', 'a_day', 'until', 'asks_first', 'off'], '{{step.price_now}} equal {{step.price_was}}'), any('no_change', '{{step.before.record}} is_null', '{{step.same}} equal true'),
    { id: 'changed', op: C('service.update'), skip_when: '{{step.no_change}} equal true', args: { id: '{{step.service_id}}', expected_version: VERSION, expected_revision: '{{step.before.record._record.revision}}', set: '{{step.values}}', unset: [] } }, first('after', '{{step.made.record}}', '{{step.changed.record}}', '{{step.before.record}}'),
    { id: 'card', transform: 'to_summary', fields: [{ label: 'Service', value: '{{step.after.name}}' }, { label: 'Price', value: '{{step.after.price:currency}}', ...OURS }, { label: 'At most a day', value: '{{step.after.a_day}}' }, { label: 'Only until', value: '{{step.after.until}}' }, { label: 'Not offered any more', value: '{{step.after.off}}' }] }],
  output: [{ type: 'summary', source: 'step.card' }],
});
const listServices = recipe({
  id: 'list-booking-services', pack: SLUG, name: 'Services drivers can book', tags: ['shop', 'bookings', 'services', 'prices'], depends_on: [DEPENDS[0]],
  description: 'It lists what a driver can choose on the booking page, with prices and limits, and what is no longer offered. Open one to change it.',
  steps: [fresh('found', C('service.search'), { sort: '_record.created_at', limit: 100 }), fresh('rates', C('rates.get'), { id: 'shop' }), ...amountsRead('priced', '{{step.found.records}}', ['price']),
    map('rows', 'priced', { id: '{{item.id}}', name: '{{item.name}}', price: '{{item.price_read}}', price_from: '{{item.price_from}}', a_day: '{{item.a_day}}', until: '{{item.until}}', asks_first: '{{item.asks_first}}', off: '{{item.off}}', actions: [{ kind: 'recipe.run', label: 'Change', recipe_id: 'save-booking-service', config: { service: '{{item.id}}' } }] }),
    { id: 'table', transform: 'to_table', array: '{{step.rows}}', columns: [{ field: 'name', label: 'Service' }, { field: 'price', label: 'Price' }, { field: 'price_from', label: 'Lowest price' }, { field: 'a_day', label: 'At most a day' }, { field: 'until', label: 'Only until' }, { field: 'asks_first', label: 'Confirmed first' }, { field: 'off', label: 'Not offered' },
      { field: 'id', label: 'Service id' }, { field: 'actions', label: 'Actions', type: 'action' }] }],
  output: [{ type: 'table', source: 'step.table' }],
});

const closeDays = recipe({
  id: 'close-days', pack: SLUG, name: 'Close days for bookings', tags: ['shop', 'bookings', 'holidays', 'closed'], depends_on: [DEPENDS[0]],
  description: 'It closes one day or several, such as a holiday, so no driver can book them, or opens them again. Cars that are booked on them stay booked, and it says how many there are.',
  variables: { from: { label: 'First day', type: 'date' }, to: { label: 'Last day', type: 'date', default: '', help: 'Leave it empty for one day.' }, why: { label: 'Why', type: 'string', default: '', help: 'Drivers read it, such as “Holiday”.' }, open: { label: 'Open them again', type: 'boolean', default: false } },
  steps: [orElse('last_day', '{{config.to}}', '{{config.from}}'), { id: 'many', transform: 'date_diff', from: '{{config.from}}', to: '{{step.last_day}}', unit: 'days' }, sure(any('days_off', '{{step.many}} is_null', '{{step.many}} less 0', `{{step.many}} greater ${DAYS_AHEAD}`), '{{step.days_off}} equal true', `Choose a first day, and a last day that is not before it and at most ${DAYS_AHEAD} days later.`),
    { id: 'from_ms', transform: 'date_parse', input: '{{config.from}}T00:00:00Z' }, { id: 'numbered', transform: 'filter', array: upTo(DAYS_AHEAD).map((n) => ({ n })), field: 'n', operator: 'less_or_equal', value: '{{step.many}}' }, map('moments', 'numbered', { ms: `{{step.from_ms}} + {{item.n}} * ${DAY_MS}` }),
    { id: 'days', transform: 'map', array: '{{step.moments}}', apply: 'date_format', field: 'ms', format: 'YYYY-MM-DD', time_zone: 'UTC', output_field: 'day' }, { ...fresh('known_days', C('day.search'), { filters: { day: { op: 'gte', value: '{{config.from}}' } }, sort: 'day', limit: 200 }), pages: 'all' },
    join('with_rows', 'days', 'known_days.records', 'day', 'id', { revision: '_record.revision', was: 'closed', said: 'why' }), { id: 'sides', transform: 'partition', array: '{{step.with_rows}}', field: 'revision', operator: 'is_not_null' }, { id: 'closed', transform: 'not', input: '{{config.open}}' },
    { id: 'others', transform: 'filter', array: '{{step.sides.matched}}', mode: 'any', conditions: [{ field: 'was', operator: 'not_equal', value: '{{step.closed}}' }, { field: 'said', operator: 'not_equal', value: '{{config.why}}' }] },
    map('updates', 'others', { entity: 'day', action: 'update', args: { id: '{{item.day}}', expected_version: VERSION, expected_revision: '{{item.revision}}', set: { closed: '{{step.closed}}', why: '{{config.why}}' }, unset: [] } }), map('creates', 'sides.unmatched', { entity: 'day', action: 'create', args: { id: '{{item.day}}', values: { day: '{{item.day}}', closed: '{{step.closed}}', why: '{{config.why}}' } } }),
    { id: 'ops', transform: 'flatten', array: ['{{step.updates}}', '{{step.creates}}'] }, { id: 'saved', op: C('day.batch'), skip_when: '{{step.ops}} is_empty', args: { ops: '{{step.ops}}' } },
    { ...fresh('booked', C('booking.search'), { filters: { open: true, day: { op: 'gte', value: '{{config.from}}' } }, sort: 'day', limit: 200 }), pages: 'all' }, join('on_them', 'booked.records', 'days', 'day', 'day', { its_day: 'day' }), { id: 'still_booked', transform: 'filter', array: '{{step.on_them}}', field: 'its_day', operator: 'is_not_null' }, count('still_count', '{{step.still_booked}}'),
    either('word', '{{config.open}}', 'Open again', 'Closed'), { id: 'card', transform: 'to_summary', fields: [{ label: '{{step.word}}', value: '{{config.from}} to {{step.last_day}}' }, { label: 'Why', value: '{{config.why}}' }, { label: 'Cars still booked on them', value: '{{step.still_count}}' }] }],
  output: [{ type: 'summary', source: 'step.card' }],
});

const listBookings = recipe({
  id: 'list-bookings', pack: SLUG, name: 'Who comes in', tags: ['shop', 'bookings', 'cars', 'customers', 'schedule', 'tomorrow'], depends_on: [DEPENDS[0]],
  description: 'It lists the shop’s bookings from today on, by day and time: each car, what it needs and who drives it, and the days the shop is closed. It answers “who comes in tomorrow?” and “is there still room on Friday?”.',
  steps: [now, today, ...listed({ open: true, day: { op: 'gte', value: '{{step.today}}' } }), { id: 'table', transform: 'to_table', array: '{{step.rows}}', columns: [...COLUMNS, { field: 'id', label: 'Booking' }] },
    fresh('hours', C('hours.get'), { id: 'shop' }), fresh('closed_days', C('day.search'), { filters: { closed: true, day: { op: 'gte', value: '{{step.today}}' } }, sort: 'day', limit: 200 }), { id: 'closed_list', transform: 'pluck', array: '{{step.closed_days.records}}', field: 'day' }, { id: 'closed_text', transform: 'join', array: '{{step.closed_list}}', separator: ', ' },
    { id: 'card', transform: 'to_summary', fields: [{ label: 'Today is', value: '{{step.today}}' }, { label: 'Cars a day, at most', value: '{{step.hours.record.a_day}}' }, { label: 'Monday to Friday', value: '{{step.hours.record.weekdays}}' }, { label: 'Saturday', value: '{{step.hours.record.saturday}}' }, { label: 'Sunday', value: '{{step.hours.record.sunday}}' }, { label: 'Closed on', value: '{{step.closed_text}}' }] }],
  output: [{ type: 'summary', source: 'step.card' }, { type: 'table', source: 'step.table', group_by: 'day' }],
});

export const recipes = [seeFreeTimes, bookOnline, changeMine, seeBookings, seeBooking, bookCar, changeBooking, noticeBooking, endBooking, receiveBooked, setTimes, saveService, listServices, closeDays, listBookings];
/** Only for the app: nobody runs them by hand. */
export const HIDDEN = ['see-free-times', 'book-online', 'change-my-booking'];
