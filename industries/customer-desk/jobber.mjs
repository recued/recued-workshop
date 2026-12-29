/** The client export can repeat one person for several service properties.
 * The standard visits report has a job number, which is not a visit ID.
 * Only a manager can opt into matching exports that lack these IDs. */
const clientId = ['Jobber Client ID', 'Client ID'];
const email = ['Client Email', 'Email', 'Email Address'];
const phone = ['Client Main Phone', 'Client Phone', 'Main Phone', 'Phone', 'Phone Number'];
const address = (...parts) => parts.filter(Boolean).join(', ');
const yes = s => /^(yes|true|1)$/i.test(s);
const pair = (email, phone) => {
  const digits = phone?.replace(/^\+/, '').replace(/[\s().-]/g, '');
  if (/^[^\s@]+@[^\s@]+$/.test(email ?? '') && /^\d{7,15}$/.test(digits ?? '')) return email.toLowerCase() + '/' + digits;
};

export const jobber = {
  name: 'Jobber', primary: 'Clients', history: 'Visits', individual: true, convert,
  guide: 'Choose Clients → More Actions → Export Clients → CSV. Keep J-ID. For completed visits, use Insights → Reports → Visits and export all columns. Unfinished visits stay out of Customer Desk.',
  matching: 'Additional matching uses a unique email and phone pair in these files for missing client IDs, and job number plus date for missing visit IDs. Check the links before approving. A changed date can create a new entry.',
  example: 'J-ID,First Name,Last Name,Email,Main Phone,Property Street 1,Property City\r\n101_301,Robin,Lee,robin@example.com,5550101,1 High Street,Toronto',
  historyExample: 'Visit ID,Jobber Client ID,Job #,Date,Visit title,Visit completed,Time tracked\r\n201,101,37,2026-02-03T16:00:00Z,Called about opening hours,Yes,0:30',
  table: name => /\bvisits?\b/i.test(name.replace(/[_-]/g, ' ')) ? 'activities' :
    /\b(clients?|contacts?)\b/i.test(name.replace(/[_-]/g, ' ')) ? 'contacts' : '',
  contacts: {
    JID: ['J-ID'], ClientID: clientId, PropertyID: ['Jobber Property ID', 'Property ID'],
    Name: ['Client Name', 'Client Full Name (Display Only)', 'Name'], FirstName: ['First Name', 'Client First Name'],
    LastName: ['Last Name', 'Client Last Name'], Company: ['Company Name', 'Client Company Name', 'Company'],
    Email: email, Phone: phone, Mobile: ['Mobile Phone', 'Client Mobile Phone', 'Mobile'], Work: ['Work Phone', 'Client Work Phone'],
    Home: ['Home Phone', 'Client Home Phone'], Fax: ['Fax Phone', 'Client Fax Phone', 'Fax'],
    Billing1: ['Billing Street 1', 'Billing Street'], Billing2: ['Billing Street 2'], BillingCity: ['Billing City'],
    BillingRegion: ['Billing State/Province', 'Billing Province', 'Billing State'], BillingZip: ['Billing Zip/Postal Code', 'Billing Postal Code'], BillingCountry: ['Billing Country'],
    Property1: ['Property Street 1', 'Property Street'], Property2: ['Property Street 2'], PropertyCity: ['Property City'],
    PropertyRegion: ['Property State/Province', 'Property Province', 'Property State'], PropertyZip: ['Property Zip/Postal Code', 'Property Postal Code'],
    PropertyCountry: ['Property Country'], PropertyName: ['Property Name'],
  },
  activities: {
    SyncID: ['Jobber Visit ID', 'Visit ID'], ClientID: clientId, JID: ['J-ID'], JobNumber: ['Job #', 'Job Number'],
    Email: email, Phone: phone, VisitDate: ['Date', 'Visit Date'], Description: ['Visit title', 'Title'],
    Completed: ['Visit completed', 'Completed'], Tracked: ['Time tracked'], Planned: ['Scheduled duration'],
    ServiceStreet: ['Service street'], ServiceCity: ['Service city'], ServiceRegion: ['Service state/province'], ServiceZip: ['Service ZIP/postal code'],
  },
  mapping: { JID: 'Client and property IDs', JobNumber: 'Job reference', Completed: 'Completed visits only',
    VisitDate: 'Visit time or original date text', Planned: 'Planned hours in notes', Tracked: 'Duration in minutes' },
  simplified: 'Completed visits become history. Dates without times stay in the notes. Time tracked becomes minutes. No schedules, assignments or invoices are created.',
};

function identity(r) {
  const parts = r.JID?.match(/^(\d+)(?:_(\d*))?$/);
  if (r.JID && !parts || parts && r.ClientID && r.ClientID !== parts[1] || parts?.[2] && r.PropertyID && parts[2] !== r.PropertyID) return;
  const id = parts?.[1] || r.ClientID;
  if (id) return { id, property: parts?.[2] || r.PropertyID };
}

function clients(job, list, matches) {
  const contacts = new Map(), sites = new Map(), seen = new Set(), inactive = new Set();
  for (const [i, r] of list.records.entries()) {
    const who = identity(r);
    if (!who) throw new Error('Check J-ID or Jobber Client ID in Clients on row ' + (i + 2) + '.');
    const { id, property } = who;
    const rowId = r.JID || id, key = JSON.stringify([id, property || '']);
    if (seen.has(key)) throw new Error('Repeated client and property ID on row ' + (i + 2) + '.');
    seen.add(key);
    const contact = pair(r.Email, r.Phone || r.Mobile);
    if (contact) matches.set(contact, matches.has(contact) && matches.get(contact) !== id ? null : id);
    const skip = r.Deleted && !['false', '0', 'no'].includes(r.Deleted);
    if (skip && contacts.has(id) || !skip && inactive.has(id)) throw new Error('Conflicting client status for ' + id + '.');
    if (skip) { inactive.add(id); list.exclude(rowId, 'Deleted, archived or unknown status'); continue; }
    const person = contacts.get(id) ?? { SyncID: id };
    const fields = { Name: r.Name, FirstName: r.FirstName, LastName: r.LastName, Company: r.Company, Email: r.Email,
      Mobile: r.Mobile || r.Phone, Work: r.Work, Home: r.Home, Fax: r.Fax,
      Address: address(r.Billing1, r.Billing2, r.BillingCity, r.BillingRegion, r.BillingZip, r.BillingCountry) };
    if (r.Phone && r.Mobile && r.Phone !== r.Mobile) fields.Notes = 'Main phone · ' + r.Phone;
    for (const [field, value] of Object.entries(fields)) if (value) {
      if (person[field] && person[field] !== value) throw new Error('Check conflicting ' + field + ' for client ' + id + '.');
      person[field] = value;
    }
    if (contacts.has(id)) list.change(rowId, 'J-ID', 'Additional property grouped with the same client');
    contacts.set(id, person);
    const location = address(r.Property1, r.Property2, r.PropertyCity, r.PropertyRegion, r.PropertyZip, r.PropertyCountry);
    if (property || location || r.PropertyName) {
      const places = sites.get(id) ?? [];
      places.push({ id: 'jobber-' + job.account + '-' + id + '-' + (property || 'primary'),
        name: r.PropertyName || (property ? 'Property ' + property : 'Service address'), address: location, equipment: [] });
      sites.set(id, places);
    }
    list.report.included++;
  }
  for (const [id, person] of contacts) {
    if (!person.Name && !person.FirstName && !person.LastName && !person.Company) {
      if (!person.Email) throw new Error('Include a name, company or email for client ' + id + '.');
      person.Name = person.Email;
      list.change(id, 'Name', 'Email used as name');
    }
    const places = sites.get(id);
    if (places) {
      places.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      if (places.length === 1) person.Address ||= places[0].address;
    }
  }
  return { contacts, sites };
}

function convert(job, lists, losses, instant) {
  const matches = new Map(), activities = [];
  const { contacts, sites } = clients(job, lists.contacts, matches);
  if (sites.size) losses.simplified.push('Properties are grouped under each client as service locations.');
  const list = lists.activities;
  if (!list) return { contacts: [...contacts.values()], activities, sites };
  losses.unavailable.push('Unfinished visits are excluded. No staff or payments are imported.');
  if (job.matching) losses.simplified.push('Missing client IDs use a unique email and phone pair from these files. Missing visit IDs use a unique job number and date. Changing the date or its format can create a second entry.');
  // Use the calendar text as supplied. A lone year or a placeholder like
  // "Week 3" cannot distinguish two visits. Do not infer a local time.
  const fallback = r => {
    const number = r.JobNumber?.match(/^#?(\d+)$/)?.[1];
    const date = r.VisitDate;
    if (!number || !date || date.length > 50) return;
    if (!/^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|[a-z]{3,9} \d{1,2},? \d{4})$/i.test(date) &&
        !instant(date, job.utc)) return;
    return 'job-' + number + '@' + date;
  };
  const dates = new Map(), seen = new Set();
  losses.missingIds = 0;
  list.report.links = [];
  for (const row of list.records) {
    const key = fallback(row);
    if (key) dates.set(key, (dates.get(key) ?? 0) + 1);
  }
  for (const [i, r] of list.records.entries()) {
    const row = r.SyncID || 'Visits row ' + (i + 2);
    if (r.Deleted && !['false', '0', 'no'].includes(r.Deleted) || !yes(r.Completed)) {
      list.exclude(row, 'Visit is inactive or not marked complete'); continue;
    }
    const supplied = r.ClientID || r.JID;
    if (!supplied || !r.SyncID) losses.missingIds++;
    let client = identity(r)?.id;
    if (!supplied && job.matching) client = matches.get(pair(r.Email, r.Phone));
    if (!contacts.has(client)) {
      list.exclude(row, supplied ? 'Invalid or missing client link' : job.matching ?
        'Missing or ambiguous email and phone pair' : 'Missing client ID. Matching is off.'); continue;
    }
    const key = fallback(r);
    if (!r.SyncID && !(job.matching && key && dates.get(key) === 1)) {
      list.exclude(row, job.matching ? 'Missing visit ID and no unique job number and date' : 'Missing visit ID. Matching is off.'); continue;
    }
    const id = r.SyncID || key;
    if (seen.has(id)) throw new Error('Repeated visit ID on row ' + (i + 2) + '.');
    seen.add(id);
    if (!supplied || !r.SyncID) list.report.links.push({ id, client });
    if (!supplied) list.change(id, 'ClientID', 'Matched by email and phone');
    if (!r.SyncID) list.change(id, 'SyncID', 'Job number and date used as visit ID');
    const notes = [], when = instant(r.VisitDate, job.utc);
    if (r.JobNumber) notes.push('Job # ' + r.JobNumber);
    if (!when && r.VisitDate) {
      notes.push('Date · ' + r.VisitDate);
      list.change(id, 'Date', 'Date kept as text in visit notes');
    }
    if (r.Planned) notes.push('Scheduled hours · ' + r.Planned);
    const time = r.Tracked?.match(/^(\d{1,6}):([0-5]\d)$/);
    if (!time && r.Tracked) { notes.push('Time tracked · ' + r.Tracked); list.change(id, 'Duration', 'Time tracked kept as text'); }
    activities.push({ SyncID: id, ClientID: client, Description: r.Description || 'Completed visit', ActivityType: 'Visit',
      Notes: notes.join('\n'), Address: address(r.ServiceStreet, r.ServiceCity, r.ServiceRegion, r.ServiceZip),
      Duration: time ? 60 * Number(time[1]) + Number(time[2]) : '', Date: when });
    list.report.included++;
  }
  return { contacts: [...contacts.values()], activities, sites };
}
