import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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

function documentsForCustomer(t, ownerReview = false) {
  const example = setup(t);
  const { staff, settings, price, change, reopen } = example;
  settings.current.people = [{ ...alex, job: 'desk' }];
  settings.current.customer_url = 'https://sales.example/reception/sales';
  const send = body => staff('sales', 'desk', body, alex);
  const profile = { name: 'Retail', currency: 'EUR', mode: 'added', categories: [{ id: 'item', name: 'Goods' }],
    taxes: [{ name: 'VAT', id: 'vat', rate: '20' }], rules: [] };
  const rate = price({ action: 'publish', profile, roles: team }).profiles[0];
  const proposal = change({ ...grant, design: starter('proposal'), customerReview: true }).templates[0].id;
  const invoice = change({ ...grant, design: starter('invoice'), ownerReview }).templates[1].id;
  const form = { id: proposal, date: data.date, number: 1, answers: { customer: 'Jamie\n17 Oak Lane', valid: '2027-01-31' },
    pricing: { id: rate.id, number: 1 }, items: [{ name: 'Parts', quantity: '2', price: '50', category: 'item' }] };
  const issue = () => send(requested(send, form));
  const respond = (copy, state) => {
    const { entry } = copy;
    const link = change({ action: 'invite', entry: entry.id, number: entry.number, days: 7 }).link;
    const customer = body => reopen().customer('sales', { ...body, token: link.split('#')[1] });
    const { proof } = customer({ action: 'open' });
    const result = customer({ action: 'respond', proof, number: entry.number, confirmed: true, name: 'Jamie', state, message: 'Private reply' });
    assert.equal(result.state, state);
    return send({ action: 'copy', entry: entry.id });
  };
  const newRate = value => price({ action: 'publish', roles: team, id: rate.id,
    profile: { ...profile, taxes: [{ ...profile.taxes[0], rate: value }] } });
  return { ...example, send, issue, respond, newRate, invoice, proposal, form };
}

function followForm(send, source) {
  const options = send({ action: 'follow', source });
  assert.ok(options.templates, options.say);
  const [{ id, number, profiles, answers }] = options.templates;
  return { source: options.source, reference: source.number, date: options.today, answers: { ...answers }, id, number,
    ...(profiles && { pricing: { id: profiles[0].id, number: profiles[0].number } }),
    ...(source.step === 'revision' && profiles && { items: options.items }) };
}

it('revises an exact copy on request, keeps feedback private, and requires a fresh decision on the numbered revision', t => {
  const { send, change, staff, issue, respond, newRate, proposal, form } = documentsForCustomer(t);
  const copy = issue();
  assert.equal(copy.follow, undefined);
  const { follow } = respond(copy, 'changes');
  assert.equal(follow.step, 'revision');
  assert.equal(send({ action: 'follow', source: { ...follow, step: 'invoice' } }).ok, false);
  assert.equal(staff('service', 'desk', { action: 'follow', source: follow }, alex).ok, false);
  assert.equal(staff('sales', 'desk', { action: 'follow', source: follow }, pat).ok, false);
  assert.equal(change({ action: 'history', status: 'revise' }).rows[0].id, copy.entry.id);
  newRate('10');
  const design = starter('proposal');
  design.blocks = design.blocks.filter(b => b.id !== 'valid');
  design.blocks[0].label = 'Recipient';
  change({ ...grant, id: proposal, design });
  const draft = followForm(send, follow);
  assert.equal(draft.answers.customer, form.answers.customer);
  assert.equal(draft.answers.valid, undefined);
  assert.match(send({ action: 'follow', source: follow }).templates[0].warnings.join(' '), /Valid until/);
  draft.items[0].quantity = '3';
  const save = requested(send, draft), second = requested(send, draft);
  assert.equal(send({ ...save, source: undefined }).ok, false);
  assert.equal(send({ ...save, reference: 'Other' }).ok, false);
  const revised = send(save);
  assert.equal(revised.entry.number, 'Q-000002');
  assert.equal(revised.entry.amount, 'EUR 165.00');
  assert.equal(revised.entry.source.number, copy.entry.number);
  assert.equal(revised.entry.reply, undefined);
  assert.equal(revised.follow, undefined);
  assert.doesNotMatch(JSON.stringify(revised.paper), /Private reply/);
  assert.deepEqual(send(save).entry, revised.entry);
  assert.equal(send(second).ok, false);
  const original = change({ action: 'copy', entry: copy.entry.id });
  assert.deepEqual(original.paper, copy.paper);
  assert.equal(original.next.number, revised.entry.number);
  assert.equal(change({ action: 'history', status: 'revise' }).rows.length, 0);
  assert.equal(respond(revised, 'accepted').follow.step, 'invoice');
  assert.equal(change({ action: 'history', status: 'bill' }).rows[0].number, revised.entry.number);
});

it('bills the accepted customer and exact prices once, including across a rate update, two previews and a restart', t => {
  const { send, change, issue, respond, newRate, invoice, reopen } = documentsForCustomer(t);
  const accepted = respond(issue(), 'accepted');
  const other = respond(issue(), 'accepted');
  const rejected = respond(issue(), 'declined');
  assert.equal(rejected.follow, undefined);
  newRate('3');
  const draft = followForm(send, accepted.follow);
  assert.equal(draft.id, invoice);
  assert.equal(draft.answers.customer, 'Jamie\n17 Oak Lane');
  assert.equal(draft.answers.valid, undefined);
  draft.answers.due = '2027-02-01';
  const issueFirst = requested(send, draft), competing = requested(send, draft);
  assert.equal(send({ ...issueFirst, answers: { customer: 'Other' } }).ok, false);
  assert.equal(send({ ...issueFirst, items: [] }).ok, false);
  assert.equal(send({ ...issueFirst, source: other.follow, reference: other.entry.number }).ok, false);
  const bill = send(issueFirst);
  assert.equal(bill.entry.number, 'INV-000001');
  assert.equal(bill.entry.amount, 'EUR 120.00');
  assert.equal(bill.entry.priceVersion, 1);
  assert.equal(bill.paper.reference, accepted.entry.number);
  const totals = copy => copy.paper.sections.find(s => s.type === 'items').result;
  assert.deepEqual(totals(bill), totals(accepted));
  assert.deepEqual(reopen().staff('sales', 'desk', issueFirst, alex).entry, bill.entry);
  assert.equal(send(competing).ok, false);
  assert.deepEqual(change({ action: 'history', status: 'bill' }).rows.map(e => e.id), [other.entry.id]);
  assert.throws(() => change({ action: 'void', entry: accepted.entry.id, number: accepted.entry.number, reason: 'Earlier' }));
  change({ action: 'void', entry: bill.entry.id, number: bill.entry.number, reason: 'Correction' });
  assert.equal(send({ action: 'follow', source: accepted.follow }).ok, false);
  const owner = change(requested(change, followForm(change, other.follow)));
  assert.equal(owner.entry.number, 'INV-000002');
  assert.equal(owner.entry.byOwner, true);
  assert.equal(send({ action: 'copy', entry: owner.entry.id }).ok, false);
  assert.deepEqual(send({ action: 'copy', entry: other.entry.id }).next, { restricted: true });
});

it('hides a linked number on both reprint and retry after staff lose access to its design', t => {
  const { send, form, respond, change, invoice } = documentsForCustomer(t);
  const saved = requested(send, form);
  const source = respond(send(saved), 'accepted').follow;
  const bill = send(requested(send, followForm(send, source)));
  const read = { action: 'copy', entry: source.entry };
  assert.equal(send(saved).next.number, bill.entry.number);
  change({ action: 'withdraw', id: invoice });
  assert.deepEqual(send(read).next, { restricted: true });
  assert.deepEqual(send(saved).next, { restricted: true });
  assert.equal(change(read).next.number, bill.entry.number);
});

it('reserves a single review slot, releases it on decline, and checks both design grants before owner approval', t => {
  const { send, issue, respond, change, newRate, proposal, invoice, reopen } = documentsForCustomer(t, true);
  const source = respond(issue(), 'accepted').follow;
  const form = followForm(send, source);
  const submit = draft => ({ ...requested(send, draft), action: 'submit' });
  const first = submit(form), competing = submit(form);
  assert.equal(send({ ...first, action: 'issue' }).ok, false);
  const { request } = send(first);
  assert.deepEqual(send(first).request, request);
  assert.equal(send(competing).ok, false);
  assert.equal(change({ action: 'history', status: 'bill' }).rows.length, 0);
  assert.throws(() => change({ action: 'void', entry: source.entry, number: source.number, reason: 'Reviewing' }));
  const decision = id => ({ action: 'reviewDecide', request: id, state: 'issued',
    proof: change({ action: 'reviewOpen', request: id }).proof });
  change({ ...decision(request.id), state: 'declined', message: 'Use a different due date' });
  assert.equal(send(competing).ok, false);
  const again = () => {
    const copy = send({ action: 'copy', entry: source.entry });
    const draft = followForm(send, copy.follow);
    return send(submit({ ...draft, answers: { ...draft.answers, due: '2027-01-10' } })).request;
  };
  const second = again();
  const approving = decision(second.id);
  change({ ...grant, id: proposal, design: starter('proposal'), issuers: [] });
  assert.throws(() => change(approving), /changed/);
  change({ ...approving, state: 'declined', message: 'Access removed' });
  change({ ...grant, id: proposal, design: starter('proposal') });
  const third = again();
  const final = decision(third.id);
  newRate('15');
  assert.equal(change(final).request.number, 'INV-000001');
  assert.equal(reopen().manage({ ...final, confirmed: true }).request.number, 'INV-000001');
  const peek = () => send({ action: 'copy', entry: source.entry });
  assert.equal(peek().next.number, 'INV-000001');
  change({ action: 'withdraw', id: invoice });
  assert.deepEqual(peek().next, { restricted: true });
});

it('requires owner confirmation to replace a bill, voids only with the replacement, and keeps the original decision', t => {
  const { send, change, issue, respond, form, invoice } = documentsForCustomer(t);
  const original = send(requested(send, { ...form, id: invoice }));
  const { follow } = respond(original, 'changes');
  const draft = followForm(send, follow);
  draft.answers.customer = 'Jamie\n18 Oak Lane';
  const review = requested(send, draft);
  assert.equal(send({ ...review, replace: follow.number }).ok, false);
  const { request } = send({ ...review, action: 'submit' });
  const { proof, customerMessage } = change({ action: 'reviewOpen', request: request.id });
  assert.equal(customerMessage, 'Private reply');
  const owner = { action: 'reviewDecide', state: 'issued', request: request.id, proof };
  const lookup = () => change({ action: 'copy', entry: original.entry.id });
  assert.throws(() => change(owner), /Confirm/);
  assert.equal(lookup().paper.voided, undefined);
  const replacement = change({ ...owner, replace: original.entry.number }).request;
  assert.equal(replacement.number, 'INV-000002');
  assert.equal(lookup().paper.voided, true);
  assert.equal(lookup().entry.reply.message, 'Private reply');
  assert.equal(lookup().next.entry, replacement.issued);
  const current = send({ action: 'copy', entry: replacement.issued });
  assert.equal(current.paper.voided, undefined);
  assert.equal(current.entry.reply, undefined);
  assert.equal(current.paper.sections[0].value, draft.answers.customer);
  const correction = respond(current, 'changes').follow;
  const prepare = requested(change, followForm(change, correction));
  assert.throws(() => change(prepare), /Confirm/);
  const confirmed = { ...prepare, replace: correction.number };
  assert.equal(change(confirmed).entry.number, 'INV-000003');
  assert.equal(change(confirmed).entry.number, 'INV-000003');
  assert.equal(change({ action: 'copy', entry: replacement.issued }).paper.voided, true);
  const other = respond(issue(), 'changes');
  const direct = requested(change, followForm(change, other.follow));
  change({ action: 'void', entry: other.entry.id, number: other.entry.number, reason: 'Cancelled' });
  assert.throws(() => change(direct));
});

const paymentFor = ({ entry, account }, amount = '20,01') => ({
  action: 'recordPayment', entry: entry.id, number: entry.number, paymentVersion: account.version,
  received: account.today, amount, method: 'Bank transfer', reference: 'Internal deposit ref', confirmed: true, tap: randomUUID(),
});

it('reconciles exact partial payments by business day, retries once and keeps owner-only reversals across restart', t => {
  const { send, change, advance, reopen, staff, invoice, form } = documentsForCustomer(t);
  const bill = send(requested(send, { ...form, id: invoice, answers: { customer: 'Jamie', due: '2026-12-30' } }));
  assert.equal(bill.account.today, '2026-12-30');
  assert.equal(bill.account.overdue, false);
  const record = paymentFor(bill);
  assert.equal(send(record).ok, false);
  const design = starter('invoice');
  change({ ...grant, design, id: invoice, recordPayments: true });
  for (const bad of [{ confirmed: false }, { amount: '120.01' }, { amount: '0' }, { amount: '5.009' }, { amount: '2e1' },
    { received: '2026-12-31' }, { received: '2026-02-29' }, { method: 'unknown' }, { number: 'INV-000002' }])
    assert.equal(send({ ...record, ...bad }).ok, false);
  assert.equal(staff('sales', 'desk', record, pat).ok, false);
  assert.equal(staff('service', 'desk', record, alex).ok, false);
  const partial = send(record);
  assert.equal(partial.account.balance, '99.99');
  assert.equal(partial.account.state, 'partial');
  assert.equal(send({ ...record, amount: '2' }).ok, false);
  assert.equal(send({ ...record, tap: randomUUID() }).ok, false);
  assert.equal(reopen().staff('sales', 'desk', record, alex).account.payments.length, 1);
  assert.equal(send({ action: 'history', status: 'overdue' }).rows.length, 0);
  advance(30 * 60000);
  const overdue = send({ action: 'history', status: 'overdue' }).rows;
  assert.deepEqual(overdue.map(row => row.account.balance), ['99.99']);
  assert.equal(send({ action: 'history', status: 'partial' }).rows.length, 1);
  const last = paymentFor(partial, '99.99');
  change({ ...grant, design, id: invoice });
  assert.equal(send(last).ok, false);
  const settled = change(last);
  assert.equal(settled.account.canRecord, false);
  assert.equal(settled.account.state, 'settled');
  assert.equal(settled.account.paid, '120.00');
  assert.equal(settled.account.overdue, false);
  assert.equal(send({ action: 'history', status: 'outstanding' }).rows.length, 0);
  assert.equal(send({ action: 'history', status: 'settled' }).rows.length, 1);
  const reverse = { ...last, action: 'reversePayment', payment: settled.account.payments[0].id,
    paymentVersion: settled.account.version, reason: 'Incorrect allocation' };
  assert.equal(send(reverse).ok, false);
  assert.throws(() => change({ ...reverse, reason: '' }));
  assert.throws(() => change({ ...reverse, action: 'void' }), /Reverse/);
  assert.equal(change(reverse).account.overdue, true);
  assert.throws(() => change(reverse));
  const refreshed = send({ action: 'copy', entry: record.entry });
  assert.equal(refreshed.account.paid, '20.01');
  assert.ok(refreshed.account.payments[0].reversed);
  assert.doesNotMatch(JSON.stringify(refreshed), /Incorrect allocation/);
  assert.equal(change(last).account.payments[0].reason, reverse.reason);
  assert.deepEqual(bill.paper, refreshed.paper);
});

it('issues one receipt per active payment, preserves its exact value and blocks stale replacement and reversal', t => {
  const { send, issue, respond, change, newRate, reopen } = documentsForCustomer(t);
  change({ ...grant, design: starter('receipt') });
  const bill = send(requested(send, followForm(send, respond(issue(), 'accepted').follow)));
  const revise = respond(bill, 'changes').follow;
  const pending = requested(send, followForm(send, revise));
  const part = change(paymentFor(bill));
  const [payment] = part.account.payments;
  assert.equal(send({ ...pending, action: 'submit' }).ok, false);
  assert.equal(send({ action: 'copy', entry: bill.entry.id }).follow, undefined);
  const draft = followForm(send, payment.prepare);
  const first = { ...requested(send, draft), paid: true }, second = { ...requested(send, draft), paid: true };
  newRate('15');
  assert.equal(send({ ...first, items: [] }).ok, false);
  assert.equal(send({ ...first, answers: { customer: 'Pat' } }).ok, false);
  assert.equal(send({ ...first, paid: false }).ok, false);
  const receipt = send(first);
  assert.equal(receipt.entry.amount, 'EUR 20.01');
  assert.equal(receipt.entry.priceVersion, 1);
  assert.equal(receipt.paper.reference, bill.entry.number);
  assert.deepEqual(receipt.paper.sections.find(s => s.type === 'items').result, { currency: 'EUR', total: '20.01',
    payment: { number: bill.entry.number, received: part.account.today, method: payment.method } });
  assert.doesNotMatch(JSON.stringify(receipt.paper), /Internal deposit ref|Private reply/);
  assert.equal(reopen().staff('sales', 'desk', first, alex).entry.number, receipt.entry.number);
  assert.equal(send(second).ok, false);
  const reverse = { action: 'reversePayment', number: bill.entry.number, entry: bill.entry.id, reason: 'Wrong account',
    paymentVersion: part.account.version, payment: payment.id };
  assert.throws(() => change(reverse));
  change({ action: 'void', entry: receipt.entry.id, number: receipt.entry.number, reason: 'Correcting payment' });
  assert.equal(send(second).ok, false);
  const copy = send({ action: 'copy', entry: bill.entry.id });
  assert.equal(copy.account.balance, '99.99');
  const retry = requested(send, followForm(send, copy.account.payments[0].prepare));
  assert.equal(change(reverse).account.balance, '120.00');
  assert.equal(send({ ...retry, paid: true }).ok, false);
});

it('reserves the receipt only for its own instalment and rechecks access when the owner approves', t => {
  const { send, change, issue, respond, newRate } = documentsForCustomer(t);
  const id = change({ ...grant, design: starter('receipt'), ownerReview: true }).templates.at(-1).id;
  const bill = send(requested(send, followForm(send, respond(issue(), 'accepted').follow)));
  const part = change(paymentFor(bill, '40'));
  const submit = payment => ({ ...requested(send, followForm(send, payment.prepare)), action: 'submit', paid: true });
  const first = submit(part.account.payments[0]);
  const request = send(first).request.id;
  assert.equal(send(first).request.id, request);
  const full = change(paymentFor(part, '80'));
  const [b, a] = full.account.payments;
  assert.equal(a.receipt.request, request);
  assert.equal(a.prepare, undefined);
  assert.equal(a.reverse, undefined);
  assert.ok(b.prepare);
  assert.throws(() => change({ ...paymentFor(full), action: 'reversePayment', payment: a.id, reason: 'Wrong day' }));
  const decide = request => ({ action: 'reviewDecide', request, state: 'issued',
    proof: change({ action: 'reviewOpen', request }).proof });
  const approval = decide(request);
  change({ ...approval, state: 'declined', message: 'Recheck' });
  const current = () => send({ action: 'copy', entry: bill.entry.id });
  const retry = submit(current().account.payments[1]);
  const next = decide(send(retry).request.id);
  newRate('15');
  assert.equal(change(next).request.amount, 'EUR 40.00');
  assert.equal(current().account.payments[1].receipt.number, 'R-000001');
  const last = decide(send(submit(b)).request.id);
  change({ action: 'withdraw', id });
  assert.throws(() => change(last), /changed/);
  assert.deepEqual(current().account.payments.map(p => p.receipt), [{ restricted: true }, { restricted: true }]);
});

it('binds linked documents to one prospect even when two share a name, including requests and revisions', t => {
  const { send, staff, change, form, issue, respond } = documentsForCustomer(t);
  const scoped = id => body => staff('sales', 'desk', body, alex, { id, customer: 'Jamie' });
  const first = scoped('one'), second = scoped('two');
  const list = { action: 'history' };
  const approval = requested(first, form);
  assert.equal(second(approval).ok, false);
  assert.equal(send(approval).ok, false);
  assert.equal(first({ ...approval, action: 'preview', answers: { customer: 'Jordan' } }).ok, false);
  issue(); // Same customer, prepared outside the prospect.
  assert.deepEqual(first({ action: 'list' }).templates.map(t => t.kind), ['proposal']);
  const quote = first(approval);
  const revision = respond(quote, 'changes').follow;
  const amended = send(requested(send, followForm(send, revision)));
  const accepted = respond(amended, 'accepted');
  const billed = send(requested(send, followForm(send, accepted.follow)));
  const payment = change(paymentFor(billed));
  change({ ...grant, design: starter('receipt'), ownerReview: true });
  const receipt = requested(send, followForm(send, payment.account.payments[0].prepare));
  const request = send({ ...receipt, action: 'submit', paid: true }).request;
  assert.deepEqual(first(list).rows.map(r => r.number), [billed.entry.number, amended.entry.number, quote.entry.number]);
  assert.equal(second(list).rows.length, 0);
  assert.deepEqual(first({ action: 'reviewList' }).rows, [request]);
  assert.equal(second({ action: 'reviewList' }).rows.length, 0);
  assert.equal(send(list).rows.length, 4);
});

it('reads old due dates without a migration on read and uses the selected date field before paging', t => {
  const { invoice, change, send, form, settings, folder } = documentsForCustomer(t);
  const original = send(requested(send, { ...form, id: invoice, answers: { customer: 'Jamie', due: '2026-10-01' } }));
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const db = new DatabaseSync(join(folder, registerFile(settings.current)));
  try {
    // Reproduce the pre-payment register in this temporary installation.
    db.exec("DROP TABLE receipts; DROP TABLE reversed; DROP TABLE payments; UPDATE issued SET summary=json_remove(summary,'$.due')");
    const read = { action: 'history', status: 'overdue' };
    assert.equal(send(read).rows[0].account.due, '2026-10-01');
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='payments'").get(), undefined);
    const design = starter('invoice');
    design.blocks.push({ type: 'date', label: 'Payment deadline', id: 'deadline' });
    assert.throws(() => change({ ...grant, design: { ...design, dueField: 'customer' }, id: invoice }));
    change({ ...grant, design: { ...design, dueField: 'deadline' }, id: invoice });
    for (let i = 0; i < 21; i++) {
      const copy = send(requested(send, { ...form, id: invoice, number: 2,
        answers: { customer: 'Jamie', due: '2026-01-01', deadline: i ? '2027-01-01' : '' } }));
      assert.equal(copy.account.overdue, false);
    }
    assert.deepEqual(send(read).rows.map(r => r.number), [original.entry.number]);
    assert.equal(send({ action: 'history', status: 'outstanding' }).more, true);
    assert.equal(change(paymentFor(original, '120')).account.state, 'settled');
    assert.equal(send(read).rows.length, 0);
  } finally { db.close(); }
});

it('uses the saved currency precision and full invoice total even with a deposit and holdback', t => {
  const { change, price, staff, reopen, advance } = setup(t);
  const send = body => staff('sales', 'desk', body, alex);
  const profile = { name: 'Works', currency: 'KWD', mode: 'included', categories: [{ id: 'a', name: 'Work' }],
    taxes: [], rules: [], deposit: '20', retention: '10' };
  const { id } = price({ action: 'publish', profile, roles: team }).profiles[0];
  change({ ...grant, design: starter('invoice'), recordPayments: true });
  const bill = () => {
    const template = send({ action: 'list' }).templates[0];
    return send(requested(send, { id: template.id, number: template.number, date: data.date, answers: { customer: 'Jo' },
      pricing: { id, number: template.profiles[0].number }, items: [{ name: 'Work', category: 'a', price: '10', quantity: '1' }] }));
  };
  const original = bill();
  assert.equal(original.account.balance, '10.000');
  price({ action: 'publish', id, profile: { ...profile, currency: 'JPY' }, roles: team });
  assert.equal(send(paymentFor(original, '0.001')).account.balance, '9.999');
  const whole = bill();
  assert.equal(send(paymentFor(whole, '0.10')).ok, false);
  assert.equal(send(paymentFor(whole, '3')).account.balance, '7');
  assert.deepEqual(reopen().overview().sales, [
    { currency: 'JPY', invoiced: '0', received: '3', balance: '7', late: '0' },
    { currency: 'KWD', invoiced: '0.000', received: '0.001', balance: '9.999', late: '0.000' },
  ]);
  advance(3600000);
  assert.deepEqual(reopen().overview().sales, [
    { currency: 'JPY', invoiced: '10', received: '0', balance: '7', late: '0' },
    { currency: 'KWD', invoiced: '10.000', received: '0.000', balance: '9.999', late: '0.000' },
  ]);
});

it('keeps the owner summary and filtered lists in step through replies, ageing, reversal and void', t => {
  const { send, issue, invoice, form, respond, change, advance, reopen } = documentsForCustomer(t);
  const check = expected => {
    const summary = reopen().overview();
    for (const [status, count] of Object.entries(expected)) {
      assert.equal(summary[status], count, status);
      assert.equal(change({ action: 'history', status }).rows.length, count, status);
    }
    assert.doesNotMatch(JSON.stringify(summary), /Jamie|Private|Oak Lane|INV-|Parts|deposit/);
    return summary;
  };
  respond(issue(), 'changes');
  const accepted = respond(issue(), 'accepted');
  const { entry } = issue();
  change({ action: 'invite', entry: entry.id, number: entry.number, days: 1 });
  check({ revise: 1, bill: 1, waiting: 1, expired: 0 });
  const bill = send(requested(send, { ...form, id: invoice, date: '2026-12-30', answers: { customer: 'Jamie', due: '2026-12-30' } }));
  const partial = change(paymentFor(bill));
  const first = check({ outstanding: 1, due: 1, overdue: 0 });
  assert.equal(first.day, '2026-12-30');
  assert.deepEqual(first.sales, [{ currency: 'EUR', invoiced: '120.00', received: '20.01', balance: '99.99', late: '0.00' }]);
  change({ ...paymentFor(partial), action: 'reversePayment', payment: partial.account.payments[0].id, reason: 'Private' });
  assert.equal(reopen().overview().sales[0].received, '0.00');
  advance(86400000);
  const next = check({ outstanding: 1, due: 0, overdue: 1, waiting: 0, expired: 1 });
  assert.deepEqual(next.sales, [{ currency: 'EUR', invoiced: '0.00', received: '0.00', balance: '120.00', late: '120.00' }]);
  change({ action: 'void', entry: bill.entry.id, number: bill.entry.number, confirmed: true, reason: 'Private' });
  assert.deepEqual(check({ overdue: 0, outstanding: 0 }).sales, []);
  send(requested(send, followForm(send, accepted.follow)));
  check({ bill: 0, outstanding: 1, revise: 1 });
});
