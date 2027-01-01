import { templates } from './templates.mjs';
import { training } from './training.mjs';
import { migrations } from './migration.mjs';
import { operations } from './operations.mjs';
import { readFileSync } from 'node:fs';
import { automations } from './automations.mjs';
import { linkedWork } from './work.mjs';

const layout = JSON.parse(readFileSync(new URL('./layout.json', import.meta.url), 'utf8'));
const grants = ({ id, name, block, view, ...calls }) => Object.values(calls);
const office = grants(layout.screens[0]), field = grants(layout.screens[1]);
const jobs = [
  { id: 'manager', name: 'Manager', says: 'Manage contacts, jobs, sales, custom fields and the team’s work history.', recipes: ['set-up-shop-phone', ...Object.values(migrations.batches), ...new Set([...office, ...field])] },
  { id: 'office', name: 'Office', says: 'Update contacts and sales, assign work, share private visit links and review customer replies.', recipes: ['set-up-shop-phone', ...office.filter((name) => !['set-desk-fields', 'read-desk-history', 'merge-desk-contacts'].includes(name))] },
  { id: 'field', name: 'Service worker', says: 'See assigned jobs, check in, add notes and files, collect signatures and finish visits offline.', recipes: ['set-up-shop-phone', ...field] },
  { id: 'wall', as: 'wall', name: 'Wall screen', says: 'Show the number of open jobs without any names or addresses.', recipes: ['count-open-desk-jobs'] },
];
const presets = [
  { id: 'personal', name: 'Personal Contact Log', help: 'Keep your contacts, calls and reminders together. Start with just your own phone.' },
  { id: 'sales', name: 'Sales Office', help: 'Follow enquiries from first contact to a decision and see what is due.' },
  { id: 'service', name: 'Home Services', help: 'Schedule work for a team, check the handover and follow progress in the field.' },
];
const practice = {
  label: 'Try a practice business', title: 'Choose a practice business',
  sessions: presets.map((p, i) => ({ title: p.name, preset: p.id, ...[
    {
      steps: [
        ['Contacts', 'A call from Robin', 'Robin needs the new opening hours. Record the call so you remember what you agreed.', ['Robin Lee', 'Call · 5 min'], 'Log the call'],
        ['Today', 'A promise to call back', 'Choose when to follow up.', ['Opening hours · Call Robin'], 'Remind me tomorrow', 'Call back today'],
      ],
      outcomes: [['Calendar', 'Tomorrow’s follow-up', 'The call stays on Robin’s timeline.', ['Tomorrow · Call Robin']], ['Today', 'Callback due today', 'The call stays on Robin’s timeline.', ['Today · Call Robin']]],
    },
    {
      steps: [
        ['Sales', 'An enquiry from Hazel', 'Hazel wants a price for a spring cleanup.', ['Hazel · New enquiry'], 'Record $450 offer'],
        ['Sales', 'Hazel calls back', 'Save the outcome in the pipeline.', ['Spring cleanup · $450'], 'Mark won', 'Mark lost'],
      ],
      outcomes: [['Reports', 'A new sale', 'The offer leaves the open pipeline.', ['Won · $450']], ['Reports', 'Offer declined', 'The outcome stays on the timeline.', ['Lost · $450']]],
    },
    {
      steps: [
        ['Office', 'Morgan needs a service visit', 'Schedule the job and give it to a worker.', ['Pending · Filter change'], 'Assign to Alex'],
        ['Alex', 'The job appears on the phone', 'Alex opens the directions and arrives.', ['10 am · Morgan', 'Use side entrance'], 'Start job'],
        ['Alex', 'Record the work', 'The office sees the progress. Leave a note about the filter.', ['Working · Filter change'], 'Complete job', 'Keep working'],
      ],
      outcomes: [['Office', 'Visit complete', 'Morgan’s timeline has the finished job.', ['Completed · Alex']], ['Office', 'Still in progress', 'The office can see the work is ongoing.', ['Working · Alex']]],
    },
  ][i], explain: ['One contact can have several activities.', 'The owner decides who can work in the office and who can see assigned jobs.', 'Choose your starting view in setup.'] })),
};
export default {
  transfer: {
    notes: 'Use the same address book for repeat vendor exports. Review the loss report before approving. Open Saved imports to check results. Keep attachments and original exports separately.',
    files: [{ title: 'Contacts and history', role: 'Manager', screen: 'office',
      steps: 'Choose Import from a file. Select your old service or Contact log files for linked history. Check the source totals and matching IDs.',
      limit: 'For a list of up to 200 contacts, choose Other spreadsheet. Check possible duplicates before adding anyone.' }],
  },
  training, templates,
  operations,
  automations, migrations,
  extras: [{
    recipe: 'import-hubspot-contacts', with: ['import-hubspot-notes'], name: 'Use a connected HubSpot account', jobs: ['manager'],
    pack: 'customer-desk-hubspot',
    connection: { pack: 'customer-desk-hubspot', name: 'Customer Desk for HubSpot', slot: 'hubspot', service: 'HubSpot' },
    needs: 'File imports are already included. Only turn this on to read active contacts and notes directly from a HubSpot account connected in Recued. Managers review the import first. Nothing is written to HubSpot.',
  }, ...linkedWork, {
    recipe: 'receive-prospects', localOnly: true, jobs: ['manager'], name: 'Prospects from Marketing Desk',
    needs: 'Managers can review kept companies in a 24-hour inbox or by private code. They must confirm each handoff. Office staff can read saved activities and follow-ups. This grants no campaign access and sends no messages.',
  }],
  prospects: { prepare: 'Prepare quotation', role: 'manager', permission: 'receive-prospects', screen: 'office',
    read: 'read-customer-desk', create: 'add-desk-contact', add: 'add-desk-entry', edit: 'edit-desk-entry' },
  name: 'Customer Desk', pack: 'customer-desk', pathWord: 'customers',
  for: 'A personal contact log, a sales office or a team that schedules and completes jobs at customer sites.',
  asks: [{ recipe: 'daily-desk-briefing', daily: '07:00', why: 'Receive a morning count of overdue follow-ups, waiting visits and unassigned jobs without customer names.' }],
  jobs, intro: { practice, presets, options: [], sheets: [], reference: 'Open the staff app as a manager and choose Import from a file in Contacts. You only need the export from your old app.' },
  start: {
    async check({ plan, can }) {
      return [
        ['Access to the register', await can('read-customer-desk', 'manager'), 'Make a manager code.', 'people'],
        plan.preset === 'service' && ['Service worker access', await can('read-assigned-jobs', 'field'), 'Give each worker a personal code.', 'people'],
      ];
    },
  },
};
