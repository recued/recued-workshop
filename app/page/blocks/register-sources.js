/** The business computer owns long transfers. Closing the sheet stops only
 * this progress display. Reopening it asks for a fresh, authorized status. */
import { button, group, h, working } from '../ui.js';
import { check, choose, field, line } from './register-editor.js';

const help = (s) => h('p', { class: 'help' }, s);
const stack = (...children) => h('div', { class: 'rg-stack rg-form' }, children);
const tick = (checked = false) => h('input', { type: 'checkbox', checked });
const main = { kind: 'main' };
const file = (zip) => h('input', { type: 'file', accept: '.csv,.tsv,.xlsx,.json' + (zip ? ',.zip' : '') });
const labels = { reading: 'Reading the source', comparing: 'Comparing records', review: 'Review before importing',
  checking: 'Checking the register again', saving: 'Saving records', verifying: 'Verifying the import', paused: 'Import paused', complete: 'Import finished' };
const encode = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve({ name: file.name, bytes: reader.result.split(',')[1] });
  reader.onerror = () => reject(new Error('Could not read this file.'));
  reader.readAsDataURL(file);
});
function coverage({ tables, ignored, simplified, unavailable }) {
  return group('What will transfer', tables.map(t => group(t.label + ' · ' + t.included + ' of ' + t.source,
    h('details', {}, h('summary', {}, 'View field mapping'), t.mapped.map(help)),
    t.archive.length > 0 && h('p', {}, 'Only in the source copy · ' + t.archive.join(', ')),
    Object.entries(t.changed).map(([reason, n]) => h('p', {}, n + ' · ' + reason)),
    t.excluded.length > 0 && h('details', {}, h('summary', {}, t.excluded.length + (t.excluded.length === 1 ? ' record excluded' : ' records excluded')),
      t.excluded.slice(0, 20).map(r => help(r.id + ' · ' + r.reason)), help('Download the comparison for all IDs.')))),
  ignored.length > 0 && group('Outside the import', ignored.map(help)),
  group('Simplified', simplified.map(help)), group('Unavailable or unverified', unavailable.map(help)));
}

// Each address book keeps its own original record IDs. A first import needs
// no account details. Never guess which account a second export belongs to.
function addressBook(db, option) {
  const books = new Map();
  if (db.window) {
    for (const [source, id, count] of db.window.books) if (source === option.id) books.set(id, count);
  } else for (const row of db.clients.values()) {
    const id = row.external_account_id;
    if (row.external_source === option.id && id) books.set(id, (books.get(id) || 0) + 1);
  }
  let label = 'Main';
  for (let n = 2; books.has(label); n++) label = 'Main-' + n;
  const input = h('input', { type: 'text', value: label, maxlength: 100 });
  const more = h('details', {}, h('summary', {}, 'Name this address book (optional)'),
    help('Leave the suggested name or enter your original account number. Use the same address book for later files from this account.'),
    field('Address book name', input));
  const existing = [...books.keys()];
  const pick = books.size && choose([['', 'Choose an address book'],
    ...existing.map((id, i) => [String(i), id + ' · ' + books.get(id) + (books.get(id) === 1 ? ' contact' : ' contacts')]),
    ['new', 'A different account']], '', { onchange: () => { more.hidden = pick.value !== 'new'; } });
  more.hidden = !!pick;
  return {
    controls: stack(pick ? field('Which ' + option.name + ' account is this file from?', pick) : null,
      pick ? help('Choose the same address book to skip records saved before. Choose a different account to keep its people separate.') : null, more),
    value() {
      if (pick && !pick.value) throw new Error('Choose the address book this export belongs to.');
      if (pick && pick.value !== 'new') return existing[Number(pick.value)];
      const id = input.value.trim();
      if (books.has(id) || !/^[\w.@-]{1,100}$/.test(id)) {
        more.open = true;
        input.focus();
        throw new Error('Use a new name with letters, numbers, dots, dashes or underscores.');
      }
      return id;
    },
  };
}

const sample = (name, csv) => h('a', { class: 'button quiet', download: name + '.csv',
  href: 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv) }, 'Example ' + name.toLowerCase());

export function migrationSources(d, { page, progress, report, active, pick, spreadsheet }) {
  const { app, layoutId } = d.ctx;
  if (!app.me.layouts.some(l => l.id === layoutId && l.migrations)) return null;
  let timer, serial = 0;
  const request = (action, body) => app.post('/api/register/migration', { layout: layoutId, action, ...body });
  const run = (name, task, style) => button(name, e => working(e.currentTarget, async () => {
    try { await task(); } catch (error) { progress(error.message); }
  }), style);
  const refresh = async (action = 'status', body) => {
    const turn = ++serial;
    clearTimeout(timer);
    const reply = await request(action, body);
    if (!active() || turn !== serial) return;
    if (!reply.ok) {
      progress(reply.say || 'Could not check progress. Reopen the migration assistant.');
      if (action === 'status') page.replaceChildren(run('Refresh progress', () => refresh()));
      return;
    }
    if (reply.job) show(reply.job);
    else await pick();
  };
  const show = (job) => {
    const { id, phase, review } = job;
    progress(labels[phase]);
    const keep = tick(job.retained), accepted = tick();
    const message = job.message && h('p', {}, job.message);
    const actions = line();
    if (job.active) {
      timer = setTimeout(() => { if (active()) void refresh(); }, 1500);
      actions.append(run('Pause', () => refresh('pause', { id })));
    } else {
      if (phase === 'paused') actions.append(run('Resume and compare', () => refresh('resume', { id }), main));
      if (job.report && (phase !== 'complete' || job.retained)) actions.append(h('a', { class: 'button',
        href: './api/register/migration?id=' + encodeURIComponent(id), download: 'migration.zip' }, 'Download source copy'));
      const replace = !job.connected && phase === 'paused' && !job.review && !job.saved;
      actions.append(run(phase === 'complete' ? 'Remove saved copy and report' : replace ? 'Choose different files' : 'Cancel import', async () => {
        if (confirm('Delete the staged files and comparison from the Workshop computer? Already saved records stay in the register.')) {
          await refresh('clear', { id, confirmed: true }); await d.load();
        }
      }));
    }
    const counts = Object.entries(job.read).map(([name, r]) => name + ' · ' + r.count);
    page.replaceChildren(stack(
      group(job.name + (job.account ? ' · ' + job.account : ''), message,
        counts.length > 0 && help(counts.join(' · ') + ' · ' + job.pages + ' pages'),
        phase === 'review' ? help(job.total === job.saved ? 'All these records are already in this address book.' :
          'Ready to add · ' + job.report.counts.map(r => r.type + ' · ' + r.pending).join(' · ')) :
          job.total != null && help(job.saved + ' of ' + job.total + ' new records saved'),
        job.active && help('You can close this window. Leave Workshop and Recued running. Open Migration assistant to check progress.')),
      job.report && coverage(job.report.losses), job.report && report(job.report),
      phase === 'review' && group('Your decision',
        check('Keep a private copy of the supplied data on the Workshop computer after import', keep),
        help('The copy includes skipped fields and records. Clear it here after downloading. Keep your original backup separately.'),
        check('I understand what will be simplified, excluded or unavailable', accepted),
        run('Approve import', () => {
          if (!accepted.checked) return progress('Review what will transfer and tick the acknowledgement first.');
          return refresh('approve', { id, review, accepted: true, keep: keep.checked });
        }, main)),
      phase === 'complete' && help('To start another import, download what you want to keep and remove this report. Saved records stay in place.'),
      (job.saved > 0 || phase === 'complete') && help('To undo untouched records, open More → Import history. Undo activities before contacts.'),
      actions));
    if (phase === 'complete') void d.load();
  };
  const select = (option, connected = false) => {
    progress('');
    const history = tick(true), utc = tick(), contacts = file(true), entries = file(false);
    const book = connected ? null : addressBook(d.db, option);
    const attachment = field(option.history + ' (optional)', entries);
    contacts.addEventListener('change', () => {
      const zip = /\.zip$/i.test(contacts.files[0]?.name || '');
      if (zip) entries.value = '';
      entries.disabled = zip;
      attachment.hidden = zip;
    });
    const action = run('Prepare comparison', async () => {
      const body = { source: option.id, connected, utc: utc.checked };
      if (connected) body.history = history.checked;
      else {
        if (!contacts.files.length) return progress('Choose your contacts file first.');
        body.account = book.value();
        const selected = [contacts.files[0], ...entries.files];
        if (selected.reduce((n, f) => n + f.size, 0) > 20000000) return progress('Choose up to 20 MB in total.');
        body.files = await Promise.all(selected.map(encode));
      }
      if (active() && page.contains(action)) await refresh('start', body);
    }, main);
    page.replaceChildren(stack(h('h3', {}, option.name + (connected ? ' account' : ' files')),
      connected ? check('Include ' + option.history.toLowerCase() + ' linked to contacts', history) : stack(
        help(option.guide),
        field('Contacts or ZIP', contacts), attachment,
        help('Choose CSV, Excel (first sheet), TSV or JSON files, or a single ZIP containing both lists. Up to 20 MB total and 50,000 rows per list.'),
        book.controls,
        h('details', {}, h('summary', {}, 'Example files and date settings'),
          line(sample('Contacts', option.example), sample(option.history, option.historyExample)),
          help('The example files show how one contact links to one activity. Only tick the box if your old app saved times in UTC.'),
          check('Times without an offset are UTC', utc))),
      help('Workshop keeps a private copy on the business computer for review. Nothing is added to your contacts until you approve.'),
      line(action, button('Back', pick))));
  };
  return {
    async start(contactLog) {
      const reply = await request('status');
      if (!active()) return;
      if (!reply.ok) { progress(reply.say || 'Could not check current transfers.'); page.replaceChildren(run('Try again', pick)); return; }
      if (reply.job) { show(reply.job); return; }
      const connected = reply.options.filter(o => o.connection);
      page.replaceChildren(stack(
        group('Import from a file', help('Choose the app that made your export. No sign-in to your old app is needed here.'),
          line(reply.options.map(o => button(o.name, () => select(o)))),
          help('You can review skipped fields and records before saving.')),
        group('Other files',
          line(button('Contact log files', contactLog), button('Other spreadsheet', spreadsheet)),
          help('Use Contact log files for linked contacts, activities, categories and settings. Use Other spreadsheet for a simple list of up to 200 contacts.')),
        connected.length > 0 && h('details', {}, h('summary', {}, 'Connected accounts'),
          line(connected.map(o => button('Read from ' + o.name, () => select(o, true)))))));
    },
    stop() { clearTimeout(timer); serial++; },
  };
}
