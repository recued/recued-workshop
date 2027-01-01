/** Fictional records only. Each open tab owns a fresh set. There is deliberately
 * no storage adapter, credentials, transport, live identifier or import of owner state. */
import { priceService, serviceMenu } from './menu.js';
import { blueprint } from './blueprint.js';
import { adapt, scenario } from './scenarios.js';

export const examples = [
  { id: 'customer-desk', task: 'Open a contact and log your first conversation. Set a reminder if you promised to call back.',
    title: 'Customer Desk', name: 'Maple Home Services', goal: 'Organize calls and service visits',
    hint: '50 customers · 120 logs · 15 jobs', color: '#176456', preset: 'service', roles: ['Manager', 'Office', 'Technician', 'Customer'] },
  { id: 'auto-repair', task: 'Add a vehicle and check the next booking from the front desk.',
    title: 'Auto Repair', name: 'Westside Garage', goal: 'Run a repair shop',
    hint: '20 vehicles · Bookings and approvals', color: '#305787', preset: 'full', roles: ['Manager', 'Front desk', 'Mechanic', 'Driver'] },
  { id: 'event-photos', task: 'Confirm permission for one guest and check their gallery before releasing any photos.',
    title: 'Event Photos', name: 'Summer Wedding', goal: 'Review photos and share private galleries',
    hint: '12 guests · Two practice photos', color: '#85476c', roles: ['Manager', 'Photographer', 'Guest'] },
  { id: 'queue-desk', task: 'Check a counter and the wall display before taking the first ticket.',
    title: 'Queue Desk', name: 'Community Service Centre', goal: 'Manage a waiting line',
    hint: '3 counters · A working wall screen', color: '#684893', preset: 'multiple', roles: ['Manager', 'Reception', 'Wall screen', 'Visitor'] },
  { id: 'marketing-desk', task: 'Ask the owner to share one campaign for review. Open an original source before deciding.',
    title: 'Marketing Desk', name: 'Local Business Growth', goal: 'Find and follow up with prospects',
    hint: '3 campaigns · 30 companies', color: '#875023', preset: 'review', roles: ['Manager', 'Reviewer', 'Reader'] },
];
const first = ['Morgan', 'Sam', 'Robin', 'Asha', 'Noah', 'Alexis', 'Blair', 'Riley', 'Lee', 'Casey'];
const last = ['Chen', 'Roy', 'Kelly', 'Soto', 'Bell'];
const services = ['Filter change', 'Annual service', 'Leaking tap', 'Install thermostat', 'Check water pressure'];
const rows = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const person = i => first[i % 10] + ' ' + last[Math.floor(i / 10)];
const names = ['Birch', 'Juniper', 'Harbour', 'Summit', 'Meadow', 'Hill', 'Briar', 'Elm', 'Pine', 'Forest'];
const check = (ok, text = 'That item has changed. Choose another or start again.') => {
  if (!ok) throw new Error(text);
};
const clean = (s, max = 80) => {
  check(typeof s === 'string' && s.trim() && s.trim().length <= max && !/[\p{Cc}\p{Bidi_Control}]/u.test(s),
    'Enter a short description of up to ' + max + ' characters.');
  return s.trim();
};
const defaults = () => Object.fromEntries(examples.map(e => [e.id, { name: e.name, accent: e.color }]));

function seed(date, total) {
  const contacts = rows(50, i => ({ name: person(i), phone: '555-01' + String(i).padStart(2, '0'),
    due: i % 3 ? '' : date(i % 7 - 2), activity: [] }));
  for (let i = 0; i < 120; i++) contacts[i % 50].activity.push({ date: date(-Math.floor(i / 50) * 7 - i % 6),
    text: ['Discussed service options', 'Confirmed the address', 'Requested a callback'][Math.floor(i / 50)] });
  const jobs = rows(15, i => ({ contact: i, title: services[i % 5], date: date(i % 6 - 2),
    state: ['Working', 'Assigned', 'Pending', 'Complete', 'Assigned'][i % 5], worker: i % 5 === 2 ? '' : 'Alex' }));
  const offers = rows(4, i => ({ contact: 20 + i, title: services[i], amount: total(String(100 + i * 35)),
    state: i === 3 ? 'Approved' : 'Awaiting reply' }));
  const vehicles = rows(20, i => ({ name: person(i), model: ['Blue sedan', 'Red hatchback', 'Grey van', 'Green pickup'][i % 4],
    plate: 'DEMO ' + (101 + i), date: date(i % 4 - 1), title: ['Brake pads', 'Oil change', 'Front tyres'][i % 3],
    amount: total(String([280, 95, 310][i % 3])), state: ['Awaiting reply', 'Booked', 'Inspected', 'Approved', 'Complete'][i % 5] }));
  const guests = rows(12, i => ({ name: person(i + 1), photos: [i === 1, i === 1 || i === 2], released: i === 1 }));
  const line = rows(14, i => ({ number: 'A-' + (i + 1), desk: i < 6 ? i % 3 + 1 : null,
    state: i < 4 ? 'Finished' : i < 6 ? 'Called' : 'Waiting' }));
  const campaigns = ['Local offices', 'New properties', 'Seasonal service'];
  const companies = rows(30, i => ({ name: names[i % 10] + ' ' + ['Design', 'Properties', 'Lodge'][Math.floor(i / 10)],
    campaign: Math.floor(i / 10), reason: ['Opening a second office', 'Refitting the lobby', 'Seeking maintenance options'][i % 3],
    source: ['Community bulletin', 'Public project notice'][i % 2], observed: date(-(i % 5)),
    state: i % 10 === 9 ? 'Converted' : i % 10 === 8 ? 'Conversation' : i % 10 === 7 ? 'Kept' : 'Open' }));
  const bills = [{ contact: 3, title: jobs[3].title, amount: total('125'), state: 'Unpaid', due: date(-1), job: 3 }];
  return { requests: {}, contacts, jobs, offers, bills, vehicles, guests, line, campaigns, companies };
}

export function makeSample({ calculatePrice, day, move }, now = Date.now) {
  const price = value => {
    const result = calculatePrice({ name: 'Sample rates', currency: 'CAD', mode: 'included',
      categories: [{ id: 'work', name: 'Service' }], taxes: [], rules: [] },
    [{ name: 'Service', category: 'work', price: value, quantity: '1' }]);
    check(result.total !== '0.00', 'Enter an amount above zero.');
    return result.total;
  };
  let preferences = defaults(), today, book, plan;
  const lead = () => plan?.id === 'customer-desk' ? plan.teamNames[0] : 'Alex';
  function personalize(options) {
    plan = scenario(options);
    preferences = defaults();
    preferences[plan.id].name = plan.name;
    reset();
  }
  const date = offset => move(today, offset);
  function reset(all = false) {
    if (all) { preferences = defaults(); plan = undefined; }
    today = day(new Date(now()));
    book = seed(date, price);
    adapt(book, plan, price);
  }
  reset();
  const addContact = (name, phone = '') => book.contacts.push({ name: clean(name, 60),
    phone: phone.trim() && clean(phone, 35), activity: [], due: '' }) - 1;
  function log(contact, text, follow = '') {
    const person = book.contacts[contact];
    person.activity.unshift({ date: today, text: clean(text, 250) });
    if (follow) person.due = follow;
    const company = book.companies.find(c => c.contact === contact);
    if (company?.state === 'Accepted') company.state = 'Conversation';
  }
  function offer(contact, title, value) {
    check(book.contacts[contact]);
    const item = { contact, title: clean(title), amount: price(value), state: 'Awaiting reply' };
    book.offers.unshift(item);
    return item;
  }
  function menuOffer(id, contact, index, quantity) {
    const detail = priceService(calculatePrice, preferences[id].menu, index, quantity);
    check(book.contacts[contact]);
    const item = { contact, title: detail.name, detail, amount: detail.result.total, state: 'Awaiting reply' };
    book.offers.unshift(item);
    return item;
  }
  function job(contact, title, when, source) {
    check(book.contacts[contact] && when, 'Choose a customer and a day.');
    if (source) check(book.offers.includes(source) && source.contact === contact && source.state === 'Approved' && !source.scheduled);
    const row = { title: clean(source?.title ?? title), contact, date: when, worker: lead(), state: 'Assigned',
      ...(source && { amount: source.amount }), ...(source?.detail && { detail: source.detail }) };
    if (source) source.scheduled = true;
    book.jobs.push(row);
    return row;
  }
  function invoice(item, value) {
    const job = book.jobs.indexOf(item);
    check(job >= 0 && item.state === 'Complete' && !book.bills.some(b => b.job === job));
    const bill = { job, contact: item.contact, amount: item.amount ?? price(value), title: item.title,
      ...(item.detail && { detail: item.detail }), state: 'Unpaid', due: date(7) };
    book.bills.push(bill);
    return bill;
  }
  function decide(company, action) {
    check(book.companies.includes(company));
    if (action === 'Accepted') {
      check(company.state === 'In inbox');
      company.contact = addContact(company.name);
      book.contacts[company.contact].due = today;
    } else {
      const allowed = { Open: ['Kept', 'Passed'], Kept: ['In inbox'], Conversation: ['Trial', 'Converted'], Trial: ['Converted'] };
      check(allowed[company.state]?.includes(action));
    }
    company.state = action;
  }
  function call(desk) {
    check([1, 2, 3].slice(0, book.desks ?? 3).includes(desk) && !book.line.some(t => t.desk === desk && t.state === 'Called'));
    const item = book.line.find(t => t.state === 'Waiting');
    check(item, 'Nobody is waiting.');
    Object.assign(item, { desk, state: 'Called' });
  }
  function saveMenu(id, data) {
    check(Object.hasOwn(preferences, id));
    preferences[id].menu = serviceMenu(data);
  }
  function settings(id, name, accent, form) {
    check(Object.hasOwn(preferences, id) && /^#[0-9a-f]{6}$/i.test(accent));
    preferences[id] = { ...(preferences[id].menu && { menu: preferences[id].menu }), name: clean(name, 60), accent, ...(form && { form: blueprint(form) }) };
  }
  function summary() {
    const count = (list, state) => list.filter(r => r.state === state).length;
    const paid = book.bills.filter(b => b.state === 'Paid');
    const cents = paid.reduce((sum, b) => sum + BigInt(b.amount.replace('.', '')), 0n);
    return {
      'Callbacks due': book.contacts.filter(p => p.due && p.due <= today).length,
      'Open jobs': book.jobs.length - count(book.jobs, 'Complete'),
      'Awaiting reply': count(book.offers, 'Awaiting reply') + count(book.vehicles, 'Awaiting reply'),
      'Prospect inbox': count(book.companies, 'In inbox'), 'Conversions': count(book.companies, 'Converted'),
      'Waiting in line': count(book.line, 'Waiting'), 'Unpaid invoices': count(book.bills, 'Unpaid'),
      'Payments received': 'CA$' + cents / 100n + '.' + String(cents % 100n).padStart(2, '0'),
    };
  }
  return { reset, personalize, get plan() { return plan; }, get lead() { return lead(); }, settings, saveMenu, menuOffer, date, price, summary, log, offer, job, invoice, addContact, decide, call,
    get today() { return today; }, get book() { return book; }, get preferences() { return preferences; } };
}
