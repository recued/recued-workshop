/** The Shop App pack, the same for every industry. Who works in the shop, what they changed, and the shop's own
 *  changes to an industry's layout. A shop with two industries has one list of people. */
import { SHOP, all, any, canary, either, entity, first, fresh, guard, object, operation, orElse, pack, recipe, staffOnly } from './parts.mjs';

const VERSION = 1;
const SLUG = 'shop-app';
const OWNER_INSTEAD = 'In Recued, open “People in the shop” to see who is set up.';

const entities = {
  person: entity('person', [
    ['id', 'pk', 'pii:external_id'], ['name', 's1', 'pii:name'], ['status', 's2'], ['gone_at', 'dt1', 'optional'],
  ]),
  change: entity('change', [
    ['id', 'pk', 'pii:external_id'], ['who', 's1', 'pii:name'], ['person_id', 's6', 'optional', 'pii:external_id'], ['industry', 's2'],
    ['thing', 's3', 'pii:external_id'], ['title', 's4', 'optional', 'pii:content'], ['what', 's5', 'pii:content'],
  ]),
  layout: entity('layout', [
    ['id', 'pk'], ['changes', 't1', 'optional', 'pii:content'], ['draft', 't2', 'optional', 'pii:content'], ['note', 's1', 'optional', 'pii:content'],
    ['drafted_at', 'dt1', 'optional'], ['published_at', 'dt2', 'optional'],
  ]),
  layout_before: entity('layout_before', [
    ['id', 'pk'], ['layout_ref', 'r1'], ['changes', 't1', 'optional', 'pii:content'], ['note', 's1', 'optional', 'pii:content'],
  ], 'search'),
};

const operations = [
  operation(SLUG, 'person.get', 'Read one person of the shop by the contract their key belongs to.'),
  operation(SLUG, 'person.search', 'Page the people of the shop, by whether they still work there.',
    { filter_fields: ['status', 'name'], sort_fields: ['_record.created_at'] }),
  operation(SLUG, 'person.create', 'Put a person on the shop’s list. Under the contract their key belongs to.'),
  operation(SLUG, 'person.update', 'Change a person’s name, or mark them as gone or back. Nothing is written when somebody changed it since it was read.'),
  operation(SLUG, 'change.get', 'Read one line of what staff changed.'),
  operation(SLUG, 'change.search', 'Page what staff changed, newest first, for one person or one thing.',
    { filter_fields: ['industry', 'thing', 'person_id', 'who'], sort_fields: ['_record.created_at'] }),
  operation(SLUG, 'change.create', 'Write down who did it. One line for each change: who made it, to what, and what it was. The same id leaves one line.'),
  operation(SLUG, 'layout.get', 'Read the shop’s own changes to one layout, and the draft that waits to be published.'),
  operation(SLUG, 'layout.search', 'List the layouts this shop has changed.', { filter_fields: ['published_at'], sort_fields: ['_record.updated_at'] }),
  operation(SLUG, 'layout.create', 'Start this shop’s own changes to one layout.'),
  operation(SLUG, 'layout.update', 'Change the shop’s own layout. The draft, or what is published. Nothing is written when somebody changed it since it was read.'),
  operation(SLUG, 'layout_before.search', 'List what was published before, newest first.', { filter_fields: ['layout_ref'], sort_fields: ['_record.created_at'] }),
  operation(SLUG, 'layout_before.create', 'Keep the layout that was published before.'),
];

const P = (op) => `${SHOP}.${op}`;

const setUp = recipe({
  id: 'set-up-shop-phone', pack: SLUG, name: 'Set up this phone', tags: ['staff', 'shop', 'people'],
  description: 'Only for the shop app, on a phone with a key of its own. It puts the person who uses the phone on the shop’s list, once. After that it only says who uses the phone.',
  variables: { name: { label: 'Who uses this phone', type: 'string', default: '', help: 'Their name, as the shop knows them. It is kept the first time only.' } },
  steps: [
    staffOnly(OWNER_INSTEAD),
    fresh('found', P('person.get'), { id: '{{context.caller.contract_id}}' }),
    guard('gone', '{{step.found.record.status}} equal gone', 'This key belongs to someone who has left the shop. Ask the owner for a new one.'),
    all('nameless', '{{step.found.record}} is_null', '{{config.name}} is_empty'),
    guard('name_needed', '{{step.nameless}} equal true', 'Say who uses this phone.'),
    { id: 'added', op: P('person.create'), skip_when: '{{step.found.record}} is_not_null', args: { id: '{{context.caller.contract_id}}', values: { name: '{{config.name}}', status: 'here' } } },
    first('person', '{{step.added.record}}', '{{step.found.record}}'),
    { id: 'log', op: P('change.create'), skip_when: '{{step.found.record}} is_not_null', args: { id: 'person-{{step.person.id}}', values: { who: '{{step.person.name}}', person_id: '{{step.person.id}}', industry: SLUG, thing: '{{step.person.id}}', title: '{{step.person.name}}', what: 'Set up a phone' } } },
    object('answer', { done: true, id: '{{step.person.id}}', name: '{{step.person.name}}' }),
  ],
  output: [{ type: 'json', source: 'step.answer' }],
});

const people = recipe({
  id: 'list-shop-people', pack: SLUG, name: 'People in the shop', tags: ['shop', 'people', 'staff'],
  description: 'It lists who works with the shop app and whether they still do. To take someone’s access away, turn their key off on the Contracts page; marking them as gone here keeps their name on what they changed.',
  steps: [
    { ...fresh('people', P('person.search'), { sort: '_record.created_at', limit: 200 }), pages: 'all' },
    { id: 'rows', transform: 'map', array: '{{step.people.records}}', expression: {
      id: '{{item.id}}', name: '{{item.name}}', status: '{{item.status}}', since: '{{item._record.created_at}}',
      actions: [
        { kind: 'recipe.run', label: 'Change…', recipe_id: 'update-shop-person', config: { person_id: '{{item.id}}', name: '{{item.name}}' } },
        { kind: 'recipe.run', label: 'What they changed', recipe_id: 'list-staff-changes', config: { person_id: '{{item.id}}' } },
      ] } },
    { id: 'table', transform: 'to_table', array: '{{step.rows}}', columns: [
      { field: 'id', label: 'Contract' }, { field: 'name', label: 'Name' }, { field: 'status', label: 'Works here' },
      { field: 'since', label: 'Since', format: 'date' }, { field: 'actions', label: 'Actions', type: 'action' }] },
  ],
  output: [{ type: 'table', source: 'step.table' }],
});

const updatePerson = recipe({
  id: 'update-shop-person', pack: SLUG, name: 'Change a person in the shop', tags: ['shop', 'people', 'staff'],
  description: 'It corrects a name, or marks someone as gone or back. The taps of someone marked as gone are refused, even with a key that still works. Turn their key off as well: until then their phone still shows the board. What they changed before keeps their name.',
  variables: {
    person_id: { label: 'Person', type: 'record_ref', entity: 'person' },
    name: { label: 'Name', type: 'string', default: '', help: 'Leave it empty to keep the name.' },
    status: { label: 'Works here', type: 'enum', options: ['as it is', 'here', 'gone'], default: 'as it is' },
  },
  steps: [
    fresh('found', P('person.get'), { id: '{{config.person_id}}' }),
    guard('missing', '{{step.found.record}} is_null', 'Choose someone from the list in Person.'),
    orElse('name', '{{config.name}}', '{{step.found.record.name}}'),
    { id: 'kept', transform: 'compare', left: '{{config.status}}', operator: 'equal', right: 'as it is' },
    either('status', '{{step.kept}}', '{{step.found.record.status}}', '{{config.status}}'),
    { id: 'now', transform: 'date_add', date: 'now', amount: 0, unit: 'seconds' },
    { id: 'leaves', transform: 'compare', left: '{{step.status}}', operator: 'equal', right: 'gone' },
    first('gone_since', '{{step.found.record.gone_at}}', '{{step.now}}'),
    either('gone_at', '{{step.leaves}}', '{{step.gone_since}}', null),
    // The store refuses a change that changes nothing.
    all('same', '{{step.name}} equal {{step.found.record.name}}', '{{step.status}} equal {{step.found.record.status}}'),
    { id: 'saved', op: P('person.update'), skip_when: '{{step.same}} equal true', args: { id: '{{step.found.record.id}}', expected_version: VERSION, expected_revision: '{{step.found.record._record.revision}}',
      set: { name: '{{step.name}}', status: '{{step.status}}', gone_at: '{{step.gone_at}}' }, unset: [] } },
    { id: 'card', transform: 'to_summary', fields: [{ label: 'Name', value: '{{step.name}}' }, { label: 'Works here', value: '{{step.status}}' }] },
  ],
  output: [{ type: 'summary', source: 'step.card' }],
});

const changes = recipe({
  id: 'list-staff-changes', pack: SLUG, name: 'What staff changed', tags: ['shop', 'staff', 'history'],
  description: 'It lists what people did in the shop app, newest first: all of it, or what one person did, or what happened to one thing, such as a car. Each line says who, what and when.',
  variables: {
    person_id: { label: 'Person', type: 'record_ref', entity: 'person', default: '', help: 'Leave it empty for everyone.' },
    thing: { label: 'One thing', type: 'string', default: '', help: 'The id of a car or a ticket, for its whole story. Leave it empty for everything.' },
    cursor: '',
  },
  steps: [
    { id: 'one_person', transform: 'compare', left: '{{config.person_id}}', operator: 'is_not_empty' },
    { id: 'one_thing', transform: 'compare', left: '{{config.thing}}', operator: 'is_not_empty' },
    either('by_person', '{{step.one_person}}', { person_id: '{{config.person_id}}' }, {}),
    either('by_thing', '{{step.one_thing}}', { thing: '{{config.thing}}' }, {}),
    { id: 'filters', transform: 'merge', sources: ['{{step.by_person}}', '{{step.by_thing}}'] },
    fresh('page', P('change.search'), { filters: '{{step.filters}}', sort: '-_record.created_at', cursor: '{{config.cursor}}', limit: 50 }),
    { id: 'rows', transform: 'map', array: '{{step.page.records}}', expression: {
      id: '{{item.id}}', at: '{{item._record.created_at}}', who: '{{item.who}}', what: '{{item.what}}', title: '{{item.title}}', thing: '{{item.thing}}',
      actions: [{ kind: 'recipe.run', label: 'Its story', recipe_id: 'list-staff-changes', config: { thing: '{{item.thing}}' } }] } },
    { id: 'table', transform: 'to_table', array: '{{step.rows}}', columns: [
      { field: 'at', label: 'When', format: 'relative' }, { field: 'who', label: 'Who' }, { field: 'what', label: 'What' }, { field: 'title', label: 'To' },
      { field: 'id', label: 'Line' }, { field: 'actions', label: 'Actions', type: 'action' }] },
  ],
  output: [
    { type: 'table', source: 'step.table' },
    { type: 'filter', source: 'step.page', label: 'Show only', fields: ['person_id', 'thing'], hidden: ['cursor'], submit: 'Show' },
  ],
});

/** What an AI is told before it writes a layout. It writes data, and the app checks it before anyone sees it. */
const HOW = [
  'The changes are one JSON object. It replaces the shop’s earlier changes as a whole, so start from “now” and keep what should stay. The app’s LAYOUT.md has the whole format; these are the usual changes.',
  'The industry’s own layout has the ids to name: run its “… layout” recipe, such as “The repair shop’s layout”.',
  'words: any word the app says, for example {"thing":"bike","things":"bikes","customer":"rider"}.',
  'fields: what a field is called on every screen, for example {"plate":"Frame number"}.',
  'look: {"accent":"#1c7c54","corners":"soft|round|square","font":"system|serif|rounded|mono","spacing":"tight|normal|roomy"}. The app refuses colours that cannot be read on each other.',
  'stages: a list. {"id":"received","name":"In the yard"} renames one of the pack’s. {"id":"washing","name":"Washing","after":"approved"} adds the shop’s own; “after” names one of the pack’s, and the new stage follows its rules. {"id":"inspected","hide":true} leaves a column out.',
  'checklists: {"inspection":{"rename":{"Front pads":"Brake pads, front"},"hide":["Leaks"],"add":[{"group":"Brakes","points":["Handbrake travel"]}]}}. A renamed point keeps its history.',
  'screens: a list, by id: {"id":"cars","name":"The yard"} renames one, {"id":"receive","hide":true} leaves it out.',
  'For an industry without a pack layout, write a whole one: {"layout":1,"name":"…","words":{…},"stages":[…],"screens":[…]}, with only the blocks board, page, form, checklist, lines, offer and number, and only recipes the shop has.',
  'Save it as a draft first. The app’s preview page (…/#/draft) draws the draft with made-up data, or says what is wrong with it. Then the owner publishes it.',
];

const layoutKept = { save: 'Save a draft', publish: 'Publish the draft', drop: 'Throw the draft away', back: 'Bring back the one before', show: 'Show it' };
const changeLayout = recipe({
  id: 'change-shop-layout', pack: SLUG, name: 'Change the layout', tags: ['shop', 'layout', 'look'],
  description: 'It shows how the shop app looks for one industry, saves a draft of the shop’s own words, colours, stages, screens and checklist points, and publishes it. First run it to read what is there now and how a draft is written.',
  variables: {
    layout: { label: 'Which layout', type: 'string', default: 'auto-repair', help: 'The industry’s id, such as auto-repair or queue-desk.' },
    action: { label: 'What to do', type: 'enum', options: [layoutKept.show, layoutKept.save, layoutKept.publish, layoutKept.drop, layoutKept.back], default: layoutKept.show },
    changes: { label: 'The changes', type: 'string', default: '', help: 'The shop’s own changes as JSON. Needed only to save a draft.' },
    note: { label: 'What was asked for', type: 'string', default: '', help: 'In a few words, such as “a bike shop, four stages, green”.' },
  },
  steps: [
    guard('which', '{{config.layout}} is_empty', 'Say which layout: the industry’s id, such as auto-repair.'),
    fresh('found', P('layout.get'), { id: '{{config.layout}}' }),
    { id: 'saves', transform: 'compare', left: '{{config.action}}', operator: 'equal', right: layoutKept.save },
    { id: 'publishes', transform: 'compare', left: '{{config.action}}', operator: 'equal', right: layoutKept.publish },
    { id: 'drops', transform: 'compare', left: '{{config.action}}', operator: 'equal', right: layoutKept.drop },
    { id: 'restores', transform: 'compare', left: '{{config.action}}', operator: 'equal', right: layoutKept.back },
    { id: 'parsed', transform: 'json_parse', input: '{{config.changes}}' },
    { id: 'size', transform: 'utf8_byte_length', input: '{{config.changes}}' },
    all('not_json', '{{step.saves}} equal true', '{{step.parsed}} is_null'),
    guard('json_needed', '{{step.not_json}} equal true', 'The changes are not a JSON object. Run this with “Show it” to read how they are written.'),
    all('too_long', '{{step.saves}} equal true', '{{step.size}} greater 65536'),
    guard('shorter', '{{step.too_long}} equal true', 'The changes are longer than 64 KB. A layout is words, colours and lists, so leave out anything else.'),
    all('no_draft', '{{step.publishes}} equal true', '{{step.found.record.draft}} is_empty'),
    guard('draft_needed', '{{step.no_draft}} equal true', 'There is no draft to publish. Save one first.'),
    fresh('older', P('layout_before.search'), { filters: { layout_ref: 'layout/{{config.layout}}' }, sort: '-_record.created_at', limit: 1 }, { skip_when: '{{step.found.record}} is_null' }),
    all('nothing_older', '{{step.restores}} equal true', '{{step.older.records.0.id}} is_null'),
    guard('older_needed', '{{step.nothing_older}} equal true', 'Nothing was published before this.'),
    { id: 'now', transform: 'date_add', date: 'now', amount: 0, unit: 'seconds' },
    { id: 'started', op: P('layout.create'), skip_when: '{{step.found.record}} is_not_null', args: { id: '{{config.layout}}', values: {} } },
    first('row', '{{step.found.record}}', '{{step.started.record}}'),
    any('replaces', '{{step.publishes}} equal true', '{{step.restores}} equal true'),
    all('keeps', '{{step.replaces}} equal true', '{{step.row.changes}} is_not_empty'),
    { id: 'keep', op: P('layout_before.create'), skip_when: '{{step.keeps}} equal false',
      args: { id: '{{config.layout}}-{{step.row._record.revision}}', values: { layout_ref: 'layout/{{config.layout}}', changes: '{{step.row.changes}}', note: '{{step.row.note}}' } } },
    { id: 'save_draft', op: P('layout.update'), skip_when: '{{step.saves}} equal false', args: { id: '{{step.row.id}}', expected_version: VERSION, expected_revision: '{{step.row._record.revision}}',
      set: { draft: '{{config.changes}}', drafted_at: '{{step.now}}', note: '{{config.note}}' }, unset: [] } },
    { id: 'publish', op: P('layout.update'), skip_when: '{{step.publishes}} equal false', args: { id: '{{step.row.id}}', expected_version: VERSION, expected_revision: '{{step.row._record.revision}}',
      set: { changes: '{{step.row.draft}}', published_at: '{{step.now}}' }, unset: ['draft', 'drafted_at'] } },
    { id: 'drop', op: P('layout.update'), skip_when: '{{step.drops}} equal false', args: { id: '{{step.row.id}}', expected_version: VERSION, expected_revision: '{{step.row._record.revision}}',
      set: {}, unset: ['draft', 'drafted_at'] } },
    { id: 'restore', op: P('layout.update'), skip_when: '{{step.restores}} equal false', args: { id: '{{step.row.id}}', expected_version: VERSION, expected_revision: '{{step.row._record.revision}}',
      set: { changes: '{{step.older.records.0.changes}}', published_at: '{{step.now}}' }, unset: [] } },
    first('kept', '{{step.save_draft.record}}', '{{step.publish.record}}', '{{step.drop.record}}', '{{step.restore.record}}', '{{step.row}}'),
    { id: 'now_changes', transform: 'json_parse', input: '{{step.kept.changes}}' },
    { id: 'now_draft', transform: 'json_parse', input: '{{step.kept.draft}}' },
    object('answer', { layout: '{{config.layout}}', action: '{{config.action}}', now: '{{step.now_changes}}', draft: '{{step.now_draft}}', published_at: '{{step.kept.published_at}}', how_to_write_changes: HOW }),
  ],
  output: [{ type: 'json', source: 'step.answer' }],
});

const layouts = recipe({
  id: 'shop-layouts', pack: SLUG, name: 'The shop’s layouts for the app', tags: ['staff', 'shop', 'layout'],
  description: 'Only for the shop app’s own key. It hands the app each layout this shop has changed: what is published, and the draft that waits. The app draws from it and shows the draft on its preview page.',
  steps: [
    staffOnly('To see or change a layout in Recued, use “Change the layout”.'),
    { ...fresh('found', P('layout.search'), { sort: '-_record.updated_at', limit: 200 }), pages: 'all' },
    { id: 'layouts', transform: 'map', array: '{{step.found.records}}', expression: {
      id: '{{item.id}}', changes: '{{item.changes}}', draft: '{{item.draft}}', note: '{{item.note}}', published_at: '{{item.published_at}}', revision: '{{item._record.revision}}' } },
    object('answer', { layouts: '{{step.layouts}}' }),
  ],
  output: [{ type: 'json', source: 'step.answer' }],
});

export const recipes = [setUp, people, updatePerson, changes, changeLayout, layouts, canary(SLUG)];

export const manifest = pack({
  slug: SLUG, name: 'Shop App', version: VERSION,
  description: 'Use Shop App in Recued with the shop app, where people who work for you see and do only what you turned on for them. It keeps who they are, what each of them changed, and the shop’s own words, colours and stages. It holds no industry of its own: install the one you work in, such as Auto Repair, beside it.',
  tags: ['shop', 'staff', 'people', 'layout', 'records', 'local-first', 'workflow'],
  entities, operations,
  recipes: recipes.map((r) => ({ recipe_id: r.recipe_id, version: r.version, visible: r.recipe_id !== `${SLUG}-require-records-runtime` })),
});
