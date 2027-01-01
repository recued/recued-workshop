import { contactFields, source, spec } from './register-columns.js';

const person = ['Name', 'FirstName', 'LastName', 'Company'];
const formats = {
  people: { name: 'Customer Desk · Contact list', app: 'customer-desk', fields: contactFields, needs: [person],
    help: 'You can match columns manually later. Each selected row adds a separate contact.' },
  contacts: { ...spec(false), name: 'Customer Desk · Contact log contacts', app: 'customer-desk', needs: [person] },
  entries: { ...spec(true), name: 'Customer Desk · Activities', app: 'customer-desk', needs: [['ClientID'], ['Description']] },
  vehicles: { name: 'Auto Repair · Customers and vehicles', app: 'auto-repair', limit: 5000, needs: [['Customer', 'Plate']],
    columns: ['Customer', 'Phone', 'Email', 'Plate', 'Car'],
    aliases: [['name', 'customer name', 'driver'], ['customer phone', 'telephone'], ['customer email'], ['number plate', 'registration'], ['vehicle', 'model']],
    help: 'A lookup list. Select one row at a time to fill a booking. Keep phone numbers and plates as text.' },
  prices: { name: 'Auto Repair · Service prices', app: 'auto-repair', columns: ['Service', 'Price'],
    help: 'Exact service names update existing prices. New names add services.' },
  lines: { name: 'Queue Desk · Service lines', app: 'queue-desk', columns: ['Name', 'Code'], help: 'Use one unused letter per line.' },
  places: { name: 'Queue Desk · Counters', app: 'queue-desk', columns: ['Name'], help: 'Use the public counter name.' },
  roster: { name: 'Event Photos · Staff roster', app: 'event-photos', needs: [['ID'], ['Name', 'Full name']],
    columns: ['ID', 'Name', 'Full name', 'Email', 'Photo', 'Department', 'Branch'],
    aliases: [['key', 'member id', 'roster key', 'employee number', 'employee id', 'staff id', 'employee no'], ['friendly name'], ['real name'],
      ['email address', 'contact email'], ['filename', 'file name', 'file'], ['dept'], ['location']],
    help: 'Full name fills a missing Name. Keep IDs as text. Photo filenames need separate image files.' },
};
const invented = { Name: 'Robin Lee', FirstName: 'Robin', LastName: 'Lee', 'Full name': 'Robin Lee', Email: 'robin@example.com', Company: 'Maple Studio',
  Customer: 'Robin Lee', Phone: '5550102', Mobile: '5550102', Plate: 'RX 204', Car: 'Blue hatchback', ID: '0042',
  Service: 'Brake inspection', Price: '45.00', Code: 'B', Photo: '0042.jpg', Department: 'Operations', Branch: 'West',
  Notes: 'Prefers afternoon visits', Category: 'Regular', CategoryID: 'cat-2', Fax: '5550104', Work: '5550103', Home: '5550105',
  NextAction: 'Confirm time', ActivityType: 'Call', BellTime: '2026-12-15T09:00:00-08:00',
  CreateDate: '2026-06-18', DateUpdate: '2026-12-14', Gender: 'female', Latitude: '49.25', Longitude: '-123.1',
  Stage: 'Recorded', isDeleted: '0', Amount: '25.00', Birthday: '1988-08-23', Address: '1 Example Lane' };

// Reduce the file to headings and counts before building any view or retaining state.
export function structure(rows) {
  const headings = rows[0];
  if (!headings?.length || headings.length > 500 || headings.some(x => String(x ?? '').length > 160))
    throw new Error('Put headings in the first row. Use up to 500 columns and 160 characters per heading.');
  return { labels: Array.from(headings, x => String(x ?? '').trim()), count: rows.length - 1,
    extra: rows.some(row => row.length > headings.length) };
}
export function matchSheet({ labels, count, extra }, kind) {
  const f = formats[kind], fields = f.fields ?? Object.fromEntries(f.columns.map((c, i) => [c, [c, ...f.aliases?.[i] ?? []]]));
  const normalCode = x => x.normalize('NFKC').toLowerCase();
  const key = x => kind === 'people' ? normalCode(x).replace(/[ _-]+/g, '') : normalCode(x).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  const lookup = new Map(Object.entries(fields).flatMap(([field, names]) => names.map(name => [key(name), field])));
  const hits = labels.map(name => lookup.get(key(name)));
  const columns = labels.map((heading, i) => {
    const field = hits[i], label = heading || 'Column ' + (i + 1);
    if (!field) return { label, issue: 'Skipped' };
    if (hits.indexOf(field) !== hits.lastIndexOf(field)) return { label, issue: 'Choose one column for ' + field };
    const example = kind === 'lines' && field === 'Name' ? 'Collections' : kind === 'places' ? 'Counter 2' :
      f.example?.[f.columns.indexOf(field)] || invented[field] || 'Morning shift';
    return { label, field, example };
  });
  const has = name => columns.some(c => c.field === name);
  const needs = [...f.needs ?? f.columns.map(c => [c])];
  if (kind === 'entries' || (kind === 'contacts' && source.slice(0, 4).some(name => hits.includes(name))))
    needs.push(['Source'], ['UserID'], ['SyncID', 'ID']);
  const problems = needs.filter(group => !group.some(has)).map(group => 'Needs ' + group.join(' or '));
  if (extra) problems.push('Some rows have extra cells without headings.');
  const max = f.limit ?? 200;
  if (kind !== 'roster' && count > max) problems.push('Split this list into files of up to ' + max + ' rows for this import.');
  return { columns, problems };
}

export function sheetPreview({ h, icon, stack, row, title, card, text, hint, field, select, button, main, switchTo }, back, readTable) {
  let sheet, serial = 0;
  const status = h('p', { role: 'status', class: 'lab-sheet-status' });
  const result = h('div', { class: 'lab-sheet-result' });
  const kind = select(Object.entries(formats).map(([id, f]) => [id, f.name]), 'people', draw);
  function draw() {
    if (!sheet) return;
    const f = formats[kind.value], { columns, problems } = matchSheet(sheet, kind.value);
    const matched = columns.filter(c => c.field);
    const review = columns.filter(c => c.issue && c.issue !== 'Skipped');
    const skipped = columns.filter(c => c.issue === 'Skipped');
    const attention = [...review, ...skipped];
    const summary = matched.length + ' of ' + columns.length + ' columns matched';
    const filters = h('div', { class: 'lab-filters', role: 'group', 'aria-label': 'Show columns' });
    const mappings = h('ul', { class: 'lab-mappings', 'aria-label': 'Column matches' });
    function filter(label, list) {
      const pick = button(label, () => {
        for (const item of filters.children) item.setAttribute('aria-pressed', String(item === pick));
        display(list);
      });
      pick.setAttribute('aria-pressed', String(!filters.childElementCount));
      filters.append(pick);
    }
    function display(list) {
      mappings.replaceChildren(...list.map(c => h('li', { class: c.field ? 'matched' : 'unmatched' },
        h('strong', {}, c.label), icon('next'), h('span', {}, icon(c.field ? 'check' : 'warn'), c.issue || c.field),
        hint(c.example || (c.issue === 'Skipped' ? 'No matching field' : 'More than one match')))));
    }
    const all = [...attention, ...matched];
    filter('All ' + all.length, all);
    if (attention.length) filter('Needs attention ' + attention.length, attention);
    if (matched.length) filter('Matched ' + matched.length, matched);
    display(all);
    status.textContent = summary;
    result.replaceChildren(card(
      h('div', { class: 'lab-info' }, h('div', {}, title(summary),
        text(sheet.count + (sheet.count === 1 ? ' data row' : ' data rows') + ' · Only headings checked. Values, dates, links and duplicates still need review.')),
        button('Clear preview', clear)),
      (attention.length || problems.length) ? h('section', { class: 'lab-loss' },
        h('strong', {}, icon('warn'), 'Check before importing'),
        skipped.length > 0 && h('p', {}, skipped.length === 1 ? 'One column would be skipped.' : skipped.length + ' columns would be skipped.'),
        review.length > 0 && h('p', {}, 'Several headings match the same field. Choose which column to keep.'),
        problems.map(issue => h('p', {}, issue))) : null,
      hint(f.help), filters,
      h('div', { class: 'lab-map-head', 'aria-hidden': 'true' }, 'Your heading', h('span', {}, 'Workshop field'), h('span', {}, 'Fictional example')),
      mappings, main('Explore with fictional records', () => switchTo(f.app))));
  }
  function clear() {
    serial++; sheet = undefined; input.value = ''; result.replaceChildren(); status.textContent = '';
  }
  async function open(files) {
    const file = files.length === 1 && files[0];
    clear();
    const request = serial;
    if (!file) { status.textContent = 'Choose one file.'; return; }
    status.textContent = 'Reading headings on this device…';
    try {
      const data = structure(await readTable(file));
      if (request !== serial || !result.isConnected) return;
      sheet = data; draw();
    } catch (e) { if (request === serial) status.textContent = e.message; }
  }
  const input = h('input', { type: 'file', accept: '.csv,.tsv,.xlsx', onchange: e => open(e.target.files) });
  return stack(title('Try my existing data'), text('Use a file with headings in the first row. We show those headings with fictional examples. Your file stays on this device. Nothing is imported.'),
    h('section', { class: 'lab-drop', ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); open(e.dataTransfer.files); } },
      field('Type of list', kind), stack(field('Drop a file here or choose one', input), hint('CSV, TSV or Excel (.xlsx) · First sheet · Up to 5 MB'))),
    status, result, row(button('Back to examples', back)));
}
