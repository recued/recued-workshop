import assert from 'node:assert/strict';
import { it } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerFile } from '../app/server/document-register.mjs';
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

function setup(t) {
  const folder = t && mkdtempSync(join(tmpdir(), 'documents-'));
  if (t) t.after(() => rmSync(folder, { recursive: true, force: true }));
  const settings = { current: { secret: 'local' } };
  const save = value => Object.assign(settings.current, value);
  const kits = ['sales', 'service'].map(id => ({ id, jobs: [{ id: 'desk', as: 'phone' }, { id: 'wall', as: 'wall' }] }));
  let time = Date.parse('2026-12-31T07:30:00Z');
  const now = () => time;
  const pricing = makePricing({ settings, save, kits, list: () => kits.map(k => ({ id: k.id, port: 1 })), now });
  const company = { profile: () => ({ name: 'Private details', zone: 'America/Los_Angeles' }) };
  const reopen = () => makeDocuments({ settings, save, pricing, company, now, folder });
  const { manage, staff } = reopen();
  const read = () => manage({ action: 'read' });
  const change = body => manage({ confirmed: true, version: read().version, ...body });
  const price = body => pricing.manage({ confirmed: true, version: pricing.manage({ action: 'read' }).version, ...body });
  const use = body => staff('sales', 'desk', body);
  return { settings, price, staff, read, change, use, folder, reopen, advance: ms => { time += ms; } };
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

const alex = { contract_id: 'first', name: 'Alex' }, pat = { contract_id: 'second', name: 'Pat' };
const team = ['sales/desk', 'service/desk'];
const grant = { action: 'publish', design: basic, roles: team, issuers: team };
function requested(send, form) {
  const preview = send({ ...form, action: 'preview' });
  assert.ok(preview.review, JSON.stringify(preview));
  assert.equal(preview.paper.draft, true);
  return { ...form, action: 'issue', review: preview.review, confirmed: true };
}

it('issues the reviewed values only once across apps and restarts, preserving access boundaries and void history', t => {
  const { staff, change, reopen, advance } = setup(t);
  const a = body => staff('sales', 'desk', body, alex);
  const b = body => staff('service', 'desk', body, pat);
  assert.throws(() => change({ ...grant, roles: [team[0]] }));
  const id = change(grant).templates[0].id;
  const form = { ...data, id, number: 1 };
  const issue = requested(a, form);
  assert.equal(a({ ...issue, confirmed: false }).ok, false);
  assert.equal(a({ ...issue, reference: 'unreviewed' }).ok, false);
  assert.equal(b(issue).ok, false);
  const second = requested(b, form);
  const copy = a(issue);
  assert.equal(copy.paper.documentNumber, 'WO-000001');
  assert.equal(copy.paper.draft, false);
  assert.equal(b(second).paper.documentNumber, 'WO-000002');
  assert.deepEqual(reopen().staff('sales', 'desk', issue, alex), copy);
  const key = { action: 'copy', entry: copy.entry.id };
  assert.equal(b(key).ok, false);
  assert.equal(staff('sales', 'desk', key, pat).ok, false);
  assert.equal(staff('service', 'desk', key, alex).ok, false);
  assert.deepEqual(a({ action: 'history' }).rows, [copy.entry]);
  assert.equal(change({ action: 'history', search: 'jAMie' }).rows.length, 2);
  const voiding = { ...key, action: 'void', reason: 'Correction', number: copy.entry.number };
  assert.equal(a({ ...voiding, confirmed: true }).ok, false);
  assert.throws(() => change({ ...voiding, reason: ' ' }));
  assert.throws(() => change({ ...voiding, number: 'WO-999999' }));
  assert.equal(change(voiding).paper.voided, true);
  assert.equal(change({ ...voiding, reason: 'Other' }).entry.reason, 'Correction');
  assert.equal(a(issue).paper.voided, true);
  assert.equal(a(issue).entry.reason, undefined);
  assert.equal(a(key).entry.reason, undefined);
  assert.equal(a({ action: 'history', status: 'issued' }).rows.length, 0);
  advance(16 * 60000);
  assert.equal(a(issue).ok, false);
  assert.equal(a(requested(a, form)).paper.documentNumber, 'WO-000003');
  change({ ...grant, id, design: { ...basic, title: 'New title' }, issuers: [] });
  assert.equal(a(key).ok, false);
  assert.equal(a({ action: 'preview', ...form, number: 2 }).review, undefined);
  assert.deepEqual(change(key).paper, { ...copy.paper, voided: true });
});

it('shares one numbering series per kind, refuses stale or backward changes, pages history and fails closed on a missing register', t => {
  const { staff, change, settings, folder } = setup(t);
  const send = body => staff('sales', 'desk', body, alex);
  const numbers = () => change({ action: 'numbers' });
  const configure = (view, prefix, start) => change({ action: 'configure', numberVersion: view.version,
    series: view.series.map(row => ({ kind: row.kind, prefix: row.kind === 'order' ? prefix : row.prefix, start: row.kind === 'order' ? start : row.next })) });
  assert.throws(() => configure(numbers(), 'INV', 1));
  configure(numbers(), 'FIELD', 700);
  const id = change(grant).templates[0].id;
  const form = { ...data, id, number: 1 }, prior = numbers();
  assert.equal(send(requested(send, form)).paper.documentNumber, 'FIELD-000700');
  assert.throws(() => configure(prior, 'FIELD', 701));
  assert.throws(() => configure(numbers(), 'FIELD', 700));
  assert.throws(() => configure(numbers(), 'WORK', 800));
  const next = change({ ...grant, design: { ...basic, name: 'Second' } }).templates[1].id;
  for (let i = 0; i < 20; i++) assert.ok(send(requested(send, { ...form, id: next })).ok);
  const first = send({ action: 'history' });
  assert.equal(first.more, true);
  assert.equal(first.rows[0].number, 'FIELD-000720');
  const last = send({ action: 'history', before: first.rows.at(-1).id });
  assert.deepEqual(last.rows.map(r => r.number), ['FIELD-000700']);
  settings.current.documentRegister.paused = true;
  assert.ok(send({ ...form, action: 'preview' }).blocked);
  configure(numbers(), 'FIELD', 900);
  const request = requested(send, form);
  rmSync(join(folder, registerFile(settings.current)));
  assert.equal(send(request).ok, false);
  assert.throws(numbers, /missing|storage/);
});

it('requires a received payment for a receipt, preserves the original prices, and checks current access for staff reprints', t => {
  const { staff, change, price } = setup(t);
  const send = body => staff('sales', 'desk', body, alex);
  const profile = { name: 'Standard', currency: 'EUR', mode: 'included', categories: [{ id: 'a', name: 'General' }],
    taxes: [{ id: 'vat', name: 'VAT', rate: '20' }], rules: [] };
  const rate = price({ action: 'publish', profile, roles: team }).profiles[0];
  const design = starter('receipt');
  design.brand = { name: 'Studio', logo: 'data:image/png;base64,iVBORw0KGgoAAA' };
  const id = change({ ...grant, design }).templates[0].id;
  const form = { ...data, number: 1, id, pricing: { id: rate.id, number: 1 }, items: [{ price: '120', category: 'a' }] };
  const receipt = requested(send, form);
  assert.equal(send(receipt).ok, false);
  assert.equal(send({ ...receipt, paid: true, items: [{ price: '1', category: 'a' }] }).ok, false);
  const issued = send({ ...receipt, paid: true, amount: '1', paper: {} });
  assert.equal(issued.entry.amount, 'EUR 120.00');
  assert.equal(issued.entry.paid, true);
  assert.equal(issued.paper.paid, true);
  assert.equal(issued.paper.brand.logo, design.brand.logo);
  assert.equal(issued.paper.sections.find(s => s.type === 'items').result.tax, '20.00');
  const request = { action: 'copy', entry: issued.entry.id };
  price({ action: 'publish', profile: { ...profile, mode: 'added' }, id: rate.id, roles: team });
  assert.equal(send({ ...receipt, paid: true }).ok, false);
  assert.deepEqual(send(request), issued);
  price({ action: 'withdraw', id: rate.id });
  assert.equal(send(request).ok, false);
  assert.deepEqual(change(request).paper, issued.paper);
});

it('keeps a request private until one owner decision, with no numbers spent on cancellation or decline', t => {
  const { settings, staff, change, reopen } = setup(t);
  settings.current.people = [{ ...alex, job: 'desk' }];
  const send = body => staff('sales', 'desk', body, alex);
  const id = change({ ...grant, ownerReview: true }).templates[0].id;
  const form = { id, number: 1, ...data };
  const attempt = requested(send, form);
  assert.equal(send(attempt).ok, false);
  const submit = { ...attempt, action: 'submit' };
  const first = send(submit);
  assert.equal(first.request.state, 'pending');
  assert.deepEqual(reopen().staff('sales', 'desk', submit, alex), first);
  const open = { action: 'reviewOpen', request: first.request.id };
  assert.equal(staff('sales', 'desk', open, pat).ok, false);
  assert.equal(staff('service', 'desk', open, alex).ok, false);
  const checked = change(open);
  assert.equal(checked.paper.draft, true);
  const approve = { ...open, action: 'reviewDecide', state: 'issued', proof: checked.proof, confirmed: true };
  assert.equal(send(approve).ok, false);
  assert.throws(() => change({ ...approve, proof: 'wrong' }));
  assert.equal(send({ ...approve, action: 'reviewCancel' }).request.state, 'cancelled');
  assert.throws(() => change(approve));

  const another = () => send({ ...requested(send, form), action: 'submit' }).request.id;
  const second = another();
  const decline = { ...approve, request: second, proof: change({ ...open, request: second }).proof, state: 'declined' };
  assert.throws(() => change(decline));
  change({ ...decline, message: 'Adjust dates' });
  assert.equal(send({ ...open, request: second }).request.message, 'Adjust dates');
  assert.equal(change({ action: 'history' }).rows.length, 0);
  const third = another();
  assert.deepEqual(change({ action: 'reviewList', state: 'pending' }).rows.map(r => r.id), [third]);
  const issue = { ...approve, request: third, proof: change({ ...open, request: third }).proof };
  const done = change(issue);
  assert.equal(done.request.number, 'WO-000001');
  assert.deepEqual(reopen().manage(issue), done);
  assert.equal(send({ ...issue, action: 'reviewCancel' }).ok, false);
  assert.equal(send({ action: 'copy', entry: done.request.issued }).entry.approved, third);
  assert.equal(change({ action: 'history' }).rows.length, 1);
});

it('revalidates the submitter, design and prices when the owner actually issues the saved copy', t => {
  const { staff, settings, change, price } = setup(t);
  const send = body => staff('sales', 'desk', body, alex);
  const profile = { name: 'Rate', currency: 'EUR', mode: 'added', categories: [{ id: 'a', name: 'General' }], taxes: [], rules: [] };
  const rate = price({ action: 'publish', profile, roles: team }).profiles[0];
  const version = { ...grant, design: starter('invoice'), ownerReview: true };
  const id = change(version).templates[0].id;
  const form = { id, ...data, number: 1, pricing: { id: rate.id, number: 1 }, items: [{ price: '50', category: 'a' }] };
  const decision = () => {
    const { request } = send({ ...requested(send, form), action: 'submit' });
    const { proof, outdated } = change({ action: 'reviewOpen', request: request.id });
    assert.equal(outdated, false);
    return { action: 'reviewDecide', request: request.id, proof, state: 'issued' };
  };
  const people = [{ ...alex, job: 'desk' }];
  settings.current.people = people;
  const first = decision();
  settings.current.people = [{ ...pat, job: 'desk' }];
  assert.throws(() => change(first), /changed/);
  settings.current.people = people;
  price({ action: 'publish', profile, id: rate.id, roles: team });
  assert.throws(() => change(first), /changed/);
  form.pricing.number++;
  const second = decision();
  change({ ...version, id });
  assert.throws(() => change(second), /changed/);
  assert.equal(change({ action: 'reviewOpen', request: second.request }).outdated, true);
  assert.equal(change({ action: 'history' }).rows.length, 0);
});

it('limits a review link to one issued copy and one final answer, with private names and messages', t => {
  const { settings, change, staff, price, reopen } = setup(t);
  const send = body => staff('sales', 'desk', body, alex);
  const profile = { name: 'Internal prices', currency: 'EUR', mode: 'added',
    categories: [{ id: 'internal', name: 'Internal category' }], taxes: [], rules: [] };
  const rate = price({ action: 'publish', profile, roles: team }).profiles[0];
  const id = change({ ...grant, design: starter('invoice'), customerReview: true }).templates[0].id;
  const { entry } = send(requested(send, { id, ...data, number: 1, pricing: { id: rate.id, number: 1 },
    items: [{ name: 'Visit', price: '50', category: 'internal' }] }));
  const make = { action: 'invite', entry: entry.id, number: entry.number, confirmed: true, days: 7 };
  assert.equal(send(make).ok, false);
  const url = 'https://shop.example/reception/sales';
  settings.current.customer_url = url;
  assert.equal(staff('service', 'desk', make, alex).ok, false);
  const invite = send(make);
  assert.ok(invite.link.startsWith(url + '/review#'));
  assert.equal(send(make).ok, false);
  const open = { action: 'open', token: invite.link.split('#')[1] };
  const { customer } = reopen();
  assert.equal(customer('service', open), undefined);
  settings.current.customer_url = 'https://elsewhere.example';
  assert.equal(customer('sales', open), undefined);
  settings.current.customer_url = url;
  const shown = customer('sales', open);
  assert.equal(shown.paper.documentNumber, entry.number);
  assert.doesNotMatch(JSON.stringify(shown), /internal|Alex|contract_id|sender/i);
  assert.doesNotMatch(JSON.stringify(change({ action: 'copy', entry: entry.id })), new RegExp(open.token));
  const answer = { ...open, action: 'respond', proof: shown.proof, number: entry.number, state: 'accepted',
    confirmed: true, name: 'Taylor', message: 'See you Monday' };
  assert.equal(customer('sales', { ...answer, proof: 'stale' }), undefined);
  assert.equal(customer('sales', { ...answer, number: 'INV-000002' }), undefined);
  assert.equal(customer('sales', { ...answer, confirmed: false }), undefined);
  assert.throws(() => customer('sales', { ...answer, message: '', state: 'changes' }));
  const receipt = customer('sales', answer);
  assert.equal(receipt.state, 'accepted');
  for (const state of ['accepted', 'declined']) {
    const late = reopen().customer('sales', { ...answer, state, name: 'Other' });
    assert.deepEqual(late, { ...receipt, alreadyAnswered: true });
  }
  assert.deepEqual(customer('sales', open), receipt);
  assert.doesNotMatch(JSON.stringify(receipt), /Taylor|See you|paper|proof/);
  const copy = send({ action: 'copy', entry: entry.id });
  assert.equal(copy.entry.reply.respondent, 'Taylor');
  assert.equal(copy.entry.reply.message, answer.message);
  assert.doesNotMatch(JSON.stringify(copy.paper), /Taylor|See you/);
  assert.equal(change({ action: 'history', status: 'accepted' }).rows[0].response, 'accepted');
  assert.throws(() => change({ ...make, previous: invite.entry.reply.id }));
});

it('invalidates earlier links on replacement, revocation, expiry and void, even for a customer with a page open', t => {
  const { staff, settings, change, advance, reopen } = setup(t);
  settings.current.customer_url = 'https://shop.example';
  const send = body => staff('sales', 'desk', body, alex);
  const id = change(grant).templates[0].id;
  const { entry } = send(requested(send, { id, number: 1, ...data }));
  const invite = { action: 'invite', entry: entry.id, number: entry.number, days: 1 };
  assert.equal(send({ ...invite, confirmed: true }).ok, false);
  const user = body => reopen().customer('sales', body);
  const link = previous => {
    const result = change({ ...invite, previous });
    const token = result.link.split('#')[1];
    return { id: result.entry.reply.id, token, proof: user({ action: 'open', token }).proof };
  };
  const old = link(), current = link(old.id);
  const reply = { ...old, action: 'respond', confirmed: true, name: 'Jamie', state: 'declined', number: entry.number };
  assert.equal(user(reply), undefined);
  assert.throws(() => change({ ...invite, previous: old.id, action: 'revokeLink' }));
  change({ ...invite, previous: current.id, action: 'revokeLink' });
  assert.equal(user({ ...reply, ...current }), undefined);
  const next = link(current.id);
  advance(86400000);
  assert.equal(user({ ...reply, ...next }), undefined);
  assert.equal(change({ action: 'history', status: 'expired' }).rows.length, 1);
  const last = link(next.id);
  change({ ...invite, action: 'void', reason: 'Replaced' });
  assert.equal(user({ ...reply, ...last }), undefined);
  assert.equal(user({ action: 'open', token: last.token }), undefined);
  assert.throws(() => change({ ...invite, previous: last.id }));
});
