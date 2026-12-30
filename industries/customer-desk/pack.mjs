/** All live records belong to Recued. A field key has its own reads and writes,
 * scoped to the current contract on the server, even outside the Workshop UI. */
import { readFileSync } from 'node:fs';
import { ANSWER, BY, PUBLISHER, RECUED_WITH_IMPORTS, SHOP, canary, either, entity, fresh, guard, logged, notGone, object, operation, pack, pageOnly, person, recipe, refuse, staffOnly, sure } from '../../shared/parts.mjs';

const SLUG = 'customer-desk', HOME = `${PUBLISHER}.${SLUG}`, VERSION = 6;
const layout = JSON.parse(readFileSync(new URL('./layout.json', import.meta.url), 'utf8'));
const pk = ['id', 'pk', 'pii:external_id'];
const by = [['changed_by', 's8', 'pii:name'], ['changed_by_id', 's9', 'pii:external_id'], ['last_tap', 's10', 'pii:external_id']];
const optional = (name, slot, type = 'content') => [name, slot, 'optional', 'pii:' + type];
const origin = [optional('external_source', 's5'), optional('external_account_id', 's6', 'external_id'), optional('external_id', 's7', 'external_id')];
const entities = {
  client: entity('client', [pk, ['name', 's1', 'pii:name'], optional('category', 's2'), optional('mobile', 's3', 'phone'),
    optional('email', 's4', 'email'), optional('merged_into', 't2', 'external_id'), ['details', 't1', 'pii:content'], ['archived', 'b1'], ...origin, ...by]),
  entry: entity('entry', [pk, ['client', 's1', 'pii:external_id'], ['kind', 's2'], ['state', 's3'], optional('assignee', 's4', 'external_id'),
    ['subject', 't1', 'pii:content'], ['details', 't2', 'pii:content'], ['archived', 'b1'], ['when_at', 'dt1', 'optional'], ['bell', 'dt2', 'optional'],
    ['duration', 'n1', 'optional'], ['amount', 'n2', 'optional'], ...origin, ...by]),
  options: entity('options', [pk, ['details', 't1', 'pii:content'], ...by]),
  bookmark: entity('bookmark', [pk, ['audience', 's1', 'pii:external_id'], ['details', 't1', 'pii:content'], ...by]),
  remark: entity('remark', [pk, ['entry', 's1', 'pii:external_id'], ['message', 't1', 'pii:content'], optional('event', 's2'),
    optional('reviewed', 's3', 'external_id'), optional('report', 't2'), ['occurred', 'dt1', 'optional'], ...by]),
  portal: entity('portal', [pk, ['share', 's1', 'pii:external_id'], ['client', 's2', 'pii:external_id'], optional('currency', 's3'),
    ['title', 't1', 'pii:content'], ['expires', 'n1'], ['price', 'n2'], ['priced', 'b1'], ['enabled', 'b2'], ...by]),
  attachment: entity('attachment', [pk, ['entry', 's1', 'pii:external_id'], ['kind', 's2'], optional('caption', 't1'),
    optional('purpose', 's3'), ['fingerprint', 's4'], ...by]),
};
const fields = { client: ['archived'], entry: ['client', 'kind', 'assignee', 'archived'], attachment: ['entry'], remark: ['entry', 'event'], portal: ['share'], bookmark: ['audience'] };
const operations = Object.keys(entities).flatMap((kind) => [
  operation(SLUG, kind + '.get', 'Read one ' + kind + ' record by its reference.'),
  operation(SLUG, kind + '.create', 'Store a new ' + kind + ' record with the staff member who added it.'),
  ...(['entry', 'client', 'options', 'portal'].includes(kind) ? [operation(SLUG, kind + '.update', 'Change a ' + kind + ' record if its revision still matches.')] : []),
  ...(fields[kind] ? [operation(SLUG, kind + '.search', 'Read a page of ' + kind + ' records for the staff app.',
    { filter_fields: fields[kind], sort_fields: ['_record.created_at', '_record.updated_at'] })] : []),
]);
operations.push(operation(SLUG, 'entry.batch', 'Move linked work between contacts or log progress and the visit together in one transaction.',
  { allow: [{ entity: 'entry', action: 'update' }, { entity: 'client', action: 'update' }, { entity: 'remark', action: 'create' }, { entity: 'attachment', action: 'create' }] }));
operations.push({
  op: 'entry.tally', ingredient: SLUG + '-records', risk: 'read', approval: 'never',
  description: 'Count work matching the selected stages and dates without returning customer information.',
  args: [{ key: 'filters', type: 'object' }],
  bind: { kind: 'core.records', action: 'aggregate', entity: 'entry', filter_fields: ['archived', 'kind', 'state', 'assignee', 'bell'], select: { total: { fn: 'count' } } },
});
operations.push(operation(SLUG, 'client.batch', 'Create the reviewed contacts or contact history together. No existing records are changed.',
  { allow: [{ entity: 'client', action: 'create' }, { entity: 'entry', action: 'create' }] }), {
  op: 'client.get_many', ingredient: SLUG + '-records', risk: 'read', approval: 'never',
  description: 'Check all the customer references on one page of contact history.',
  args: [{ key: 'ids', type: 'array', required: true, affects_target: true }],
  bind: { kind: 'core.records', action: 'get_many', entity: 'client' },
});
const str = (label, fallback) => ({ type: 'string', label, ...(fallback !== undefined ? { default: fallback } : {}) });
const tap = str('Change reference'), id = str('Record reference'), details = str('Additional fields');
const seen = { type: 'number', label: 'Revision displayed' };
const staff = [staffOnly('Use your personal code for Customer Desk.'), ...person];
const reads = [staff[0], ...notGone];
const me = '{{context.caller.contract_id}}';
const author = { ...BY, last_tap: '{{config.tap}}' };
const define = (id, name, description, variables, steps, more = {}) => recipe({ id, version: VERSION, name, description, variables, steps, pack: SLUG,
  depends_on: [HOME, SHOP], chat_exposed: false, tags: ['shop', 'contacts', 'staff'], output: ANSWER, ...more });
const answer = (obj) => object('answer', obj);
const get = (step, entity, key) => fresh(step, HOME + '.' + entity + '.get', { id: key });
const list = (step, entity, filters = {}) => sure({ ...fresh(step, HOME + '.' + entity + '.search', { filters, sort: '-_record.created_at', limit: 200 }), pages: 'all' },
  `{{step.${step}.next_cursor}} is_not_empty`, 'The list is too large to show in full. No partial list was loaded.');
const create = (kind, key, values, more) => ({ id: 'saved', op: HOME + '.' + kind + '.create', args: { id: key, values: { ...author, ...values } }, ...more });
const update = (kind, set, more) => ({ id: 'saved', op: HOME + '.' + kind + '.update',
  args: { id: '{{config.id}}', expected_version: VERSION, expected_revision: '{{config.seen}}', set: { ...set, ...author } }, ...more });
const audit = (kind, what) => logged({ key: `desk-${kind}-{{step.saved.record.id}}-{{step.saved.record._record.revision}}`, from: 'step.saved.record',
  industry: SLUG, thing: '{{step.saved.record.id}}', title: 'Customer Desk', what });
const done = answer({ done: true, id: '{{step.saved.record.id}}', revision: '{{step.saved.record._record.revision}}' });
const existing = (kind) => sure(get('before', kind, '{{config.id}}'), '{{step.before.record}} is_null', 'This record is no longer available.');
const current = [
  guard('has_tap', '{{config.tap}} is_empty', 'Open the record again before saving.'),
  object('repeated', { done: true, id: '{{config.id}}', already: true }, { skip_when: '{{step.before.record.last_tap}} not_equal {{config.tap}}', stop_when: '{{step.before.record.last_tap}} equal {{config.tap}}' }),
  guard('revision', '{{step.before.record._record.revision}} not_equal {{config.seen}}', 'Someone changed this record. Check the latest version before saving.'),
];
const modified = { output: [{ type: 'json', source: 'step.repeated' }, ...ANSWER] };
const activeJob = (step = 'before') => [
  guard('job_only', `{{step.${step}.record.kind}} not_equal job`, 'Choose a job in My jobs.'),
  guard('active', `{{step.${step}.record.archived}} equal true`, 'This job has been archived.'),
];
const assigned = (step = 'before') => [
  ...activeJob(step),
  guard('mine', `{{step.${step}.record.assignee}} not_equal ${me}`, 'This job is no longer assigned to you.'),
];
const show = define('customer-desk-layout', 'Customer Desk layout', 'Read the screens and appearance of the contact log, sales office and service business on this computer.', {}, [answer(layout)], { depends_on: [HOME] });
// The same contract and filters apply on every continuation. Older readers
// still fail closed if they have no way to follow a cursor.
const paged = (lists, extra, office = false) => ({
  variables: { register_part: str('List to continue', 'whole'), register_cursor: str('Next page', ''),
    ...office && { register_order: str('Record order', '-_record.created_at'), register_prefix: str('Start of customer reference', '') } },
  steps: [...office ? [
    { id: 'narrow', transform: 'any', conditions: ['{{config.register_prefix}} is_not_empty'] },
    either('item_filter', '{{step.narrow}}', { client: { op: 'prefix', value: '{{config.register_prefix}}' } }, lists.items[1]),
  ] : [], ...Object.entries(lists).flatMap(([name, [entity, filters = {}]]) => [
    { id: 'read_' + name, transform: 'any', conditions: ['{{config.register_part}} equal whole', '{{config.register_part}} equal first',
      ...office && name !== 'items' ? ['{{config.register_part}} equal directory'] : [], '{{config.register_part}} equal ' + name] },
    fresh(name, HOME + '.' + entity + '.search', { filters: office && name === 'items' ? '{{step.item_filter}}' : filters,
      sort: office ? '{{config.register_order}}' : '-_record.created_at', limit: 200, cursor: '{{config.register_cursor}}' },
      { pages: 'all', skip_when: '{{step.read_' + name + '}} equal false' }),
    refuse('complete_' + name, 'Update Workshop to read all pages of this register.', '{{config.register_part}} equal whole', '{{step.' + name + '.next_cursor}} is_not_empty'),
  ]), answer({ ...extra, who: me,
    ...Object.fromEntries(Object.keys(lists).map((name) => [name, '{{step.' + name + '.records}}'])),
    continuation: Object.fromEntries(Object.keys(lists).map((name) => [name, '{{step.' + name + '.next_cursor}}'])),
  })],
});
// archived is required. Keep the more selective assignment or type
// predicate as the index used for staff jobs and counts.
const live = { op: 'ne', value: true };
const read = (field) => {
  // Recued needs an indexed predicate for every read above 100,000 rows in
  // the pack. These fields are required, including on archived records.
  const present = { op: 'is_null', value: false };
  const pages = paged({ mine: ['bookmark', { audience: me }],
    ...field ? {} : { shared: ['bookmark', { audience: 'office' }], clients: ['client', { archived: present }],
      links: ['portal', { share: present }], files: ['attachment', { entry: present }], notes: ['remark', { entry: present }] },
    items: ['entry', field ? { assignee: me, kind: 'job', archived: live } : { archived: present }] },
  { preferences: '{{step.options.record}}' }, !field);
  return define(field ? 'read-assigned-jobs' : 'read-customer-desk', field ? 'My assigned jobs' : 'Open Customer Desk',
    field ? 'Read only jobs currently assigned to this person and their personal saved views.' : 'Read the customer list, activity, sales and service records for the office with the available saved views.',
    pages.variables, [...reads, get('options', 'options', 'settings'), ...pages.steps]);
};
const visitPages = paged({ files: ['attachment', { entry: '{{config.id}}' }], notes: ['remark', { entry: '{{config.id}}' }] },
  { item: '{{step.before.record}}', name: '{{step.customer.record.name}}', mobile: '{{step.customer.record.mobile}}', email: '{{step.customer.record.email}}' });
const inspect = define('open-assigned-job', 'Read assigned job', 'Check the current worker before opening the job, customer contact details and any files attached to this job.',
  { id, ...visitPages.variables }, [...staff, existing('entry'), ...assigned(), get('customer', 'client', '{{step.before.record.client}}'), ...visitPages.steps]);
const history = define('read-desk-history', 'Team activity', 'Read recent changes in Customer Desk with the staff member who saved each one and the time it was saved.',
  {}, [...reads, fresh('recent', SHOP + '.change.search', { filters: { industry: SLUG }, sort: '-_record.created_at', limit: 200 }), answer({ rows: '{{step.recent.records}}', more: '{{step.recent.next_cursor}}' })]);
const metadata = { details, archived: { type: 'boolean', label: 'Archived', default: false }, ...Object.fromEntries(origin.map(([name]) => [name, str(name.replaceAll('_', ' '), '')])) };
const client = { name: str('Customer name'), category: str('Category', ''), mobile: str('Mobile', ''), email: str('Email', ''), ...metadata };
const entry = { client: str('Customer reference'), kind: str('Type of activity'), state: str('Current stage'), subject: str('Summary'), assignee: str('Assigned staff reference', ''),
  when_at: str('Time', ''), bell: str('Reminder', ''), duration: { label: 'Minutes', type: 'number', default: 0 }, amount: { label: 'Amount in cents', type: 'number', default: 0 }, ...metadata };
const waiting = ['Waiting for parts', 'Waiting for customer', 'Waiting for approval', 'Return visit'];
const stepsFor = { log: ['Recorded'], reminder: ['Open', 'Done'], job: ['Pending', 'Scheduled', 'Working', ...waiting, 'Completed', 'Cancelled'], sale: ['Enquiry', 'Quoted', 'Won', 'Lost'] };
const stage = sure({ id: 'check_stage', transform: 'switch', input: '{{config.kind}}', cases: Object.fromEntries(Object.entries(stepsFor).map(([kind, names]) => [kind, names.map((value) => ({ value }))])), default: [] },
  '{{step.check_stage}} is_empty', 'Choose a supported type of work.');
const write = (isEntry, edit) => {
  const kind = isEntry ? 'entry' : 'client', noun = isEntry ? 'entry' : 'contact', vars = isEntry ? entry : client;
  const values = Object.fromEntries(Object.keys(vars).map((key) => [key, `{{config.${key}}}`]));
  if (isEntry) Object.assign(values, { when_at: '{{step.when}}', bell: '{{step.bell_time}}' });
  return define(`${edit ? 'edit' : 'add'}-desk-${noun}`, `${edit ? 'Edit' : 'Add'} a Customer Desk ${noun}`,
    `Save a ${noun} with its original references and additional fields. Keep the staff member who made this change in the history.`,
    { id, tap, ...edit ? { seen } : {}, ...vars }, [...staff,
      ...edit ? [existing(kind), ...current] : [],
      ...edit && !isEntry ? [guard('original', '{{step.before.record.merged_into}} is_not_empty', 'This contact has been merged. Open the retained contact.')] : [],
      guard('label', isEntry ? '{{config.subject}} is_empty' : '{{config.name}} is_empty', 'Give this record a name.'),
      ...isEntry ? [
        sure(get('customer', 'client', '{{config.client}}'), '{{step.customer.record}} is_null', 'Choose an existing customer first.'),
        guard('available', '{{step.customer.record.archived}} equal true', 'Restore the customer before adding work.'),
        ...edit ? [guard('linked', '{{step.before.record.client}} not_equal {{config.client}}', 'This belongs to another customer.'),
          guard('same_kind', '{{step.before.record.kind}} not_equal {{config.kind}}', 'Keep the original kind of record.')] : [],
        stage, { id: 'matches', transform: 'filter', array: '{{step.check_stage}}', field: 'value', operator: 'equal', value: '{{config.state}}' },
        guard('valid_state', '{{step.matches}} is_empty', 'Choose a valid stage.'),
        either('when', '{{config.when_at}}', '{{config.when_at}}', null), either('bell_time', '{{config.bell}}', '{{config.bell}}', null),
        guard('minutes', '{{config.duration}} less 0', 'Enter a positive duration.'), guard('money', '{{config.amount}} less 0', 'Enter a positive amount.'),
      ] : [],
      edit ? update(kind, values) : create(kind, '{{config.id}}', values),
      audit(kind, (edit ? 'Updated ' : 'Added ') + noun + (isEntry ? ' · {{config.state}}' : '')), done,
    ], edit ? modified : {});
};

// A manager's reviewed list, handed in part by part. Recued compares and saves it as a whole. The author, the kind
// of record and the operation are set here, never by the caller. Edits still use the revision-checked editor.
// A key takes no recipe that repeats a step, so the contacts of up to 1,000 records are looked up in ten steps of 100.
const tenths = Array.from({ length: 10 }, (_, i) => i);
const importRows = (history) => {
  const entity = history ? 'entry' : 'client';
  // Recued shows a record that cannot be saved by the first text it has.
  const needed = [...history ? ['subject', 'client', 'kind', 'state'] : ['name'], 'external_source', 'external_account_id', 'external_id', 'details'];
  const columns = [...needed, 'archived', ...history ? ['when_at', 'bell', 'duration', 'amount'] : ['category', 'mobile', 'email']];
  const values = { ...Object.fromEntries(columns.map(k => [k, '{{item.' + k + '}}'])), ...history && { assignee: '' }, last_tap: '{{item.tap}}', ...BY };
  const any = (id, array, conditions, reason) => sure({ id, transform: 'filter', array, mode: 'any',
    conditions: conditions.map(([field, operator, value]) => ({ field, operator, ...value !== undefined && { value } })) }, `{{step.${id}}} is_not_empty`, reason);
  return define(history ? 'import-desk-history' : 'import-desk-contacts', history ? 'Import customer history' : 'Import customer contacts',
    'Hand in reviewed records from the migration assistant, one part of the list at a time. Nothing is saved before the manager approves the whole list. Original identifiers are kept.',
    { rows: { type: 'array', label: 'Reviewed records' }, list: str('Name of the list'), last: { type: 'boolean', label: 'This is the last part', default: false } }, [...staff,
      guard('large', '{{config.rows.1000}} is_not_null', 'Hand in up to 1,000 records at once.'),
      any('invalid', '{{config.rows}}', ['id', 'tap', ...needed].map(field => [field, 'is_empty']), 'Review the names, links and original IDs before importing.'),
      ...history ? [
        { id: 'stages', transform: 'map', array: '{{config.rows}}', expression: { name: '{{item.kind}} · {{item.state}}' } },
        any('unknown', '{{step.stages}}', [['name', 'not_in', Object.entries(stepsFor).flatMap(([kind, names]) => names.map(name => kind + ' · ' + name))]], 'Choose a supported type of work and stage.'),
        any('negative', '{{config.rows}}', [['duration', 'less', 0], ['amount', 'less', 0]], 'Enter a positive duration and amount.'),
        { id: 'customers', transform: 'unique', array: '{{config.rows}}', field: 'client' },
        { id: 'ids', transform: 'pluck', array: '{{step.customers}}', field: 'client' },
        { id: 'groups', transform: 'chunk', array: '{{step.ids}}', size: 100 },
        ...tenths.map(i => sure(fresh('people_' + i, HOME + '.client.get_many', { ids: `{{step.groups.${i}}}` }, { skip_when: `{{step.groups.${i}}} is_null` }),
          `{{step.people_${i}.missing}} is_not_empty`, 'A linked contact is missing.')),
        { id: 'people', transform: 'flatten', array: tenths.map(i => `{{step.people_${i}.records}}`) },
        any('inactive', '{{step.people}}', [['archived', 'equal', true]], 'A linked contact is archived.'),
      ] : [],
      { id: 'records', transform: 'map', array: '{{config.rows}}', expression: { id: '{{item.id}}', entity, values } },
    ], { output: [], imports: { rows: '{{step.records}}', list: '{{config.list}}', last: '{{config.last}}', save: HOME + '.client.batch' } });
};
// The manager's yes to one of their own lists, as Recued compared it. What changed since then is left as it is.
const saveImport = define('save-desk-import', 'Save an import', 'Save a list handed in by the migration assistant after the manager has approved it. Recued then finishes it by itself.',
  { import_id: str('Import'), review_id: str('Reviewed comparison') }, [...staff,
    { id: 'commit', op: HOME + '.client.batch', args: { import_id: '{{config.import_id}}', review_id: '{{config.review_id}}', on_changed: 'keep' } },
    object('by', BY),
    logged({ key: 'desk-import-{{config.import_id}}', from: 'step.by', industry: SLUG, thing: '{{config.import_id}}', title: 'Customer Desk', what: 'Approved an import · {{step.commit.to_save}} records' }),
    answer({ done: true, id: '{{config.import_id}}' })]);

const advanceTo = ['Working', ...waiting, 'Completed'];
const batch = (ops) => [{ id: 'commit', op: HOME + '.entry.batch', args: { ops } },
  object('saved', { record: '{{step.commit.results.0.record}}' })];
const changeOp = (entity, id, revision, set) => ({ entity, action: 'update',
  args: { id, expected_version: VERSION, expected_revision: revision, set: { ...set, ...author } } });

// Each visit leaves a signed, server-timed entry in the job history, including return visits.
const progress = (field) => define(field ? 'report-job-progress' : 'report-desk-progress', field ? 'Update my job' : 'Record visit progress',
  'Start, pause or complete work and save the visit history in the same transaction. A return visit keeps the original job open.',
  { id, tap, seen, state: { type: 'enum', label: 'Stage', options: advanceTo },
    occurred: str('Time on site', ''), report: str('Completion report', '') },
  [...staff, existing('entry'), ...field ? assigned() : activeJob(), ...current,
    ...['Completed', 'Cancelled'].map((state, i) => guard('closed_' + i, `{{step.before.record.state}} equal ${state}`, 'This job has already closed.')),
    refuse('valid_start', 'This visit is in progress.', '{{config.state}} equal Working', '{{step.before.record.state}} equal Working'),
    refuse('valid_finish', 'Start the visit first.', '{{config.state}} not_equal Working', '{{step.before.record.state}} not_equal Working'),
    refuse('valid_step', 'Choose a valid visit change.', ...advanceTo.map((state) => `{{config.state}} not_equal ${state}`)),
    refuse('report_only', 'Complete the job to record a report.', '{{config.report}} is_not_empty', '{{config.state}} not_equal Completed'),
    { id: 'now', transform: 'date_add', date: 'now', amount: 0, unit: 'seconds' },
    either('at', '{{config.occurred}}', '{{config.occurred}}', '{{step.now}}'),
    ...batch([
      changeOp('entry', '{{config.id}}', '{{config.seen}}', { state: '{{config.state}}' }),
      { entity: 'remark', action: 'create', args: { id: 'visit-{{config.tap}}', values: { entry: '{{config.id}}',
        message: 'Visit · {{config.state}}', event: '{{config.state}}', occurred: '{{step.at}}', report: '{{config.report}}', ...author } } },
    ]), audit('entry', 'Job · {{config.state}}'), done], modified);

const merge = define('merge-desk-contacts', 'Merge two contacts',
  'Move all activity to the chosen contact, retain the original contact as an archived source and check both revisions before making any changes.',
  { id, tap, seen, other: str('Duplicate contact'), revision: { type: 'number', label: 'Duplicate revision' },
    name: client.name, category: client.category, mobile: client.mobile, email: client.email, details },
  [...staff, existing('client'), ...current, guard('distinct', '{{config.id}} equal {{config.other}}', 'Choose different contacts.'),
    guard('available', '{{step.before.record.archived}} equal true', 'Choose an active contact.'),
    sure(get('duplicate', 'client', '{{config.other}}'), '{{step.duplicate.record}} is_null', 'The duplicate no longer exists.'),
    guard('active', '{{step.duplicate.record.archived}} equal true', 'This contact is already archived.'),
    guard('fresh', '{{step.duplicate.record._record.revision}} not_equal {{config.revision}}', 'Refresh before merging these contacts.'),
    guard('name', '{{config.name}} is_empty', 'Keep a display name.'),
    list('linked', 'entry', { client: '{{config.other}}' }),
    { id: 'moves', transform: 'map', array: '{{step.linked.records}}',
      expression: changeOp('entry', '{{item.id}}', '{{item._record.revision}}', { client: '{{config.id}}' }) },
    { id: 'ops', transform: 'flatten', array: [[
      changeOp('client', '{{config.id}}', '{{config.seen}}', { name: '{{config.name}}', category: '{{config.category}}',
        mobile: '{{config.mobile}}', email: '{{config.email}}', details: '{{config.details}}' }),
      changeOp('client', '{{config.other}}', '{{config.revision}}', { archived: true, merged_into: '{{config.id}}' }),
    ], '{{step.moves}}'] },
    ...batch('{{step.ops}}'), audit('client', 'Merged contacts'), done], modified);

const note = (field) => define(field ? 'note-assigned-job' : 'note-desk-entry', 'Add a work note' + (field ? ' to my job' : ''),
  'Keep a dated note and its author on a piece of work, without overwriting what a colleague wrote.',
  { id, tap, message: str('Note'), occurred: str('Time recorded', ''), ...field ? {} : { reviewed: str('Customer request reviewed', '') } }, [...staff, existing('entry'), ...field ? assigned() : [],
    guard('empty', '{{config.message}} is_empty', 'Write a note first.'),
    get('previous_note', 'remark', '{{config.tap}}'),
    object('repeated', { done: true, id: '{{config.tap}}' }, { skip_when: '{{step.previous_note.record}} is_null', stop_when: '{{step.previous_note.record}} is_not_null' }),
    either('at', '{{config.occurred}}', '{{config.occurred}}', null),
    create('remark', '{{config.tap}}', { entry: '{{config.id}}', message: '{{config.message}}', occurred: '{{step.at}}',
      ...field ? {} : { reviewed: '{{config.reviewed}}' } }),
    audit('remark', 'Added a work note'), done], modified);
const settings = define('set-desk-fields', 'Set up custom fields', 'Save the names, field types, order, visibility and categories shared by people using this register.',
  { id, details, seen, tap }, [...staff, guard('one', '{{config.id}} not_equal settings', 'Choose the shared settings.'),
    get('before', 'options', 'settings'),
    refuse('revision', 'Refresh before changing the fields again.', '{{step.before.record}} is_not_null', '{{step.before.record._record.revision}} not_equal {{config.seen}}'),
    { ...create('options', 'settings', { details: '{{config.details}}' }), id: 'first', skip_when: '{{step.before.record}} is_not_null' },
    update('options', { details: '{{config.details}}' }, { skip_when: '{{step.before.record}} is_null' }), answer({ done: true })]);
const bookmark = (field) => define(field ? 'save-personal-view' : 'save-desk-view', field ? 'Save a personal view' : 'Save a desk view',
  'Save filters and display choices. Opening a view always reads current records with the rights of the person viewing it.',
  { tap, details, ...field ? {} : { shared: { type: 'boolean', default: false, label: 'Share with office' } } },
  [...staff, ...field ? [] : [either('owner', '{{config.shared}}', 'office', me)],
    create('bookmark', '{{config.tap}}', { audience: field ? me : '{{step.owner}}', details: '{{config.details}}' }), done]);
const file = (field) => define(field ? 'attach-job-file' : 'attach-desk-file', field ? 'Attach to my job' : 'Attach to a customer entry',
  'Record a photo or document kept on the Workshop computer for this job or activity, with the staff member who attached it.',
  { id, picture: str('File reference'), kind: str('Kind of file'), of: str('Purpose', ''), caption: str('Caption', ''), fingerprint: str('Fingerprint'),
    file: str('File'), bytes: { type: 'number', label: 'Size' }, shown: { type: 'boolean', default: false, label: 'Show' } },
  [...staff, existing('entry'), ...field ? assigned() : [],
    guard('has_file', '{{config.file}} is_empty', 'Choose a file first.'),
    guard('has_bytes', '{{config.bytes}} less 1', 'Choose a file with content.'),
    guard('private', '{{config.shown}} equal true', 'Keep staff files private.'),
    create('attachment', '{{config.picture}}', { entry: '{{config.id}}', last_tap: '{{config.picture}}', kind: '{{config.kind}}',
      fingerprint: '{{config.fingerprint}}', purpose: '{{config.of}}', caption: '{{config.caption}}' }),
    audit('attachment', 'Attached a file'), done]);
const open = (field) => define(field ? 'open-job-file' : 'open-desk-file', field ? 'Open my job file' : 'Open an activity file',
  'Confirm the file belongs to a saved entry and the person still has access to that entry before serving it.',
  { id }, [...staff, existing('attachment'),
    sure(get('work', 'entry', '{{step.before.record.entry}}'), '{{step.work.record}} is_null', 'This record is no longer available.'),
    ...field ? assigned('work') : [], answer({ id: '{{step.before.record.id}}' })]);
const openJobs = { op: 'in', value: stepsFor.job.filter((v) => !['Completed', 'Cancelled'].includes(v)) };
const tally = (id, filters) => fresh(id, HOME + '.entry.tally', { filters: { archived: live, ...filters } });
const wall = define('count-open-desk-jobs', 'Count open jobs', 'Read a count of unfinished service work for a display without publishing any personal information.',
  {}, [staff[0], tally('jobs', { kind: 'job', state: openJobs }), answer({ number: '{{step.jobs.aggregate.total}}' })]);
// Scheduled only when the owner turns this on in setup. No customer data leaves the desk.
const morning = recipe({
  id: 'daily-desk-briefing', version: VERSION, name: 'Customer Desk morning briefing', pack: SLUG,
  description: 'Send one morning notification with counts of overdue follow-ups, jobs waiting for someone or something, and unassigned work. No contact names, locations or notes are included.',
  tags: ['shop', 'notification'], depends_on: [HOME], requires: ['notification_send'], chat_exposed: false,
  variables: { channels: { label: 'Where to', type: 'array', options: ['@notification_channels'], optional: true } },
  steps: [{ id: 'now', transform: 'date_add', date: 'now', amount: 0, unit: 'seconds' },
    tally('unassigned', { kind: 'job', state: openJobs, assignee: '' }),
    tally('waiting', { state: { op: 'in', value: waiting } }),
    tally('late', { state: { op: 'in', value: [...openJobs.value, 'Open', 'Recorded', 'Enquiry', 'Quoted'] }, bell: { op: 'lt', value: '{{step.now}}' } }),
    { id: 'summary', transform: 'template', template: 'Overdue follow-ups · {{step.late.aggregate.total}}\nWaiting or due back · {{step.waiting.aggregate.total}}\nUnassigned jobs · {{step.unassigned.aggregate.total}}' },
    { id: 'sent', op: 'core.notification.send', args: { title: 'Customer Desk today', channels: '{{config.channels}}', text: '{{step.summary}}' } }],
  output: [{ type: 'summary', source: 'step.summary' }],
});
// There is one revocable page per job. Only the office can change its public title or price.
const link = str('Private link fingerprint'), number = (label) => ({ type: 'number', label });
const setLink = define('share-desk-job', 'Manage a private service link',
  'Let the office give a customer a time limited page for one service job, replace an earlier link or turn it off.',
  { id, tap, link, seen, job_rev: number('Job revision'), title: str('Customer description'), currency: str('Currency', ''),
    priced: { type: 'boolean', label: 'Include price' }, enabled: { type: 'boolean', label: 'Page available' }, expires: number('Expiry time') },
  [...staff, existing('entry'), ...activeJob(), get('prior', 'portal', '{{config.id}}'),
    guard('description', '{{config.title}} is_empty', 'Give the visit a description for the customer.'),
    guard('key', '{{config.link}} is_empty', 'Set a customer address first.'),
    guard('job_revision', '{{step.before.record._record.revision}} not_equal {{config.job_rev}}', 'Open the latest job before sharing it.'),
    refuse('missing', 'Refresh the job before sharing it.', '{{step.prior.record}} is_null', '{{config.seen}} not_equal 0'),
    refuse('stale', 'The link changed. Refresh the job first.', '{{step.prior.record}} is_not_null', '{{step.prior.record._record.revision}} not_equal {{config.seen}}'),
    object('data', { share: '{{config.link}}', enabled: '{{config.enabled}}', title: '{{config.title}}', client: '{{step.before.record.client}}',
      expires: '{{config.expires}}', priced: '{{config.priced}}', price: '{{step.before.record.amount}}', currency: '{{config.currency}}', ...author }),
    { id: 'issued', op: HOME + '.portal.create', args: { id: '{{config.id}}', values: '{{step.data}}' }, skip_when: '{{step.prior.record}} is_not_null' },
    { id: 'renewed', op: HOME + '.portal.update', args: { id: '{{config.id}}', set: '{{step.data}}', expected_version: VERSION,
      expected_revision: '{{config.seen}}' }, skip_when: '{{step.prior.record}} is_null' },
    logged({ key: 'desk-portal-{{config.tap}}', from: 'step.data', industry: SLUG, thing: '{{config.id}}', title: 'Customer Desk', what: 'Changed private service link' }),
    answer({ done: true })]);

// Resolve the job from the link on every read and write. No customer-supplied record number is accepted.
const livePage = [pageOnly, guard('fingerprint', '{{config.link}} is_empty', 'Use your private link.'),
  sure(fresh('found', HOME + '.portal.search', { filters: { share: '{{config.link}}' }, limit: 1 }), '{{step.found.records.0.id}} is_null', 'This page is closed.'),
  guard('enabled', '{{step.found.records.0.enabled}} not_equal true', 'This page is closed.'),
  { id: 'now', transform: 'date_add', date: 'now', amount: 0, unit: 'seconds' },
  { id: 'clock', transform: 'date_parse', input: '{{step.now}}' },
  guard('current', '{{step.found.records.0.expires}} less {{step.clock}}', 'This page has expired.'),
  sure(get('job', 'entry', '{{step.found.records.0.id}}'), '{{step.job.record}} is_null', 'This job is unavailable.'),
  ...activeJob('job'), guard('same_customer', '{{step.found.records.0.client}} not_equal {{step.job.record.client}}', 'This page is closed.'),
  guard('cancelled', '{{step.job.record.state}} equal Cancelled', 'This job has been cancelled.')];
const publicRead = define('read-service-visit', 'View my service visit',
  'Show the description, status, appointment and completion report approved for one private customer link. Keep internal files and notes private.',
  { link }, [...livePage,
    fresh('completion', HOME + '.remark.search', { filters: { entry: '{{step.job.record.id}}', event: 'Completed' }, sort: '-_record.created_at', limit: 1 }),
    { id: 'quoted', transform: 'all', conditions: ['{{step.found.records.0.priced}} equal true', '{{step.job.record.amount}} equal {{step.found.records.0.price}}'] },
    either('price', '{{step.quoted}}', '{{step.found.records.0.price}}', null),
    { id: 'closed', transform: 'all', conditions: ['{{step.job.record.state}} equal Completed'] },
    either('report', '{{step.closed}}', '{{step.completion.records.0.report}}', null),
    answer({ title: '{{step.found.records.0.title}}', stage: '{{step.job.record.state}}', at: '{{step.job.record.when_at}}',
      price: '{{step.price}}', currency: '{{step.found.records.0.currency}}', report: '{{step.report}}',
      revision: '{{step.job.record._record.revision}}', page: '{{step.found.records.0._record.revision}}' })]);
const customerBy = { changed_by: 'Customer', changed_by_id: me, last_tap: '{{config.tap}}' };
const publicReply = define('reply-to-service-visit', 'Reply about my visit',
  'Save a visit confirmation, price decision, service request or problem photo against the same job the customer saw. The office reviews any schedule change.',
  { link, tap, seen, page: number('Page revision'), message: str('Customer reply'), picture: str('Photo reference', ''), fingerprint: str('Checked photo', '') },
  [...livePage,
    guard('job_version', '{{step.job.record._record.revision}} not_equal {{config.seen}}', 'Read the latest visit details first.'),
    guard('page_version', '{{step.found.records.0._record.revision}} not_equal {{config.page}}', 'This page has changed.'),
    guard('reference', '{{config.tap}} is_empty', 'Try sending your message again.'),
    guard('words', '{{config.message}} is_empty', 'Include a reply.'),
    get('previous_reply', 'remark', '{{config.tap}}'),
    object('repeated', { done: true }, { skip_when: '{{step.previous_reply.record}} is_null', stop_when: '{{step.previous_reply.record}} is_not_null' }),
    either('photo', '{{config.picture}}', [{ entity: 'attachment', action: 'create', args: { id: '{{config.picture}}',
      values: { entry: '{{step.job.record.id}}', kind: 'photo', caption: 'Customer photo', purpose: 'customer', fingerprint: '{{config.fingerprint}}', ...customerBy } } }], []),
    { id: 'ops', transform: 'flatten', array: [[{ entity: 'remark', action: 'create', args: { id: '{{config.tap}}',
      values: { entry: '{{step.job.record.id}}', message: '{{config.message}}', event: 'customer', ...customerBy } } }], '{{step.photo}}'] },
    { id: 'commit', op: HOME + '.entry.batch', args: { ops: '{{step.ops}}' } }, answer({ done: true })], modified);

// The installer checks existing rows before promoting them. New visit history fields are optional.
const upgrades = [1, 2, 3, 4, 5].map((from_v) => {
  const versions = { from_v, new_v: VERSION };
  const name = 'Update Customer Desk from version ' + from_v;
  return {
    recipe_id: 'customer-desk-upgrade-from-' + from_v, version: Math.min(VERSION - from_v, 4), chat_exposed: false, ttl: 0,
    metadata: { name, author: PUBLISHER, supported_platforms: [], recipe_bundle: PUBLISHER + '/' + SLUG,
      description: 'Use “' + name + '” in Recued. Check existing records before enabling paged searches for large customer lists.' },
    variables: {}, prefetch_steps: [], output: { render: [] },
    steps: [...Object.keys(entities).filter((kind) => from_v >= 3 || kind !== 'portal').map((kind) =>
      ({ id: 'verify_' + kind, op: 'core.records.verify-migration', args: { kind, ...versions } })),
      { id: 'finish', op: 'core.records.finalize-migration', args: versions }],
  };
});
export const recipes = [canary(SLUG), show, wall, morning, setLink, publicRead, publicReply, ...upgrades, importRows(false), importRows(true), saveImport, read(false), read(true), inspect, history, settings, progress(true), progress(false), merge,
  ...[false, true].flatMap((flag) => [write(flag, false), write(flag, true), file(flag), open(flag), note(flag), bookmark(flag)])];
export const manifest = pack({ slug: SLUG, name: 'Customer Desk', version: VERSION, oldest: RECUED_WITH_IMPORTS, tags: ['contacts', 'service', 'shop', 'staff', 'workflow'],
  description: 'Use Customer Desk in Recued with Workshop to keep customer histories, remember follow-ups, track sales and assign service jobs. Staff can update their own jobs on the move.',
  requires: ['notification_send'], dependencies: [{ type: 'pack', slug: 'shop-app', min_version: 1 }], entities, operations,
  recipes: recipes.map(({ recipe_id, version }) => ({ recipe_id, version, visible: ![...upgrades.map((r) => r.recipe_id), show.recipe_id, recipes[0].recipe_id].includes(recipe_id) })) });
