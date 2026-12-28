import { overdue } from '../../app/page/blocks/register-model.js';

export const operations = {
  manage: 'set-desk-fields',
  sources: { office: {
    read: 'read-customer-desk', label: 'Office', register: true, fields: [], stages: {},
    rows: ({ items }, now) => items.filter((r) => !r.archived).map((r) => ({
      id: r.id, stage: r.state, title: r.subject, revision: r._record.revision, since: r._record.updated_at,
      attention: overdue(r, now) ? 'Follow-up overdue' : '',
    })),
  } },
  events: {
    'add-desk-entry': ['office', 'Created work'], 'edit-desk-entry': ['office', 'Updated work'], 'note-desk-entry': ['office', 'Added note'],
    'report-desk-progress': ['office', 'Updated visit'], 'report-job-progress': ['office', 'Reported progress'],
  },
};
