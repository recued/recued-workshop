const stages = { waiting: 'Waiting', called: 'Called', skipped: 'Set aside' };
export const operations = {
  manage: 'give-queue-number', access: ['see-waiting-line'],
  dashboard: [
    { board: 'line', label: 'Current service board', action: 'View service line', metrics: rows => [
      ['Waiting', rows.filter(r => r.stage === 'waiting').length],
      ['Called or being served', rows.filter(r => ['called', 'serving'].includes(r.stage)).length],
      ['Waiting 20 minutes or more', rows.filter(r => r.stage === 'waiting' && r.attention).length, 'Check the longest waits and consider opening another counter.', 1],
      ['Set aside', rows.filter(r => r.stage === 'skipped').length, 'Check whether anyone has returned before calling again.', 3],
    ] },
  ],
  sources: {
    line: {
      read: 'see-waiting-line', opens: 'ticket', tools: { waiting: true }, groupOf: (args, result) => result.number?.split('-')[0] || args.queue,
      messages: [{ id: 'waiting', name: 'Waiting update', text: 'Your number is {item}. Please check the live status link for updates.' }], stages, label: 'Service line', age: 'Time since arrival',
      fields: ['Department', 'Service requirements'], group: 'Line',
      rows: ({ rows }, now) => rows.map((r) => ({
        id: r.id, stage: r.stage, title: r.number, detail: [r.queue, r.counter].filter(Boolean).join(' · '),
        work: true, where: r.counter, paceGroup: r.number.split('-')[0], group: r.queue, since: Number(r.since), revision: r.revision,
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
