/** What every recipe of the packs shares, so a rule is written once and holds in all of them.
 *
 *  A staff recipe refuses anyone without a contract in its first step, before anything is read. Who did it comes from that
 *  contract, never from what the app sends. It changes a row only while the row is as the person saw it, and a tap sent
 *  twice changes nothing and says it is done. */

/** Under whose name the packs are published. A shop's records are kept under it too: with another name they are not found. */
export const PUBLISHER = 'recued-workshop';
export const SHOP = `${PUBLISHER}.shop-app`;
/** Who publishes Recued's own packs, such as Queue Desk. */
export const RECUED = 'recued-core';
/** The oldest Recued the packs work on, which has to be one that came out. 26.12.14 would install them and take a car in, and then refuse every
 *  change a member of staff makes to it, once the owner has said "Always" (tried 2026-12-23). With this in the pack it says at the install
 *  that it is too old. */
export const OLDEST_RECUED = '26.12.26';
/** Any release after 26.12.28 can read and save a long list by itself. A pack with a recipe that has it do so (`imports`) needs one. */
export const RECUED_WITH_IMPORTS = '26.12.29';

/** Word for word what Recued demands before it gives a recipe over a pack's records to anyone but the owner. It must be in the
 *  first step, and that step may only transform. */
const NO_CONTRACT = '{{context.caller.contract_id}} is_null';

export const staffOnly = (instead) => ({
  id: 'staff_only', transform: 'template', template: 'staff', fail_on: NO_CONTRACT,
  fail_reason: `This is for people in the shop app, each with a key of their own. ${instead}`,
});
export const pageOnly = {
  id: 'page_only', transform: 'template', template: 'page', fail_on: NO_CONTRACT,
  fail_reason: 'This works only behind the customer page of the shop app.',
};

/** A read a write rests on, or one a screen shows, is never served from the step cache: it can be a minute old. */
export const fresh = (id, op, args, more = {}) => ({ id, op, args, cache: 'fresh', ...more });
/** An object made of values already there. */
export const object = (id, value, more = {}) => ({ id, transform: 'merge', sources: [value], ...more });
export const text = (id, template, more = {}) => ({ id, transform: 'template', template, ...more });
export const guard = (id, condition, fail_reason) => ({ id, guard: condition, fail_reason });
/** A step, and what stops the run when it did not come to what it should: both in one, since steps are counted. */
export const sure = (step, condition, fail_reason) => ({ ...step, fail_on: condition, fail_reason });
export const all = (id, ...conditions) => ({ id, transform: 'all', conditions });
export const any = (id, ...conditions) => ({ id, transform: 'any', conditions });
/** Stops the run when all of these hold. */
export const refuse = (id, fail_reason, ...conditions) => sure(all(id, ...conditions), `{{step.${id}}} equal true`, fail_reason);
/** `value`, or `fallback` where it is missing or empty. */
export const orElse = (id, value, fallback) => ({ id, transform: 'default', value, fallback });
export const first = (id, ...values) => ({ id, transform: 'coalesce', values });
export const either = (id, condition, then, otherwise) => ({ id, transform: 'ternary', if: condition, then, else: otherwise });
/** What the records store or `numbers` gave, as a number, and nothing where there is nothing. `to_number` alone makes 0 of nothing, so a
 *  service without a price would say that it is free. */
export const asNumber = (id, value) => [{ id: `${id}_read`, transform: 'to_number', input: value }, either(id, value, `{{step.${id}_read}}`, null)];
/** One step that fills many fields: what was typed, or else what was there. Read them as `step.<id>.<field>`: the runtime also
 *  publishes each field as a step of its own, over any step of that name, so `recipe` refuses a field named like a step. */
export const filled = (id, fields) => ({ id, transform: 'defaults', fields: Object.fromEntries(Object.entries(fields).map(([k, [value, fallback = null]]) => [k, { value, fallback }])) });
/** One of a few, or a yes or no, that can also stay as it was. A checkbox cannot say that. */
const AS_IT_IS = 'leave as it is';
export const oneOf = (label, options, more = {}) => ({ label, type: 'enum', options: [AS_IT_IS, ...options], default: AS_IT_IS, ...more });
export const yesNo = (label, more = {}) => oneOf(label, ['yes', 'no'], more);
export const CLEAR = { label: 'Fields to empty', type: 'array', default: [], help: 'The names of fields the person emptied. Any other field left empty keeps what was there.' };
/** What the owner's settings come to: what was sent, or else what was there, or else the usual; and nothing where it was emptied. So
 *  somebody who only says “70 an hour” keeps their tax and their shop's name. Read them as `step.next.<field>`, and a yes or no, or
 *  one of the `choices`, as `step.<field>_now`. Of those Recued itself refuses nothing that is not among them, so the recipe does. */
export const settings = (before, usual, choices = {}) => {
  const fields = Object.keys(usual), either_or = fields.filter((f) => typeof usual[f] === 'boolean'), typed = fields.filter((f) => typeof usual[f] !== 'boolean' && !Object.hasOwn(choices, f));
  return [filled('was', Object.fromEntries(fields.map((f) => [f, [`{{${before}.${f}}}`, usual[f]]]))), { id: 'stays', transform: 'omit', source: '{{step.was}}', fields: '{{config.clear}}' },
    filled('next', Object.fromEntries(typed.map((f) => [f, [`{{config.${f}}}`, `{{step.stays.${f}}}`]]))),
    ...either_or.map((f) => ({ id: `${f}_now`, transform: 'switch', input: `{{config.${f}}}`, cases: { yes: true, no: false, true: true, false: false }, default: `{{step.was.${f}}}` })),
    ...Object.entries(choices).map(([f, { label, options }]) => sure({ id: `${f}_now`, transform: 'switch', input: `{{config.${f}}}`, cases: { ...Object.fromEntries(options.map((one) => [one, one])), [AS_IT_IS]: `{{step.was.${f}}}` }, default: null },
      `{{step.${f}_now}} is_null`, `${label}: say one of “${options.slice(1).join('”, “')}”.`))];
};
/** Numbers as a person types them, read as exact text with at most `places` decimals, or `null` where nothing was typed.
 *  One check refuses any that is not a number, or is below zero. */
export const numbers = (fields, fail_reason) => [
  ...Object.entries(fields).map(([id, [value, places = 4]]) => ({ id, transform: 'decimal_math', left: value, operator: 'add', right: 0, decimal_places: places })),
  { id: 'unread', transform: 'filter', array: Object.entries(fields).map(([id, [value]]) => ({ typed: value, read: `{{step.${id}}}` })),
    conditions: [{ field: 'typed', operator: 'is_not_empty' }, { field: 'read', operator: 'is_null' }] },
  any('numbers_off', '{{step.unread}} is_not_empty', ...Object.keys(fields).map((id) => `{{step.${id}}} less 0`)),
  guard('numbers_ok', '{{step.numbers_off}} equal true', fail_reason),
];

/** The person behind the key. Someone who is not on the list, or has left, gets no further. */
export const person = [
  fresh('person', `${SHOP}.person.get`, { id: '{{context.caller.contract_id}}' }),
  guard('listed', '{{step.person.record}} is_null', 'This phone is not set up yet. Open the link the owner gave you, and say who uses it.'),
  guard('here', '{{step.person.record.status}} not_equal here', 'This key belongs to someone who has left the shop. Ask the owner for a new one.'),
];

/** For what a screen reads by itself. The board's key is nobody, so there may be no person; but someone who has left sees no more. */
export const notGone = [
  fresh('person', `${SHOP}.person.get`, { id: '{{context.caller.contract_id}}' }),
  guard('here', '{{step.person.record.status}} equal gone', 'This key belongs to someone who has left the shop. Ask the owner for a new one.'),
];

/** One line for "What staff changed". Its id is the changed row and its revision, and its words come from that row, so a run
 *  repeated after it was cut off writes the same line again, which the store takes as done. */
export const logged = ({ key, from, industry, thing, title, what, skip_when }) => ({ id: 'log', op: `${SHOP}.change.create`, ...(skip_when ? { skip_when } : {}),
  args: { id: key, values: { who: `{{${from}.changed_by}}`, person_id: `{{${from}.changed_by_id}}`, industry, thing, title, what } } });
/** Who made the change, as the changed row keeps it. */
export const BY = { changed_by: '{{step.person.record.name}}', changed_by_id: '{{step.person.record.id}}' };

/** What the app reads back from a change: whether it was made, and the words to show. A recipe that can stop early, because
 *  someone else was first, answers from `refused`; the app takes the first one that is there. */
export const ANSWER = [{ type: 'json', source: 'step.refused' }, { type: 'json', source: 'step.answer' }];
const answered = (output, steps) => output.filter((o) => o.source !== 'step.refused' || steps.some((s) => s.id === 'refused'));

const clashes = (steps) => {
  const ids = new Set(steps.map((s) => s.id));
  return steps.filter((s) => s.transform === 'defaults').flatMap((s) => Object.keys(s.fields).filter((f) => ids.has(f)).map((f) => `${s.id}.${f}`));
};
const checked = (id, steps, prefetch) => {
  const ids = new Set();
  for (const step of [...prefetch, ...steps]) {
    if (ids.has(step.id)) throw new Error(`${id}: step ${step.id} is declared twice.`);
    ids.add(step.id);
  }
  const found = clashes(steps);
  if (found.length > 0) throw new Error(`${id}: a filled field is named like a step and would overwrite it: ${found.join(', ')}`);
  if (steps.length > 64) throw new Error(`${id}: ${steps.length} steps; a key may be given a recipe of at most 64`);
  return steps;
};
/** `prefetch`: reads that come before the steps. Only one of those may be `optional`: when it fails, it gives nothing, and the run goes on.
 *  `imports`: the list this recipe brings in. Recued runs it part by part and keeps its place, so a vendor's limit or a restart ends nothing. */
export const recipe = ({ id, version = 1, pack, name, description, tags, variables = {}, prefetch = [], steps, output = [], imports, depends_on, requires = [], chat_exposed = true, readme, budget_ms = 30000, currency }) => ({
  recipe_id: id,
  chat_exposed,
  version,
  ttl: 0,
  metadata: {
    name,
    description: `Use “${name}” in Recued. ${description}`,
    author: PUBLISHER,
    supported_platforms: [],
    recipe_bundle: `${PUBLISHER}/${pack}`,
    tags: [`pack:${pack}`, ...tags],
    budget_ms,
    ...(currency ? { currency } : {}),
    ...(readme ? { readme } : {}),
  },
  depends_on: depends_on ?? [`${PUBLISHER}.${pack}`],
  variables,
  requires,
  prefetch_steps: prefetch,
  steps: checked(id, steps, prefetch),
  output: { render: answered(output, steps), ...(imports ? { import: imports } : {}) },
});

/** Fails the install on a server from before Records, instead of leaving half a pack. The server takes it only with
 *  these fields and no others. */
export const canary = (pack) => ({
  recipe_id: `${pack}-require-records-runtime`,
  version: 1,
  ttl: 0,
  metadata: {
    name: 'Records runtime compatibility canary',
    description: 'Use “Records runtime” in Recued. It checks, while the pack installs, that this server can hold its records.',
    author: PUBLISHER,
    supported_platforms: [],
    recipe_bundle: `${PUBLISHER}/${pack}`,
  },
  variables: {},
  prefetch_steps: [],
  steps: [{ id: 'require_runtime', op: 'core.records.require-runtime', args: {} }],
  output: { render: [] },
  chat_exposed: false,
});

const ARGS = {
  create: [{ key: 'id', type: 'string' }, { key: 'values', type: 'object', required: true }],
  get: [{ key: 'id', type: 'string', required: true, affects_target: true }],
  search: [{ key: 'filters', type: 'object' }, { key: 'sort', type: 'string' }, { key: 'cursor', type: 'string' }, { key: 'limit', type: 'number' }],
  update: [{ key: 'id', type: 'string', required: true, affects_target: true }, { key: 'expected_version', type: 'number', required: true },
    { key: 'expected_revision', type: 'number', required: true }, { key: 'set', type: 'object' }, { key: 'unset', type: 'array' }],
  batch: [{ key: 'ops', type: 'array', required: true }],
};
const READS = new Set(['get', 'search']);

/** How many columns of each kind Recued's store has. A pack that names another is refused, and only at the install. */
const COLUMNS = { n: 10, dec: 5, s: 10, t: 2, d: 3, dt: 3, b: 5, r: 5 };
/** A field of a table: `[friendly name, slot, …flags]`. `read` is the operation that answers with its fields. */
export const entity = (name, rows, read = 'get') => ({ fields: rows.map(([maps_to, field_path, ...flags]) => {
  const [, kind, at] = /^([a-z]+)(\d*)$/u.exec(field_path); if (field_path !== 'pk' && !(at >= 1 && at <= COLUMNS[kind])) throw new Error(`${name}.${maps_to}: the store has no column ${field_path}.`);
  if (rows.filter((row) => row[1] === field_path).length > 1) throw new Error(`${name}.${maps_to}: another field has the column ${field_path} already.`);
  const optional = flags.includes('optional'), pii = flags.find((f) => f.startsWith('pii:'))?.slice(4);
  return {
    maps_to, field_path,
    type: kind === 'n' ? 'number' : kind === 'b' ? 'boolean' : kind === 'd' || kind === 'dt' ? 'datetime' : 'string',
    ...(optional ? { optional: true } : {}),
    ...(kind === 'd' ? { date_granularity: 'date' } : kind === 'dt' ? { date_granularity: 'datetime' } : {}),
    source_operation: `${name}.${read}`,
    ...(pii ? { pii } : {}),
  };
}) });

export const operation = (pack, op, description, bind = {}) => {
  const [name, action] = op.split('.');
  const args = action === 'create' && bind.natural_key ? ARGS.create.filter((a) => a.key !== 'id') : ARGS[action];
  return { op, ingredient: `${pack}-records`, risk: READS.has(action) ? 'read' : 'write', approval: 'never', description,
    args, bind: { kind: 'core.records', action, entity: name, ...bind } };
};

/** `service`: what a pack without records of its own calls instead, and over which connection. */
export const pack = ({ slug, name, description, version, oldest = OLDEST_RECUED, tags, entities, service, operations, recipes, dependencies = [], requires = [], readme }) => ({
  manifest_version: 2,
  min_recued_version: oldest,
  slug,
  publisher: PUBLISHER,
  name,
  description,
  version,
  recipes: [],
  requires: ['install_bulk_pack', ...requires],
  tags: [`pack:${slug}`, ...tags],
  pack_kind: 'app_pack',
  service_kind: 'workflow',
  ...(readme ? { readme } : {}),
  ...(dependencies.length > 0 ? { dependencies } : {}),
  contents: [
    ...(entities || service ? [{ type: 'composition', composition: { schema_version: 1, slug,
      ingredients: [service ?? { slug: `${slug}-records`, kind: 'storage', entities }], operations } }] : []),
    ...recipes.map(({ recipe_id, version: at, visible = true }) => ({ type: 'recipe', slug: recipe_id, version: at, visible })),
  ],
});
