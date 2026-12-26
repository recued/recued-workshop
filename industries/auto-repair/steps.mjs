/** What the recipes of Auto Repair share: the version of its tables, the steps most of them start with, and the fields of a car and
 *  its driver. */
import { PUBLISHER, all, either, fresh, guard, numbers, object, person, staffOnly, sure } from '../../shared/parts.mjs';

export const VERSION = 1;
export const SLUG = 'auto-repair';
export const DEPENDS = [`${PUBLISHER}.${SLUG}`, `${PUBLISHER}.shop-app`];
export const C = (op) => `${PUBLISHER}.${SLUG}.${op}`;
export const OWNER_INSTEAD = 'In Recued, use “Cars in the shop” and “One car’s visit”.';
export const staff = [staffOnly(OWNER_INSTEAD), ...person];

export const SEEN = { label: 'The version on the screen', type: 'number', help: 'The app sends it, so nobody overwrites what someone else has just changed.' };
export const TAP = { label: 'This tap', type: 'string', help: 'The app gives each tap an id of its own, so one sent twice is done once.' };
export const tapped = guard('tap_needed', '{{config.tap}} is_empty', 'The app gives each tap an id of its own, and this one came without it.');
/* The visit a tap is for: read once, held to the version on the person's screen. */
export const ID = { label: 'Car', type: 'string', help: 'The visit’s id, as the board shows it.' };
export const REV = '{{step.visit.record._record.revision}}';
export const VISIT_REF = 'visit/{{step.visit.record.id}}';
export const TITLE = '{{step.title}}';
export const theVisit = [fresh('visit', C('visit.get'), { id: '{{config.id}}' }), guard('missing', '{{step.visit.record}} is_null', 'This car is not in the shop’s list.')];
/** The visit has changed since the screen showed it, and not into what this tap asks for: nothing changes, and the person
 *  reads who was first. A reason to stop is printed as it is written, so this is an answer, not a failure. */
export const someoneFirst = [
  all('beaten', '{{step.already}} equal false', `{{config.seen}} not_equal ${REV}`),
  object('refused', { done: false, why: 'first', who: '{{step.visit.record.changed_by}}', what: '{{step.visit.record.last_change}}', at: '{{step.visit.record._record.updated_at}}',
    id: '{{step.visit.record.id}}', revision: REV, say: '{{step.visit.record.changed_by}} was first: {{step.visit.record.last_change}}.' },
  { skip_when: '{{step.beaten}} equal false', stop_when: '{{step.beaten}} equal true' }),
];
/** What lines come to together. Each is in whole cents already, so only the binary sum is put right. */
export const sumOf = (id, array) => [{ id: `${id}_sum`, transform: 'sum', array, field: 'total' }, { id: `${id}_rounded`, transform: 'round', input: `{{step.${id}_sum}}`, precision: 2 },
  { id, transform: 'decimal_math', left: `{{step.${id}_rounded}}`, operator: 'add', right: 0, decimal_places: 2 }];
/** The driver's link opens what the row with its fingerprint names: a booking, and then the visit that came of it, since both have one id. */
export const LINK = { label: 'The link’s fingerprint', type: 'string', help: 'It is made from the secret in the driver’s link. The app sends it.' };
export const linkGiven = sure({ id: 'link_length', transform: 'string_length', input: '{{config.link}}' }, '{{step.link_length}} not_equal 64', 'This link does not open anything.');
export const theDoor = [linkGiven, sure(fresh('door', C('link.get'), { id: '{{config.link}}' }), '{{step.door.record}} is_null', 'This link does not open anything.')];
export const THING = '{{step.door.record.thing}}';
/** The states of a line its driver said yes to. */
export const AGREED = ['accepted', 'ordered', 'done'];
/** What a picture shows when it is a page of the shop's own invoice. */
export const PAPER = 'invoice';
/** Whether there is an invoice the shop wrote itself, from `step.invoice`. One that is in a service names it. */
export const ownThere = all('own_there', '{{step.invoice.record.made}} equal true', '{{step.invoice.record.made_in}} is_empty');
/** The files of that invoice that its driver may see. */
export const papersOf = (id, array) => ({ id, transform: 'filter', array, conditions: [{ field: 'of', operator: 'equal', value: PAPER }, { field: 'shown', operator: 'equal', value: true }, { field: 'gone', operator: 'equal', value: false }] });
export const linkOp = (thing) => ({ entity: 'link', action: 'create', args: { id: '{{config.link}}', values: { thing } } });
export const is = (id, left, right) => ({ id, transform: 'compare', left, operator: 'equal', right });
export const known = (id, value) => ({ id, transform: 'compare', left: value, operator: 'is_not_empty' });
export const count = (id, input) => ({ id, transform: 'count', input });
/** The currency of the shop's prices, for an amount on a card, or for all that a recipe writes with `:currency`. */
export const OURS = { currency: '{{step.rates.record.currency}}' };
/** The rows of a list with these amounts as the owner reads them, "€96.80", each as `<name>_read`. What has no amount has none there either. `money` says the currency. */
export const amountsRead = (id, array, names, money = OURS) => names.map((name, i) => ({ id: i === names.length - 1 ? id : `${id}_${name}`, transform: 'map', array: i === 0 ? array : `{{step.${id}_${names[i - 1]}}}`,
  apply: 'amount_text', amount_field: name, ...money, output_field: `${name}_read` }));
/** The tiny addition settles an exact half cent upwards, where binary numbers fall short. The store takes an amount only as text. */
const asText = (expression) => ({ $concat: { parts: [expression] } }), inCents = (expression) => `round(${expression} + 0.0000001, 2)`,
  TOTAL = inCents('{{item.units}} * {{item.price}} * (100 + {{item.percent}}) / (100 + {{item.within}})'), TAX_IN = inCents(`${TOTAL} * {{item.percent}} / (100 + {{item.percent}})`), WORTH = { total: asText(TOTAL), tax: asText(TAX_IN) };
/** What some units of something come to, as `total`, and the `tax` within it, both in whole cents. `percent` is the tax on it, and `within` the one that is in the price already:
 *  the shop's usual where its prices include tax, and 0 where they are before it; total less tax is then exactly what was typed. `price` is one unit's price as the shop types it:
 *  with `before`, the tax in it is taken out, with enough decimals to come to the same total again. `exact` has total and tax as numbers, since the store
 *  writes an amount with more decimals than this does, and as text the two would differ. */
export const priced = (id, { before = 0, ...from }) => ({ id, transform: 'project', object: { ...from, before }, expression: { ...WORTH,
  price: asText('round({{item.price}} * 100 / (100 + {{item.before}}), 4)'), exact: { total: TOTAL, tax: TAX_IN } } });
/** The same for many lines at once, each with what it comes to `now`. One that has the tax it had, and comes to what it did, has 0 as `now.moved`. */
export const pricedAgain = (id, array) => ({ id, transform: 'map', array, output_field: 'now', expression: { ...WORTH, moved: `abs(${TOTAL} - {{item.total}}) + abs(${TAX_IN} - {{item.tax}}) + abs({{item.percent}} - {{item.tax_percent}})` } });
/** One number for a plate however it is written: “1234 BCD”, “1234-BCD” and “1234BCD” are one car. A car without a plate has none,
 *  so it is never taken for another. It is a number because a visit has no field for text left. */
export const printOf = (plate) => [
  { id: 'plate_tight', transform: 'replace', input: plate, pattern: ' ', replacement: '', all: true }, { id: 'plate_letters', transform: 'replace', input: '{{step.plate_tight}}', pattern: '-', replacement: '', all: true },
  { id: 'plate_sha', transform: 'sha256', input: '{{step.plate_letters}}' }, { id: 'plate_short', transform: 'truncate', input: '{{step.plate_sha}}', max_length: 12, suffix: '' },
  { id: 'plate_number', transform: 'to_number', input: '0x{{step.plate_short}}' }, either('plate_print', '{{step.plate_letters}}', '{{step.plate_number}}', null),
];
/** The same change to many rows. A row that people open carries who changed it, or the next one to save it reads a wrong name. */
export const ops = (entity_, id, array, set) => ({ id, transform: 'map', array, expression: { entity: entity_, action: 'update',
  args: { id: '{{item.id}}', expected_version: VERSION, expected_revision: '{{item._record.revision}}', set } } });
export const now = { id: 'now', transform: 'date_add', date: 'now', amount: 0, unit: 'seconds' };
/** The day it is for the owner, as a plain date. */
export const today = { id: 'today', transform: 'date_format', date: '{{step.now}}', format: 'YYYY-MM-DD', time_zone: '{{context.server.time_zone}}' };

export const DETAILS = {
  plate: { label: 'Number plate', type: 'string', default: '' },
  car: { label: 'Car', type: 'string', default: '', help: 'Make, model and colour, as the shop would say it.' },
  customer_name: { label: 'Driver', type: 'string', default: '' },
  customer_phone: { label: 'Phone', type: 'string', default: '' },
  customer_email: { label: 'Email', type: 'string', default: '' },
  wrong: { label: 'What is wrong', type: 'long_text', default: '', help: 'In the driver’s words.' },
  mileage: { label: 'Mileage', type: 'number', optional: true },
  promised_on: { label: 'Promised for', type: 'date', optional: true },
  deposit: { label: 'Deposit', type: 'number', optional: true },
};
/** A field that must be filled in has no default, so a form says so before anything is sent. */
export const needed = ({ default: _none, ...field }) => field;
/** What was there, without the fields the person emptied. */
export const stays = (source) => ({ id: 'stays', transform: 'omit', source, fields: '{{config.clear}}' });
export const TEXTS = ['plate', 'car', 'customer_name', 'customer_phone', 'customer_email', 'wrong'];
export const typedDetails = [
  { id: 'plate_upper', transform: 'uppercase', input: '{{config.plate}}' }, { id: 'plate_typed', transform: 'trim', input: '{{step.plate_upper}}' },
  all('email_off', '{{config.customer_email}} is_not_empty', '{{config.customer_email}} not_contains @'), guard('email_check', '{{step.email_off}} equal true', 'That email address has no @ in it.'),
  ...numbers({ typed_mileage: ['{{config.mileage}}', 0], typed_deposit: ['{{config.deposit}}'] }, 'Write the mileage as a whole number, and the deposit as a number such as 49.90.'),
];

/** A visit always says which car it is, who drives it and what is wrong. */
export const complete = (plate, car, name, phone, wrong) => [
  all('no_car', `${plate} is_empty`, `${car} is_empty`), guard('car_needed', '{{step.no_car}} equal true', 'Write the number plate, or what car it is.'),
  all('no_driver', `${name} is_empty`, `${phone} is_empty`), guard('driver_needed', '{{step.no_driver}} equal true', 'Write who the driver is: a name or a phone number.'),
  guard('wrong_needed', `${wrong} is_empty`, 'Write what the car came in for.'),
];
