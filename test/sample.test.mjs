import { it } from 'node:test';
import assert from 'node:assert/strict';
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
