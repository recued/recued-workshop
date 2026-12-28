const stages = { waiting: 'Waiting', called: 'Called', skipped: 'Set aside' };
export const operations = {
  manage: 'give-queue-number', access: ['see-waiting-line'],
  sources: {
    line: {
      read: 'see-waiting-line', opens: 'ticket', stages, label: 'Service line', age: 'Time since arrival',
      fields: ['Department', 'Service requirements'], group: 'Line',
      rows: ({ rows }, now) => rows.map((r) => ({
        id: r.id, stage: r.stage, title: r.number, detail: [r.queue, r.counter].filter(Boolean).join(' · '),
        group: r.queue, since: Number(r.since), revision: r.revision,
        attention: r.stage === 'skipped' ? 'Check set-aside number' : r.stage === 'waiting' && now - r.since >= 1200000 ? 'Waiting 20 minutes' : '',
      })),
      templates: [
        { name: 'Long wait', stage: 'waiting', clock: 'since', wait: 20, message: 'Check on {item}' },
        { name: 'Open another counter', stage: 'waiting', count: 11, grouped: true, message: 'Consider another counter for {group} · {count} waiting' },
        { name: 'Repeatedly set aside', stage: 'skipped', times: 2, message: 'Review {item} before calling again' },
        { name: 'Closing report', daily: true, message: 'Review today’s service and hand over open numbers' },
      ],
    },
  },
  events: {
    'give-queue-number': ['line', 'Gave a number', 'start'], 'call-next-number': ['line', 'Called next', 'called'],
    'finish-queue-number': ['line', 'Finished service', 'finished'], 'pass-queue-number': ['line', 'Set aside', 'repeat'],
    'put-queue-number-back': ['line', 'Returned to the line'],
  },
};
