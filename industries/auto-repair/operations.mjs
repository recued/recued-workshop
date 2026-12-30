import { isDay, today } from '../../app/page/format.js';

const stages = { received: 'Received', inspected: 'Inspected', quoted: 'Quoted', approved: 'Approved', ready: 'Ready' };
export const operations = {
  manage: 'receive-car', access: ['see-cars', 'see-who-to-contact'],
  dashboard: [
    { board: 'cars', label: 'Workshop board', action: 'View visits', metrics: rows => [
      ['Open visits', rows.length],
      ['Past promise', rows.filter(r => r.flags.includes('overdue')).length, 'Review the dates you promised and update the drivers.', 1],
      ['Awaiting approval', rows.filter(r => r.flags.includes('unanswered')).length, 'Check which drivers still need to respond.', 3],
      ['Ready for collection', rows.filter(r => r.stage === 'ready').length, 'Arrange collection with the drivers.', 3],
    ] },
    { board: 'contact', label: 'Contact board', action: 'View contact list', metrics: rows => [
      ['Still to contact', rows.filter(r => !r.closed).length, 'Check who needs a reminder or a call.', 4],
    ] },
  ],
  sources: {
    cars: {
      read: 'see-cars', opens: 'car', tools: { parts: true, load: 'Technician workload', time: 'Repair estimate in minutes' },
      messages: [{ id: 'update', name: 'Service update', text: 'An update on {item}. The current stage is {stage}. Please contact our front desk with any questions.' }], label: 'Workshop', stages: { ...stages, unanswered: 'With the driver', overdue: 'Past promise' },
      computed: (plan) => ({ base3: (plan?.parts || []).filter((p) => p.state === 'ordered').map((p) => p.name).join(', ') }),
      fields: ['VIN', 'Warranty', 'Insurance', 'Parts on order'], age: 'Time since last change',
      rows: ({ rows }, now) => rows.map((r) => {
        const late = isDay(r.promised) && r.stage !== 'ready' && r.promised < today(new Date(now));
        return { id: r.id, title: r.plate || r.car || 'Visit', detail: r.car, stage: r.stage, revision: r.revision, work: true,
          since: Number(r.changed || r.since), flags: [r.waiting && 'unanswered', late && 'overdue'].filter(Boolean),
          attention: late ? 'Past promise' : r.waiting ? 'Awaiting approval' : r.stage === 'ready' ? 'Ready to collect' : r.question || '' };
      }),
      templates: [
        { name: 'Quotation unanswered', stage: 'unanswered', clock: 'since', wait: 2, unit: 'business', message: 'Check with the driver about {item}' },
        { name: 'Delayed parts', field: 'base3', op: 'has', wait: 3, unit: 'business', message: 'Check the parts order for {item}', escalate: 1 },
        { name: 'Vehicle not collected', stage: 'ready', clock: 'since', wait: 1, unit: 'business', message: 'Check collection of {item}' },
        { name: 'Overdue repairs', stage: 'overdue', message: 'Review the promised time for {item}' },
      ],
    },
    contact: {
      read: 'see-who-to-contact', opens: 'message', messages: [{ id: 'service', name: 'Service reminder', text: 'It is time to arrange your next service. Please contact us to choose a convenient time.' }], label: 'To contact',
      stages: { due: 'Next service', quotation: 'No answer yet', ready: 'Collection', tomorrow: 'Next booking', done: 'Contacted' },
      fields: ['Preferred contact time'],
      rows: ({ rows }) => rows.map((r) => ({ id: r.id, title: r.title || r.car || 'Contact', detail: r.what,
        stage: r.stage, revision: r.revision, since: Number(r.since), work: r.stage !== 'done', closed: r.stage === 'done', attention: r.stage !== 'done' ? r.what || 'Follow up' : '' })),
      templates: [{ name: 'Upcoming maintenance', stage: 'due', message: 'Prepare a service reminder for {item}' }],
    },
  },
  events: Object.fromEntries(Object.entries({
    'receive-car': 'Received', 'receive-booked-car': 'Checked in', 'book-car': 'Booking made', 'change-booking': 'Booking changed',
    'move-car': 'Changed stage', 'save-check': 'Inspection updated',
    'send-quotation': 'Shared quotation', 'record-answer': 'Recorded decision', 'save-line': 'Updated work', 'add-car-picture': 'Attached picture',
    'hand-over-car': 'Handed over', 'cancel-visit': 'Cancelled visit', 'note-contact': 'Recorded contact',
  }).map(([recipe, label]) => [recipe, [recipe === 'note-contact' ? 'contact' : 'cars', label, recipe === 'hand-over-car' ? 'finished' : '']])),
};
