/** The rehearsal uses fictional data. Only settings, never the example, go to the owner APIs. */
const practice = {
  title: 'Practice at the garage', label: 'Try a practice repair',
  steps: [
    ['Front desk', 'A driver brings in a car', 'Sam reports a squeal when slowing down. Open a visit to pass the details to the workshop.', ['RX 204 · Blue hatchback', 'Sam Rivera · 42,800 km'], 'Receive the car'],
    ['Mechanic', 'Inspect the brakes', 'The front brake pads are worn. Mark them for replacement so the front desk can price the work.', ['RX 204 · In the workshop', 'Front pads · 2 mm left'], 'Record worn brakes'],
    ['Front desk', 'Prepare the quotation', 'Check the work and parts. Sam decides whether the repair goes ahead.', ['Front brake pads · $160', 'Labour · $120', 'Total · $280'], 'Share $280 quotation'],
    ['Workshop board', 'Waiting for Sam', 'The team can see that the work is waiting for an answer.', ['RX 204 · Awaiting approval', '$280 · Front brakes'], 'Switch to driver’s view'],
    ['Driver’s view', 'Sam’s quotation', 'Choose what Sam would like the garage to do. Your answer changes the workshop board.', ['Replace front brake pads', 'Parts and labour · $280'], 'Approve $280', 'Decline this work'],
  ],
  outcomes: [
    ['Workshop board', 'Sam approved the repair', 'The mechanic can now start the agreed work.', ['RX 204 · Approved', 'Front brakes · $280 agreed']],
    ['Workshop board', 'Sam declined the repair', 'The team can see the decision. This work stays out of the agreed total.', ['RX 204 · Declined', '$0 agreed']],
  ],
  explain: [
    'Recued keeps the visit, inspection, quotation and answer together.',
    'The driver chooses which work to approve. The front desk can also record an answer given by phone.',
    'Mechanics can record checks. Front desk staff can send quotations. A wall screen only shows the board.',
    'Change services, prices and messages in Setup, or turn on a morning summary.',
  ],
};

export const intro = {
  practice,
  presets: [
    { id: 'small', name: 'Small garage', help: 'Take bookings and record answers at the front desk.' },
    { id: 'full', name: 'Full-service workshop', help: 'Give mechanics their own access and show the board on a wall.' },
    { id: 'online', name: 'Online bookings', help: 'Let drivers choose a time and open a private quotation link.' },
  ],
  options: [{ id: 'mail', name: 'Send quotations by email' }],
  sheets: [{ id: 'prices', name: 'Service prices', undo: 'A new service will be turned off. For an updated price the previous price will be restored.', columns: ['Service', 'Price'], example: ['Brake inspection', '45.00'], help: 'Set your rates first. An exact service name updates its price. New names add bookable services.' }],
  reference: 'On Book a car in or Receive a car, use “Import customers & vehicles” to fill in details from a spreadsheet.',
};

export const staffTools = {
  summary: { from: 'see-cars', items: [
    { name: 'Awaiting approval', flag: 'waiting' },
    { name: 'Overdue work', due: 'promised', except: 'ready' },
    { name: 'Ready to collect', stage: 'ready' },
  ] },
  reference: {
    runs: ['receive-car', 'book-car'], name: 'Import customers & vehicles',
    columns: ['Customer', 'Phone', 'Email', 'Plate', 'Car'], fields: ['customer_name', 'customer_phone', 'customer_email', 'plate', 'car'],
    aliases: [['name', 'customer name', 'driver'], ['customer phone', 'telephone'], ['customer email'], ['number plate', 'registration'], ['vehicle', 'model']],
    example: ['Sam Rivera', '012345678', 'sam@example.com', 'RX 204', 'Blue hatchback'],
    help: 'Include a customer name or a plate in each row. Format phone numbers and plates as text. Pick a row to fill the form. Check it before saving.',
  },
};

const ratesOf = { entity: 'rates', id: 'shop' };
export const start = {
  async check({ one, all, plan, can, extras, customer }) {
    const rates = await one(ratesOf), times = await one({ entity: 'hours', id: 'shop' });
    const services = (await all({ entity: 'service' })).filter((item) => !item.off);
    const online = plan.preset === 'online', full = plan.preset === 'full';
    const hasTimes = [times?.weekdays, times?.saturday, times?.sunday].some(Boolean);
    return [
      ['Shop rates', Number(rates?.hourly_rate) > 0 && !!rates?.currency, 'Set the hourly rate, currency and tax.', 'set-repair-shop-rates'],
      ['Booking hours', hasTimes && (!online || times.online === true), online ? 'Choose times and turn on online booking.' : 'Offer at least one time.', 'set-booking-times'],
      [`Bookable services · ${services.length}`, services.length > 0, 'Add the first service.', 'save-booking-service'],
      full && ['Mechanic access', await can('save-check', 'mechanic'), 'Give a mechanic their own code.', 'people'],
      full && ['Workshop board', await can('see-cars', 'wall'), 'Make a code for the wall screen.', 'people'],
      online && ['Driver links', await customer(), 'Set the customers’ address and check it from a phone off Wi-Fi.', 'address'],
      plan.options.includes('mail') && ['Outgoing mailbox', !!rates?.mailbox, 'Choose a connected mailbox in your rates.', 'set-repair-shop-rates'],
      plan.options.includes('mail') && ['Email permission', extras.includes('email-quotation') && await can('email-quotation', 'front-desk'), 'Review email access before turning it on.', 'email-quotation'],
    ];
  },
  async undoImport({ receipt, run }) {
    await run('save-booking-service', { service: receipt.id, name: receipt.name,
      ...(receipt.added ? { off: true } : receipt.price === '' ? { clear: ['price'] } : { price: Number(receipt.price) }) });
  },
  async prepare({ all, one, normal }) {
    const rates = await one(ratesOf);
    const services = await all({ entity: 'service' });
    return ([name, amount]) => {
      const keys = [normal(name)], price = Number(amount);
      if (!rates?.currency) return { error: 'Set your rates first.' };
      if (!name || name.length > 100 || !/^\d{1,9}(?:\.\d{1,2})?$/.test(amount) || price <= 0) return { keys: name ? keys : [], error: 'Give a name and a positive price such as 45.50.' };
      const matches = services.filter((s) => normal(s.name) === normal(name));
      if (matches.length > 1) return { keys, kind: 'conflict', error: 'More than one service has this name.' };
      const [found] = matches;
      if (found?.off) return { keys, kind: 'conflict', error: 'This service is no longer offered. Review it in settings.' };
      if (found && Number(found.price) === price) return { keys, kind: 'same', error: 'Price already matches.' };
      const before = found ? `Update from ${found.price || 'no price'}` : 'Add';
      return { keys, label: `${before} → ${rates.currency} ${price.toFixed(2)}${found?.price_from ? ' (starting price)' : ''}`,
        kind: found ? 'update' : 'add', version: [found?._record?.revision, rates._record?.revision], recipe: 'save-booking-service',
        receipt: { entity: 'service', id: found?.id, name: found?.name ?? name, price: found?.price ?? '', expectedPrice: price, added: !found },
        values: { name: found?.name ?? name, price, ...(found && { service: found.id }) } };
    };
  },
};
