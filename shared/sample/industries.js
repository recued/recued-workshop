export function marketing({ title, text, hint, info, card, stack, row, metrics, field, select, main, button,
  book, role, selection, go, switchTo, sample, refresh }) {
  const { companies, campaigns } = book;
  const reader = role === 'Reader';
  return { tabs: ['Companies', 'Results'], open(tab) {
    if (tab === 'Results') return stack(title('Recorded outcomes'), campaigns.map((name, i) => {
      const list = companies.filter(c => c.campaign === i);
      return card(title(name), metrics(Object.fromEntries(['Kept', 'In inbox', 'Conversation', 'Trial', 'Converted']
        .map(s => [s, list.filter(c => c.state === s).length]))), button('Open ' + name, () => go('Companies', i)));
    }), hint('Current stages only. A conversion is recorded separately from an invoice or payment.'));
    const update = (c, next, status) => { sample.decide(c, next); refresh(status); };
    return stack(card(title('Compare companies'),
      text(reader ? 'Read only. Switch to Reviewer to make a sample decision.' :
        'Keep a company, hand it to the office and accept it in Customer Desk. No messages go out.'),
      field('Campaign', select(campaigns.map((name, i) => [i, name]), selection, n => go('Companies', Number(n)))),
      hint('Fictional public observations. A signal alone cannot establish buying intent.')),
    card(companies.filter(c => c.campaign === selection).map(c =>
      info(c.name + ' · ' + c.state, [c.reason, c.source, c.observed, c.reviewer].filter(Boolean).join(' · '),
        !reader && c.state === 'Open' && [
          main('Keep ' + c.name, () => update(c, 'Kept', 'Kept. You can send this example to the sample inbox.')),
          button('Pass', () => update(c, 'Passed', 'Passed in this sample.'))],
        !reader && c.state === 'Kept' && main('Hand off to office', () => update(c, 'In inbox', 'Waiting for a manager to accept.')),
        !reader && c.state === 'In inbox' && main('Review in Customer Desk', () => switchTo('customer-desk', 'Manager', 'Inbox')),
        !reader && c.contact !== undefined && button('View contact', () => switchTo('customer-desk', 'Manager', 'Contact', c.contact))))),
    row(button('View results', () => go('Results'))));
  } };
}

export function reception({ title, text, info, stack, card, row, button, main, metrics, select, field, role,
  sample, book, refresh, switchTo }) {
  const { line } = book, called = line.filter(t => t.state === 'Called'), waiting = line.filter(t => t.state === 'Waiting');
  const number = () => {
    const value = 'A-' + (line.length + 1);
    line.push({ number: value, state: 'Waiting', desk: null });
    refresh('Your sample number is ' + value + '.');
  };
  return { tabs: ['Service'], open() {
    const board = card(title('Now serving'), called.length ? called.map(t => info(t.number, 'Counter ' + t.desk)) :
      text('No active calls.'), text(waiting.length + ' waiting'));
    if (role === 'Wall screen') return board;
    if (role === 'Visitor') {
      const last = line.at(-1);
      return stack(card(title('Take a number'), text('Latest · ' + last.number + ' · ' + last.state), main('Join the line', number)), board);
    }
    const desks = [1, 2, 3].slice(0, book.desks ?? 3);
    const counter = select(desks.map(n => [n, 'Counter ' + n]), desks.find(n => !called.some(t => t.desk === n)) ?? 1);
    return stack(metrics({ Waiting: waiting.length, Called: called.length, Finished: line.length - called.length - waiting.length }),
      card(title('Reception'), row(main('Give a number', number),
        button('View wall screen', () => switchTo('queue-desk', 'Wall screen'))),
      called.map(t => info('Counter ' + t.desk, 'Serving ' + t.number,
        button('Finish ' + t.number, () => { t.state = 'Finished'; refresh('Counter ' + t.desk + ' is free.'); }))),
      waiting.length ? row(field('Call to', counter), main('Call ' + waiting[0].number, () => {
        if (called.some(t => t.desk === Number(counter.value))) throw new Error('Finish the current visit at this counter first.');
        sample.call(Number(counter.value)); refresh('Called to Counter ' + counter.value + '. See the wall screen.');
      })) : text('No one is waiting.'), text(waiting.map(t => t.number).join(' · '))));
  } };
}

export function garage({ title, text, info, card, stack, field, money, input, main, button, role, sample, book,
  switchTo, go, selection, refresh }) {
  const { vehicles } = book;
  const driver = role === 'Driver', technician = role === 'Mechanic';
  return { tabs: driver ? ['Approval'] : technician ? ['Workshop'] : ['Workshop', 'Book a vehicle'], open(tab) {
    if (driver) {
      const v = vehicles[selection];
      const respond = state => { v.state = state; refresh('Reply recorded for the sample workshop.'); };
      return card(title(v.name + ' · ' + v.model), text(v.title + ' · CA$' + v.amount), text(v.state),
        v.state === 'Awaiting reply' && [main('Approve repair', () => respond('Approved')), button('Decline', () => respond('Declined'))],
        button('Return to front desk', () => switchTo('auto-repair', 'Front desk')));
    }
    if (tab === 'Book a vehicle') {
      const name = input(), model = input(), date = input(sample.today, { type: 'date' });
      return card(title('New booking'), field('Driver name', name), field('Vehicle', model), field('Booking day', date),
        main('Book visit', () => {
          if (!name.value.trim() || !model.value.trim() || !date.value) throw new Error('Fill in the name, vehicle and day.');
          vehicles.unshift({ name: name.value.trim(), model: model.value.trim(), date: date.value, plate: 'DEMO ' + (101 + vehicles.length),
            title: sample.preferences['auto-repair'].form?.service ?? 'Inspection',
            amount: sample.preferences['auto-repair'].form?.price ?? '95.00', state: 'Booked' });
          go('Workshop', 0, 'Booked. The mechanic can record the inspection now.');
        }));
    }
    return card(title('Workshop · ' + vehicles.length + ' vehicles'), vehicles.map((v, i) => {
      const amount = money(v.amount), work = input(v.title);
      const status = value => { v.state = value; refresh(v.model + ' · ' + v.state); };
      return info(v.model + ' · ' + v.plate, [v.name, v.date, v.state, v.mechanic].filter(Boolean).join(' · '),
        v.state === 'Booked' && [field('Inspection finding', work), main('Record inspection', () => {
          if (!work.value.trim()) throw new Error('Enter what you found.');
          v.title = work.value.trim(); status('Inspected');
        })],
        v.state === 'Inspected' && !technician && [field(v.title + ' · CAD', amount), main('Prepare quote', () => {
          v.amount = sample.price(amount.value); status('Awaiting reply');
        })],
        v.state === 'Awaiting reply' && !technician && button('View as driver', () => switchTo('auto-repair', 'Driver', 'Approval', i)),
        v.state === 'Approved' && main('Complete repair', () => status('Complete')));
    }));
  } };
}

export function photos({ h, title, text, stack, group, field, select, card, main, button, role, book, pictures, selection,
  go, switchTo, refresh }) {
  return { tabs: ['Galleries'], open() {
    const guest = book.guests[selection], viewing = role === 'Guest';
    const image = i => h('img', { src: pictures[i], alt: i ? 'Practice group photograph' : 'Practice portrait' });
    const options = pictures.map((_, i) => h('input', { type: 'checkbox', checked: guest.photos[i] }));
    return card(title(viewing ? 'Gallery for ' + guest.name : 'Review the sample album'),
      viewing ? [guest.released ? group(guest.photos.map((ok, i) => ok && image(i))) : text('No photos have been released for this guest.'),
        button('Return to review', () => switchTo('event-photos', 'Photographer', 'Galleries', selection))] : [
        text('Choose the photos for this fictional guest. Publishing here only changes their practice view.'),
        field('Guest', select(book.guests.map((g, i) => [i, g.name]), selection, i => go('Galleries', Number(i)))),
        group(pictures.map((_, i) => h('label', { class: 'lab-photo' }, image(i), stack(options[i], i ? 'Include group photo' : 'Include portrait')))),
        main('Approve sample gallery', () => {
          const selected = options.map(o => o.checked);
          if (!selected.some(Boolean)) throw new Error('Choose at least one photo for the gallery.');
          guest.released = true; guest.photos = selected; refresh('Gallery ready. Switch to the guest to check it.');
        }),
        guest.released && button('Withdraw gallery', () => { guest.released = false; refresh('Gallery withdrawn.'); }),
        button('View as guest', () => switchTo('event-photos', 'Guest', 'Galleries', selection))]);
  } };
}
