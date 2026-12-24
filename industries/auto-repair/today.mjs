/** The owner's day. “Your shop today” shows it, in chat when they ask. “Tell me each morning” sends the numbers of it as a notification: on the
 *  days the shop takes cars in, and only when there is something to say. Nothing starts it until the owner turns that on (`daily` in `kit.mjs`).
 *
 *  Both only read. The notification has no names and no plates, since it can go through a messenger that the owner connected to Recued. */
import { all, any, fresh, recipe } from '../../shared/parts.mjs';
import { C, DEPENDS, SLUG, count, now, today } from './steps.mjs';

const map = (id, array, expression) => ({ id, transform: 'map', array: Array.isArray(array) ? array : `{{step.${array}}}`, expression });
const where = (id, array, field, operator, value) => ({ id, transform: 'filter', array: `{{step.${array}}}`, field, operator, ...(value === undefined ? {} : { value }) });
const table = (id, columns) => ({ id: `${id}_table`, transform: 'to_table', array: `{{step.${id}}}`, columns: columns.map(([field, label, more]) => ({ field, label, ...more })) });
const every = (op, filters, sort) => ({ ...fresh(op.split('.')[0], C(op), { filters, sort, limit: 200 }), pages: 'all' });
const CAR = [['plate', 'Plate'], ['car', 'Car'], ['customer', 'Driver'], ['phone', 'Phone']], CHANGED = ['changed', 'Last change', { format: 'date' }], OPEN = ['actions', 'Actions', { type: 'action' }];
/** What a day can have, in the order it is said: the step with the rows of each, what it is called, and what the notification adds to its number. */
const PARTS = [
  ['coming', 'Comes in today', ', the first at {{step.coming.0.time}}'], ['missed', 'Was booked and did not come'], ['for_shop', 'Waits for the shop’s answer'], ['for_driver', 'Waits for the driver’s answer'],
  ['late', 'Promised for today or before'], ['ready', 'Ready to collect'], ['parts', 'Parts on order'],
];

/** The day, with the rows of each part and how many there are. */
const theDay = [now, today, { id: 'today_ms', transform: 'date_parse', input: '{{step.today}}T00:00:00Z' },
  every('visit.search', { archived: false }, '_record.created_at'), every('booking.search', { open: true }, 'day'), every('line.search', { state: 'ordered' }, '_record.created_at'),
  map('cars', 'visit.records', { id: '{{item.id}}', plate: '{{item.plate}}', car: '{{item.car}}', customer: '{{item.customer_name}}', phone: '{{item.customer_phone}}', stage: '{{item.counts_as}}', promised: '{{item.promised_on}}', promised_ms: '{{item.promised_on | date_ms}}',
    question: '{{item.question}}', waiting: '{{item.waiting}}', wrong: '{{item.wrong}}', changed: '{{item._record.updated_at}}', actions: [{ kind: 'recipe.run', label: 'Open', recipe_id: 'show-car-visit', config: { id: '{{item.id}}' } }] }),
  map('booked', 'booking.records', { id: '{{item.id}}', day: '{{item.day}}', day_ms: '{{item.day | date_ms}}', time: '{{item.time}}', at: '{{item.at}}', plate: '{{item.plate}}', car: '{{item.car}}', customer: '{{item.customer_name}}', phone: '{{item.customer_phone}}',
    needs: { $concat: { parts: ['{{item.service}}', '{{item.wrong}}'], separator: ': ' } }, state: '{{item.state}}', news: '{{item.news}}', what: 'Booked for {{item.day}} at {{item.time}}. {{item.last_change}}' }),
  where('booked_today', 'booked', 'day', 'equal', '{{step.today}}'), { id: 'coming', transform: 'sort', array: '{{step.booked_today}}', field: 'at', direction: 'asc' }, where('missed', 'booked', 'day_ms', 'less', '{{step.today_ms}}'),
  // What only somebody at the shop can answer: a driver's question, a time they asked for, and a booking they changed by themselves.
  where('questions', 'cars', 'question', 'is_not_empty'), map('question_rows', 'questions', { id: '{{item.id}}', plate: '{{item.plate}}', car: '{{item.car}}', customer: '{{item.customer}}', phone: '{{item.phone}}', what: '{{item.question}}' }),
  { id: 'from_drivers', transform: 'filter', array: '{{step.booked}}', mode: 'any', conditions: [{ field: 'state', operator: 'equal', value: 'asked' }, { field: 'news', operator: 'equal', value: true }] }, { id: 'for_shop', transform: 'flatten', array: ['{{step.question_rows}}', '{{step.from_drivers}}'] },
  where('for_driver', 'cars', 'waiting', 'equal', true), where('ready', 'cars', 'stage', 'equal', 'ready'),
  { id: 'late', transform: 'filter', array: '{{step.cars}}', conditions: [{ field: 'promised_ms', operator: 'less_or_equal', value: '{{step.today_ms}}' }, { field: 'stage', operator: 'not_equal', value: 'ready' }] },
  map('parts', 'line.records', { what: '{{item.what}}', part: '{{item.part}}', plate: '{{item.plate}}', car: '{{item.car}}', promised: '{{item.promised_on}}', changed: '{{item._record.updated_at}}' }),
  ...PARTS.map(([id]) => count(`${id}_count`, `{{step.${id}}}`)),
  { id: 'card', transform: 'to_summary', fields: [{ label: 'Today is', value: '{{step.today}}' }, ...PARTS.map(([id, label]) => ({ label, value: `{{step.${id}_count}}` }))] },
];

const yourShopToday = recipe({
  id: 'your-shop-today', pack: SLUG, name: 'Your shop today', tags: ['shop', 'workshop', 'cars', 'bookings', 'jobs', 'agenda', 'priorities'], depends_on: [DEPENDS[0]],
  description: 'It shows how the day stands: which cars come in, what waits for an answer from the shop or from a driver, what was promised for today or before and is not ready, what is ready to collect, and which parts are on order. It answers “what is on today?”, “what is late?” and “which cars wait for parts?”. It changes nothing.',
  steps: [...theDay,
    table('coming', [['time', 'Time'], ...CAR, ['needs', 'What it needs']]), table('missed', [['day', 'Day'], ['time', 'Time'], ...CAR]), table('for_shop', [...CAR, ['what', 'What']]), table('for_driver', [...CAR, CHANGED, OPEN]),
    table('late', [['promised', 'Promised'], ...CAR, ['wrong', 'What is wrong'], OPEN]), table('ready', [...CAR, CHANGED, OPEN]), table('parts', [['what', 'Part'], ['part', 'Part number'], ['plate', 'Plate'], ['car', 'Car'], ['promised', 'Ready on'], ['changed', 'Ordered', { format: 'date' }]])],
  output: [{ type: 'summary', source: 'step.card' }, ...PARTS.map(([id, label]) => ({ type: 'table', source: `step.${id}_table`, label }))],
});

const tellMe = recipe({
  id: 'tell-me-each-morning', pack: SLUG, name: 'Tell me each morning', tags: ['shop', 'cars', 'booking', 'notification'], depends_on: [DEPENDS[0]], requires: ['notification_send'],
  description: 'It sends you the numbers of “Your shop today” as one notification: how many cars come in and when the first one does, how many wait for an answer, are late or are ready, and how many parts are on order. Schedule it for each morning. It sends none on a day the shop takes no cars in, and none when there is nothing to say.',
  variables: { channels: { label: 'Where to', type: 'array', options: ['@notification_channels'], optional: true, help: 'With none chosen it goes everywhere you get notifications from Recued.' } },
  steps: [...theDay,
    map('numbers', PARTS.map(([id, label, more = '']) => ({ n: `{{step.${id}_count}}`, text: `${label}: {{step.${id}_count}}${more}` })), { n: '{{item.n}}', text: '{{item.text}}' }), where('some', 'numbers', 'n', 'greater', 0),
    { id: 'some_text', transform: 'pluck', array: '{{step.some}}', field: 'text' }, { id: 'text', transform: 'join', array: '{{step.some_text}}', separator: '\n' },
    // The days a car can be brought in, but for those that were closed. A shop that never set its times is told every day.
    fresh('hours', C('hours.get'), { id: 'shop' }), fresh('day', C('day.get'), { id: '{{step.today}}' }), { id: 'offered', transform: 'json_parse', input: '{{step.hours.record.offered}}' }, { id: 'open_weekdays', transform: 'pluck', array: '{{step.offered}}', field: 'weekday' },
    { id: 'weekday', transform: 'date_format', date: '{{step.today_ms}}', format: 'dddd', time_zone: 'UTC' }, { id: 'usual', transform: 'compare', left: '{{step.weekday}}', operator: 'in', right: '{{step.open_weekdays}}' }, any('takes_cars', '{{step.usual}} equal true', '{{step.hours.record}} is_null'),
    all('sends', '{{step.text}} is_not_empty', '{{step.takes_cars}} equal true', '{{step.day.record.closed}} not_equal true'),
    { id: 'sent', op: 'core.notification.send', skip_when: '{{step.sends}} equal false', args: { channels: '{{config.channels}}', title: 'Your shop today', text: '{{step.text}}' } }],
  output: [{ type: 'summary', source: 'step.card' }],
});

export const recipes = [yourShopToday, tellMe];
