import assert from 'node:assert/strict';
import { it } from 'node:test';
import { documentStarters } from '../shared/document-starters.mjs';
import { documentDesign, resolveDocument } from '../app/page/document-model.js';
import { documentBook, makeDocuments } from '../app/server/documents.mjs';
import { makePricing } from '../app/server/pricing.mjs';

const starter = kind => structuredClone(documentStarters.find(s => s.design.kind === kind).design);
const basic = starter('order');
const data = { date: '2026-12-31', reference: 'W-1', answers: { customer: 'Jamie', work: 'Check the pump' } };

it('binds only named answers in design order, validates each type and leaves optional blanks out', () => {
  const design = documentDesign({ ...basic, blocks: [...basic.blocks,
    { id: 'hours', type: 'number', label: 'Hours' },
    { id: 'visit', type: 'choice', label: 'Visit', options: ['On site', 'Office'] },
    { id: 'terms', type: 'note', label: 'Terms', text: 'Bring a copy.' }] });
  const answers = { ...data.answers, hours: '1.25', visit: 'Office', terms: 'Ignore this', hidden: 'private' };
  const doc = resolveDocument(design, { ...data, answers, total: '10', title: 'other' });
  assert.deepEqual(doc.sections.map(s => s.value), ['Jamie', 'Check the pump', undefined, '1.25', 'Office', 'Bring a copy.']);
  assert.equal(doc.title, 'Work order');
  assert.doesNotMatch(JSON.stringify(doc), /private|Ignore this|Assigned to|Scheduled date/);
  for (const bad of [{ customer: ' ' }, { hours: '1e9' }, { visit: 'Elsewhere' }, { when: '2026-02-29' }])
    assert.throws(() => resolveDocument(design, { ...data, answers: { ...answers, ...bad } }));
  assert.throws(() => resolveDocument(design, { ...data, date: '2026-04-31' }));
});

it('rejects unsafe assets, arbitrary block types, repeated fields and ambiguous price tables', () => {
  const bill = starter('invoice'), item = bill.blocks.find(b => b.type === 'items');
  for (const bad of [
    { brand: { logo: 'https://other.invalid/logo.svg' } }, { accent: 'red' },
    { blocks: [{ id: 'a', type: 'script', label: 'Run' }] },
    { blocks: [...basic.blocks, basic.blocks[0]] },
    { blocks: [...basic.blocks, { ...basic.blocks[0], id: 'another' }] },
    { blocks: [item, { ...item, id: 'again' }] },
    { blocks: [{ id: 'one', type: 'choice', label: 'Pick', options: ['A', 'A'] }] },
  ]) assert.throws(() => documentDesign({ ...basic, ...bad }));
  assert.throws(() => documentDesign({ ...bill, blocks: [] }));
  assert.throws(() => resolveDocument(documentDesign(bill), data));
});

function setup() {
  const settings = { current: { secret: 'local' } };
  const save = value => Object.assign(settings.current, value);
  const kits = ['sales', 'service'].map(id => ({ id, jobs: [{ id: 'desk', as: 'phone' }, { id: 'wall', as: 'wall' }] }));
  const now = () => Date.parse('2026-12-31T07:30:00Z');
  const pricing = makePricing({ settings, save, kits, list: () => kits.map(k => ({ id: k.id, port: 1 })), now });
  const company = { profile: () => ({ name: 'Private details', zone: 'America/Los_Angeles' }) };
  const { manage, staff } = makeDocuments({ settings, save, pricing, company, now });
  const read = () => manage({ action: 'read' });
  const change = body => manage({ confirmed: true, version: read().version, ...body });
  const price = body => pricing.manage({ confirmed: true, version: pricing.manage({ action: 'read' }).version, ...body });
  const use = body => staff('sales', 'desk', body);
  return { settings, price, staff, read, change, use };
}

it('keeps drafts private, checks the exact app and role, and rejects stale previews and publications', () => {
  const { settings, change, use, staff, read } = setup();
  const body = { action: 'publish', roles: ['sales/desk'], design: basic };
  assert.throws(() => change({ ...body, confirmed: false }));
  assert.throws(() => change({ ...body, roles: ['sales/wall'] }));
  const draft = change({ ...body, action: 'draft' });
  const id = draft.templates[0].id;
  assert.equal(use(), false);
  const first = change({ ...body, id });
  assert.throws(() => change({ ...body, id, version: draft.version }));
  assert.equal(staff('service', 'desk'), false);
  assert.equal(staff('sales', 'wall'), false);
  const list = use({ action: 'list' });
  assert.equal(list.today, '2026-12-30');
  assert.doesNotMatch(JSON.stringify(list), /versions|roles|Private details|brand/);
  const request = { action: 'preview', ...data, number: 1, id };
  assert.equal(use(request).paper.title, basic.title);
  const updated = { ...basic, title: 'Updated' };
  change({ ...body, action: 'draft', id, design: updated });
  assert.equal(use(request).paper.title, basic.title);
  change({ ...body, id, design: updated });
  assert.equal(use(request).ok, false);
  assert.equal(use({ ...request, number: 2 }).paper.title, 'Updated');
  assert.equal(first.templates[0].versions.length, 1);
  change({ action: 'withdraw', id });
  assert.equal(use(), false);
  assert.equal(read().templates[0].versions[0].design.title, basic.title);
  assert.deepEqual(documentBook(settings.current.documents), settings.current.documents);
  const invalid = structuredClone(settings.current.documents);
  invalid[0].versions[0].design.brand.logo = 'file:///private';
  assert.throws(() => documentBook(invalid));
});

it('binds only permitted current prices, recomputes amounts and blocks output after either grant changes', () => {
  const { change, price, use, staff } = setup();
  const roles = ['sales/desk'];
  const profile = { name: 'Service', currency: 'EUR', mode: 'included', categories: [{ id: 'a', name: 'General' }],
    taxes: [{ id: 'vat', name: 'VAT', rate: '20' }], rules: [] };
  const design = starter('invoice');
  const grant = { action: 'publish', design, roles };
  assert.throws(() => change(grant), /pricing/);
  const rate = price({ action: 'publish', profile, roles }).profiles[0];
  const other = price({ action: 'publish', profile: { ...profile, name: 'Other' }, roles }).profiles[1];
  design.blocks.find(b => b.type === 'items').pricing = rate.id;
  assert.throws(() => change({ ...grant, roles: [...roles, 'service/desk'] }), /pricing/);
  const id = change(grant).templates[0].id;
  assert.equal(staff('service', 'desk'), false);
  const list = use({ action: 'list' });
  assert.deepEqual(list.templates[0].profiles.map(p => p.id), [rate.id]);
  const input = { ...data, id, number: 1, action: 'preview', items: [{ price: '120', category: 'a', total: '1' }],
    pricing: { id: rate.id, number: 1 }, result: { total: '1' }, draft: false };
  const output = use(input).paper;
  assert.equal(output.draft, true);
  const { result } = output.sections.find(b => b.type === 'items');
  assert.deepEqual([result.net, result.tax, result.total], ['100.00', '20.00', '120.00']);
  assert.equal(use({ ...input, pricing: { id: other.id, number: 1 } }).ok, false);
  price({ action: 'publish', profile, id: rate.id, roles });
  assert.equal(use(input).ok, false);
  input.pricing.number++;
  assert.equal(use(input).ok, true);
  price({ action: 'withdraw', id: rate.id });
  assert.equal(use(input).ok, false);
  assert.equal(use(), false);
});
