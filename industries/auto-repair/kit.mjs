import { customerAccess } from '../customer-records/access.mjs';
import { templates } from './templates.mjs';
import { training } from './training.mjs';
import { operations } from './operations.mjs';
/** What the setup page knows of this industry: who it is for, who works there and what each may do, and what the shop fills in once
 *  the app runs. The packs know nothing of it. */
import { intro, staffTools, start } from './start.mjs';
import { MESSAGES, NEW_SERVICE, RATES, TIMES } from './usual.mjs';

/** A price as people write it, and the day on this computer, which is the shop's. */
const price = (value) => Number(value).toFixed(2), today = () => { const now = new Date(); return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-'); };
/** Invoices in the service the shop keeps its books in. Each is an add-on to this industry's pack, and Recued's own pack for that service signs in and makes the calls.
 *  `known`: where the names come from that the owner chooses from. A question it has `null` for is one that this company has no answer to, so it is not asked. */
const booksIn = ({ service, at, core, of }) => { const id = service.toLowerCase(); return {
  recipe: `make-invoice-${id}`, name: `Invoices in ${service}`, jobs: ['front-desk'], pack: `auto-repair-${id}`, brings: { [`accounting-${id}`]: { name: core, publisher: 'recued-core', needs: ['install_bulk_pack', 'mail_send'], along: ['Email / Outbox Pack'] } }, connection: { pack: `accounting-${id}`, name: core, slot: id, service },
  needs: `Once a car is ready, the front desk makes its invoice with one tap, from the lines the driver said yes to. ${service} works out the tax. It needs ${service} connected in your Recued, through an app of your own at ${at}. ${service} gets whom the invoice is for, the driver’s email, the car, its number plate, and each line with its price. Nothing is sent to the driver.`,
  ask: { recipe: `set-up-${id}-invoices`, saved: { entity: 'books', id: 'shop' }, usual: { days: 0 }, known: { recipe: `list-${id}-choices`, of } },
}; };
const MECHANIC = ['set-up-shop-phone', 'see-cars', 'see-car', 'save-check', 'save-line', 'move-car', 'add-car-picture'];

export default {
  transfer: {
    notes: 'Set shop rates before moving prices. The customer list fills new forms. It does not create bookings or bring over old repair jobs.',
    files: [{ title: 'Customers and vehicles', role: 'Front desk', screen: 'receive',
      steps: 'Choose Import customers & vehicles on Receive a car. Compare the new list with this device by plate or customer details.',
      limit: 'Up to 5,000 rows. Keep the list only on a private device. Replacing it keeps one previous copy for undo.' }],
  },
  training, templates,
  operations,
  pathWord: 'repair',
  lineTaxes: { work: 'work_tax', part: 'parts_tax' },
  intro, staffTools, start,
  name: 'Auto Repair', pack: 'auto-repair',
  for: 'A garage that repairs its customers’ cars, with people at a front desk and in the workshop.',
  /** The first is for whoever sets the app up, so it can do all the work there is. */
  jobs: [
    { id: 'front-desk', name: 'Front desk', says: 'Books cars in, receives them, sends quotations, writes down answers, adds your own invoices, hands cars over and writes to drivers. Can do all a mechanic can.',
      recipes: [...MECHANIC, 'see-free-times', 'see-bookings', 'see-booking', 'book-car', 'change-booking', 'notice-booking', 'end-booking', 'receive-booked-car', 'receive-car', 'set-car-tax', 'send-quotation', 'record-answer', 'hand-over-car', 'correct-car', 'cancel-visit', 'save-own-invoice', 'change-car-picture', 'see-who-to-contact', 'see-message', 'note-contact'] },
    { id: 'mechanic', name: 'Mechanic', says: 'Goes through the checks, takes pictures, adds work and parts, and moves cars on.', recipes: MECHANIC },
    { id: 'wall', name: 'Wall screen', as: 'wall', says: 'Shows the board, and can change nothing.', recipes: ['see-cars'] },
  ],
  /** Not part of the first press: each needs something that only the owner can connect to Recued. */
  extras: [
    { recipe: 'put-in-customer-words', name: 'An AI puts the work into the driver’s words', jobs: ['front-desk'], needs: 'It needs an AI connected in Recued. For each line without words, that AI gets the work, the check it came from, the reading and the mechanic’s note. It gets no name, no number plate and no price.' },
    { recipe: 'email-quotation', with: ['email-message'], name: 'Send quotations and messages by email', jobs: ['front-desk'], also: ['data.mail'], needs: 'It needs a mailbox in Recued that can send, chosen in “Your repair shop’s rates”.' },
    { recipe: 'email-invoice', name: 'Send your own invoices as files by email', jobs: ['front-desk'], pack: 'auto-repair-email', also: ['data.mail', 'data.file'], fetches: 'check-invoice-files', needs: 'The photo or PDF of an invoice you wrote yourself then goes out in the email itself, so nobody needs your customers’ page to open it. It needs a mailbox in Recued that can send, chosen in “Your repair shop’s rates”. Recued fetches each file from this app, and keeps a copy under Data → Files. An email carries up to 6 pages and 7 MB.' },
    booksIn({ service: 'QuickBooks', at: 'Intuit', core: 'Accounting & Bookkeeping - QuickBooks Online', of: { work_item: 'items', part_item: 'items', tax_code: 'codes', parts_tax_code: 'line_codes', no_tax_code: 'line_codes' } }),
    booksIn({ service: 'Xero', at: 'Xero', core: 'Accounting & Bookkeeping - Xero', of: { organisation: 'organisations', work_account: 'accounts', part_account: 'accounts', tax_rate: 'rates', parts_tax_rate: 'rates' } }),
    customerAccess('visit', 'front-desk', { name: 'customer_name', mobile: 'customer_phone', email: 'customer_email' },
      ['receive', 'book'], ['booking', 'car'], 'Bookings and visits keep the details agreed at the time.'),
  ],
  /** With these the front desk can book cars in from the first day. Drivers see nothing of them until their page has an address. */
  first: [{ recipe: 'set-booking-times', saved: { entity: 'hours', id: 'shop' }, values: {} }],
  starts: `Cars can be booked in from Monday to Friday at ${TIMES.weekdays}, up to ${TIMES.a_day} a day, for five services. Change all of that to what your shop does. Drivers can book by themselves once their page has an address.`,
  /** Each is a form on the setup page: the recipe's own fields. With `daily` it is a switch instead, for a recipe that then runs by itself once a day. The
   *  time is what the owner sees first, and can change. */
  asks: [
    { recipe: 'set-repair-shop-rates', saved: { entity: 'rates', id: 'shop' }, usual: RATES, before: 'the first booking or quotation', why: 'Nobody can add work or parts before this is filled in: every price is worked out from it. Drivers see the shop’s name and phone number where they book and on their own page.' },
    { recipe: 'set-booking-times', saved: { entity: 'hours', id: 'shop' }, usual: TIMES, why: 'When a car can be brought in, and how many at a time. Drivers and the front desk book from the same places.' },
    { recipe: 'save-booking-service', usual: NEW_SERVICE, why: 'The work drivers choose from, with a price where you have one. A price needs your rates first.',
      list: { entity: 'service', sort: '_record.created_at', as: 'service', add: 'Add a service', none: 'There are none yet. Drivers write in their own words what is wrong.',
        row: (one) => ({ name: one.name, says: [one.off === true ? 'Not offered any more' : one.price && `${one.price_from === true ? 'From ' : ''}${price(one.price)}`, one.a_day && `At most ${one.a_day} a day`, one.until && `Until ${one.until}`, one.asks_first === true && 'You confirm it first'].filter(Boolean).join(' · ') }) } },
    { recipe: 'close-days', name: 'Days you are closed', fields: ['from', 'to', 'why'], why: 'Holidays, or a day somebody is ill. Nobody can book on them.', says: ({ 'Cars still booked on them': cars }) => (Number(cars) > 0 ? `Cars that stay booked on these days: ${cars}. Call their drivers.` : ''),
      list: { entity: 'day', filters: () => ({ closed: true, day: { op: 'gte', value: today() } }), sort: 'day', add: 'Close a day', none: 'No day is closed.', row: ({ day, why }) => ({ name: day, says: why }), undo: { name: 'Open again', values: ({ day }) => ({ from: day, open: true }) } } },
    { recipe: 'set-driver-messages', saved: { entity: 'wording', id: 'shop' }, usual: MESSAGES, why: 'What your people send from the list “To contact”: when a car is ready, before a booking, and after a visit. Each message is sent by a person, never by itself.', says: ({ 'Want no offers': them }) => (them ? `These want no offers: ${them}.` : '') },
    { recipe: 'tell-me-each-morning', daily: '07:00', why: 'How your day stands: how many cars come in, and what waits, is late or is ready. One notification, on the days you take cars in.' },
  ],
};
