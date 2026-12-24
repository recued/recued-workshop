/** Queue Desk for Staff: the shop app's second industry. Queue Desk is Recued's own pack. It keeps its tables and its rules, and stays as
 *  it is for those who use it without the app. These recipes let its people work from phones of their own, and keep what every
 *  recipe of the shop app keeps: who did it comes from the key, nobody overwrites what someone else has just changed, and a
 *  tap sent twice is done once.
 *
 *  Queue Desk's rows have no place for who changed them, so that is read from the log the app's people share. The id of a line
 *  in it names the ticket, the revision it became and the tap: `queue-desk-<ticket>-r<revision>-<tap>`. */
import { readFileSync } from 'node:fs';

import { ANSWER, RECUED, SHOP, all, either, first, fresh, guard, notGone, object, orElse, pack, person, recipe, staffOnly, text } from '../../shared/parts.mjs';

const VERSION = 1;
const SLUG = 'queue-desk-staff';
const INDUSTRY = 'queue-desk';
const DESK = `${RECUED}.${INDUSTRY}`;
/** The version of Queue Desk whose rows these recipes were written for: each change names it. */
const WRITTEN_FOR = 5;
const DEPENDS = [DESK, SHOP];
const Q = (op) => `${DESK}.${op}`;
const OWNER_INSTEAD = 'In Recued, use “The line for one service type” and “Call the next number”.';
const staff = [staffOnly(OWNER_INSTEAD), ...person], looks = [staffOnly(OWNER_INSTEAD), ...notGone];

const ID = { label: 'Number', type: 'string', help: 'The ticket’s id, as the board shows it.' };
const SEEN = { label: 'The version on the screen', type: 'number', help: 'The app sends it, so nobody overwrites what someone else has just changed.' };
const TAP = { label: 'This tap', type: 'string', help: 'The app gives each tap an id of its own, so one sent twice is done once.' };
const tapped = guard('tap_needed', '{{config.tap}} is_empty', 'The app gives each tap an id of its own, and this one came without it.');
const now = { id: 'now', transform: 'date_add', date: 'now', amount: 0, unit: 'seconds' };
const is = (id, left, right) => ({ id, transform: 'compare', left, operator: 'equal', right });
const known = (id, value) => ({ id, transform: 'compare', left: value, operator: 'is_not_empty' });

/* ── The lines, and everyone's number ─────────────────────────────────────────────────────────────────────────────── */

/** `key` is what only the tickets of a line's present session have. */
const lines = [
  fresh('lines', Q('queue.search'), { sort: 'sort_order', limit: 100 }),
  { id: 'line_keys', transform: 'map', array: '{{step.lines.records}}', expression: { key: 'queue/{{item.id}}@{{item.session_key}}', name: '{{item.name}}' } },
  { id: 'every_session', transform: 'pluck', array: '{{step.lines.records}}', field: 'session_key' },
  { id: 'sessions', transform: 'unique', array: '{{step.every_session}}' },
];
const NO_LINES = '{{step.sessions}} is_empty';
const OF_SESSIONS = { session_key: { op: 'in', value: '{{step.sessions}}' } };
/** Of these tickets the ones of a present session, each with its line's name. Two lines can have used one session at different times. */
const inLine = (id, tickets) => [
  { id: `${id}_keyed`, transform: 'map', array: tickets, expression: '{{item.queue_ref}}@{{item.session_key}}', output_field: 'key' },
  { id: `${id}_lined`, transform: 'enrich_by', array: `{{step.${id}_keyed}}`, with: '{{step.line_keys}}', key: 'key', fields: { line: 'name' } },
  { id, transform: 'filter', array: `{{step.${id}_lined}}`, field: 'line', operator: 'is_not_null' },
];
const withCounter = (id, tickets) => [
  fresh('counters', Q('counter.search'), { limit: 200 }),
  { id: 'counter_names', transform: 'map', array: '{{step.counters.records}}', expression: { ref: 'counter/{{item.id}}', name: '{{item.name}}' } },
  { id, transform: 'enrich_by', array: tickets, with: '{{step.counter_names}}', key: 'counter_ref', with_key: 'ref', fields: { counter: 'name' } },
];

/** A number is the line's letter and a place, "A-12": how many tickets the line had given when it gave this one, itself
 *  included. Queue Desk counts it each time and stores no place. For one ticket that is one count. */
const places = (ticket, id = 'place') => fresh(id, Q('ticket.count'),
  { filters: { queue_ref: `{{${ticket}.queue_ref}}`, session_key: `{{${ticket}.session_key}}`, taken_at: { op: 'lte', value: `{{${ticket}.taken_at}}` } } });
const numberOf = (ticket) => [places(ticket), text('number', `{{${ticket}.code}}-{{step.place.count}}`)];
const waitingAhead = (ticket, more) => fresh('ahead', Q('ticket.count'), { filters: { queue_ref: `{{${ticket}.queue_ref}}`, session_key: `{{${ticket}.session_key}}`, status: 'waiting',
  taken_at: { op: 'lt', value: `{{${ticket}.taken_at}}` } } }, more);

/** A whole board cannot count for each of its rows: a key may not be given a recipe with a loop. So the tickets are put in
 *  order, and their ids become the head of a table whose one line is 1, 2, 3 and so on. A search answers with 1,000 rows at
 *  most, the newest here. When there are more, the places are not known and a card shows the letter alone, never a wrong
 *  number; the ticket's own page still counts it. */
const MOST = 1000;
const numbered = [
  { ...fresh('taken', Q('ticket.search'), { filters: OF_SESSIONS, sort: '-taken_at', limit: 200 }, { skip_when: NO_LINES }), pages: 'all' },
  ...inLine('present', '{{step.taken.records}}'),
  { id: 'by_time', transform: 'sort', array: '{{step.present}}', field: 'taken_at', direction: 'asc' },
  { id: 'by_line', transform: 'sort', array: '{{step.by_time}}', field: 'key', direction: 'asc' },
  { id: 'ids', transform: 'pluck', array: '{{step.by_line}}', field: 'id' },
  { id: 'head', transform: 'join', array: '{{step.ids}}', separator: ',' },
  { id: 'counted', transform: 'csv_parse', input: `{{step.head}}\n${Array.from({ length: MOST }, (_, i) => i + 1).join(',')}` },
  { id: 'counts', transform: 'to_list', input: '{{step.counted.0}}' },
  { id: 'with_count', transform: 'enrich_by', array: '{{step.by_line}}', with: '{{step.counts}}', key: 'id', with_key: 'key', fields: { count: 'value' } },
  { id: 'as_numbers', transform: 'map', array: '{{step.with_count}}', apply: 'to_number', field: 'count', output_field: 'count' },
  { id: 'first_of_line', transform: 'group_by', array: '{{step.as_numbers}}', field: 'key', aggregate: { first: { operator: 'min', field: 'count' } } },
  { id: 'with_first', transform: 'enrich_by', array: '{{step.as_numbers}}', with: '{{step.first_of_line}}', key: 'key', fields: { first: 'first' } },
  { id: 'placed', transform: 'map', skip_when: '{{step.taken.next_cursor}} is_not_empty', array: '{{step.with_first}}', expression: '{{item.count}} - {{item.first}} + 1', output_field: 'place' },
  first('in_place', '{{step.placed}}', '{{step.by_line}}'),
];

const seeLine = recipe({
  id: 'see-waiting-line', pack: SLUG, name: 'See who is in line', tags: ['staff', 'shop', 'queue', 'board'], depends_on: DEPENDS,
  description: 'Only for the shop app: everyone who is waiting, called to a counter, or skipped because they did not come, with their number, their line, what they need and when they came. Those three are its stages. The app reads it every three seconds for all its screens.',
  steps: [...looks, ...lines, ...numbered,
    { id: 'open', transform: 'filter', array: '{{step.in_place}}', field: 'status', operator: 'in', value: ['waiting', 'called', 'serving', 'skipped'] },
    ...withCounter('at_counters', '{{step.open}}'), { id: 'in_order', transform: 'sort', array: '{{step.at_counters}}', field: 'taken_at', direction: 'asc' },
    { id: 'rows', transform: 'map', array: '{{step.in_order}}', expression: { id: '{{item.id}}', stage: '{{item.status}}', number: { $concat: { parts: ['{{item.code}}', '{{item.place}}'], separator: '-' } }, queue: '{{item.line}}',
      visitor: '{{item.visitor_name}}', need: '{{item.note}}', people: '{{item.party_size}}', counter: '{{item.counter}}', since: '{{item.taken_at}}', revision: '{{item._record.revision}}' } },
    { id: 'table', transform: 'to_table', array: '{{step.rows}}', columns: [{ field: 'stage', label: 'Stage' }, { field: 'number', label: 'Number' }, { field: 'queue', label: 'Line' }, { field: 'visitor', label: 'Name' }, { field: 'need', label: 'What they need' },
      { field: 'people', label: 'People' }, { field: 'counter', label: 'Counter' }, { field: 'since', label: 'Came', format: 'date' }, { field: 'revision', label: 'Version' }, { field: 'id', label: 'Ticket' }] }],
  output: [{ type: 'table', source: 'step.table' }],
});

/** What a wall shows: the number called last and where it goes, then the four before it. It stays until the next is called. */
const SHOWN = [0, 1, 2, 3, 4];
const nowCalling = recipe({
  id: 'now-calling', pack: SLUG, name: 'Now calling', tags: ['staff', 'shop', 'queue', 'wall'], depends_on: DEPENDS,
  description: 'Only for the shop app’s wall screen: the number that was called last, the counter it goes to, and the ones called before it. It shows no names.',
  steps: [...looks, ...lines,
    fresh('called', Q('ticket.search'), { filters: OF_SESSIONS, sort: '-called_at', limit: 50 }, { skip_when: NO_LINES }), ...inLine('present', '{{step.called.records}}'),
    { id: 'ever_called', transform: 'filter', array: '{{step.present}}', field: 'called_at', operator: 'is_not_null' }, ...withCounter('calls', '{{step.ever_called}}'),
    ...SHOWN.flatMap((i) => [{ ...places(`step.calls.${i}`, `place_${i}`), skip_when: `{{step.calls.${i}.id}} is_null` }, { ...text(`number_${i}`, `{{step.calls.${i}.code}}-{{step.place_${i}.count}}`), skip_when: `{{step.calls.${i}.id}} is_null` }]),
    { id: 'before', transform: 'filter', array: SHOWN.slice(1).map((i) => ({ number: `{{step.number_${i}}}` })), field: 'number', operator: 'is_not_null' }, { id: 'before_it', transform: 'pluck', array: '{{step.before}}', field: 'number' },
    object('answer', { number: '{{step.number_0}}', at: '{{step.calls.0.counter}}', before: '{{step.before_it}}' })],
  output: [{ type: 'json', source: 'step.answer' }],
});

/* ── One number ───────────────────────────────────────────────────────────────────────────────────────────────────── */

const TICKET = 'step.ticket.record';
const REV = `{{${TICKET}._record.revision}}`;
const theTicket = [fresh('ticket', Q('ticket.get'), { id: '{{config.id}}' }), guard('missing', `{{${TICKET}}} is_null`, 'This number is not in Queue Desk any more.')];
const clock = (id, date) => ({ id, transform: 'date_format', skip_when: `${date} is_null`, date, format: 'HH:mm', time_zone: '{{context.server.time_zone}}' });
const seeNumber = recipe({
  id: 'see-queue-number', pack: SLUG, name: 'See one number', tags: ['staff', 'shop', 'queue'], depends_on: DEPENDS,
  description: 'Only for the shop app: one number in full. Who it is for and what they need, their line, how many are ahead of them, the counter that called them, and who did what.',
  variables: { id: ID },
  steps: [...staff, ...theTicket, ...numberOf(TICKET), waitingAhead(TICKET, { skip_when: `{{${TICKET}.status}} not_equal waiting` }), { id: 'title', transform: 'trim', input: `{{step.number}} {{${TICKET}.visitor_name}}` },
    { id: 'line_id', transform: 'replace', input: `{{${TICKET}.queue_ref}}`, pattern: 'queue/', replacement: '' }, fresh('line', Q('queue.get'), { id: '{{step.line_id}}' }),
    { id: 'counter_id', transform: 'replace', input: `{{${TICKET}.counter_ref}}`, pattern: 'counter/', replacement: '' }, fresh('counter', Q('counter.get'), { id: '{{step.counter_id}}' }, { skip_when: '{{step.counter_id}} is_empty' }),
    clock('came', `{{${TICKET}.taken_at}}`), clock('was_called', `{{${TICKET}.called_at}}`), is('done', `{{${TICKET}.status}}`, 'done'),
    fresh('story_found', `${SHOP}.change.search`, { filters: { industry: INDUSTRY, thing: `{{${TICKET}.id}}` }, sort: '-_record.created_at', limit: 100 }),
    { id: 'story', transform: 'map', array: '{{step.story_found.records}}', expression: { id: '{{item.id}}', who: '{{item.who}}', what: '{{item.what}}', at: '{{item._record.created_at}}' } },
    { id: 'facts', transform: 'map', array: [
      { name: 'queue', label: 'Line', value: '{{step.line.record.name}}' }, { name: 'ahead', label: 'Ahead of them', value: '{{step.ahead.count}}' }, { name: 'counter', label: 'Counter', value: '{{step.counter.record.name}}' },
      { name: 'visitor_name', label: 'Name', value: `{{${TICKET}.visitor_name}}` }, { name: 'visitor_phone', label: 'Phone', value: `{{${TICKET}.visitor_mobile}}` }, { name: 'people', label: 'People', value: `{{${TICKET}.party_size}}` },
      { name: 'came', label: 'Came at', value: '{{step.came}}' }, { name: 'was_called', label: 'Called at', value: '{{step.was_called}}' }], expression: '{{item}}' },
    object('thing', { id: `{{${TICKET}.id}}`, title: '{{step.title}}', stage: `{{${TICKET}.status}}`, revision: REV, closed: '{{step.done}}', text: `{{${TICKET}.note}}`, facts: '{{step.facts}}', story: '{{step.story}}' })],
  output: [{ type: 'json', source: 'step.thing' }],
});

/** One line in the log, for a ticket as it now is. */
const log = (ticket, tap, what, more = {}) => ({ id: 'log', op: `${SHOP}.change.create`, ...more, args: { id: `${INDUSTRY}-{{${ticket}.id}}-r{{${ticket}._record.revision}}-${tap}`,
  values: { who: '{{step.person.record.name}}', person_id: '{{step.person.record.id}}', industry: INDUSTRY, thing: `{{${ticket}.id}}`, title: '{{step.number}}', what } } });

const give = recipe({
  id: 'give-queue-number', pack: SLUG, name: 'Give a number', tags: ['staff', 'shop', 'queue', 'reception'], depends_on: DEPENDS,
  description: 'Only for the shop app: it puts someone in a line and says their number and how many are ahead of them. A closed line gives no numbers.',
  variables: {
    tap: TAP, queue: { label: 'Line', type: 'string', help: 'The line’s id, from “Lines to choose from”' }, visitor_name: { label: 'Name', type: 'string', default: '' }, visitor_phone: { label: 'Phone', type: 'string', default: '' },
    people: { label: 'How many people', type: 'number', default: 1 }, need: { label: 'What they need', type: 'long_text', default: '', help: 'Whoever serves them reads it.' },
  },
  steps: [...staff, tapped,
    fresh('found', Q('ticket.search'), { filters: { origin_ref: 'tap:{{config.tap}}' }, limit: 1 }), known('already', '{{step.found.records}}'),
    fresh('line', Q('queue.get'), { id: '{{config.queue}}' }), guard('line_missing', '{{step.line.record}} is_null', 'Choose the line they are joining.'),
    all('line_closed', '{{step.already}} equal false', '{{step.line.record.status}} not_equal open'), guard('line_open', '{{step.line_closed}} equal true', 'This line is closed, so it gives no numbers now.'),
    guard('people_ok', '{{config.people}} less 1', 'Say how many people are coming, at least one.'),
    now, { id: 'taken_at', transform: 'date_parse', input: '{{step.now}}' },
    { id: 'given', op: Q('ticket.create'), skip_when: '{{step.already}} equal true', args: { values: { queue_ref: 'queue/{{step.line.record.id}}', session_key: '{{step.line.record.session_key}}', status: 'waiting', code: '{{step.line.record.code}}',
      origin_ref: 'tap:{{config.tap}}', origin: 'desk', visitor_name: '{{config.visitor_name}}', visitor_mobile: '{{config.visitor_phone}}', note: '{{config.need}}', party_size: '{{config.people}}', taken_at: '{{step.taken_at}}' } } },
    first('ticket_now', '{{step.given.record}}', '{{step.found.records.0}}'), ...numberOf('step.ticket_now'), waitingAhead('step.ticket_now'),
    log('step.ticket_now', '{{config.tap}}', 'Gave the number', { skip_when: '{{step.already}} equal true' }),
    is('next_up', '{{step.ahead.count}}', 0), either('say', '{{step.next_up}}', '{{step.number}} is next in line.', '{{step.number}}, with {{step.ahead.count}} ahead.'),
    object('answer', { done: true, already: '{{step.already}}', id: '{{step.ticket_now.id}}', revision: '{{step.ticket_now._record.revision}}', number: '{{step.number}}', ahead: '{{step.ahead.count}}', say: '{{step.say}}' })],
  output: ANSWER,
});

/** Two counters that call in the same instant read the same person at the head of the line. The store takes one of them, and
 *  the app's server asks once more for the other, who gets the next person. */
const callNext = recipe({
  id: 'call-next-number', pack: SLUG, name: 'Call the next in line', tags: ['staff', 'shop', 'queue', 'counter'], depends_on: DEPENDS,
  description: 'Only for the shop app: it calls whoever has waited longest in a line to a counter, and says their number. A counter that serves one line calls only from that one. Two counters never call the same person.',
  variables: {
    tap: TAP, counter: { label: 'Your counter', type: 'string', optional: true, help: 'The counter’s id, from “Counters to choose from”; none if you have no counters' },
    queue: { label: 'Line', type: 'string', optional: true, help: 'The line’s id, from “Lines to choose from”; a counter that serves one line needs none' },
  },
  steps: [...staff, tapped,
    fresh('mine', `${SHOP}.change.search`, { filters: { industry: INDUSTRY, person_id: '{{step.person.record.id}}' }, sort: '-_record.created_at', limit: 50 }),
    { id: 'this_tap', transform: 'find', array: '{{step.mine.records}}', field: 'id', operator: 'contains', value: '-{{config.tap}}' }, known('already', '{{step.this_tap.id}}'),
    fresh('called_then', Q('ticket.get'), { id: '{{step.this_tap.thing}}' }, { skip_when: '{{step.already}} equal false' }),
    object('again', { done: true, already: true, id: '{{step.this_tap.thing}}', revision: '{{step.called_then.record._record.revision}}', number: '{{step.this_tap.title}}', say: '{{step.this_tap.title}}: {{step.this_tap.what}}.' },
      { skip_when: '{{step.already}} equal false', stop_when: '{{step.already}} equal true' }),
    known('has_counter', '{{config.counter}}'), fresh('counter', Q('counter.get'), { id: '{{config.counter}}' }, { skip_when: '{{step.has_counter}} equal false' }),
    all('counter_off', '{{step.has_counter}} equal true', '{{step.counter.record.status}} not_equal open'), guard('counter_open', '{{step.counter_off}} equal true', 'This counter is closed. Choose one that is open.'),
    { id: 'own_line', transform: 'replace', input: '{{step.counter.record.serves_queue_ref}}', pattern: 'queue/', replacement: '' },
    all('other_line', '{{step.own_line}} is_not_empty', '{{config.queue}} is_not_empty', '{{step.own_line}} not_equal {{config.queue}}'), guard('line_fits', '{{step.other_line}} equal true', 'This counter serves another line. Choose that line, or another counter.'),
    orElse('line_id', '{{step.own_line}}', '{{config.queue}}'), guard('line_needed', '{{step.line_id}} is_empty', 'Choose the line to call from.'),
    fresh('line', Q('queue.get'), { id: '{{step.line_id}}' }), guard('line_missing', '{{step.line.record}} is_null', 'This line is not in Queue Desk any more. Choose another one.'),
    fresh('head', Q('ticket.search'), { filters: { queue_ref: 'queue/{{step.line.record.id}}', session_key: '{{step.line.record.session_key}}', status: 'waiting' }, sort: 'taken_at', limit: 1 }),
    guard('nobody', '{{step.head.records}} is_empty', 'Nobody is waiting in this line.'), now,
    either('set', '{{step.has_counter}}', { status: 'called', called_at: '{{step.now}}', counter_ref: 'counter/{{step.counter.record.id}}' }, { status: 'called', called_at: '{{step.now}}' }),
    { id: 'called', op: Q('ticket.update'), args: { id: '{{step.head.records.0.id}}', expected_version: WRITTEN_FOR, expected_revision: '{{step.head.records.0._record.revision}}', set: '{{step.set}}', unset: [] } },
    ...numberOf('step.called.record'), either('what', '{{step.has_counter}}', 'Called to {{step.counter.record.name}}', 'Called'), log('step.called.record', '{{config.tap}}', '{{step.what}}'),
    { id: 'title', transform: 'trim', input: '{{step.number}} {{step.called.record.visitor_name}}' },
    object('answer', { done: true, already: false, id: '{{step.called.record.id}}', revision: '{{step.called.record._record.revision}}', number: '{{step.number}}', say: '{{step.title}}: {{step.what}}.' })],
  output: [{ type: 'json', source: 'step.again' }, { type: 'json', source: 'step.answer' }],
});

/** The ticket has changed since the screen showed it, and not into what this tap asks for. The owner's own runs and Queue
 *  Desk's public form leave no line in the log, so a revision without one was made in Recued. */
const someoneFirst = [
  all('beaten', '{{step.already}} equal false', `{{config.seen}} not_equal ${REV}`),
  fresh('newest', `${SHOP}.change.search`, { filters: { industry: INDUSTRY, thing: `{{${TICKET}.id}}` }, sort: '-_record.created_at', limit: 1 }, { skip_when: '{{step.beaten}} equal false' }),
  { id: 'by_staff', transform: 'compare', left: '{{step.newest.records.0.id}}', operator: 'contains', right: `-r${REV}-` },
  either('who', '{{step.by_staff}}', '{{step.newest.records.0.who}}', 'The owner'), either('did', '{{step.by_staff}}', '{{step.newest.records.0.what}}', 'Changed it in Recued'),
  object('refused', { done: false, why: 'first', who: '{{step.who}}', what: '{{step.did}}', at: `{{${TICKET}._record.updated_at}}`, id: `{{${TICKET}.id}}`, revision: REV, say: '{{step.who}} was first: {{step.did}}.' },
    { skip_when: '{{step.beaten}} equal false', stop_when: '{{step.beaten}} equal true' }),
];
/** What becomes of a number. `from` are the states it can come from, `else_` why it cannot from any other. */
const settle = ({ id, name, description, status, from, else_, set = {}, unset = [], what, say }) => recipe({
  id, pack: SLUG, name, tags: ['staff', 'shop', 'queue', 'counter'], depends_on: DEPENDS, description, variables: { id: ID, seen: SEEN, tap: TAP },
  steps: [...staff, tapped, ...theTicket, is('already', `{{${TICKET}.status}}`, status), ...someoneFirst,
    { id: 'can', transform: 'compare', left: `{{${TICKET}.status}}`, operator: 'in', right: [status, ...from] }, guard('allowed', '{{step.can}} equal false', else_), now,
    { id: 'saved', op: Q('ticket.update'), skip_when: '{{step.already}} equal true', args: { id: `{{${TICKET}.id}}`, expected_version: WRITTEN_FOR, expected_revision: REV, set: { status, ...set }, unset } },
    first('after', '{{step.saved.record}}', `{{${TICKET}}}`), ...numberOf('step.after'), log('step.after', '{{config.tap}}', what, { skip_when: '{{step.already}} equal true' }),
    object('answer', { done: true, already: '{{step.already}}', id: '{{step.after.id}}', revision: '{{step.after._record.revision}}', stage: '{{step.after.status}}', say })],
  output: ANSWER,
});
const GONE = 'This number is finished, so it cannot change any more.';
const finish = settle({
  id: 'finish-queue-number', name: 'Finish a number', description: 'Only for the shop app: it closes a number once the person has been served, or has left. The number goes off the board.',
  status: 'done', from: ['waiting', 'called', 'serving', 'skipped'], else_: GONE, set: { closed_at: '{{step.now}}' }, what: 'Finished', say: '{{step.number}} is finished.',
});
const pass = settle({
  id: 'pass-queue-number', name: 'Number did not come', description: 'Only for the shop app: it sets a number aside when nobody comes for it, so the next one can be called. If the person turns up after all, put the number back in the line.',
  status: 'skipped', from: ['waiting', 'called', 'serving'], else_: GONE, set: { closed_at: '{{step.now}}' }, what: 'Did not come', say: '{{step.number}} did not come. It can go back in the line.',
});
const putBack = settle({
  id: 'put-queue-number-back', name: 'Back in the line', description: 'Only for the shop app: it puts a number that was called, or did not come, back in its line. It keeps its place, so whoever came first is still first.',
  status: 'waiting', from: ['called', 'serving', 'skipped'], else_: GONE, unset: ['counter_ref', 'called_at', 'closed_at'], what: 'Put back in the line', say: '{{step.number}} is back in the line.',
});

/* ── What a form offers to choose from, and the layout ────────────────────────────────────────────────────────────── */

const LIST = [{ field: 'name', label: 'Name' }, { field: 'id', label: 'Id' }];
const pickLine = recipe({
  id: 'pick-waiting-line', pack: SLUG, name: 'Lines to choose from', tags: ['staff', 'shop', 'queue'], depends_on: DEPENDS,
  description: 'Only for the shop app’s forms: the lines by name, in the owner’s order. It says which are closed; people still waiting in one can be called.',
  steps: [...looks, fresh('lines', Q('queue.search'), { sort: 'sort_order', limit: 100 }),
    { id: 'opened', transform: 'map', array: '{{step.lines.records}}', apply: 'compare', field: 'status', operator: 'equal', right: 'open', output_field: 'open' },
    { id: 'rows', transform: 'map', array: '{{step.opened}}', expression: { id: '{{item.id}}', name: { $ternary: { if: '{{item.open}}', then: '{{item.name}}', else: '{{item.name}} (closed)' } } } }, { id: 'table', transform: 'to_table', array: '{{step.rows}}', columns: LIST }],
  output: [{ type: 'table', source: 'step.table' }],
});
const pickCounter = recipe({
  id: 'pick-service-counter', pack: SLUG, name: 'Counters to choose from', tags: ['staff', 'shop', 'queue'], depends_on: DEPENDS,
  description: 'Only for the shop app’s forms: the counters that are open now, by name. The owner opens and closes them in Recued.',
  steps: [...looks, fresh('counters', Q('counter.search'), { filters: { status: 'open' }, sort: '_record.created_at', limit: 200 }),
    { id: 'rows', transform: 'map', array: '{{step.counters.records}}', expression: { id: '{{item.id}}', name: '{{item.name}}' } }, { id: 'table', transform: 'to_table', array: '{{step.rows}}', columns: LIST }],
  output: [{ type: 'table', source: 'step.table' }],
});

/** Written by an AI that saw only an owner's few sentences (`layout.txt`), the app's `LAYOUT.md`, and what the recipes
 *  above take and answer. That is how a shop gets the layout of an industry no pack has one for. The first draft worked. The owner
 *  used it and asked for five things, and the app's own check sent back one button of the second. It is here as it came. */
export const LAYOUT = JSON.parse(readFileSync(new URL('./layout.json', import.meta.url), 'utf8'));
const layoutRecipe = recipe({
  id: 'queue-desk-layout', pack: SLUG, name: 'Queue Desk’s layout', tags: ['shop', 'layout', 'queue'], depends_on: [DESK],
  description: 'It hands over the layout the shop app draws Queue Desk from: its words, stages and screens. Read it before you change the layout, so your changes name stages and screens that exist.',
  steps: [object('answer', LAYOUT)],
  output: [{ type: 'json', source: 'step.answer' }],
});

export const recipes = [seeLine, seeNumber, give, callNext, finish, pass, putBack, nowCalling, pickLine, pickCounter, layoutRecipe];

const HIDDEN = new Set(['pick-waiting-line', 'pick-service-counter', 'queue-desk-layout']);
export const manifest = pack({
  slug: SLUG, name: 'Queue Desk for Staff', version: VERSION,
  description: 'Use Queue Desk for Staff in Recued to run a take-a-number line from phones, a desk and a wall screen, in the shop app. Each person has a key of their own. They give a number, call the next person to their counter, finish a number, set one aside or put it back, and Recued keeps who did what. Two counters never call the same person.',
  tags: ['queue', 'ticket', 'take-a-number', 'counter', 'waiting-room', 'shop', 'staff', 'local-first', 'workflow'],
  dependencies: [{ type: 'pack', slug: INDUSTRY, min_version: WRITTEN_FOR }, { type: 'pack', slug: 'shop-app', min_version: 1 }],
  recipes: recipes.map((r) => ({ recipe_id: r.recipe_id, version: r.version, visible: !HIDDEN.has(r.recipe_id) })),
});
