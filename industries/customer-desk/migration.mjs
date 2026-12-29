/** Each profile describes exactly the columns it understands. Preserve raw
 * source IDs as text. Associations are never inferred from a name or email. */
import { migrationJob, migrationPlan } from '../../app/page/blocks/register-migration.js';
import { spec, legacy } from '../../app/page/blocks/register-import.js';
import { mappedRows, unmappedColumns } from '../../app/page/spreadsheet.js';
import { prepare } from '../../app/page/blocks/register-model.js';

const profiles = {
  'contact-log': { name: 'Contact log', sections: ['contacts', 'activities', 'categories', 'settings'], accountInFile: true, individual: true },
  hubspot: {
    name: 'HubSpot', history: 'Notes',
    guide: 'Open CRM → Contacts in HubSpot. Choose the contacts you want, then Export. Choose CSV with English headings and include Record ID. Notes need a separate file.',
    example: 'Record ID,First Name,Last Name,Email,Phone Number\r\n101,Robin,Lee,robin@example.com,5550101',
    historyExample: 'Record ID,Associated Contact IDs,Note Body,Activity date\r\n201,101,Called about opening hours,2026-02-03T16:00:00Z',
    table: (name) => /\bcontacts?\b/i.test(name) ? 'contacts' : /\bnotes?\b/i.test(name) ? 'activities' : '',
    contacts: { SyncID: ['Record ID', 'hs_object_id'], FirstName: ['First Name'], LastName: ['Last Name'], Email: ['Email'],
      Company: ['Company Name', 'Company'], Mobile: ['Mobile Phone Number', 'mobilephone'], Work: ['Phone Number', 'phone'],
      Street: ['Street Address', 'address'], City: ['City'], Region: ['State/Region', 'State'], Postcode: ['Postal Code', 'Zip'],
      Country: ['Country/Region', 'Country'], CreateDate: ['Create Date'], DateUpdate: ['Last Modified Date'] },
    activities: { SyncID: ['Record ID', 'hs_object_id'], ClientID: ['Associated Contact IDs', 'Contact ID'],
      Description: ['Note Body', 'hs_note_body'], Date: ['Activity date', 'hs_timestamp'] },
    streams: { contacts: 'import-hubspot-contacts', activities: 'import-hubspot-notes' },
  },
  salesforce: {
    name: 'Salesforce', history: 'Tasks',
    guide: 'Ask your Salesforce administrator for Contact.csv and, if needed, Task.csv from Setup → Data Export. You can also use a ZIP containing those files.',
    example: 'Id,FirstName,LastName,Email,MobilePhone\r\n003Example,Robin,Lee,robin@example.com,5550101',
    historyExample: 'Id,WhoId,Subject,Description,CreatedDate\r\n00TExample,003Example,Call,Asked about opening hours,2026-02-03T16:00:00Z',
    table: (name) => /^contacts?\./i.test(name) ? 'contacts' : /^tasks?\./i.test(name) ? 'activities' : '',
    contacts: { SyncID: ['Id', 'Contact ID'], FirstName: ['FirstName'], LastName: ['LastName'], Email: ['Email'], Mobile: ['MobilePhone'],
      Work: ['Phone'], Home: ['HomePhone'], Fax: ['Fax'], Birthday: ['Birthdate'], Notes: ['Description'],
      Street: ['MailingStreet'], City: ['MailingCity'], Region: ['MailingState'], Country: ['MailingCountry'], Postcode: ['MailingPostalCode'],
      CreateDate: ['CreatedDate'], DateUpdate: ['LastModifiedDate'] },
    activities: { SyncID: ['Id', 'Task ID'], ClientID: ['WhoId'], Description: ['Subject'], Notes: ['Description'], Date: ['CreatedDate'], ActivityType: ['Type'] },
    simplified: 'Tasks become history at creation time. They do not schedule work or reminders.',
  },
  pipedrive: {
    name: 'Pipedrive', history: 'Activities',
    guide: 'In Pipedrive open Tools and apps → Export data. Export People as CSV or Excel. For history, export Activities separately and include the contact person ID.',
    example: 'Person - ID,Person - Name,Person - Email - Work\r\n101,Robin Lee,robin@example.com',
    historyExample: 'Activity - ID,Activity - Contact person ID,Activity - Subject,Activity - Add time\r\n201,101,Called about opening hours,2026-02-03T16:00:00Z',
    table: (name) => /people|persons?|^contacts?\./i.test(name) ? 'contacts' : /activities/i.test(name) ? 'activities' : '',
    contacts: { SyncID: ['Person - ID', 'ID'], Name: ['Person - Name', 'Name'], FirstName: ['Person - First name'], LastName: ['Person - Last name'],
      Company: ['Person - Organization', 'Organization'], Mobile: ['Person - Phone - Mobile', 'Mobile'], Work: ['Person - Phone - Work', 'Phone'],
      Email: ['Person - Email - Work', 'Email'], Address: ['Person - Postal address'] },
    activities: { SyncID: ['Activity - ID', 'ID'], ClientID: ['Activity - Contact person ID', 'Person ID'], Description: ['Activity - Subject', 'Subject'],
      Notes: ['Activity - Note', 'Note'], ActivityType: ['Activity - Type', 'Type'], Date: ['Activity - Add time', 'Add time'] },
    simplified: 'Activities become history at creation time. Task status and scheduling stay in the source file.',
  },
};

const check = (ok, message) => { if (!ok) throw new Error(message); };
const key = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[ _-]+/g, '');
const value = (v) => {
  check(v == null || typeof v === 'string' || typeof v === 'number' && Number.isSafeInteger(v),
    'Use text for IDs, dates, phone numbers and other mapped values.');
  return String(v ?? '').trim();
};
const addressParts = ['Street', 'City', 'Region', 'Postcode', 'Country'];
const instant = (s, utc) => {
  if (!s) return '';
  let text = s.replace(/^(\d{4}-\d\d-\d\d) /, '$1T').replace(/([+-]\d\d)(\d\d)$/, '$1:$2');
  if (utc && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(text)) text += 'Z';
  return /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(text) && Number.isFinite(Date.parse(text)) ? text : '';
};

function archiveDetails(header, rows, used) {
  return header.flatMap((name, i) => used.has(i) ? [] : [{
    field: String(name || 'Column ' + (i + 1)),
    populated: rows.reduce((n, row) => n + Number(row[i] != null && String(row[i]).trim() !== ''), 0),
  }]);
}

function contactLog(job, { tables, ignored }) {
  const specs = { contacts: spec(false), activities: spec(true), settings: legacy,
    categories: { columns: ['Source', 'UserID', 'SyncID', 'ID', 'Name', 'isDeleted'] } };
  const coverage = Object.entries(tables).map(([name, [header, ...rows]]) => {
    check(header?.length && header.length <= 500, 'Choose up to 500 columns per list.');
    const archive = unmappedColumns(header, specs[name]);
    const used = new Set(header.flatMap((field, i) => archive.includes(String(field || 'Column ' + (i + 1))) ? [] : [i]));
    const source = rows.filter(row => row.some(v => String(v ?? '').trim())).length;
    const changed = {}, changedRows = [];
    if (name === 'categories') {
      const reason = 'Deleted category kept for historical links only';
      for (const [, , sync, id, , deleted] of mappedRows(tables.categories, specs.categories, 50000)) {
        if (deleted === '1') changedRows.push({ id: sync || id, field: 'isDeleted', reason });
      }
      if (changedRows.length) changed[reason] = changedRows.length;
    }
    return { label: name[0].toUpperCase() + name.slice(1), source, included: source,
      mapped: [...used].map(i => header[i]), archive, archiveDetails: archiveDetails(header, rows, used),
      excluded: [], changed, changedRows };
  });
  return { data: { ...tables, id: job.id, at: job.at, utc: job.utc }, losses: {
    tables: coverage, ignored: ignored ?? [],
    simplified: ['Deleted contacts and activities are archived. Zero dates are empty. Only active categories become suggestions.',
      'Dates and reminders are saved as UTC. Category names and field settings are shared by the whole business.'],
    unavailable: ['Only the supplied tables can be checked. Missing records and attachments cannot be recovered.',
      ...(!tables.activities ? ['No history supplied.'] : [])],
  } };
}

function mapTable(job, section, table, losses, ids) {
  const profile = profiles[job.source], contacts = section === 'contacts';
  const [header, ...rows] = table, fields = { ...profile[section], Deleted: ['IsDeleted', 'Archived'] };
  check(Array.isArray(header) && header.length && header.length <= 500 && rows.length <= 50000, 'Choose up to 500 columns and 50,000 rows per list.');
  const used = new Set(), index = new Map();
  for (const [field, choices] of Object.entries(fields)) {
    const names = choices.map(key), hits = header.flatMap((label, i) => names.includes(key(label)) ? [i] : []);
    check(hits.length < 2, 'Keep just one column for ' + field + '.');
    if (hits.length) { used.add(hits[0]); index.set(field, hits[0]); }
  }
  check(index.has('SyncID') && (contacts || index.has('ClientID') && index.has('Description')),
    'Include stable record IDs' + (contacts ? ' in Contacts.' : ', contact IDs and a description in ' + profile.history + '.'));
  const label = contacts ? 'Contacts' : profile.history;
  const mapped = [...index].map(([field, i]) => header[i] + ' → ' +
    (field === 'Deleted' ? 'Exclude inactive records' : addressParts.includes(field) ? 'Address' : field));
  const archive = header.flatMap((name, i) => used.has(i) ? [] : [name || 'Column ' + (i + 1)]);
  const report = { label, source: rows.length, mapped, archive, archiveDetails: archiveDetails(header, rows, used),
    excluded: [], changed: {}, changedRows: [], included: 0 };
  losses.tables.push(report);
  const change = (id, field, reason) => {
    report.changed[reason] = (report.changed[reason] || 0) + 1;
    report.changedRows.push({ id, field, reason });
  };
  const columns = ['Source', 'UserID', ...Object.keys(fields).filter(k => k !== 'Deleted' && !addressParts.includes(k))];
  if (contacts && !columns.includes('Name')) columns.push('Name');
  if (contacts && !columns.includes('Address')) columns.push('Address');
  const result = [columns], seen = new Set();
  for (const [i, row] of rows.entries()) {
    check(Array.isArray(row) && !row.slice(header.length).some(v => v != null && v !== ''), 'Check extra cells on row ' + (i + 2) + '.');
    const r = { Source: job.source, UserID: job.account };
    for (const [k, j] of index) r[k] = k === 'Deleted' ? String(row[j] ?? '').trim().toLowerCase() : value(row[j]);
    check(r.SyncID && !seen.has(r.SyncID), label + ' row ' + (i + 2) + ' has a missing or repeated ID.');
    seen.add(r.SyncID);
    if (r.Deleted && !['false', '0', 'no'].includes(r.Deleted)) {
      report.excluded.push({ id: r.SyncID, reason: 'Deleted, archived or unknown status' }); continue;
    }
    if (contacts) {
      r.Address ||= addressParts.map(k => r[k]).filter(Boolean).join(', ');
      if (!r.Name && !r.FirstName && !r.LastName && !r.Company && r.Email) { r.Name = r.Email; change(r.SyncID, 'Name', 'Email used as name'); }
      if (!r.Name && !r.FirstName && !r.LastName && !r.Company) { report.excluded.push({ id: r.SyncID, reason: 'No name, company or email' }); continue; }
      ids.add(r.SyncID);
    } else if (!ids.has(r.ClientID) || !r.Description) {
      report.excluded.push({ id: r.SyncID, reason: !r.Description ? 'Empty history' : 'Missing or ambiguous contact link' }); continue;
    }
    for (const k of ['Date', 'CreateDate', 'DateUpdate']) if (r[k]) {
      r[k] = instant(r[k], job.utc);
      if (!r[k]) change(r.SyncID, k, k + ' without a usable time zone or format kept only in source');
    }
    result.push(columns.map(k => r[k] || ''));
    report.included++;
  }
  return report.included ? result : undefined;
}

export function convert(job, { tables, ignored = [] }) {
  if (job.source === 'contact-log') return contactLog(job, { tables, ignored });
  const profile = profiles[job.source], ids = new Set();
  const losses = { tables: [], ignored, simplified: [
    'Address parts are combined. Times with an offset are stored in UTC.',
    ...(tables.activities ? [profile.simplified || 'Notes become contact history. HTML may appear as plain text. Linked files stay in the source.'] : []),
  ], unavailable: ['Deals, pipelines, custom objects, workflows, attachments and permissions are not imported.',
    'Data missing from the export or unavailable to the connection cannot be verified or recovered.',
    ...(!tables.activities ? ['No history supplied.'] : []),
    ...(job.connected ? ['Only active contacts and selected properties are requested. Custom fields and archived records are outside this read.'] : [])] };
  const contacts = mapTable(job, 'contacts', tables.contacts, losses, ids);
  check(contacts, 'No active contacts with a usable name, company or email were found.');
  const activities = tables.activities && mapTable(job, 'activities', tables.activities, losses, ids);
  return { data: { id: job.id, at: job.at, contacts, activities }, losses };
}

export function readPage({ account, page } = {}) {
  check((Number.isSafeInteger(account) || typeof account === 'string') && /^[1-9]\d*$/.test(String(account)) &&
    Array.isArray(page?.results) && page.results.length <= 100 && page.results.every(r => r && typeof r.id === 'string' && r.id && r.properties &&
      typeof r.properties === 'object' && !r.archived), 'Incomplete CRM page. Check connection access and restart the import.');
  check((page.total == null || Number.isSafeInteger(page.total) && page.total >= 0) && !page.errors?.length && !page.truncated,
    'The connection returned incomplete results. Check access and retry.');
  const next = page.paging?.next;
  check(page.paging == null || next && page.results.length && typeof next.after === 'string' && /^[!-~]{1,512}$/.test(next.after),
    'Missing or invalid CRM cursor. Review a file export instead.');
  return { account: String(account), rows: page.results, total: page.total, cursor: next?.after || '' };
}

function connectedTables(pages) {
  const tables = {};
  for (const [section, rows] of Object.entries(pages)) {
    const fields = [...new Set(rows.flatMap(r => Object.keys(r.properties)))].filter(k => k !== 'hs_object_id');
    const notes = section === 'activities';
    if (notes && !rows.length) continue;
    tables[section] = [['Record ID', ...fields, ...notes ? ['Associated Contact IDs'] : []], ...rows.map(r => {
      const links = r.associations?.contacts;
      const client = links?.results?.length === 1 && !links.paging ? links.results[0].id : '';
      return [r.id, ...fields.map(k => r.properties[k] ?? ''), ...notes ? [client] : []];
    })];
  }
  return { tables };
}

// Keep the grants, supported row types and register-wide writes with the
// kit. The Workshop runner only executes named, preconfigured operations.
function target(layout) {
  const screen = layout.screens.find(s => s.block === 'register' && s.view === 'office');
  if (!screen?.settings) return;
  const { from, settings, creates, adds, edits, changes } = screen;
  return { read: from, writes: { settings, creates, adds, edits, changes },
    ready: fields => fields?.register_part && fields.register_cursor };
}
function compare(data, live, actor) {
  check(live?.who === actor && Array.isArray(live.items) && Array.isArray(live.clients), 'Check access to the whole register and resume.');
  const db = prepare(live), result = migrationPlan(data, db);
  if (result.review) result.setup = { action: 'settings', args: { id: 'settings', tap: data.id + '-settings',
    seen: db.preferences?._record.revision || 0, details: JSON.stringify({ ...db.settings, ...result.settings }) } };
  return result;
}

export const migrations = {
  target, compare,
  batchRow: (row) => row.kind ? { ...row, when_at: row.when_at || null } : row,
  batches: { creates: 'migrate-desk-contacts', adds: 'migrate-desk-history' }, profiles, convert, readPage, connectedTables, prepare, plan: migrationPlan, write: migrationJob };
