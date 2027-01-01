/** The same fictional office serves manual entries and the linked campaign. */
import { receipt } from './menu.js';

export function service(ui) {
  const { h, title, text, row, stack, card, group, info, badge, field, input, money, select, main, button, metrics,
    go, switchTo, sample, book, role, selection, refresh } = ui;
  const { contacts, offers, companies, jobs, bills } = book;
  const lead = sample.lead;
  const { form, menu } = sample.preferences['customer-desk'];
  const plan = sample.plan?.id === 'customer-desk' && sample.plan;
  const customer = i => contacts[i].name;
  const tabs = role === 'Technician' ? ['My visits'] : role === 'Customer' ? ['My approvals'] :
    ['Today', 'Contacts', 'Jobs', 'Quotations', 'Invoices', ...(role === 'Manager' ? ['Inbox'] : [])];
  const openContact = i => button('Open ' + customer(i), () => go('Contact', i));
  function today() {
    const due = contacts.filter(p => p.due && p.due <= sample.today);
    return stack(metrics({ Customers: contacts.length, 'Calls due': due.length,
      'Visits in progress': jobs.filter(j => j.state === 'Working').length,
      'Open invoices': bills.filter(b => b.state === 'Unpaid').length }),
    card(info('Start with a phone call', 'Open a customer, log a conversation and plan the next call.',
      main('Add a customer', () => go('New customer'))),
    title('Calls to make'), due.length ? due.map(p => info(p.name, 'Follow up · ' + p.due, openContact(contacts.indexOf(p)))) :
      text('All callbacks are up to date.')));
  }
  function directory() {
    const query = input('', { type: 'search', placeholder: 'Search names or numbers' }), results = stack();
    const list = () => {
      const found = contacts.filter(p => (p.name + ' ' + p.phone).toLowerCase().includes(query.value.toLowerCase()));
      results.replaceChildren(...(found.length ? found.map(p => info(p.name, p.phone || 'From Marketing Desk', openContact(contacts.indexOf(p)))) :
        [text('No match. Try another name.')]));
    };
    query.oninput = list;
    list();
    return card(info('Customers · ' + contacts.length, 'Choose an existing record or add your own example.',
      main('Add a customer', () => go('New customer'))), field('Find a customer', query), results);
  }
  function newCustomer() {
    const name = input(), phone = input();
    return card(title('New customer'), text('Use fictional details for practice.'), field('Customer name', name), field('Phone', phone),
      row(main('Save customer', () => go('Contact', sample.addContact(name.value, phone.value), 'Customer added. Try logging a call.')),
        button('Cancel', () => go('Contacts'))));
  }
  function contact() {
    const person = contacts[selection], note = input('', { maxlength: 250 }), due = input(person.due || sample.date(1), { type: 'date' });
    const lead = companies.find(c => c.contact === selection);
    const linked = jobs.filter(j => j.contact === selection);
    return stack(card((form || plan) && badge(form?.term ?? plan.term), info(person.name, person.phone || 'From Marketing Desk', button('All contacts', () => go('Contacts'))),
      lead && info('Prospect', lead.state,
        lead.state === 'Conversation' && button('Record trial', () => { sample.decide(lead, 'Trial'); refresh('Trial recorded.'); }),
        ['Conversation', 'Trial'].includes(lead.state) && button('Record conversion', () => {
          sample.decide(lead, 'Converted'); refresh('Conversion recorded separately from any payment.');
        })),
      field('What did you discuss?', note), field('Follow-up date', due),
      row(main('Log conversation', () => {
        sample.log(selection, note.value, due.value); refresh('Saved on the timeline. You can prepare a quotation now.');
      }), person.due && button('Complete follow-up', () => { person.due = ''; refresh('Follow-up cleared.'); }))),
    group(card(title('Next steps'), main('Prepare quotation', () => go('New quotation', selection)),
      button('Schedule a visit', () => go('Schedule', selection)),
      linked.map(j => info(j.title, j.date + ' · ' + j.state, button('View job', () => go('Job', jobs.indexOf(j)))))),
    card(title('Customer history'), person.due && badge('Next call · ' + person.due),
      person.activity.length ? person.activity.map(a => info(a.date, a.text)) : text('Log a conversation to start the history.'))));
  }
  function prepare(visit) {
    const description = input(form?.service || plan?.service || 'Filter change'), amount = money(form?.price ?? plan?.price), date = input(sample.today, { type: 'date' });
    return card(title((visit ? 'New visit' : 'New quotation') + ' · ' + customer(selection)), field('Work description', description),
      !visit && menu && row(menu.services.map((s, i) => button('Quote ' + s.name, () => {
        sample.menuOffer('customer-desk', selection, i);
        go('Quotations', 0, 'Menu used for one service. Switch to the customer to review the total.');
      }))),
      visit ? field('Visit date', date) : field('Price in CAD', amount),
      row(visit ? main('Assign to ' + lead, () => {
        const item = sample.job(selection, description.value, date.value);
        go('Job', jobs.indexOf(item), 'Visit assigned. Switch to the assigned worker to start the job.');
      }) : main('Create sample quotation', () => {
        sample.offer(selection, description.value, amount.value);
        go('Quotations', 0, 'Nothing was sent. Switch to the customer to try a decision.');
      }), button('Cancel', () => go('Contact', selection))));
  }
  const priceDetails = (item, status) => {
    const label = 'CA$' + item.amount + ' · ' + status;
    return item.detail ? h('details', { class: 'lab-price-details' },
      h('summary', {}, label, ' · Price details'), receipt(h, item.detail)) : label;
  };
  function quotations() {
    return card(title('Quotations'), offers.map((q, i) => info(customer(q.contact) + ' · ' + q.title,
      priceDetails(q, q.scheduled ? 'Visit booked' : q.state),
      q.state === 'Awaiting reply' && main('View as customer', () => switchTo('customer-desk', 'Customer', 'My approvals', i)),
      q.state === 'Approved' && !q.scheduled && main('Assign to ' + lead, () => {
        const j = sample.job(q.contact, q.title, sample.today, q);
        go('Job', jobs.indexOf(j), 'Approved work assigned.');
      }),
      q.state === 'Changes requested' && button('Prepare a new offer', () => go('New quotation', q.contact)),
      openContact(q.contact))));
  }
  function approvals() {
    const q = offers[selection] ?? offers[0];
    const respond = state => { q.state = state; refresh('Sample reply recorded. Return to the office to see the result.'); };
    return card(title('Your quotation · ' + customer(q.contact)), q.detail ? receipt(h, q.detail) : [text(q.title), title('CA$' + q.amount)],
      q.state === 'Awaiting reply' ? row(main('Approve quotation', () => respond('Approved')),
        button('Request changes', () => respond('Changes requested'))) : badge(q.state),
      row(button('Return to office', () => switchTo('customer-desk', 'Manager', 'Quotations'))));
  }
  function visits(mine) {
    const newest = jobs.slice().reverse().filter(j => !mine || j.worker === lead);
    return card(title(mine ? lead === 'You' ? 'My visits' : lead + '’s visits' : 'Service jobs'), newest.map(j => info(j.title + ' · ' + customer(j.contact),
      [j.date, j.state, j.worker || 'Unassigned'].join(' · '), button('View job', () => go('Job', jobs.indexOf(j))))));
  }
  function visit() {
    const item = jobs[selection], worker = role === 'Technician';
    const amount = money(item.amount), work = input(item.title), note = input('Replaced filter');
    const billed = bills.find(b => b.job === selection);
    const edit = !worker && !item.amount && item.state !== 'Complete';
    return card(title(item.title + ' · ' + customer(item.contact)), text(item.date + ' · ' + item.state), badge(item.worker || 'Unassigned'),
      item.detail && receipt(h, item.detail),
      edit && [field('Work description', work), row(button('Save job', () => {
        if (!work.value.trim()) throw new Error('Enter a description first.');
        item.title = work.value.trim(); refresh('Job updated.');
      }))],
      worker && item.state === 'Assigned' && main('Start job', () => { item.state = 'Working'; refresh('Office updated.'); }),
      worker && item.state === 'Working' && [field('Work done', note), main('Complete job', () => {
        sample.log(item.contact, note.value); item.state = 'Complete'; refresh('Job complete. The office can now issue an invoice.');
      })],
      worker && button('Return to office', () => switchTo('customer-desk', 'Manager', 'Job', selection)),
      !worker && item.state === 'Pending' && main('Assign to ' + lead, () => { item.worker = lead; item.state = 'Assigned'; refresh('The worker can open this visit.'); }),
      !worker && ['Working', 'Assigned'].includes(item.state) && main('View as ' + item.worker, () => switchTo('customer-desk', 'Technician', 'Job', selection)),
      !worker && item.state === 'Complete' && (billed ? button('View invoice', () => go('Invoices')) :
        [item.amount ? text('Approved price · CA$' + item.amount) : field('Invoice amount in CAD', amount),
          main('Issue sample invoice', () => { sample.invoice(item, amount.value); go('Invoices', 0, 'Sample invoice created. No real number used.'); })]),
      !worker && openContact(item.contact), button('All visits', () => go(worker ? 'My visits' : 'Jobs')));
  }
  function invoices() {
    return card(title('Invoices'), bills.slice().reverse().map(b => info('Sample ' + (bills.indexOf(b) + 1) + ' · ' + customer(b.contact),
      b.detail ? priceDetails(b, b.state === 'Paid' ? 'Paid' : 'Due ' + b.due) :
        b.title + ' · CA$' + b.amount + ' · ' + (b.state === 'Paid' ? 'Paid' : 'Due ' + b.due),
      b.state !== 'Paid' && main('Record sample payment', () => { b.state = 'Paid'; refresh('Marked paid. See the new total in Sample manager. No money moved.'); }),
      openContact(b.contact))));
  }
  function inbox() {
    const open = companies.filter(c => c.state === 'In inbox');
    return card(title('Prospect inbox'), open.length ? open.map(c => info(c.name, c.reason, main('Accept prospect', () => {
      sample.decide(c, 'Accepted'); go('Contact', c.contact, 'Customer created. Log the conversation to continue.');
    }))) : text('No handoffs waiting. Keep a company in Marketing Desk to try one.'),
    button('Open Marketing Desk', () => switchTo('marketing-desk')));
  }
  const pages = { Today: today, Contacts: directory, 'New customer': newCustomer, Contact: contact, Jobs: () => visits(false),
    'My visits': () => visits(true), Quotations: quotations, Invoices: invoices, 'New quotation': () => prepare(false),
    Schedule: () => prepare(true), 'My approvals': approvals, Job: visit, Inbox: inbox };
  return { tabs, open: tab => (pages[tab] ?? pages[tabs[0]])(), detail: tab => !!pages[tab] };
}
