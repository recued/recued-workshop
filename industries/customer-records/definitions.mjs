/** The direction and display fields of each customer record. Keys stay
 * stable across app upgrades. The same definitions build the recipes and
 * explain the independent role grants to the Workshop owner. */
import { RECUED } from '../../shared/parts.mjs';

export const directory = {
  id: 'customer', name: 'Customer directory', source: 'Customer Desk',
  fields: { name: 'Name', mobile: 'Mobile', email: 'Email' },
  access: 'Find all active customers, add a customer and link or unlink individual records.',
  private: 'Private notes, history, jobs and other apps’ links stay outside this directory.',
  requirement: 'Installs the Customer Desk pack if needed, including its notification permission.',
  retained: 'Existing links and details already saved in the app stay in place.',
};

export const sources = {
  visit: {
    app: 'Auto Repair', slug: 'auto-repair', version: 1, item: 'a booking or visit',
    fields: 'vehicle description, booking date and time, visit date and stage',
    view: { title: 'Vehicle', localTime: 'Booking date and time', at: 'Visit date', state: 'Stage' },
  },
  number: {
    app: 'Queue Desk', slug: 'queue-desk', publisher: RECUED, version: 6, item: 'a waiting number',
    fields: 'queue number, time and status',
    view: { title: 'Queue number', at: 'Time', state: 'Status' },
  },
  guest: {
    app: 'Event Photos', slug: 'event-photos', version: 2, item: 'an event guest',
    fields: 'event name, check-in time and whether check-in is open',
    view: { title: 'Event name', at: 'Check-in time', state: 'Check-in status' },
  },
};

export const summary = kind => ({
  id: 'linked-' + kind, name: 'Linked work from ' + sources[kind].app,
  source: sources[kind].app, fields: sources[kind].view,
  access: 'Read summaries of existing and future links on the customer’s contact page.',
  private: 'No access to the original app, private notes, contact details from its forms, photos or delivery links.',
  retained: 'Original records and their customer links stay in place.',
});
