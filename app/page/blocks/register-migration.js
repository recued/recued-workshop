import { migrationSources } from './register-sources.js';
/** Account imports are resumable from the source IDs already saved in Recued.
 * Never infer identity from a name, phone number or row position. */
import { checkCapacity, importRows, keyOf, legacy, preview, readSettings, spec } from './register-import.js';
import { prepare, valuesOf } from './register-model.js';
import { showDate, zone } from './register-clock.js';
import { button, group, h, sheet, working } from '../ui.js';
import { newTap } from '../fields.js';
import { mappedRows, unmappedColumns } from '../spreadsheet.js';
import { readTable } from './roster.js';

const help = (message) => h('p', { class: 'help' }, message);
const stack = (...parts) => h('div', { class: 'rg-stack rg-form' }, parts);
const line = (...parts) => h('div', { class: 'row' }, parts);
const main = { kind: 'main' };
const run = (title, fn, style) => button(title, (e) => working(e.currentTarget, fn), style);
const fail = (message) => { throw new Error(message); };
const account = (row) => JSON.stringify([row.external_source, row.external_account_id]);
const fieldKey = (f) => [f.id, f.label, f.enabled, f.type];
const ten = (fields) => fields.filter((f) => /^s([1-9]|10)$/.test(f.id)).map(fieldKey).sort();
const different = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

function differences(row, original) {
  const a = valuesOf(row), b = valuesOf(original);
  const fields = Object.keys(a).filter((k) => k !== 'details' && different(a[k], b[k]));
  for (const k of Object.keys(row.data)) {
    if (k === 'previousImports') continue;
    if (k === 'values') {
      for (let i = 1; i <= 10; i++) if ((row.data.values?.['s' + i] || '') !== (original.data.values?.['s' + i] || '')) fields.push('s' + i);
    } else if (different(row.data[k] ?? '', original.data[k] ?? '')) fields.push(k);
  }
  return fields;
}

export function migrationPlan(data, db) {
  const fields = data.settings && readSettings(data.settings, db);
  const contacts = preview(data.contacts, db, false, data.utc, true).rows;
  const unmapped = { Contacts: unmappedColumns(data.contacts[0], spec(false)) };
  if (data.settings) unmapped.Settings = unmappedColumns(data.settings[0], legacy);
  const scope = account(contacts[0]);
  if (fields && (JSON.stringify([fields.fieldSource.source, fields.fieldSource.account]) !== scope))
    fail('Field settings belong to another source or account.');
  const categories = new Map(), additions = [], named = new Set(db.categories.map((c) => c.name));
  if (data.categories) {
    const columns = ['Source', 'UserID', 'SyncID', 'ID', 'Name', 'isDeleted'];
    unmapped.Categories = unmappedColumns(data.categories[0], { columns });
    for (const [source, user, sync, id, name, deleted] of mappedRows(data.categories, { columns }, 50000)) {
      if (JSON.stringify([source, user]) !== scope || !(sync || id) || !name || !['', '0', '1'].includes(deleted))
        fail('Check the source, account, IDs and names in Categories.');
      if (categories.has(sync || id)) fail('A category ID was repeated.');
      categories.set(sync || id, name);
      if (deleted !== '1' && !named.has(name)) {
        named.add(name);
        additions.push({ id: data.id + '-group-' + categories.size, name, source, account: user, external_id: sync || id });
      }
    }
  }
  const clients = new Map(db.clients);
  const counts = [], changes = [], jobs = [];
  const add = (rows, records, type) => {
    const prior = new Map();
    for (const r of records) {
      if (!keyOf(r) || account(r) !== scope) continue;
      if (prior.has(keyOf(r))) fail('Two saved records have the same source ID. Review duplicates first.');
      prior.set(keyOf(r), r);
    }
    const totals = { type, source: rows.length, inRegister: prior.size, outsideFile: prior.size, matched: 0, changed: 0, pending: 0, archived: 0, saved: 0 };
    for (const [i, row] of rows.entries()) {
      if (scope !== account(row)) fail('Select files for just one source account.');
      const entry = !!row.kind, original = prior.get(keyOf(row));
      if (!entry && data.sites?.has(row.external_id)) row.data.sites = data.sites.get(row.external_id);
      if (!entry && data.categories && row.data.categoryId) {
        const name = categories.get(row.data.categoryId);
        if (!name) fail('Missing category for contact ' + row.external_id + '.');
        row.category = name;
      }
      if (row.archived) totals.archived++;
      if (original) totals.outsideFile--;
      if (original && !row.replace) {
        const fields = differences(row, original);
        if (fields.length) {
          totals.changed++;
          changes.push({ type, id: row.external_id, fields });
        } else totals.matched++;
        if (original.data.imported?.id === data.id + (entry ? '-a' : '-c')) totals.saved++;
        continue;
      }
      const id = row.replace?.id || data.id + (entry ? '-a-' : '-c-') + i;
      const tap = data.id + (entry ? '-at-' : '-ct-') + i;
      if (original?.data.imported?.id === data.id + (entry ? '-a' : '-c')) fail('An import was undone. Start a fresh migration.');
      if (!entry) clients.set(id, { ...row, id });
      jobs.push({ entry, row, id, tap, type, index: i });
      totals.pending++;
    }
    counts.push(totals);
  };
  add(contacts, db.clients.values(), 'Contacts');
  const activityList = data.activities && preview(data.activities, { ...db, clients }, true, data.utc, true);
  if (activityList) unmapped.Activities = unmappedColumns(data.activities[0], spec(true));
  const activities = activityList?.rows ?? [];
  add(activities, db.items, 'Activities');
  const updateFields = !!fields && different(ten(fields.fields), ten(db.fields));
  const settings = { ...fields, ...additions.length && { categories: [...db.categories, ...additions] } };
  const dates = activities.filter((r) => r.when_at || r.bell);
  const info = { omitted: Object.entries(unmapped).filter(([, columns]) => columns.length), source: contacts[0].external_source, user: contacts[0].external_account_id, counts, changes, categories: categories.size,
    categoriesToAdd: additions.length, linked: activities.length, timestamps: dates.length, zone: zone(),
    suggestions: additions.map(c => c.name),
    fields: fields ? ten(fields.fields) : [], verifiedFields: fields ? !updateFields : undefined,
    examples: dates.slice(0, 3).map((r) => [r.external_id, r.when_at || r.bell, showDate(r.when_at || r.bell)]) };
  return { jobs, info, settings, updateFields, review: updateFields || additions.length > 0 };
}

export function migrationJob(data, job) {
  const { row, id, entry, tap, type } = job;
  const batch = data.counts.find((r) => r.type === type);
  const imported = { id: data.id + (entry ? '-a' : '-c'), at: data.at, type, tap, total: batch.source, skipped: batch.source - batch.pending };
  const args = { id, tap, ...row.replace, ...valuesOf({ ...row, data: { ...row.data, imported } }) };
  const action = entry ? (row.replace ? 'changes' : 'adds') : (row.replace ? 'edits' : 'creates');
  return { action, args };
}

const keyFor = ({ app, layoutId }) => ['migration', layoutId, app.me.id];
export async function pendingMigration(ctx) {
  if (ctx.preview || !ctx.can(ctx.screen.settings)) return false;
  const key = keyFor(ctx);
  return (await ctx.app.store.keys('kept')).some((k) => Array.isArray(k) && !different(k, key));
}

export async function migrate(d) {
  const { app, screen } = d.ctx;
  const actor = app.me.id, key = keyFor(d.ctx), receipt = [...key, 'summary'];
  const page = stack(), status = h('p', { role: 'status' });
  let stopped = false, busy = false;
  const active = () => !stopped && page.closest('dialog')?.open && app.me?.id === actor;
  const progress = (text) => { status.textContent = text; };
  const read = async (data) => {
    const live = d.db?.window ? await d.query({ action: 'all', fresh: true }) : await d.ctx.look(screen.from, {});
    if (!live?.items || !live?.clients || !active()) fail('Reopen the assistant with a connection to verify this account.');
    const db = prepare(live);
    if (data && data.who !== db.who) fail('Reopen the assistant with the same staff account.');
    return db;
  };
  const download = (info) => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(info, null, 2)], { type: 'application/json' }));
    const a = h('a', { download: 'migration-report.json', href: url }); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  // The comparison can come from a Workshop computer in another time zone.
  const report = (saved, downloads) => {
    const info = { ...saved, zone: zone(), examples: saved.examples.map(([id, time]) => [id, time, showDate(time)]) };
    return stack(group(info.source + ' · ' + info.user,
      !downloads && info.omitted?.length > 0 && group('Columns that will be skipped', info.omitted.map(([name, columns]) => help(name + ' · ' + columns.join(', '))),
        help('Keep your original files to preserve this information.')),
      info.counts.map((r) => h('p', {}, r.type + ' · ' + r.source + ' source · ' + r.saved + ' saved this run · ' + r.matched +
        ' matching · ' + r.changed + ' different · ' + r.pending + ' missing · ' + r.archived + ' archived in source · ' +
        r.inRegister + ' already in this account · ' + r.outsideFile + ' outside this file')),
      info.categories > 0 && help('Categories · ' + info.categories + ' · New suggestions · ' + info.categoriesToAdd),
      info.suggestions?.length > 0 && group('New categories for everyone', info.suggestions.slice(0, 15).map(help),
        info.categoriesToAdd > 15 && help('Download the comparison to see all names.')),
      help('Linked activities · ' + info.linked + ' · With dates · ' + info.timestamps + ' · ' + info.zone),
      info.examples.map(([id, time, display]) => help([id, time, display].join(' · '))),
      info.fields.length > 0 && group(info.verifiedFields ? 'Fields match' : 'Review business-wide field settings',
        info.fields.map(([, name, visible]) => help(name + (visible ? ' · Visible' : ' · Hidden')))),
      info.changes.length > 0 && group('Kept existing records', help('Already saved values differ. No edits will be overwritten. See the report for all differences.'),
        info.changes.slice(0, 15).map((c) => help(c.type + ' · ' + c.id + ' · ' + c.fields.join(', ')))),
      downloads ?? button('Download comparison', () => download(info))));
  };
  const show = async (data) => {
    const db = await read(data);
    const plan = migrationPlan(data, db);
    const additions = plan.jobs.filter(j => !j.row.replace);
    checkCapacity(d, db, additions.filter(j => !j.entry).length, additions.filter(j => j.entry).length);
    const review = plan.review;
    const version = db.preferences?._record.revision || 0;
    const start = async () => {
      if (busy || !active()) return;
      busy = true;
      try {
        if (!app.store.lasting) fail('Use a private device with browser storage to keep a restart point.');
        if (plan.info.omitted.length && !confirm('Continue without the listed columns? Keep the original files.')) return;
        if (review && !confirm('Apply the reviewed field settings and new category suggestions to the entire business?')) return;
        const live = await read(data), current = migrationPlan(data, live);
        if (different(current.info, plan.info) || (live.preferences?._record.revision || 0) !== version)
          fail('The register changed. Review the files again.');
        data.counts ??= current.info.counts;
        const saved = await app.store.update('kept', key, (prior) => !prior || prior.id === data.id ? data : undefined);
        if (!saved) fail('There is already a migration in progress. Resume it before starting another.');
        if (!active()) return;
        d.migrationPending(true);
        page.replaceChildren(help('The source files are saved on this device until verification. Close to pause after the current row.'));
        if (review && !await d.write('settings', { id: 'settings', tap: data.id + '-settings', seen: version,
          details: JSON.stringify({ ...live.settings, ...current.settings }) }, 'Apply field settings')) fail('Field settings were not confirmed.');
        let n = 0;
        for (const job of current.jobs) {
          if (!active()) return;
          const { action, args } = migrationJob(data, job);
          if (!await d.write(action, args, 'Migrate ' + job.type)) fail('Stopped before the next row. Check the saved records and resume.');
          progress('Saved ' + (++n) + ' of ' + current.jobs.length);
        }
        if (!active()) return;
        const check = migrationPlan(data, await read(data));
        if (check.jobs.length || check.review) fail('Some records could not be verified. Resume to compare again.');
        const final = { ...check.info, completed: new Date().toISOString() };
        await app.store.update('kept', receipt, () => final, key);
        d.migrationPending(false);
        progress(final.changes.length ? 'Migration finished with differences to review.' : 'Migration verified.');
        page.replaceChildren(report(final), button('Choose another account', () => pick()));
        await d.load();
      } catch (e) {
        progress(e.message);
        page.replaceChildren(run('Review again', () => show(data).catch((e) => progress(e.message))), button('Back', pick));
      } finally { busy = false; }
    };
    page.replaceChildren(report(plan.info), help('Pause matching automations first. Use just one private device. A local copy lets you resume after closing the app. Keep this window open while saving.'),
      run(plan.jobs.length || review ? 'Start migration' : 'Verify account', start, main), button('Back', pick));
  };
  async function pick() {
    const saved = await app.store.get('kept', key);
    const last = await app.store.get('kept', receipt);
    progress('');
    if (saved) {
      page.replaceChildren(help('An unfinished migration is saved on this device. Resume checks the live register and skips saved rows.'),
        run('Resume migration', () => show(saved).catch((e) => progress(e.message)), main),
        run('Forget source files', async () => {
          if (!confirm('Discard these local source files? Saved rows stay in Recued.')) return;
          await app.store.update('kept', key, (prior) => prior?.id === saved.id ? null : undefined);
          d.migrationPending(false);
          await pick();
        }));
      return;
    }
    if (sources) return sources.start(() => contactLog(last));
    contactLog(last);
  }
  function contactLog(last) {
    progress('');
    const inputs = Object.fromEntries(['Contacts', 'Activities', 'Categories', 'Settings'].map((name) =>
      [name.toLowerCase(), h('input', { type: 'file', accept: '.csv,.tsv,.xlsx', 'aria-label': name + ' file' })]));
    const utc = h('input', { type: 'checkbox' });
    const local = h('input', { type: 'checkbox' });
    page.replaceChildren(stack(h('h3', {}, 'Contact log files'), help('Choose one account. Include Source, UserID and stable IDs. Use CSV, TSV or the first sheet of an Excel file, up to 5 MB each.'),
      Object.entries(inputs).map(([key, input]) => h('label', { class: 'field' }, key === 'contacts' ? 'Contacts' : key + ' (optional)', input)),
      h('label', { class: 'field check' }, utc, 'Times without an offset are UTC'),
      sources && help('Workshop can finish on the business computer after you close this window. A private copy stays there until you finish or cancel.'),
      sources && h('label', { class: 'field check' }, local, 'Use this device only and keep this window open while saving'),
      run('Compare account', async () => {
        try {
          const data = { id: newTap(), at: Date.now(), utc: utc.checked, who: d.db.who };
          if (!inputs.contacts.files.length) fail('Choose the contacts file.');
          if (sources && !local.checked) return await sources.contactLog(inputs, utc.checked);
          for (const [name, input] of Object.entries(inputs)) if (input.files[0]) data[name] = await readTable(input.files[0]);
          await show(data);
        } catch (e) { progress(e.message); }
      }, main),
      sources && button('Back', pick),
      last && line(button('Last migration report', () => download(last)), run('Forget report', async () => { await app.store.remove('kept', receipt); await pick(); }))));
  }
  let sources;
  const done = sheet('Migration assistant', (close) => {
    sources = migrationSources(d, { page, progress, report, active, pick, spreadsheet: () => close('spreadsheet') });
    return stack(status, page);
  }, { wide: true });
  await pick().catch(() => progress('This device could not open saved work.'));
  const result = await done;
  stopped = true; sources?.stop();
  if (result === 'spreadsheet' && app.me?.id === actor) await d.full((desk) => importRows(desk, false, { simple: true }));
}
