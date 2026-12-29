import assert from 'node:assert/strict';
import { it } from 'node:test';
import { businessView } from '../app/server/business.mjs';
import { layoutFor, layoutProblems, mergeLayout, recipesOf } from '../app/server/layout.mjs';
import { kits, start } from './helpers/setup.mjs';

const kit = id => kits.find(k => k.id === id);
const editor = (id, current = {}) => {
  const k = kit(id), pack = k.pack.layout;
  return businessView(k, { changes: JSON.stringify(current) }, raw => layoutProblems(raw, { pack, strict: true }));
};
const screen = (layout, id) => layout.screens.find(s => s.id === id);

it('keeps advanced changes, stable keys, recipes and grants when editing or resetting a garage', () => {
  const pack = kit('auto-repair').pack.layout;
  const changes = { look: { font: 'rounded' }, screens: [{ id: 'receive', button: 'Open visit' }],
    fields: { plate: { capitals: true, label: 'Vehicle number' } },
    stages: [{ id: 'ready', tells: 'Call to collect.' }], checklists: { inspection: { rename: { Battery: 'Battery test' } } } };
  const before = mergeLayout(pack, changes);
  const next = editor('auto-repair', changes).build({
    'words.thing': 'van', 'receive.name': 'Arrivals', 'receive.label.plate': 'Registration',
    'receive.require.customer_phone': true, 'receive.confirm': true, 'stage.ready': 'Done', first: 'receive',
  });
  const live = mergeLayout(pack, next);
  assert.equal(screen(live, 'receive').name, 'Arrivals');
  assert.equal(screen(live, 'receive').button, 'Open visit');
  assert.deepEqual(live.fields, before.fields);
  assert.deepEqual(live.checklists, before.checklists);
  assert.equal(live.stages.find(s => s.id === 'ready').tells, 'Call to collect.');
  assert.deepEqual(recipesOf(live), recipesOf(before));
  assert.equal(screen(layoutFor(live, new Map()), 'receive'), undefined);
  const back = editor('auto-repair', next);
  const reset = Object.fromEntries(back.view.fields.filter(f => f.value !== f.base).map(f => [f.key, f.base]));
  assert.deepEqual(back.build(reset), changes);
});

it('keeps business rules outside owner text, extra field choices and the starting screen', () => {
  const { build } = editor('queue-desk');
  for (const edits of [{ 'give.name': '  ' }, { 'give.label.need': 'Name' }, { 'give.require.queue': false },
    { first: 'ticket' }, { 'give.confirm': 'yes' }, { 'give.runs': 'delete' }, { 'words.thing': '{secret}' },
    { 'stage.called': 'In line' }, JSON.parse('{"__proto__":true}')]) assert.throws(() => build(edits));
  const { screens } = build({ first: 'line', 'give.require.need': true, 'give.label.need': 'Reason for visit' });
  const pack = kit('queue-desk').pack.layout;
  const wrong = guidance => layoutProblems({ screens: [{ id: 'give', guidance }] }, { pack });
  assert.ok(wrong({ labels: { tap: 'Staff code' } }).length);
  assert.ok(wrong({ required: ['not-a-field'] }).length);
  assert.ok(wrong({ confirm: 'true' }).length);
  assert.equal(screens.find(r => r.id === 'line').guidance.first, true);
  const other = editor('queue-desk', { screens }).build({ first: 'call' });
  assert.deepEqual(other.screens.filter(s => s.guidance?.first).map(s => s.id), ['call']);
});

it('keeps customer service records and guest consent independent of the staff form', () => {
  const crm = editor('customer-desk');
  const next = crm.build({ 'office.tab': 'Jobs', 'field.tab': 'My jobs', 'office.require.company': true, 'office.label.company': 'Employer' });
  assert.deepEqual(screen(next, 'office').guidance, { labels: { company: 'Employer' }, required: ['company'], tab: 'Jobs' });
  assert.throws(() => crm.build({ 'field.tab': 'Contacts' }));
  const photos = editor('event-photos');
  assert.throws(() => photos.build({ 'fields.consent': 'No check needed' }));
  assert.throws(() => photos.build({ 'people.require.name': false }));
  const packed = kit('event-photos').pack.layout;
  const live = mergeLayout(packed, photos.build({ 'fields.album': 'Session', 'people.require.email': true, 'people.confirm': true }));
  assert.equal(live.fields.consent, packed.fields.consent);
  assert.equal(live.fields.album, 'Session');
  assert.equal(screen(live, 'check-in').guidance, undefined);
});

it('requires the reviewed version, preserves an unrelated draft and checks the result in Recued', async t => {
  const at = await start({ config: { industry: 'queue-desk', people: [] } });
  t.after(() => at.end());
  const key = 'shop-app/layout/queue-desk', row = at.owner.records[key] = {}, writes = [];
  let lose = false;
  at.owner.onRun = (recipe, { action, changes, note }) => {
    assert.equal(recipe, 'change-shop-layout');
    writes.push(action);
    if (lose) return;
    if (action === 'Save a draft') Object.assign(row, { draft: changes, note });
    if (action === 'Publish the draft') Object.assign(row, { changes: row.draft, draft: null });
    if (action === 'Throw the draft away') row.draft = null;
  };
  const page = await at.open(), get = () => page.ask('/business');
  const send = (view, action, edits) => page.ask('/business', { action, version: view.version, edits });
  const initial = await get();
  assert.equal(initial.ok, true, JSON.stringify(initial));
  assert.equal((await at.page().ask('/business')).ok, false);
  const draft = await send(initial, 'save', { 'give.require.need': true });
  assert.equal(draft.draft, true, JSON.stringify(draft));
  assert.equal(row.changes, undefined);
  assert.equal((await send(initial, 'publish')).ok, false);
  const later = await get();
  assert.deepEqual(later.edits, { 'give.require.need': true });
  const saved = await send(later, 'publish');
  assert.equal(saved.draft, false);
  assert.ok(row.changes && !row.draft);
  lose = true;
  assert.equal((await send(saved, 'save', { 'give.name': 'New arrival' })).ok, false);
  lose = false;
  const another = await send(saved, 'save', { 'give.name': 'Arrival' });
  assert.equal((await send(another, 'drop')).draft, false);
  assert.ok(!row.changes.includes('Arrival'));
  row.draft = JSON.stringify({ name: 'Another change' });
  assert.equal((await get()).ok, false);
  row.note = 'Advanced layout';
  assert.equal((await get()).why, 'draft_waits');
  assert.equal((await send(saved, 'save', { 'give.name': 'New' })).ok, false);
  assert.deepEqual(writes, ['Save a draft', 'Publish the draft', 'Save a draft', 'Save a draft', 'Throw the draft away']);
});
