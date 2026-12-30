import { attention } from '../../app/page/blocks/register-work.js';
import { finished, prepare, due, stages } from '../../app/page/blocks/register-model.js';

const current = { archived: { op: 'ne', value: true } };

export const operations = {
  manage: 'set-desk-fields',
  dashboard: [
    { screen: 'office', tab: 'Jobs', label: 'Service jobs', entity: 'entry', group: 'state', filters: { ...current, kind: 'job' },
      metrics: count => [
        ['Open jobs', count(...stages.job.filter(state => !finished({ state })))],
        ['Pending', count('Pending'), 'Review new jobs and assign the next visit.', 2],
        ['Waiting for parts', count('Waiting for parts'), 'Check availability and update the visit plan.', 3],
        ['Waiting for a reply', count('Waiting for customer', 'Waiting for approval'), 'Follow up with the customer before scheduling more work.', 3],
      ] },
    { screen: 'office', tab: 'Follow-ups', label: 'Reminders', entity: 'entry', group: 'state', filters: { ...current, kind: 'reminder' },
      metrics: count => [['Open reminders', count('Open'), 'Review the due dates and plan the next calls.', 4]] },
    { screen: 'office', tab: 'Sales', label: 'Sales', entity: 'entry', group: 'state', filters: { ...current, kind: 'sale' },
      metrics: count => [['Open sales', count('Enquiry', 'Quoted')]] },
  ],
  sources: { office: {
    read: 'read-customer-desk', label: 'Office', register: true, messages: [{ id: 'visit', name: 'Visit confirmation', text: 'Please confirm the agreed time for {item}. If you need another time, contact our office.' }], fields: [], stages: {},
    rows: (answer, now) => prepare(answer).items.filter((r) => !r.archived).map((r) => ({
      id: r.id, stage: r.state, title: r.subject, revision: r._record.revision, since: r._record.updated_at,
      assigned: r.assignee, native: true, closed: finished(r) || (r.kind === 'log' && !due(r) && !r.data.awaiting),
      work: !finished(r) && (r.kind !== 'log' || !!due(r) || !!r.data.awaiting), when: [r.kind === 'job' && r.when_at, due(r)].filter(Boolean).map((v) => Date.parse(v)).sort((a, b) => a - b)[0],
      attention: attention(r, now).join(' · '),
    })),
  } },
  events: {
    'add-desk-contact': ['office', 'Added contact'], 'edit-desk-contact': ['office', 'Updated contact'],
    'add-desk-entry': ['office', 'Created work'], 'edit-desk-entry': ['office', 'Updated work'], 'note-desk-entry': ['office', 'Added note'],
    'report-desk-progress': ['office', 'Updated visit'], 'report-job-progress': ['office', 'Reported progress'],
  },
};
