/** Small spreadsheets, reviewed on the device. No connection to the source system. */
import { sqlUTC } from './register-clock.js';
import { choose, field } from './register-editor.js';
import { importBatches, possibleContacts, undoValues } from './register-work.js';
import { newTap } from '../fields.js';
import { mappedRows, unmappedColumns, workbook } from '../spreadsheet.js';
import { button, group, h, note, sheet, working } from '../ui.js';
import { iso, prepare, showDate, stages, valuesOf } from './register-model.js';
import { reportLink } from '../file-review.js';

const slots = Array.from({ length: 10 }, (_, i) => 's' + (i + 1));
const source = ['Source', 'UserID', 'SyncID', 'ID', 'DateUpdate', 'isDeleted'];
const contacts = ['Name', 'FirstName', 'LastName', 'Company', 'Category', 'CategoryID', 'Mobile', 'Email', 'Work', 'Home', 'Fax',
  'Address', 'Birthday', 'Gender', 'CreateDate', 'Notes', 'Latitude', 'Longitude'];
const entries = ['ClientID', 'Description', 'Date', 'Duration', 'BellTime', 'Kind', 'Stage', 'Notes', 'Address', 'ActivityType', 'NextAction', 'Amount', ...slots];
const aliases = {
  Source: ['external_source'], UserID: ['external_account_id', 'User ID'], SyncID: ['external_id', 'Sync ID'],
  Name: ['Display name', 'Full name'], FirstName: ['First name'], LastName: ['Last name'], CategoryID: ['Category ID'],
  Work: ['Work phone'], Home: ['Home phone'], Mobile: ['Mobile phone'], Birthday: ['Date of birth'], CreateDate: ['Create date'],
  DateUpdate: ['Date updated'], isDeleted: ['Is deleted'], ClientID: ['Client ID'], BellTime: ['Bell time'],
};
export const spec = (entry) => {
  const columns = [...source, ...(entry ? entries : contacts)];
  const example = { Source: 'address-book', UserID: '07', SyncID: entry ? 'call-001' : 'client-001', FirstName: 'Robin', LastName: 'Lee',
    ClientID: 'client-001', Description: 'Discussed opening hours', Date: '2026-12-14T15:00:00-08:00', Duration: '5', Kind: 'log' };
  return { name: entry ? 'Import activities' : 'Import contacts', columns,
    aliases: columns.map((c) => aliases[c] ?? []),
    example: columns.map((key) => example[key] ?? ''),
    help: entry ? 'Import contacts first. Match ClientID to their external ID in the same source and account. Use minutes and include the time zone.' :
      'Choose up to 200 contacts. Keep identifiers and dates as text. Include Source, UserID and SyncID for repeat imports.' };
};
export const keyOf = (row) => row.external_id && JSON.stringify([row.external_source, row.external_account_id, row.external_id]);
const present = (value) => value && !value.startsWith('0000-00-00') ? value : '';
const validDate = (value) => /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && iso(value).slice(0, 10) === value;
function timestamp(value, index) {
  if (!present(value)) return '';
  if (!validDate(value.slice(0, 10)) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new Error(`Row ${index} needs a date and time with a time zone, like 2026-10-09T14:30:00-07:00.`);
  }
  return iso(value);
}
export function preview(grid, db, entry, utc = false, migration = false) {
  const format = spec(entry), existing = new Map([...(entry ? db.items : db.clients.values())].map((x) => [keyOf(x), x]));
  const stamp = (value) => utc ? sqlUTC(value) : value;
  const clients = new Map([...db.clients.values()].map((c) => [keyOf(c), c]));
  const seen = new Set(), rows = [];
  let skipped = 0;
  for (const [i, cells] of mappedRows(grid, format, migration ? 50000 : 200).entries()) {
    const n = i + 2, r = Object.fromEntries(format.columns.map((c, j) => [c, cells[j]]));
    const common = { external_source: r.Source, external_account_id: r.UserID, external_id: r.SyncID || r.ID, archived: r.isDeleted === '1' };
    const key = keyOf(common);
    if ((migration || entry || r.Source || r.UserID || key) && !(key && r.Source && r.UserID)) throw new Error(`Row ${n} needs Source, UserID and SyncID or ID.`);
    if (!['', '0', '1'].includes(r.isDeleted)) throw new Error(`Check isDeleted on row ${n}. Use 0 or 1.`);
    if (key && seen.has(key)) throw new Error(`Row ${n} repeats an external ID in this file.`);
    if (key) seen.add(key);
    const prior = key && existing.get(key);
    const undo = prior?.data?.imported;
    const restore = prior?.archived && undo?.undone && undo.undoTap && prior.last_tap === undo.undoTap;
    if (prior && !restore && !migration) { skipped++; continue; }
    if (migration) for (const raw of [r.DateUpdate, r.CreateDate]) {
      if (present(raw) && !validDate(raw)) timestamp(sqlUTC(raw), n);
    }
    if (restore) common.replace = { id: prior.id, seen: prior._record.revision };
    const data = { sourceId: r.ID, syncId: r.SyncID, sourceUpdated: present(r.DateUpdate), notes: r.Notes, address: r.Address };
    if (restore) data.previousImports = [...prior.data.previousImports ?? [], prior.data.imported];
    if (!entry) {
      const name = r.Name || [r.FirstName, r.LastName].filter(Boolean).join(' ') || r.Company;
      if (!name) throw new Error(`Row ${n} needs a name or company.`);
      const birthday = present(r.Birthday);
      if (birthday && !validDate(birthday)) throw new Error(`Check Birthday on row ${n}. Use YYYY-MM-DD.`);
      rows.push({ ...common, name, category: r.Category, email: r.Email, mobile: r.Mobile, data: { ...data, firstName: r.FirstName,
        lastName: r.LastName, categoryId: r.CategoryID, company: r.Company, birthday, gender: r.Gender, sourceCreated: present(r.CreateDate),
        work: r.Work, home: r.Home, fax: r.Fax, lat: r.Latitude, lon: r.Longitude } });
    } else {
      let person = clients.get(keyOf({ ...common, external_id: r.ClientID }));
      const walked = new Set();
      while (person?.merged_into && !walked.has(person.id)) { walked.add(person.id); person = db.clients.get(person.merged_into); }
      if (!r.ClientID || !person || person.archived || (restore && prior.client !== person.id)) throw new Error(`Row ${n} needs a matching active contact. Check ClientID, Source and UserID.`);
      const kind = r.Kind || 'log', state = r.Stage || stages[kind]?.[0];
      if (!Object.hasOwn(stages, kind) || !stages[kind].includes(state) || !r.Description) throw new Error(`Check Kind, Stage and Description on row ${n}.`);
      if (r.Duration && (!/^\d+$/.test(r.Duration) || !Number.isSafeInteger(Number(r.Duration)))) throw new Error(`Use whole minutes on row ${n}.`);
      const when_at = timestamp(stamp(r.Date), n), bell = timestamp(stamp(r.BellTime), n);
      if (r.Amount && (!/^\d+(\.\d{1,2})?$/.test(r.Amount) || !Number.isSafeInteger(Math.round(Number(r.Amount) * 100)))) throw new Error(`Check Amount on row ${n}.`);
      data.priced = Boolean(r.Amount); data.channel = r.ActivityType; data.action = r.NextAction;
      if ((state === 'Scheduled' && !when_at) || ((kind === 'reminder' || data.action) && !bell)) throw new Error(`Row ${n} needs a scheduled or follow-up time.`);
      if (kind === 'job' && !data.address) {
        for (const k of ['address', 'lat', 'lon']) data[k] = person.data[k] ?? '';
      }
      rows.push({ ...common, client: person.id, kind, state, amount: Math.round(Number(r.Amount) * 100), subject: r.Description, duration: Number(r.Duration), when_at, bell,
        data: { ...data, timed: Boolean(r.Duration), sourceClient: r.ClientID, values: Object.fromEntries(slots.filter((k) => r[k]).map((k) => [k, r[k]])) } });
    }
  }
  return { rows, skipped };
}
export function checkCapacity(d, db, contacts, entries) {
  const fields = d.ctx.tool(d.ctx.screen.from)?.fields;
  if (fields?.register_part && fields.register_cursor) return;
  if (db.clients.size + contacts > 1000 || db.items.length + entries > 1000)
    throw new Error('Update the register pack in Recued before importing more than 1,000 records in either list.');
}
function skippedColumns(names) {
  return names.length ? [h('p', {}, 'These columns will be skipped · ' + names.join(', '))] : [];
}
const simpleList = {
  name: 'Import a contact list', columns: ['Name', 'Phone', 'Email', 'Company'],
  example: ['Robin Lee', '5550101', 'robin@example.com', 'Example'],
  help: 'Choose up to 200 contacts. Match your columns, then review names, phones and emails. Possible matches start unchecked. Each selected row adds a separate contact.',
};
const contactFields = {
  Name: ['Full name', 'Name', 'Display name', 'Contact name'], Mobile: ['Mobile phone', 'Mobile', 'Phone', 'Phone number', 'Cell'],
  Email: ['Email', 'Email address'], Company: ['Company', 'Organization', 'Company name'],
  FirstName: ['First name', 'Given name'], LastName: ['Last name', 'Family name', 'Surname'],
  Work: ['Work phone', 'Work', 'Business phone'], Home: ['Home phone', 'Home'], Address: ['Address', 'Postal address'],
  Category: ['Category', 'Group'], Notes: ['Notes', 'Comments'], Fax: ['Fax'], Birthday: ['Birthday', 'Date of birth'],
};

// Keep the source cells on this device. Only explicitly matched contact fields
// go into the normal preview. A column such as "ID" never implies an account.
function matchContacts([header, ...rows], controls, review, error) {
  if (!header?.length || !rows.length || rows.length > 200 || header.length > 500)
    throw new Error('Choose a list with a header, up to 200 contacts and at most 500 columns.');
  const clean = (name) => String(name).normalize('NFKC').toLowerCase().replace(/[ _-]+/g, '');
  const labels = header.map((name, i) => String(name || 'Column ' + (i + 1)));
  const options = [['', 'Skip'], ...labels.map((label, i) => [String(i), label + (rows[0][i] ? ' · ' + String(rows[0][i]).slice(0, 32) : '')])];
  const picks = new Map();
  const draw = () => {
    const used = new Map();
    for (const [key, input] of picks) {
      if (!input.value) continue;
      const index = Number(input.value);
      if (used.has(index)) return error('Choose “' + labels[index] + '” only once.');
      used.set(index, key);
    }
    const columns = labels.map((_, i) => used.get(i) || '');
    if (!columns.some(c => ['Name', 'FirstName', 'LastName', 'Company'].includes(c)))
      return error('Match a name or company column so you can recognise each contact.');
    try { review([columns, ...rows], labels.filter((_, i) => !used.has(i))); }
    catch (e) { error(e.message); }
  };
  const fields = Object.entries(contactFields).map(([key, names]) => {
    const matches = labels.flatMap((label, i) => names.some(name => clean(name) === clean(label)) ? [String(i)] : []);
    const input = choose(options, matches.length === 1 ? matches[0] : '', { onchange: draw });
    picks.set(key, input);
    return field(names[0], input);
  });
  controls.replaceChildren(group('Match your columns',
    h('p', { class: 'help' }, 'Check the suggested columns. Each choice shows an example from the first row.'),
    h('div', { class: 'rg-grid' }, fields.slice(0, 4)),
    h('details', { open: !picks.get('Name').value }, h('summary', {}, 'More contact fields'), h('div', { class: 'rg-grid' }, fields.slice(4)))));
  draw();
}
// Compare the entire current register, including records outside the visible
// window. Never fall back to the view on the phone after a failed refresh.
export async function freshRegister(d) {
  const data = d.ctx.tool(d.ctx.screen.from)?.fields?.register_prefix
    ? await d.query({ action: 'all', fresh: true }) : await d.ctx.look(d.ctx.screen.from, {});
  if (!Array.isArray(data?.clients) || !Array.isArray(data.items) || data.who !== d.db.who)
    throw new Error('Reconnect with the same account to check the register.');
  return prepare(data);
}

export function importRows(d, entry, { simple = false } = {}) {
  const format = simple ? simpleList : spec(entry);
  return sheet(format.name, (close) => {
    const feedback = h('p', { role: 'status' }), list = h('div', { class: 'rg-stack' });
    const controls = h('div', { class: 'rg-form' });
    const utc = h('input', { type: 'checkbox' });
    const actor = d.ctx.app.me.id;
    const active = () => feedback.closest('dialog')?.open && d.ctx.app.me?.id === actor;
    const compare = (grid, db) => {
      const { rows, skipped } = preview(grid, db, entry, utc.checked);
      const matches = !entry && rows.some(r => !keyOf(r)) ? possibleContacts(rows, db.clients.values()) : [];
      return { rows, skipped, matches };
    };
    let current = d.db;
    const review = (grid, skippedNames) => {
      const before = compare(grid, current);
      const { rows, skipped, matches } = before;
      const selected = () => rows.filter((_, i) => !checks[i] || checks[i].checked);
      const count = () => {
        const n = selected().length;
        feedback.textContent = n + ' selected · ' + skipped + ' already imported · ' + selected().filter(r => r.archived).length + ' archived' +
          (matches.length ? ' · ' + checks.filter((check, i) => check && matches[i].length).length + ' possible duplicates' : '');
        confirm.disabled = !n;
      };
      const checks = rows.map((r, i) => matches[i] && !keyOf(r) && h('input', { type: 'checkbox', checked: !matches[i].length, onchange: count }));
      const confirm = button('Import rows', (e) => working(e.currentTarget, async () => {
        const chosen = selected();
        if (!chosen.length || !active()) return;
        file.hidden = true; controls.hidden = true; utc.disabled = true; list.inert = true;
        feedback.textContent = 'Comparing with current records…';
        try {
          current = await freshRegister(d);
          if (!active()) return;
          if (JSON.stringify(before) !== JSON.stringify(compare(grid, current))) {
            review(grid, skippedNames);
            list.prepend(h('p', { class: 'banner warning' }, 'The register changed. Review the new matches and select rows again.'));
            return;
          }
          const fresh = chosen.filter(r => !r.replace).length;
          checkCapacity(d, current, entry ? 0 : fresh, entry ? fresh : 0);
        } catch (err) { error(err.message); return; }
        finally { file.hidden = false; controls.hidden = false; utc.disabled = false; list.inert = false; }
        file.hidden = true; controls.hidden = true; utc.disabled = true;
        list.replaceChildren();
        const omitted = rows.length - chosen.length;
        const batch = { id: newTap(), at: Date.now(), total: rows.length + skipped, skipped, omitted, type: entry ? 'Activities' : 'Contacts' };
        const jobs = chosen.map((r) => {
          const tap = newTap(), data = { ...r.data, imported: { ...batch, tap } };
          return { id: newTap(), ...r.replace, tap, ...valuesOf({ ...r, data }) };
        });
        let attempted = 0;
        for (const job of jobs) {
          if (!active()) break;
          feedback.textContent = 'Saving ' + (++attempted) + ' of ' + jobs.length;
          const edit = job.seen !== undefined;
          if (!await d.write(entry ? edit ? 'changes' : 'adds' : edit ? 'edits' : 'creates', job, format.name)) break;
        }
        await d.load();
        const verify = async () => {
          if (!active()) return;
          feedback.textContent = 'Checking saved rows…';
          const db = await freshRegister(d).catch(() => null);
          if (!active()) return;
          const outcomes = jobs.map((job, i) => {
            if (i >= attempted) return 'pending';
            const row = (entry ? db?.entries : db?.clients)?.get(job.id);
            return row?.last_tap === job.tap && Object.entries(valuesOf(row)).every(([k, value]) => job[k] === value) ? 'verified' : 'uncertain';
          });
          const n = outcomes.filter(k => k === 'verified').length;
          const message = n + ' of ' + jobs.length + ' verified.' + (omitted ? ' ' + omitted + ' left out.' : '');
          if (n === jobs.length) { close(); note(message, 'success'); return; }
          feedback.textContent = message + ' Review Import history before retrying. No more rows will be sent.';
          list.replaceChildren(...[simple && reportLink(rows.map(r => outcomes[chosen.indexOf(r)] ?? 'skipped')),
            button('Check again', (ev) => working(ev.currentTarget, verify))].filter(Boolean));
        };
        await verify();
      }), { kind: 'main' });
      list.replaceChildren(...skippedColumns(skippedNames),
        h('div', { class: 'sheet-rows' }, rows.map((r, i) => h(checks[i] ? 'label' : 'p', {}, checks[i],
          h('span', {}, (i + 1) + ' · ', r.archived && 'Archived · ', r.name ?? r.subject,
            checks[i] && h('small', { class: 'help' }, [r.email, r.mobile, r.data.company].filter(Boolean).map(v => ' · ' + v)),
            entry && ' · ' + current.clients.get(r.client).name, checks[i] && matches[i].length > 0 &&
              h('p', { class: 'help' }, 'Possible duplicate · ' + matches[i].join(' · ')))))),
        ...[simple && reportLink(matches.map(m => m.length ? 'possible' : 'add')), confirm].filter(Boolean));
      count();
    };
    const error = (message) => { list.replaceChildren(); feedback.textContent = message; };
    const file = workbook(format, (grid) => simple ? matchContacts(grid, controls, review, error) :
      review(grid, unmappedColumns(grid[0], format)), error, () => { controls.replaceChildren(); error(''); });
    utc.onchange = () => { list.replaceChildren(); feedback.textContent = 'Choose the spreadsheet again to check its times.'; };
    return h('div', {}, entry && h('label', { class: 'field check' }, utc, 'Times without an offset are UTC in this file'), file, simple && controls, feedback, list);
  });
}

export const legacy = {
  name: 'Import field settings', columns: [...source, ...slots, ...slots.map((_, i) => 'sn' + (i + 1))],
  example: ['contacts', '07', 'pref01', '', '', '0', '1', ...Array(9).fill('0'), 'Technician', ...Array(9).fill('')],
  help: 'Choose one account’s settings. The field names and visibility apply to the whole business. Only the ten original activity fields change.',
};
export function readSettings(grid, db) {
  const [cells] = mappedRows(grid, legacy, 1);
  const r = Object.fromEntries(legacy.columns.map((name, i) => [name, cells[i]]));
  if (r.isDeleted && r.isDeleted !== '0') throw new Error('Choose an active settings row.');
  if (!slots.some((k, i) => r[k] || r['sn' + (i + 1)])) throw new Error('Provide at least one field label or visibility flag.');
  const fields = db.fields.filter((f) => !slots.includes(f.id));
  for (const [i, id] of slots.entries()) {
    if (!['0', '1', ''].includes(r[id])) throw new Error(`Use 0 or 1 for ${id}.`);
    const prior = db.fields.find((x) => x.id === id);
    const label = r['sn' + (i + 1)] || prior?.label || 'Field ' + (i + 1);
    const enabled = r[id] ? r[id] === '1' : prior?.enabled ?? !!r['sn' + (i + 1)];
    fields.push({ ...prior, id, type: 'text', for: 'entry', label, enabled });
  }
  if (new Set(fields.map((x) => x.label.toLowerCase())).size !== fields.length) throw new Error('Choose distinct names for the fields.');
  return { fields, fieldSource: { source: r.Source, account: r.UserID, id: r.ID, syncId: r.SyncID, updated: present(r.DateUpdate) } };
}
export function fieldImport(d) {
  return sheet(legacy.name, (close) => {
    const checked = h('div', { class: 'rg-stack' }), db = d.db;
    const file = workbook(legacy, (grid) => {
      const next = readSettings(grid, db);
      const save = button('Apply field settings', (e) => working(e.currentTarget, async () => {
        const details = JSON.stringify({ ...db.settings, ...next });
        if (await d.write('settings', { id: 'settings', tap: newTap(), seen: db.preferences?._record.revision ?? 0, details }, legacy.name)) {
          await d.load(); close();
        }
      }), { kind: 'main' });
      checked.replaceChildren(...skippedColumns(unmappedColumns(grid[0], legacy)), ...next.fields.filter((f) => slots.includes(f.id)).map((f) =>
        h('p', {}, `${f.id} · ${f.label} · ${f.enabled ? 'Visible' : 'Hidden'}`)), save);
    }, (message) => { checked.textContent = message; }, () => checked.replaceChildren());
    return h('div', {}, file, checked);
  });
}
export function importHistory(d) {
  const batches = importBatches(d.db);
  return sheet('Import history', (close) => h('div', {}, !batches.length && h('p', {}, 'No tracked imports yet.'),
    batches.map((batch) => {
      const saved = batch.total, skipped = batch.skipped, omitted = batch.omitted || 0, missing = batch.expected - saved - skipped - omitted;
      const result = h('p', { role: 'status' });
      const undo = button('Undo import', (e) => working(e.currentTarget, async () => {
        if (!confirm(`Archive ${batch.safe.length} untouched records from this import? Changes to other records stay in place.`)) return;
        await d.load();
        const live = await d.complete();
        if (d.stale || !live) return note('Refresh the register before undoing an import.', 'danger');
        const latest = importBatches(live).find((b) => b.id === batch.id);
        const checked = new Set(batch.safe.map((r) => r.id));
        const safe = (latest?.safe ?? []).filter((row) => checked.has(row.id));
        let n = 0;
        for (const row of safe) {
          const tap = newTap();
          if (!await d.write(row.kind ? 'changes' : 'edits', { id: row.id, tap, seen: row._record.revision, ...undoValues(row, tap) }, 'Undo import')) break;
          n++; result.textContent = `Archived ${n} of ${batch.safe.length}`;
        }
        await d.load(); close(); note(`Archived ${n} of ${batch.safe.length} records.`);
      }));
      return group(batch.type + ' · ' + showDate(batch.at),
        h('p', {}, `${batch.expected} source rows · ${saved} saved · ${skipped} already present · ${missing} missing`, omitted && ' · ' + omitted + ' left out' || ''),
        h('p', { class: 'help' }, `${batch.undone.length} undone · ${batch.protected.length} protected by edits or linked work. Undo archives untouched rows.`),
        d.ctx.screen.settings && batch.safe.length > 0 && undo, result);
    })));
}
export function exportSheet(d) {
  return sheet('Export', (close) => {
    const format = h('select', { 'aria-label': 'Download format' },
      h('option', { value: 'all' }, 'Excel workbook · All sheets'),
      ...['Contacts', 'Activities', 'Locations', 'Notes', 'Settings', 'Fields'].map((name) => h('option', { value: name }, 'CSV · ' + name)));
    return h('div', {}, h('p', {}, 'Includes archived records and personal information. Keep the downloaded file private. Attachments stay in Workshop.'),
      format, button('Download', (e) => working(e.currentTarget, async () => {
        try {
          const reply = await fetch('./api/register/export', { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ layout: d.ctx.layoutId, sheet: format.value }) });
          if (!reply.ok) throw new Error();
          const url = URL.createObjectURL(await reply.blob());
          const a = h('a', { download: format.value === 'all' ? 'register.xlsx' : format.value + '.csv', href: url });
          document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
          close();
        } catch { note('Export unavailable. Check your access and connection.', 'danger'); }
      }), { kind: 'main' }));
  });
}
