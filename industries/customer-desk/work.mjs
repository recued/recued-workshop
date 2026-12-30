/** Each manager grant depends on just one other industry. Recipe inputs
 * never include a source record id. Resolve only a link from this contact. */
import { PUBLISHER, RECUED, SHOP, fresh, guard, object, pack, person, recipe, staffOnly } from '../../shared/parts.mjs';

const records = PUBLISHER + '.customer-records', desk = PUBLISHER + '.customer-desk';
const scope = {
  visit: { app: 'Auto Repair', slug: 'auto-repair', version: 1, fields: 'vehicle description, booking date and time, visit date and stage' },
  number: { app: 'Queue Desk', slug: 'queue-desk', publisher: RECUED, version: 6, fields: 'queue number, time and status' },
  guest: { app: 'Event Photos', slug: 'event-photos', version: 2, fields: 'event name, check-in time and whether check-in is open' },
};
const prefix = kind => 'customer-desk-' + kind + 's';
const reader = kind => 'read-linked-' + kind + 's';
const visits = new Map([['received', 'Waiting for inspection'], ['inspected', 'Ready to quote'], ['quoted', 'With the driver'],
  ['approved', 'Approved'], ['ready', 'Ready to collect']]);
const appointments = new Map([['asked', 'Requested'], ['cancelled', 'Cancelled'], ['missed', 'Missed']]);
const tickets = new Map([['waiting', 'Waiting'], ['called', 'Called'], ['skipped', 'Skipped'], ['done', 'Finished']]);

// Return only display values to the staff app. An appointment has a local
// calendar day and time. All other dates are instants in the viewer's zone.
function describe(kind, item) {
  const { at } = item;
  if (kind === 'number') return { title: 'Number ' + item.code + '-' + item.place, state: tickets.get(item.state) ?? 'Issued', at };
  if (kind === 'guest') return { title: item.title || 'Event', state: item.open ? 'Check-in open' : 'Check-in closed', at };
  if (item.stage) return { title: item.vehicle || 'Visit', state: item.cancelled ? 'Cancelled' : item.closed ? 'Completed' : visits.get(item.stage) ?? 'Visit', at };
  return { title: item.booked || 'Booking', state: appointments.get(item.state) ?? 'Booked', at,
    localTime: [item.day, item.time].filter(Boolean).join(' ') };
}
export const linkedWork = Object.entries(scope).map(([kind, { app, slug, fields, publisher = PUBLISHER }]) => ({
  name: 'Linked work from ' + app, recipe: reader(kind), pack: prefix(kind), jobs: ['manager'],
  needs: 'Show managers the ' + fields + ' for records linked to a contact. First turn on Shared customers in ' + app +
    '. Managers can read existing and new summaries until you turn this off here. They cannot open the other app through this permission.',
  brings: {
    'shop-app': { name: 'Shop App', publisher: PUBLISHER },
    'customer-records': { name: 'Customer Records', publisher: PUBLISHER, version: 2, upgradeFrom: 1, ours: true,
      needs: ['install_bulk_pack'], missing: 'First turn on Shared customers in ' + app + '.' },
    [slug]: { name: app, publisher, missing: 'First set up ' + app + ' and turn on Shared customers there.' },
  },
  work: { kind, app, requires: ['read-customer-desk', 'read-desk-history'], describe: item => describe(kind, item) },
}));

// A staff recipe has a fixed step budget. Page in groups of five, check
// the original v1 key prefix in Recued before doing any source reads, and
// strip it exactly once. An item can itself contain the prefix.
const page = [0, 1, 2, 3, 4];
function summary(kind, home, i) {
  const key = '{{step.links.records.' + i + '.id}}';
  const ref = field => '{{step.' + field + i + '}}';
  const field = (row, name) => '{{step.' + row + i + '.record.' + name + '}}';
  const start = [
    { id: 'own' + i, transform: 'starts_with', input: key, prefix: kind + '-', skip_when: key + ' is_empty' },
    { id: 'key' + i, transform: 'replace', input: key, pattern: kind + '-', replacement: '', skip_when: ref('own') + ' not_equal true' },
    fresh('item' + i, home + '.' + ({ visit: 'visit', number: 'ticket', guest: 'attendee' })[kind] + '.get',
      { id: ref('key') }, { skip_when: ref('key') + ' is_empty' }),
  ];
  const get = name => field('item', name);
  const card = (fields, skip_when) => object('card' + i, fields, { skip_when });
  if (kind === 'visit') {
    // Arrival reuses the booking id. A visit supersedes the reservation.
    const booking = name => field('booking', name);
    return [...start, fresh('booking' + i, home + '.booking.get', { id: ref('key') }, { skip_when: ref('key') + ' is_empty' }),
      { id: 'date' + i, transform: 'coalesce', values: [get('_record.created_at'), booking('_record.created_at')] },
      card({ at: ref('date'), vehicle: get('car'), stage: get('stage'), cancelled: get('cancelled'), closed: get('archived'),
        booked: booking('car'), state: booking('state'), day: booking('day'), time: booking('time') }, ref('date') + ' is_empty')];
  }
  if (kind === 'number') {
    // Count only the line and session that originally issued this number.
    return [...start, fresh('place' + i, home + '.ticket.count', {
      filters: { queue_ref: get('queue_ref'), session_key: get('session_key'), taken_at: { op: 'lte', value: get('taken_at') } },
    }, { skip_when: get('id') + ' is_empty' }),
    card({ at: get('taken_at'), code: get('code'), place: '{{step.place' + i + '.count}}', state: get('status') }, get('id') + ' is_empty')];
  }
  return [...start, fresh('event' + i, home + '.occasion.get', { id: get('album') }, { skip_when: get('active') + ' not_equal true' }),
    card({ at: get('consented'), title: field('event', 'title'), open: field('event', 'open') }, field('event', 'id') + ' is_empty')];
}

export function workPack(kind) {
  const { app, publisher = PUBLISHER, slug: source, version, fields } = scope[kind];
  const home = publisher + '.' + source, slug = prefix(kind), name = 'Customer Desk for ' + app;
  const recipes = [recipe({
    id: reader(kind), pack: slug, name: 'Linked work from ' + app, tags: ['contacts', 'shop', 'staff'],
    description: 'For managers, read the ' + fields + ' linked to one active contact. Contact details and private notes stay out of the result.',
    chat_exposed: false, depends_on: [SHOP, desk, records, home],
    variables: { customer: { type: 'string', label: 'Customer reference' }, cursor: { type: 'string', label: 'Next page', default: '' } },
    steps: [
      staffOnly('Open the contact as a manager.'), ...person,
      guard('required', '{{config.customer}} is_empty', 'Choose a contact.'),
      fresh('contact', desk + '.client.get', { id: '{{config.customer}}' }),
      guard('known', '{{step.contact.record}} is_null', 'Choose a current contact.'),
      guard('active', '{{step.contact.record.archived}} not_equal false', 'Choose an active contact.'),
      guard('retained', '{{step.contact.record.merged_into}} is_not_empty', 'Open the retained contact.'),
      fresh('links', records + '.association.search', { filters: { customer: '{{step.contact.record.id}}' },
        limit: page.length, sort: '-_record.updated_at', cursor: '{{config.cursor}}' }),
      ...page.flatMap(i => summary(kind, home, i)),
      { id: 'shown', transform: 'filter', array: page.map(i => '{{step.card' + i + '}}'), field: 'at', operator: 'is_not_empty' },
      object('answer', { items: '{{step.shown}}', cursor: '{{step.links.next_cursor}}' }),
    ], output: [{ type: 'json', source: 'step.answer' }],
  })];
  const manifest = pack({ slug, name, version: 1, recipes, tags: ['contacts', 'shop', 'workflow'],
    description: 'Use ' + name + ' in Recued to see summaries of linked work on a contact. Managers can check the current status without changing the source record.',
    dependencies: [['shop-app', 1], ['customer-desk', 5], ['customer-records', 2], [source, version]]
      .map(([slug, min_version]) => ({ type: 'pack', slug, min_version })),
  });
  return { recipes, manifest };
}
