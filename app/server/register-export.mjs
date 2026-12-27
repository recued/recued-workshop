/** Office exports are built from a fresh, authorised read on the server.
 * Use text cells for identifiers, including all leading zeroes. */
import yazl from 'yazl';
import { reportOf } from '../page/blocks/visit.js';
import { prepare, price } from '../page/blocks/register-model.js';
import { iso, sqlUTC } from '../page/blocks/register-clock.js';

const columns = ['Source', 'UserID', 'SyncID', 'ID', 'DateUpdate', 'isDeleted'];
const slots = Array.from({ length: 10 }, (_, i) => 's' + (i + 1));
const names = slots.map((_, i) => 'sn' + (i + 1));
const identity = (r) => [r.external_source || 'workshop', r.external_account_id || 'local', r.external_id || r.id];
const base = (r) => [...identity(r), r.data.sourceId, sqlUTC(r.data.sourceUpdated) || iso(r._record.updated_at), r.archived ? '1' : '0'];
const sheet = (labels, rows) => [labels, ...rows.map((row) => row.map((value) => String(value ?? '')))];
export function tables(answer) {
  const db = prepare(answer), persons = [...db.clients.values()];
  const contacts = db.fields.filter((f) => f.for === 'contact');
  const fields = db.fields.filter((f) => f.for !== 'contact' && !slots.includes(f.id));
  const labels = (list) => list.map((f) => 'Custom · ' + f.label);
  const source = db.settings.fieldSource ?? {}, legacy = slots.map((key) => db.fields.find((f) => f.id === key));
  return {
    Contacts: sheet([...columns, 'Name', 'FirstName', 'LastName', 'Company', 'Category', 'CategoryID', 'Mobile', 'Email', 'Work', 'Home', 'Fax', 'Address',
      'Birthday', 'Gender', 'CreateDate', 'Notes', 'Latitude', 'Longitude', 'Local reference', 'Merged into', ...labels(contacts)],
    persons.map((r) => {
      const x = r.data;
      return [...base(r), r.name, x.firstName, x.lastName, x.company, r.category, x.categoryId, r.mobile, r.email, x.work, x.home, x.fax, x.address,
        x.birthday, x.gender, sqlUTC(x.sourceCreated) || iso(r._record.created_at), x.notes, x.lat, x.lon, r.id, r.merged_into, ...contacts.map((f) => x.values?.[f.id])];
    })),
    Activities: sheet([...columns, 'ClientID', 'Description', 'Date', 'Duration', 'BellTime', 'Kind', 'Stage', 'Notes', 'Address', 'ActivityType',
      'NextAction', 'Amount', ...slots, 'Local reference', 'Local contact', 'Contact source', 'Contact account', 'Assigned to', 'Series', 'Location',
      'Equipment', 'Awaiting reply', 'Linked work', 'Custom stage', 'Minutes on site', ...labels(fields)],
    db.items.map((r) => {
      const x = r.data, [source, account, id] = identity(r.person ?? { id: r.client });
      const ref = base(r);
      if (!r.external_id) { ref[0] = source; ref[1] = account; }
      return [...ref, id, r.subject, iso(r.when_at), r.duration || x.timed ? r.duration : '', iso(r.bell), r.kind, r.state, x.notes, x.address, x.channel,
        x.action, price(r), ...slots.map((k) => x.values?.[k]), r.id, r.client, source, account, db.people.get(r.assignee) ?? r.assignee, x.series?.id,
        x.siteName, x.equipmentName, x.awaiting ? '1' : '0', x.from, db.settings.jobSteps?.find((s) => s.id === x.step && s.state === r.state)?.label, r.onSite, ...fields.map((f) => x.values?.[f.id])];
    })),
    Locations: sheet(['Contact', 'Local contact', 'Site', 'Address', 'Latitude', 'Longitude', 'Equipment', 'Serial number', 'History'],
      persons.flatMap((r) => (r.data.sites ?? []).flatMap((s) => (s.equipment?.length ? s.equipment : [{}]).map((x) =>
        [r.name, r.id, s.name, s.address, s.lat, s.lon, x.name, x.serial, x.notes])))),
    Notes: sheet(['Local activity', 'Time', 'Staff', 'Note', 'Time on device', 'Work completed', 'Accepted by'], db.notes.map((n) => {
      const report = reportOf(n.report);
      return [n.entry, iso(n._record.created_at), n.changed_by, n.message, iso(n.occurred), report?.summary, report?.name];
    })),
    Settings: sheet([...columns, ...slots, ...names], [[source.source, source.account, source.syncId, source.id, source.updated, '0',
      ...legacy.map((f) => f && f.enabled !== false ? '1' : '0'), ...legacy.map((f) => f?.label)]]),
    Fields: sheet(['Key', 'Label', 'Use on', 'Type', 'Visible'], db.fields.map((f) => [f.id, f.label, f.for, f.type, f.enabled !== false ? '1' : '0'])),
  };
}
export const csv = (rows) => '\ufeff' + rows.map((row) => row.map((value) => {
  const safe = /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}).join(',')).join('\r\n');
const xml = (value) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const xmlStart = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns = 'http://schemas.openxmlformats.org';
const book = ns + '/spreadsheetml/2006/main', rel = ns + '/officeDocument/2006/relationships';
const relation = (rows) => `<Relationships xmlns="${ns}/package/2006/relationships">${rows.join('')}</Relationships>`;
const type = (part, name) => `<Override PartName="/xl/${part}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${name}+xml"/>`;
function column(i) {
  let name = '';
  for (let n = i + 1; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}
export function workbook(sheets) {
  const zip = new yazl.ZipFile(), links = [], parts = [], types = [];
  const add = (name, value) => zip.addBuffer(Buffer.from(xmlStart + value), name);
  for (const [index, [name, rows]] of Object.entries(sheets).entries()) {
    const i = index + 1, path = `worksheets/sheet${i}.xml`;
    types.push(type(path, 'worksheet'));
    links.push(`<Relationship Id="rId${i}" Type="${rel}/worksheet" Target="${path}"/>`);
    parts.push(`<sheet name="${name}" sheetId="${i}" r:id="rId${i}"/>`);
    const data = rows.map((row, y) => `<row r="${y + 1}">` + row.map((v, x) =>
      `<c r="${column(x)}${y + 1}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`).join('') + '</row>').join('');
    add('xl/' + path, `<worksheet xmlns="${book}"><sheetData>${data}</sheetData></worksheet>`);
  }
  add('[Content_Types].xml', `<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type('workbook.xml', 'sheet.main')}${types.join('')}</Types>`);
  add('_rels/.rels', relation([`<Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/>`]));
  add('xl/_rels/workbook.xml.rels', relation(links));
  add('xl/workbook.xml', `<workbook xmlns="${book}" xmlns:r="${rel}"><sheets>${parts.join('')}</sheets></workbook>`);
  zip.end();
  return zip.outputStream;
}
