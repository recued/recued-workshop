/** Each profile describes exactly the columns it understands. Preserve raw
 * source IDs as text. Never link by name or by email alone. */
import { migrationJob, migrationPlan } from '../../app/page/blocks/register-migration.js';
import { spec, legacy } from '../../app/page/blocks/register-import.js';
import { mappedRows, unmappedColumns } from '../../app/page/spreadsheet.js';
import { prepare } from '../../app/page/blocks/register-model.js';
import { profiles } from './vendor-profiles.mjs';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const key = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[ _-]+/g, '');
const value = (v) => {
  check(v == null || typeof v === 'string' || typeof v === 'number' && Number.isSafeInteger(v),
    'Use text for IDs, dates, phone numbers and other mapped values.');
  return String(v ?? '').trim();
};
const addressParts = ['Street', 'City', 'Region', 'Postcode', 'Country'];
// Date.parse alone rolls some invalid calendar dates into the next month.
const validDay = s => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const instant = (s, utc) => {
  if (!s || !validDay(s.slice(0, 10))) return '';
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

// Read only declared fields. Never choose between competing ID columns.
// A preferred display field leaves its alternatives in the loss report.
function readList(profile, section, table, losses) {
  const label = profile.files.find(file => file.section === section).label;
  const [header, ...rows] = table;
  check(Array.isArray(header) && header.length && header.length <= 500 && rows.length <= 50000, 'Choose up to 500 columns and 50,000 rows per list.');
  const fields = { ...profile[section], Deleted: ['IsDeleted', 'Archived'] };
  if (section === 'contacts') for (const [name, aliases] of Object.entries(profile.inline ?? {})) fields['history.' + name] = aliases;
  const used = new Set(), index = new Map(), headings = header.map(key);
  for (const [field, choices] of Object.entries(fields)) {
    const names = choices.map(key), hits = headings.flatMap((label, i) => names.includes(label) ? [i] : []);
    if (!hits.length) continue;
    if (profile.prefer?.includes(field)) hits.sort((a, b) => names.indexOf(headings[a]) - names.indexOf(headings[b]));
    else check(hits.length === 1, 'Keep just one column for ' + field + ' in ' + label + '.');
    for (const i of hits) {
      check(!used.has(i), 'Check the heading ' + header[i] + ' in ' + label + '.');
      used.add(i);
    }
    index.set(field, hits);
  }
  const destination = field => profile.mapping?.[field] ?? (field === 'Deleted' ? 'Exclude inactive records' :
    field.startsWith('history.') ? 'Linked history' : addressParts.includes(field) ? 'Address' : field);
  const mapped = [...index].map(([field, hits]) => hits.map(i => header[i]).join(' / ') + ' → ' + destination(field) +
    (hits.length > 1 ? ' (first filled)' : ''));
  const archive = archiveDetails(header, rows, used);
  const report = { label, source: rows.length, mapped, archive: archive.map(c => c.field), archiveDetails: archive,
    excluded: [], changed: {}, changedRows: [], included: 0 };
  losses.tables.push(report);
  const change = (id, field, reason) => {
    report.changed[reason] = (report.changed[reason] || 0) + 1;
    report.changedRows.push({ id, field, reason });
  };
  const records = rows.map((row, i) => {
    check(Array.isArray(row) && !row.slice(header.length).some(v => v != null && v !== ''), 'Check extra cells on row ' + (i + 2) + '.');
    const r = {};
    for (const [k, hits] of index) {
      const cell = row[hits[0]];
      if (k === 'Deleted' || k === 'Completed') r[k] = String(cell ?? '').trim().toLowerCase();
      else if (k === 'Planned' && Number.isFinite(cell)) r[k] = String(cell);
      else r[k] = value(cell);
      for (let j = 1; j < hits.length; j++) {
        const next = value(row[hits[j]]);
        if (!r[k]) r[k] = next;
        else if (next && next !== r[k]) change(r.SyncID, header[hits[j]], 'Additional ' + k.toLowerCase() + ' value kept only in source');
      }
    }
    return r;
  });
  return { label, index, records, report, change, exclude: (id, reason) => report.excluded.push({ id, reason }) };
}

function standard(job, lists, profile) {
  const contacts = [], activities = [], ids = new Set();
  for (const [section, list] of Object.entries(lists)) {
    const { label, index, records, report, change, exclude } = list;
    const people = section === 'contacts', seen = new Set();
    check(index.has('SyncID') && (people || index.has('ClientID') && (index.has('Description') || index.has('Notes'))),
      'Include stable record IDs' + (people ? ' in ' + label + '.' : ', contact IDs and a description in ' + label + '.'));
    for (const [i, r] of records.entries()) {
      const id = r.SyncID;
      check(id && !seen.has(id), label + ' row ' + (i + 2) + ' has a missing or repeated ID.');
      seen.add(id);
      if (r.Deleted && !['false', '0', 'no'].includes(r.Deleted)) {
        exclude(id, 'Deleted, archived or unknown status'); continue;
      }
      if (people) {
        r.Address ||= addressParts.map(k => r[k]).filter(Boolean).join(', ');
        if (!r.Name && !r.FirstName && !r.LastName && !r.Company && r.Email) { r.Name = r.Email; change(id, 'Name', 'Email used as name'); }
        if (!r.Name && !r.FirstName && !r.LastName && !r.Company) { exclude(id, 'No name, company or email'); continue; }
        if (r.Birthday && !validDay(r.Birthday)) {
          r.Birthday = '';
          change(id, 'Birthday', 'Birthday without a valid YYYY-MM-DD date kept only in source');
        }
        ids.add(id);
        // These exports contain whole transcripts, without separate event
        // IDs. One stable slot per contact preserves line breaks and order.
        for (const [slot, [name]] of Object.entries(profile.inline ?? {})) {
          const text = r['history.' + slot];
          if (text) activities.push({ SyncID: slot + ':' + id, ClientID: id, Description: text, ActivityType: name });
        }
        contacts.push(r);
      } else {
        if (r.ParentModule && !/^contacts?$/i.test(r.ParentModule)) { exclude(id, 'Parent is not a contact'); continue; }
        if (!ids.has(r.ClientID)) { exclude(id, 'Missing or ambiguous contact link'); continue; }
        if (!r.Description && r.Notes) {
          r.Description = r.Notes; r.Notes = '';
          change(id, 'Description', 'Body used as subject');
        }
        if (!r.Description) { exclude(id, 'Empty history'); continue; }
        if (section === 'notes') {
          // Task/activity IDs already exist in earlier imports. Reserve a
          // separate namespace for notes and retain the original row ID.
          r.SyncID = 'note:' + id; r.ID = id; r.ActivityType = 'Note';
        }
        activities.push(r);
      }
      for (const k of ['Date', 'CreateDate', 'DateUpdate']) if (r[k]) {
        r[k] = instant(r[k], job.utc);
        if (!r[k]) change(id, k, k + ' without a usable time zone or format kept only in source');
      }
      report.included++;
    }
  }
  return { contacts, activities };
}

function grid(job, rows, entries) {
  if (!rows.length) return;
  const columns = spec(entries).columns.filter(k => k === 'Source' || k === 'UserID' || rows.some(row => Object.hasOwn(row, k)));
  return [columns, ...rows.map(row => columns.map(k => k === 'Source' ? job.source : k === 'UserID' ? job.account : row[k] ?? ''))];
}

export function convert(job, { tables, ignored = [], parts = [] }) {
  if (job.source === 'contact-log') return contactLog(job, { tables, ignored });
  const profile = profiles[job.source];
  const losses = { tables: [], ignored, parts, simplified: ['Address parts are combined. Times with an offset are stored in UTC.'],
    unavailable: ['Deals, pipelines, custom objects, workflows, attachments and permissions are not imported.',
      'Data missing from the export or unavailable to the connection cannot be verified or recovered.',
      ...(job.connected ? ['Only active contacts and selected properties are requested. Custom fields and archived records are outside this read.'] : [])] };
  const lists = {};
  for (const { section } of profile.files) if (tables[section]) lists[section] = readList(profile, section, tables[section], losses);
  const { contacts, activities, sites } = profile.convert ? profile.convert(job, lists, losses, instant) : standard(job, lists, profile);
  check(contacts.length, 'No active contacts with a usable name, company or email were found.');
  check(activities.length <= 50000, 'Choose fewer records. Up to 50,000 linked history entries can be imported at once.');
  if (lists.activities || profile.inline && activities.length)
    losses.simplified.push(profile.simplified || 'Notes become contact history. HTML may appear as plain text. Linked files stay in the source.');
  if (lists.notes) losses.simplified.push('Notes become history. Only notes linked to a supplied contact can be included.');
  if (!lists.activities && !lists.notes && !activities.length) losses.unavailable.push(profile.inline ?
    'No history found. Check that your export includes ' + Object.values(profile.inline).map(names => names[0]).join(', ') + '.' : 'No history supplied.');
  return { data: { id: job.id, at: job.at, contacts: grid(job, contacts, false), activities: grid(job, activities, true), sites }, losses };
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
