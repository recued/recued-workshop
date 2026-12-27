/** Small spreadsheets, reviewed on the device. No connection to the source system. */
import { newTap } from '../fields.js';
import { mappedRows, workbook } from '../spreadsheet.js';
import { button, h, note, sheet, working } from '../ui.js';
import { iso, stages, valuesOf } from './register-model.js';

const slots = Array.from({ length: 10 }, (_, i) => 's' + (i + 1));
const source = ['Source', 'UserID', 'SyncID', 'ID', 'DateUpdate', 'isDeleted'];
const contacts = ['Name', 'FirstName', 'LastName', 'Company', 'Category', 'CategoryID', 'Mobile', 'Email', 'Work', 'Home', 'Fax',
  'Address', 'Birthday', 'Gender', 'CreateDate', 'Notes', 'Latitude', 'Longitude'];
const entries = ['ClientID', 'Description', 'Date', 'Duration', 'BellTime', 'Kind', 'Stage', 'Notes', 'Address', ...slots];
const aliases = {
  Source: ['external_source'], UserID: ['external_account_id', 'User ID'], SyncID: ['external_id', 'Sync ID'],
  Name: ['Display name', 'Full name'], FirstName: ['First name'], LastName: ['Last name'], CategoryID: ['Category ID'],
  Work: ['Work phone'], Home: ['Home phone'], Mobile: ['Mobile phone'], Birthday: ['Date of birth'], CreateDate: ['Create date'],
  DateUpdate: ['Date updated'], isDeleted: ['Is deleted'], ClientID: ['Client ID'], BellTime: ['Bell time'],
};
const spec = (entry) => {
  const columns = [...source, ...(entry ? entries : contacts)];
  const example = { Source: 'address-book', UserID: '07', SyncID: entry ? 'call-001' : 'client-001', FirstName: 'Robin', LastName: 'Lee',
    ClientID: 'client-001', Description: 'Discussed opening hours', Date: '2026-12-14T15:00:00-08:00', Duration: '5', Kind: 'log' };
  return { name: entry ? 'Import activities' : 'Import contacts', columns,
    aliases: columns.map((c) => aliases[c] ?? []),
    example: columns.map((key) => example[key] ?? ''),
    help: entry ? 'Import contacts first. Match ClientID to their external ID in the same source and account. Use minutes and include the time zone.' :
      'Choose up to 200 contacts. Keep identifiers and dates as text. Include Source, UserID and SyncID for repeat imports.' };
};
const keyOf = (row) => row.external_id && JSON.stringify([row.external_source, row.external_account_id, row.external_id]);
const present = (value) => value && !value.startsWith('0000-00-00') ? value : '';
const validDate = (value) => /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && iso(value).slice(0, 10) === value;
function timestamp(value, index) {
  if (!present(value)) return '';
  if (!validDate(value.slice(0, 10)) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new Error(`Row ${index} needs a date and time with a time zone, like 2026-10-09T14:30:00-07:00.`);
  }
  return iso(value);
}
export function preview(grid, db, entry) {
  const format = spec(entry), existing = new Set([...(entry ? db.items : db.clients.values())].map(keyOf));
  const clients = new Map([...db.clients.values()].map((c) => [keyOf(c), c]));
  const seen = new Set(), rows = [];
  let skipped = 0;
  for (const [i, cells] of mappedRows(grid, format).entries()) {
    const n = i + 2, r = Object.fromEntries(format.columns.map((c, j) => [c, cells[j]]));
    const common = { external_source: r.Source, external_account_id: r.UserID, external_id: r.SyncID || r.ID, archived: r.isDeleted === '1' };
    const key = keyOf(common);
    if ((entry || r.Source || r.UserID || key) && !(key && r.Source && r.UserID)) throw new Error(`Row ${n} needs Source, UserID and SyncID or ID.`);
    if (!['', '0', '1'].includes(r.isDeleted)) throw new Error(`Check isDeleted on row ${n}. Use 0 or 1.`);
    if (key && seen.has(key)) throw new Error(`Row ${n} repeats an external ID in this file.`);
    if (key) seen.add(key);
    if (key && existing.has(key)) { skipped++; continue; }
    const data = { sourceId: r.ID, syncId: r.SyncID, sourceUpdated: present(r.DateUpdate), notes: r.Notes, address: r.Address };
    if (!entry) {
      const name = r.Name || [r.FirstName, r.LastName].filter(Boolean).join(' ') || r.Company;
      if (!name) throw new Error(`Row ${n} needs a name or company.`);
      const birthday = present(r.Birthday);
      if (birthday && !validDate(birthday)) throw new Error(`Check Birthday on row ${n}. Use YYYY-MM-DD.`);
      rows.push({ ...common, name, category: r.Category, email: r.Email, mobile: r.Mobile, data: { ...data, firstName: r.FirstName,
        lastName: r.LastName, categoryId: r.CategoryID, company: r.Company, birthday, gender: r.Gender, sourceCreated: present(r.CreateDate),
        work: r.Work, home: r.Home, fax: r.Fax, lat: r.Latitude, lon: r.Longitude } });
    } else {
      const person = clients.get(keyOf({ ...common, external_id: r.ClientID }));
      if (!r.ClientID || !person || person.archived) throw new Error(`Row ${n} needs a matching active contact. Check ClientID, Source and UserID.`);
      const kind = r.Kind || 'log', state = r.Stage || stages[kind]?.[0];
      if (!Object.hasOwn(stages, kind) || !stages[kind].includes(state) || !r.Description) throw new Error(`Check Kind, Stage and Description on row ${n}.`);
      if (r.Duration && (!/^\d+$/.test(r.Duration) || !Number.isSafeInteger(Number(r.Duration)))) throw new Error(`Use whole minutes on row ${n}.`);
      const when_at = timestamp(r.Date, n), bell = timestamp(r.BellTime, n);
      if ((state === 'Scheduled' && !when_at) || (kind === 'reminder' && !bell)) throw new Error(`Row ${n} needs a scheduled or follow-up time.`);
      if (kind === 'job' && !data.address) {
        for (const k of ['address', 'lat', 'lon']) data[k] = person.data[k] ?? '';
      }
      rows.push({ ...common, client: person.id, kind, state, subject: r.Description, duration: Number(r.Duration), when_at, bell,
        data: { ...data, timed: Boolean(r.Duration), sourceClient: r.ClientID, values: Object.fromEntries(slots.filter((k) => r[k]).map((k) => [k, r[k]])) } });
    }
  }
  return { rows, skipped };
}
export function importRows(d, entry) {
  const format = spec(entry);
  return sheet(format.name, (close) => {
    const feedback = h('p', { role: 'status' }), list = h('div', { class: 'rg-stack' });
    const file = workbook(format, (grid) => {
      const { rows, skipped } = preview(grid, d.db, entry);
      const jobs = rows.map((row) => ({ id: newTap(), tap: newTap(), ...valuesOf(row) }));
      feedback.textContent = `${jobs.length} new · ${skipped} already imported · ${rows.filter((r) => r.archived).length} archived`;
      const confirm = button('Import rows', (e) => working(e.currentTarget, async () => {
        file.hidden = true;
        while (jobs.length) {
          if (!await d.write(entry ? 'adds' : 'creates', jobs[0], format.name)) {
            feedback.textContent = `Stopped with ${jobs.length} left. Check the saved rows before retrying.`;
            await d.load(); return;
          }
          jobs.shift();
          feedback.textContent = `Saved ${rows.length - jobs.length} of ${rows.length}`;
        }
        await d.load(); close(); note(feedback.textContent, 'success');
      }), { kind: 'main', disabled: !rows.length });
      list.replaceChildren(h('div', { class: 'sheet-rows' }, rows.map((r) => h('p', {}, r.archived && 'Archived · ', r.name ?? r.subject,
        entry && ' · ' + d.db.clients.get(r.client).name))), confirm);
    }, (message) => { feedback.textContent = message; }, () => list.replaceChildren());
    return h('div', {}, file, feedback, list);
  });
}
