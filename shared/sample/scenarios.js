/** Fixed menus only. No real business data is needed to build an example. */
export const teams = [['solo', 'Just me'], ['small', '2–5 people'], ['large', '6 or more people']];
export const trades = [
  { key: 'field', id: 'customer-desk', name: 'Cedar Plumbing', title: 'I run a service business',
    term: 'Household', service: 'Tap replacement', price: '145', tasks: [
      ['Schedule a visit', 'Jobs', 'Open a pending visit, assign it and switch roles to finish it.'],
      ['Get a price approved', 'Quotations', 'Try a customer reply, then schedule the approved work.']] },
  { key: 'contacts', id: 'customer-desk', name: 'Alder Consulting', title: 'I manage customer relationships',
    term: 'Client', service: 'Planning session', price: '200', tasks: [
      ['Stay on top of callbacks', 'Today', 'Open a call that is due and log your conversation.'],
      ['Follow an enquiry', 'Inbox', 'Accept the waiting prospect and add a follow-up.']] },
  { key: 'workshop', id: 'auto-repair', name: 'Riverside Motors', title: 'I repair vehicles',
    term: 'Motorist', service: 'Safety inspection', price: '95', tasks: [
      ['Book a vehicle', 'Book a vehicle', 'Add a driver and a booking, then record an inspection.'],
      ['Get a repair approved', 'Workshop', 'Open a driver’s view and approve the proposed work.']] },
  { key: 'events', id: 'event-photos', name: 'Lakeside Portraits', title: 'I photograph events',
    term: 'Guest', service: 'Portrait session', price: '65', tasks: [
      ['Review a gallery', 'Galleries', 'Select a photo and approve the sample gallery.'],
      ['Check what a guest sees', 'Galleries', 'Open the guest view to see the released photos.']] },
  { key: 'line', id: 'queue-desk', name: 'Harbour Welcome Desk', title: 'I serve people who wait in line',
    term: 'Visitor', service: 'Registration', price: '15', tasks: [
      ['Call the next person', 'Service', 'Call the next number to a free counter and check the wall screen.'],
      ['Try self check-in', 'Service', 'Switch to Visitor and join the line, then return to reception.']] },
  { key: 'growth', id: 'marketing-desk', name: 'North Star Outreach', title: 'I find new customers',
    term: 'Prospect', service: 'Discovery meeting', price: '80', tasks: [
      ['Review potential customers', 'Companies', 'Keep a relevant company and hand it off to the office.'],
      ['Compare campaign outcomes', 'Results', 'Compare stages and open one campaign to check the evidence.']] },
];

export function scenario({ trade, team, goal }) {
  const item = trades.find(t => t.key === trade);
  const group = teams.findIndex(([id]) => team === id);
  if (!item || group < 0 || ![0, 1].includes(goal)) throw new Error('Choose your business, team and first task.');
  const [aim, tab, hint] = item.tasks[goal];
  const preset = { field: 'service', contacts: goal ? 'sales' : 'personal', workshop: group ? 'full' : 'small',
    line: group ? 'multiple' : 'single', growth: 'review' }[trade];
  const teamNames = [['You'], ['Alex', 'You'], ['Alex', 'Kai', 'Jules', 'Drew', 'Jo', 'You']][group];
  return { ...item, trade, team, goal, group, aim, tab, hint, preset, teamNames,
    selection: trade === 'events' && goal ? 1 : 0, count: [8, 24, 48][group] };
}

// The other businesses remain available for cross-app examples.
export function adapt(book, plan, total) {
  if (!plan) return;
  const { trade, group, count, service, price, teamNames, goal } = plan;
  const { jobs, contacts, offers, vehicles, companies } = book;
  if (plan.id === 'customer-desk') {
    contacts.length = count;
    jobs.length = [4, 9, 15][group];
    offers.forEach((q, i) => { q.contact = count - i - 1; q.title = service; q.amount = total(price); });
    for (const [i, j] of jobs.entries()) {
      j.title = trade === 'contacts' ? [service, 'Client review'][i % 2] : [service, 'Drain check', 'Pipe inspection'][i % 3];
      if (j.worker) j.worker = teamNames[i % teamNames.length];
    }
    book.bills[0].title = jobs[3].title;
    for (const c of contacts) c.activity[0].text = 'Discussed ' + service.toLowerCase();
    if (trade === 'contacts') {
      companies[0].state = 'In inbox';
      book.campaigns[0] = 'Consulting enquiries';
    }
  } else if (trade === 'workshop') {
    vehicles.length = Math.min(count, 20);
    vehicles[0].title = service; vehicles[0].amount = total(price);
    vehicles[1].title = service;
    vehicles.forEach((v, i) => { v.mechanic = teamNames[i % teamNames.length]; });
  } else if (trade === 'events') {
    book.guests = Array.from({ length: count }, (_, i) => ({ ...book.guests[i % 12],
      name: contacts[i].name, photos: [...book.guests[i % 12].photos], released: i === 1 && !!goal }));
  } else if (trade === 'line') {
    book.desks = group + 1;
    book.line = book.line.slice(0, [8, 11, 14][group]);
    book.line.forEach((t, i) => {
      t.desk = i < 4 ? i % book.desks + 1 : null;
      t.state = i < 4 ? 'Finished' : 'Waiting';
    });
  } else {
    book.campaigns[0] = 'Local ' + service.toLowerCase() + 's';
    book.companies = companies.filter((_, i) => i % 10 >= [6, 3, 0][group]);
    book.companies.forEach((c, i) => { c.reviewer = teamNames[i % teamNames.length]; });
  }
}

export function planner({ h, stack, text, card, row, field, select, button, main, title, sample, launch, cancel }) {
  const old = sample.plan;
  const preview = stack();
  const business = select(trades.map(t => [t.key, t.title]), old?.trade ?? 'field', () => { goal = 0; draw(); });
  const size = select(teams, old?.team ?? 'small', () => draw());
  let goal = old?.goal ?? 0;
  const draw = () => {
    const plan = scenario({ trade: business.value, team: size.value, goal });
    const intent = select(plan.tasks.map(([name], i) => [i, name]), goal, key => { goal = Number(key); draw(); });
    preview.replaceChildren(field('What should we try first?', intent),
      h('section', { class: 'lab-plan' }, title(plan.name), text(plan.hint),
        text('Practice team · ' + plan.teamNames.join(', '))),
      text('This creates a fresh example and replaces any previous sample edits in this tab.'),
      row(main('Build my example', () => launch(plan)), button('Cancel', cancel)));
  };
  draw();
  return stack(title('Try my business'), text('Three choices. No names, accounts or files needed.'),
    card(field('What do you do?', business), field('How many people do this work?', size), preview));
}
