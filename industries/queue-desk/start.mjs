const practice = {
  title: 'Practice at the desk', label: 'Try a practice queue',
  steps: [
    ['Front desk', 'Welcome the first visitor', 'General and Counter 1 are ready on the first day. Give the first visitor a number.', ['General · 0 waiting', 'Counter 1 · Free'], 'Give A-1'],
    ['Front desk', 'A second visitor arrives', 'Give them the next number in the same line.', ['General · 1 waiting', 'Next in line · A-1'], 'Give A-2'],
    ['Counter 1', 'Call the next visitor', 'A-1 came first. Call them and watch what appears on the wall.', ['Waiting · A-1, A-2', 'Counter 1 · Free'], 'Call A-1 to Counter 1'],
    ['Wall screen', 'Now calling', 'Visitors see the number and where to go. The staff view keeps track of who is still waiting.', ['A-1 → Counter 1'], 'Return to Counter 1'],
    ['Counter 1', 'Did A-1 arrive?', 'Finish helping the visitor or set the number aside if nobody answered.', ['Called · A-1', 'Still waiting · A-2'], 'Finish serving A-1', 'Set A-1 aside'],
  ],
  outcomes: [
    ['Staff board', 'Counter 1 is free', 'The wall stops calling A-1. A-2 is next.', ['Finished · A-1', 'Waiting · A-2']],
    ['Staff board', 'A-1 is set aside', 'You can put A-1 back if the visitor returns. A-2 is next.', ['Set aside · A-1', 'Waiting · A-2']],
  ],
  explain: [
    'Recued records who is waiting, when each number was taken and which counter called it.',
    'A staff member decides when to call, finish or set a number aside.',
    'The front desk gives numbers. Counter staff serve people. The read-only wall shows calls without visitor names.',
    'Add lines and counters in Setup. The staff board and wall update when someone calls a number.',
  ],
};

export const intro = {
  practice,
  presets: [
    { id: 'single', name: 'Single counter', help: 'Use General and Counter 1. The owner can handle both jobs.' },
    { id: 'multiple', name: 'Multiple counters', help: 'Set up another counter and give each operator their own access.' },
    { id: 'services', name: 'Multiple services', help: 'Give each service its own line and letter.' },
  ],
  options: [{ id: 'wall', name: 'Show calls on a wall screen' }],
  sheets: [
    { id: 'lines', name: 'Service lines', columns: ['Name', 'Code'], example: ['Collections', 'B'], help: 'One name and one unused letter per line. Existing lines keep their numbers.' },
    { id: 'places', name: 'Counters', columns: ['Name'], example: ['Counter 2'], help: 'Use the name visitors will see on the wall.' },
  ],
};

export const staffTools = {
  summary: { from: 'see-waiting-line', items: [
    { name: 'Waiting', stage: 'waiting' },
    { name: 'Longest wait', stage: 'waiting', oldest: 'since' },
    { name: 'Set aside', stage: 'skipped' },
  ] },
};

const entity = (name) => ({ publisher: 'recued-core', pack: 'queue-desk', entity: name });
export const start = {
  async check({ all, plan, can }) {
    const lines = (await all(entity('queue'))).filter((q) => q.status === 'open');
    const counters = (await all(entity('counter'))).filter((c) => c.status === 'open');
    const multiple = plan.preset === 'multiple', services = plan.preset === 'services';
    return [
      [`Open lines · ${lines.length}`, lines.length >= (services ? 2 : 1), services ? 'Open at least two lines with distinct letters.' : 'Add a line for visitors.', 'add-queue-service'],
      [`Open counters · ${counters.length}`, counters.length >= (multiple ? 2 : 1), multiple ? 'Add a second counter.' : 'Open your first counter.', 'add-service-counter'],
      ['Front desk access', await can('give-queue-number', 'front-desk'), 'Make a front desk code so someone can give numbers.', 'people'],
      multiple && ['Counter staff', await can('call-next-number', null, Math.max(2, counters.length)), 'Give each operator a separate code.', 'people'],
      plan.options.includes('wall') && ['Wall screen access', await can('now-calling', 'wall'), 'Make a wall code and open it on the display.', 'people'],
    ];
  },
  async undoImport({ receipt, all, trash }) {
    const tickets = await all(entity('ticket'));
    const reference = receipt.entity + '/' + receipt.id;
    if (tickets.some((t) => (receipt.line ? t.queue_ref : t.counter_ref) === reference)) return 'Already used. Keep this setting.';
    if (receipt.line && (await all(entity('counter'))).some((c) => c.serves_queue_ref === reference)) return 'A counter uses this line.';
    await trash();
  },
  async prepare({ all, id, normal, kit }) {
    const line = id === 'lines', existing = await all(entity(line ? 'queue' : 'counter'));
    const recipe = line ? 'add-queue-service' : 'add-service-counter';
    const { fill } = kit.asks.find((a) => a.recipe === recipe);
    return ([name, letter]) => {
      const code = letter?.toUpperCase(), values = { name, ...(line && { code }), ...fill({ name }) };
      const target = values.queue_id ?? values.counter_id;
      const validCode = line && /^[A-Z]$/.test(code);
      const keys = [...(target ? ['id/' + target] : []), ...(name ? ['name/' + normal(name)] : []), ...(validCode ? ['code/' + code] : [])];
      if (!name || name.length > 80 || !target || (line && !validCode)) return { keys, error: line ? 'Use a name and one letter, A to Z.' : 'Use a distinct name.' };
      const matches = existing.filter((r) => r.id === target || normal(r.name) === normal(name) || (line && normal(r.code) === normal(code)));
      if (matches.length) {
        const [prior] = matches;
        if (matches.length === 1 && prior.status === 'open' && normal(prior.name) === normal(name) && (!line || normal(prior.code) === normal(code)))
          return { keys, kind: 'same', error: 'Already open with these settings.' };
        return { keys, kind: 'conflict', error: line ? 'Name or letter in use. Check the existing lines.' : 'Check the existing counter with this name.' };
      }
      return { keys, label: line ? 'Add line' : 'Add counter', recipe, values,
        receipt: { ...entity(line ? 'queue' : 'counter'), id: target, name, line } };
    };
  },
};
