import { attention } from '../../app/page/blocks/register-work.js';
import { finished, prepare, due } from '../../app/page/blocks/register-model.js';

export const operations = {
  manage: 'set-desk-fields',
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
    'add-desk-entry': ['office', 'Created work'], 'edit-desk-entry': ['office', 'Updated work'], 'note-desk-entry': ['office', 'Added note'],
    'report-desk-progress': ['office', 'Updated visit'], 'report-job-progress': ['office', 'Reported progress'],
  },
};
