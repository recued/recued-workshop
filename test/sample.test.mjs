import { it } from 'node:test';
import assert from 'node:assert/strict';
import { matchSheet, structure } from '../shared/sample/sheets.js';
import { makeSample, examples } from '../shared/sample/model.js';
import { calculatePrice } from '../app/page/pricing.js';
import { day, move } from '../app/page/blocks/register-clock.js';

const tools = { day, move, calculatePrice };

it('rebuilds every practice list on the current local day and never carries links or work into a new sample', () => {
  let clock = new Date(2026, 11, 31, 12);
  const one = makeSample(tools, () => clock), other = makeSample(tools);
  const { contacts, companies, jobs, vehicles, guests, line } = one.book;
  assert.equal(contacts.length, 50);
  assert.equal(contacts.flatMap(p => p.activity).length, 120);
  assert.deepEqual([jobs.length, vehicles.length, companies.length, guests.length, line.length], [15, 20, 30, 12, 14]);
  const id = examples[0].id;
  one.settings(id, 'My example', '#cccccc');
  const c = companies[0];
  for (const state of ['Kept', 'In inbox', 'Accepted']) one.decide(c, state);
  assert.throws(() => one.decide(c, 'Accepted'));
  one.log(c.contact, 'Requested a visit', one.date(1));
  assert.equal(c.state, 'Conversation');
  assert.equal(contacts[c.contact].due, '2027-01-01');
  assert.equal(other.book.contacts.length, 50);
  assert.throws(() => one.invoice(jobs[1], '300'));
  const bill = one.invoice(jobs[8], '123.45');
  assert.throws(() => one.invoice(jobs[8], '123.45'));
  bill.state = 'Paid';
  assert.equal(one.summary()['Payments received'], 'CA$123.45');
  clock = new Date(2027, 0, 3, 12);
  one.reset();
  assert.equal(one.today, '2027-01-03');
  assert.equal(one.book.bills[0].due, '2027-01-02');
  assert.equal(one.summary()['Payments received'], 'CA$0.00');
  assert.equal(one.preferences[id].name, 'My example');
  assert.throws(() => one.decide(c, 'Converted'));
  one.reset(true);
  assert.equal(one.preferences[id].name, examples[0].name);
});

it('keeps the selected trade on reset and makes a new team from valid linked records', () => {
  const s = makeSample(tools);
  for (const team of ['solo', 'small', 'large']) {
    s.personalize({ trade: 'field', team, goal: 0 });
    assert.equal(s.book.contacts.length, s.plan.count);
    assert.ok(s.book.jobs.every(j => s.book.contacts[j.contact] && (!j.worker || s.plan.teamNames.includes(j.worker))));
    assert.ok(s.book.offers.every(q => s.book.contacts[q.contact]));
    const old = s.book;
    s.addContact('Temporary person');
    s.reset();
    assert.notEqual(s.book, old);
    assert.equal(s.book.contacts.length, s.plan.count);
    s.personalize({ trade: 'line', team, goal: 1 });
    assert.throws(() => s.call(s.book.desks + 1));
    s.call(1);
  }
  s.personalize({ trade: 'contacts', team: 'solo', goal: 1 });
  assert.equal(s.plan.preset, 'sales');
  assert.equal(s.summary()['Prospect inbox'], 1);
  assert.throws(() => s.personalize({ trade: 'contacts', team: 'solo', goal: 5 }));
  s.reset(true);
  assert.equal(s.plan, undefined);
  assert.equal(s.book.contacts.length, 50);
});

import { planCard, readStyle } from '../shared/sample/choices.js';
import { asStarter } from '../shared/sample/blueprint.js';
import { documentDesign } from '../app/page/document-model.js';
import { preferences } from '../app/server/setup-progress.mjs';

it('carries only editable form instructions and rejects invented fields and mismatched plans', () => {
  const id = 'customer-desk', form = { term: 'Tenant', name: 'Intake', service: 'Call out', price: '75', question: 'What happened?', workflow: 'review' };
  const file = planCard({ id, name: 'Example', accent: '#552288', trade: 'field', team: 'solo', goal: 1, form, answer: 'private' });
  assert.doesNotMatch(file, /private/);
  const style = readStyle(file, examples);
  assert.equal(style.preset, 'service');
  const design = documentDesign(asStarter(style.form).design);
  assert.equal(design.blocks[0].label, 'Tenant');
  assert.match(design.blocks[1].text, /75.00/);
  const forged = JSON.parse(file);
  forged.form.answer = 'private';
  assert.throws(() => readStyle(JSON.stringify(forged), examples));
  assert.throws(() => preferences({ id }, { sampleForm: forged.form }));
  assert.throws(() => readStyle(file.replace('customer-desk', 'queue-desk'), examples));
});

it('retains only headings and counts and flags skipped fields, duplicate aliases and incomplete external keys', () => {
  const sheet = structure([['First name', 'Phone', 'Cell', 'Mystery'], ['Private', '2', '5', 'Other', 'Extra']]);
  assert.deepEqual(sheet, { labels: ['First name', 'Phone', 'Cell', 'Mystery'], count: 1, extra: true });
  assert.deepEqual(matchSheet(sheet, 'people').columns.map(c => c.field ?? c.issue),
    ['FirstName', 'Choose one column for Mobile', 'Choose one column for Mobile', 'Skipped']);
  const rows = { ...structure([['Client_ID', 'Description', 'User ID', 'Source']]), count: 205 };
  assert.deepEqual(matchSheet(rows, 'entries').problems, ['Needs SyncID or ID', 'Split this list into files of up to 200 rows for this import.']);
  assert.deepEqual(matchSheet(structure([['registration', 'Vehicle']]), 'vehicles').problems, []);
  assert.deepEqual(matchSheet(structure([['employee id', 'Full name']]), 'roster').problems, []);
  assert.deepEqual(matchSheet(structure([['Name']]), 'lines').problems, ['Needs Code']);
});

it('holds an approved service price through a rate change, a job and billing, and leaves work out of setup', () => {
  const sample = makeSample(tools), id = 'customer-desk';
  const line = { name: 'Care visit', minutes: '45', price: '120' };
  const menu = { mode: 'included', tax: '20', fee: '5', discount: '10', services: [line] };
  sample.saveMenu(id, menu);
  const offer = sample.menuOffer(id, 1, 0, '2');
  assert.equal(offer.amount, '226.80');
  assert.equal(offer.detail.minutes, 90);
  sample.saveMenu(id, { ...menu, mode: 'added' });
  assert.equal(sample.menuOffer(id, 2, 0, '2').amount, '272.16');
  offer.state = 'Approved';
  const job = sample.job(1, '', sample.today, offer);
  job.state = 'Complete';
  const bill = sample.invoice(job, '5');
  assert.equal(bill.amount, '226.80');
  assert.equal(bill.detail.result.tax, '37.80');
  sample.reset();
  const saved = sample.preferences[id];
  assert.deepEqual(readStyle(planCard({ id, ...saved }), examples), { id, ...saved });
  assert.throws(() => sample.saveMenu(id, { ...menu, services: [line, line] }));
  assert.throws(() => preferences({ id }, { sampleMenu: { ...menu, services: [{ ...line, contact: 1 }] } }));
  sample.reset(true);
  assert.equal(sample.preferences[id].menu, undefined);
});
