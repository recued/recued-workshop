/** Reuse the original client keys, including vendor imports and their history.
 * Only the link lives here. Neither direction needs a second address book. */
import { directory, sources } from './definitions.mjs';
import { ANSWER, BY, PUBLISHER, SHOP, canary, entity, fresh, guard, logged, object, operation, pack, person, recipe, refuse, staffOnly } from '../../shared/parts.mjs';

const version = 2, slug = 'customer-records', home = PUBLISHER + '.' + slug, desk = PUBLISHER + '.customer-desk';
const entities = {
  association: entity('association', [
    ['id', 'pk', 'pii:external_id'], ['customer', 's1', 'optional', 'pii:external_id'],
    ['changed_by', 's2', 'pii:name'], ['changed_by_id', 's3', 'pii:external_id'], ['last_tap', 's4', 'pii:external_id'],
  ]),
};
const operations = [
  operation(slug, 'association.get', 'Read the customer link for one item.'),
  operation(slug, 'association.search', 'Read a page of the links for one customer, most recently linked first.',
    { filter_fields: ['customer'], sort_fields: ['_record.updated_at'] }),
  operation(slug, 'association.create', 'Link one item to a customer.'),
  operation(slug, 'association.update', 'Change or remove a customer link at its reviewed revision.'),
];
const str = (label, value) => ({ type: 'string', label, ...(value !== undefined && { default: value }) });
const number = label => ({ type: 'number', label });
const id = str('Item reference'), tap = str('Change reference');
const staff = [staffOnly('Use your personal staff access.'), ...person];
const author = { ...BY, last_tap: '{{config.tap}}' };
const define = (id, name, description, variables, steps, more = {}) => recipe({
  id, name, description, variables, steps: [...staff, ...steps], pack: slug, tags: ['shop', 'contacts', 'staff'],
  depends_on: [home, SHOP, desk], chat_exposed: false, output: ANSWER, ...more,
});
// Explicit projection in Recued, before results cross the staff contract.
const card = path => ({ id: '{{' + path + '.id}}',
  ...Object.fromEntries(Object.keys(directory.fields).map(field => [field, '{{' + path + '.' + field + '}}'])),
  revision: '{{' + path + '._record.revision}}' });
const list = define('list-shared-customers', 'Find shared customers',
  'Read one page of current customer names, mobile numbers and emails for the staff member choosing a customer.',
  { cursor: str('Next page', '') }, [
    fresh('clients', desk + '.client.search', { filters: { archived: false }, sort: '-_record.created_at', limit: 200, cursor: '{{config.cursor}}' }),
    { id: 'cards', transform: 'map', array: '{{step.clients.records}}', expression: card('item') },
    object('answer', { customers: '{{step.cards}}', cursor: '{{step.clients.next_cursor}}' }),
  ]);
const add = define('create-shared-customer', 'Add a shared customer',
  'Save one reviewed customer in the same address book as Customer Desk. Keep existing contacts and their history unchanged.',
  { tap, name: str('Name'), mobile: str('Mobile', ''), email: str('Email', '') }, [
    guard('required', '{{config.name}} is_empty', 'Enter a customer name.'),
    guard('change', '{{config.tap}} is_empty', 'Review this customer again.'),
    { id: 'saved', op: desk + '.client.create', args: { id: 'shared-{{config.tap}}', values: {
      ...author, name: '{{config.name}}', mobile: '{{config.mobile}}', email: '{{config.email}}', details: '{}', archived: false,
    } } },
    logged({ key: 'desk-client-{{step.saved.record.id}}-{{step.saved.record._record.revision}}', from: 'step.saved.record',
      industry: 'customer-desk', thing: '{{step.saved.record.id}}', title: 'Customer Desk', what: 'Added shared customer' }),
    object('answer', { done: true, customer: card('step.saved.record') }),
  ]);
// Each grant fixes its own namespace. The app cannot choose another app's
// links by sending a different industry. Booking and visit share one key.
const links = (scope, industry, label) => {
  const key = scope + '-{{config.id}}';
  const current = [
    guard('target', '{{config.id}} is_empty', 'Open the item again.'),
    fresh('before', home + '.association.get', { id: key }),
  ];
  const read = define('customer-for-' + scope, 'Show the customer for ' + label,
    'Show the current contact alongside the original details. Leave archived and merged contacts for staff to review.',
    { id }, [...current,
      fresh('client', desk + '.client.get', { id: '{{step.before.record.customer}}' }, { skip_when: '{{step.before.record.customer}} is_empty' }),
      { id: 'active', transform: 'all', conditions: ['{{step.client.record}} is_not_null', '{{step.client.record.archived}} equal false', '{{step.client.record.merged_into}} is_empty'] },
      object('contact', card('step.client.record'), { skip_when: '{{step.active}} equal false' }),
      object('answer', { seen: '{{step.before.record._record.revision}}', linked: '{{step.before.record.customer}}', customer: '{{step.contact}}' }),
    ]);
  const values = { ...author, customer: '{{config.customer}}' };
  const save = define('link-customer-' + scope, 'Choose the customer for ' + label,
    'Link or unlink this item after review. Check both revisions and keep the original details on the item.',
    { id, tap, seen: number('Link revision'), customer: str('Customer reference', ''), revision: number('Customer revision') }, [...current,
      guard('change', '{{config.tap}} is_empty', 'Review the link again.'),
      object('repeat', { done: true }, { skip_when: '{{step.before.record.last_tap}} not_equal {{config.tap}}', stop_when: '{{step.before.record.last_tap}} equal {{config.tap}}' }),
      { id: 'creating', transform: 'any', conditions: ['{{config.seen}} equal -1'] },
      { id: 'changing', transform: 'any', conditions: ['{{config.customer}} is_not_empty'] },
      refuse('empty', 'A link was added. Check the customer again.', '{{step.creating}} equal true', '{{step.before.record}} is_not_null'),
      refuse('same', 'The customer link changed. Check it again.', '{{step.creating}} equal false', '{{step.before.record._record.revision}} not_equal {{config.seen}}'),
      fresh('client', desk + '.client.get', { id: '{{config.customer}}' }, { skip_when: '{{step.changing}} equal false' }),
      refuse('exists', 'Choose a current customer.', '{{step.changing}} equal true', '{{step.client.record}} is_null'),
      refuse('active', 'This customer has been archived.', '{{step.changing}} equal true', '{{step.client.record.archived}} equal true'),
      refuse('unmerged', 'This customer was merged. Select the retained customer.', '{{step.changing}} equal true', '{{step.client.record.merged_into}} is_not_empty'),
      refuse('reviewed', 'Customer details changed. Check them again.', '{{step.changing}} equal true', '{{step.client.record._record.revision}} not_equal {{config.revision}}'),
      { id: 'made', op: home + '.association.create', args: { id: key, values }, skip_when: '{{step.creating}} equal false' },
      { id: 'edited', op: home + '.association.update', args: { id: key, expected_version: version, expected_revision: '{{config.seen}}', set: values }, skip_when: '{{step.creating}} equal true' },
      object('audit', BY),
      logged({ key: 'customer-' + scope + '-{{config.tap}}', from: 'step.audit', industry, thing: '{{config.id}}', title: 'Shared customer', what: 'Reviewed customer link' }),
      object('answer', { done: true }),
    ], { version, output: [{ type: 'json', source: 'step.repeat' }, ...ANSWER] });
  return [read, save];
};

// The association schema and primary keys are unchanged. The installer
// verifies them before promoting the namespace to the searchable version.
const versions = { from_v: 1, new_v: version };
const upgrade = {
  recipe_id: 'customer-records-upgrade-from-1', version: 1, chat_exposed: false, ttl: 0,
  metadata: { name: 'Update Customer Records from version 1', author: PUBLISHER, supported_platforms: [], recipe_bundle: PUBLISHER + '/' + slug,
    description: 'Use “Update Customer Records from version 1” in Recued. Verify existing customer links before showing linked work on a contact.' },
  variables: {}, prefetch_steps: [], output: { render: [] },
  steps: [{ id: 'verify_links', op: 'core.records.verify-migration', args: { kind: 'association', ...versions } },
    { id: 'finish', op: 'core.records.finalize-migration', args: versions }],
};
export const recipes = [canary(slug), list, add,
  ...Object.entries(sources).flatMap(([kind, source]) => links(kind, source.slug, source.item)), upgrade];
export const manifest = pack({ slug, name: 'Customer Records', version, tags: ['contacts', 'service', 'shop', 'staff', 'workflow'],
  description: 'Use Customer Records in Recued to find a customer across Workshop apps. Keep contact details in Customer Desk and link individual items without changing old records.',
  dependencies: [{ type: 'pack', slug: 'shop-app', min_version: 1 }, { type: 'pack', slug: 'customer-desk', min_version: 5 }],
  entities, operations, recipes: recipes.map(({ recipe_id, version }) => ({ recipe_id, version, visible: ![recipes[0].recipe_id, upgrade.recipe_id].includes(recipe_id) })) });
