import { customerAccess } from '../customer-records/access.mjs';
import { templates } from './templates.mjs';
import { training } from './training.mjs';
import { operations } from './operations.mjs';
/** What the setup page knows of this industry: who it is for, who works there and what each may do, what it needs on its first day,
 *  and what the desk adds later. The packs know nothing of it. */
import { intro, staffTools, start } from './start.mjs';
import { createHash } from 'node:crypto';

const COUNTER = ['set-up-shop-phone', 'see-waiting-line', 'see-queue-number', 'call-next-number', 'pick-waiting-line', 'pick-service-counter', 'finish-queue-number', 'pass-queue-number', 'put-queue-number-back'];
/** An id from a name. One in letters an id cannot have ("取件") gets a few of its own, so two such names never become one line. */
const idOf = (name) => {
  const latin = name.trim().normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase(), plain = latin.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return /[^\p{ASCII}]/u.test(latin) ? [plain, createHash('sha256').update(latin).digest('hex').slice(0, 8)].filter(Boolean).join('-') : plain;
};
/** The desk hands the numbers out itself, so a line belongs to no form on the internet. */
const line = ({ name }) => ({ queue_id: idOf(name), pick_value: name, endpoint_ref: 'none' });
const counter = ({ name }) => ({ counter_id: idOf(name) });

export default {
  transfer: {
    notes: 'Start with service lines, then add counters and staff. Existing numbers and settings stay in place. Past tickets and today’s waiting list cannot be imported.',
  },
  training, templates,
  operations,
  pathWord: 'queue',
  intro, staffTools, start,
  name: 'Queue Desk', pack: 'queue-desk-staff', brings: { 'queue-desk': { name: 'Queue Desk', publisher: 'recued-core' } },
  for: 'A front desk where people take a number and wait: a clinic, a town office, a service counter.',
  extras: [
    customerAccess('number', 'front-desk', { name: 'visitor_name', mobile: 'visitor_phone' },
      ['give'], ['given', 'ticket'], 'Visitors can still take an anonymous number.'),
  ],
  jobs: [
    { id: 'front-desk', name: 'Front desk', says: 'Gives numbers, and can do all that is done at a counter.', recipes: [...COUNTER, 'give-queue-number'] },
    { id: 'counter', name: 'Counter', says: 'Calls the next person, finishes a number, sets one aside or puts it back.', recipes: COUNTER },
    { id: 'wall', name: 'Wall screen', as: 'wall', says: 'Shows who is called where, and can change nothing.', recipes: ['now-calling'] },
  ],
  /** Without a line there is nothing to take a number for, so the first day starts with one of each. */
  first: [
    { recipe: 'add-queue-service', saved: { publisher: 'recued-core', pack: 'queue-desk', entity: 'queue', id: 'general' }, values: { name: 'General', code: 'A', ...line({ name: 'General' }) } },
    { recipe: 'add-service-counter', saved: { publisher: 'recued-core', pack: 'queue-desk', entity: 'counter', id: 'counter-1' }, values: { name: 'Counter 1', ...counter({ name: 'Counter 1' }) } },
  ],
  asks: [
    { recipe: 'add-queue-service', name: 'Add a line', fields: ['name', 'code'], fill: line, why: 'One for each thing people come for, such as “Papers”. There is one line now, “General”.' },
    { recipe: 'add-service-counter', name: 'Add a counter', fields: ['name'], fill: counter, why: 'One for each place that calls people. There is one now, “Counter 1”.' },
  ],
};
