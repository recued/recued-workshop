/** The business computer owns long transfers. Closing the sheet stops only
 * this progress display. Reopening it asks for a fresh, authorized status. */
import { showDate } from './register-clock.js';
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
function coverage({ tables, ignored, parts, simplified, unavailable }) {
  const summary = tables.reduce((n, t) => {
    n.excluded += t.excludedCount ?? t.excluded.length;
    n.columns += t.archive.length;
    n.changes += Object.values(t.changed).reduce((sum, count) => sum + count, 0);
    return n;
  }, { excluded: 0, columns: 0, changes: 0 });
  return group('What will transfer',
    h('p', {}, 'Records excluded · ' + summary.excluded + ' · Source-only columns · ' + summary.columns + ' · Adjusted values · ' + summary.changes),
    parts?.length > 0 && h('details', {}, h('summary', {}, 'Files combined · ' + parts.length),
      parts.map(part => help(part.name + ' · ' + part.count + ' rows'))),
    tables.map(t => group(t.label + ' · ' + t.included + ' of ' + t.source,
    h('details', {}, h('summary', {}, 'View field mapping'), t.mapped.map(help)),
    t.archive.length > 0 && h('p', {}, 'Only in the source copy · ' + t.archive.join(', ')),
    t.archiveDetails?.length > 0 && h('details', {}, h('summary', {}, 'How many values stay in the source?'),
      t.archiveDetails.map(({ field, populated }) => help(field + ' · ' + populated + (populated === 1 ? ' non-empty cell' : ' non-empty cells')))),
    Object.entries(t.changed).map(([reason, n]) => h('p', {}, n + ' · ' + reason)),
    t.links?.length > 0 && h('details', {}, h('summary', {}, 'Review matched IDs'),
      t.links.map(link => help(link.id + ' → ' + link.client)), help('Download the loss report for the full list.')),
    t.excluded.length > 0 && h('details', {}, h('summary', {}, (t.excludedCount ?? t.excluded.length) + ((t.excludedCount ?? t.excluded.length) === 1 ? ' record excluded' : ' records excluded')),
      t.excluded.slice(0, 20).map(r => help(r.id + ' · ' + r.reason)), help('Download the loss report for every ID and reason.')))),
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
    else if (reply.archived) show(reply.archived, true, reply.busy);
    else if (reply.history && !reply.options) history(reply.history);
    else {
      if (action === 'park' || action === 'clear') await d.load();
      if (active() && turn === serial) await pick();
    }
  };
  const saved = () => refresh('history');
  const history = rows => {
    progress('Saved imports');
    page.replaceChildren(stack(help('Only your manager code can open these imports. Removing a report leaves your customers and their history in place.'),
      !rows.length && help('No saved imports yet.'),
      help('Saved imports stay on this computer. Download what you need before moving Workshop.'),
      rows.map(item => item.unreadable ? help('A saved import is unreadable. Check the original files on this computer.') :
        group([item.name, item.origin, item.account].filter(Boolean).join(' · '),
          item.filenames?.length > 0 && help(item.filenames.join(' · ')),
          help(showDate(item.finished || item.at) + ' · ' + labels[item.phase] + ' · ' +
            (item.phase !== 'complete' ? 'Ready to resume' : item.retained ? 'Report and source copy' : 'Report only')),
          item.total != null && help(item.saved + ' of ' + item.total + ' new records saved'),
          run(item.phase === 'complete' ? 'View report' : 'Review saved import', () => refresh('inspect', { id: item.id })))),
      button('Back', pick)));
  };
  const show = (job, archived = false, busy = false) => {
    const { id, phase, review } = job;
    progress(labels[phase]);
    const keep = tick(job.retained), accepted = tick(), settings = tick();
    const message = job.message && h('p', {}, job.message);
    const actions = line();
    const url = './api/register/migration?id=' + encodeURIComponent(id);
    const download = (name, ext) => h('a', { class: 'button', href: url + '&report=' + ext,
      download: 'migration-report.' + ext }, name);
    const downloads = line(download('Download loss report', 'txt'), download('Download comparison', 'json'));
    if (job.active) {
      timer = setTimeout(() => { if (active()) void refresh(); }, 1500);
      actions.append(run('Pause', () => refresh('pause', { id })));
    } else {
      if (archived) {
        if (phase !== 'complete') {
          if (busy) actions.append(help('Finish or save the current import before resuming this one.'));
          else actions.append(run('Resume and compare', () => refresh('restore', { id }), main));
        }
        if (phase === 'complete' && job.retained) actions.append(run('Remove source copy only', async () => {
          if (confirm('Delete the original files or pages from Workshop? The comparison report will stay.'))
            await refresh('discardSource', { id, confirmed: true });
        }));
        actions.append(run('Delete saved import', async () => {
          if (confirm('Delete this saved import, including its report and any source files? Records already saved in the register will stay.'))
            await refresh('deleteSaved', { id, confirmed: true });
        }), button('Back to saved imports', saved));
      } else {
        if (phase === 'paused') actions.append(run('Resume and compare', () => refresh('resume', { id }), main));
        actions.append(run(phase === 'complete' ? 'Save and close' : 'Save for later', () => refresh('park', { id }), phase === 'complete' ? main : {}));
        const replace = !job.connected && phase === 'paused' && !job.review && !job.saved;
        actions.append(run(phase === 'complete' ? 'Remove saved copy and report' : replace ? 'Choose different files' : 'Cancel import', async () => {
          if (confirm('Delete the staged files and comparison from the Workshop computer? Already saved records stay in the register.')) {
            await refresh('clear', { id, confirmed: true });
          }
        }));
      }
      if (job.report && (phase !== 'complete' || job.retained)) downloads.append(h('a', { class: 'button',
        href: url, download: 'migration.zip' }, 'Download source copy'));
    }
    const counts = Object.entries(job.read).map(([name, r]) => name + ' · ' + r.count);
    page.replaceChildren(stack(
      group(job.name + (job.account ? ' · ' + job.account : ''), message,
        job.until && help('It goes on by itself · ' + showDate(job.until)),
        counts.length > 0 && help(counts.join(' · ')),
        phase === 'review' ? help(job.total === job.saved ? 'All these records are already in this address book.' :
          'Ready to add · ' + job.report.counts.map(r => r.type + ' · ' + r.pending).join(' · ')) :
          job.total != null && help(job.saved + ' of ' + job.total + ' new records saved'),
        !archived && phase === 'review' && job.lacking.length > 0 && job.total - job.saved > 500 && help('Your code saves one record at a time, so a list this long can take hours. ' +
          'The owner can turn on what makes it faster for you in Recued · ' + job.lacking.join(' · ')),
        job.active && help('You can close this window. Leave Workshop and Recued running. Open Migration assistant to check progress.')),
      job.report && coverage(job.report.losses), job.report && report(job.report, downloads),
      job.report && help('Downloads contain private information and are not encrypted. Store them in a safe place.'),
      !archived && phase === 'review' && job.matchingOption && job.report.losses.missingIds > 0 &&
        group('Records without IDs · ' + job.report.losses.missingIds, help(job.matchingOption),
          run(job.matching ? 'Compare with original IDs only' : 'Compare with additional matching',
            () => refresh('match', { id, review, matching: !job.matching }))),
      !archived && phase === 'review' && group('Your decision',
        check('Keep a private copy of the supplied data on the Workshop computer after import', keep),
        help('Workshop removes the source files after verification unless you keep a copy. The report keeps IDs and field names. Keep your own backup too.'),
        job.setup && check('Apply these category and field settings to the whole business', settings),
        check('I understand what will be simplified, excluded or unavailable', accepted),
        run('Approve import', () => {
          if (!accepted.checked) return progress('Review what will transfer and tick the acknowledgement first.');
          if (job.setup && !settings.checked) return progress('Confirm the changes to shared settings before importing.');
          return refresh('approve', { id, review, accepted: true, settings: settings.checked, keep: keep.checked });
        }, main)),
      phase === 'complete' && help((job.retained ? 'Workshop kept the report and source copy.' : 'Workshop kept only the report.') +
        (archived ? '' : ' Choose Save and close to start another import.')),
      !archived && ['review', 'paused'].includes(phase) && help('Save for later keeps the supplied files on this computer and lets you start another import.'),
      (job.saved > 0 || phase === 'complete') && help('To undo untouched records, open More → Import history. Undo activities before contacts.'),
      actions, !archived && button('Saved imports', saved, { kind: 'quiet' })));
    if (phase === 'complete' && !archived) void d.load();
  };
  const select = (option, connected = false) => {
    progress('');
    const history = tick(true), utc = tick();
    const lists = option.files.map(list => ({ ...list, input: file(true) }));
    const book = connected ? null : addressBook(d.db, option);
    const action = run('Prepare comparison', async () => {
      const body = { source: option.id, connected, utc: utc.checked };
      if (connected) body.history = history.checked;
      else {
        if (!lists[0].input.files.length) return progress('Choose your ' + lists[0].label.toLowerCase() + ' file first.');
        body.account = book.value();
        const selected = lists.filter(list => list.input.files.length);
        if (selected.reduce((n, list) => n + list.input.files[0].size, 0) > 20000000) return progress('Choose up to 20 MB in total.');
        body.files = await Promise.all(selected.map(async ({ section, input }) => ({ section, ...await encode(input.files[0]) })));
      }
      if (active() && page.contains(action)) await refresh('start', body);
    }, main);
    page.replaceChildren(stack(h('h3', {}, option.name + (connected ? ' account' : ' files')),
      connected ? check('Include ' + option.history.toLowerCase() + ' linked to contacts', history) : stack(
        help(option.guide),
        lists.map(({ label, input }, i) => field(label + (i ? ' (optional)' : ' or ZIP'), input)),
        help('Choose CSV, Excel (.xlsx, first sheet), TSV, JSON or ZIP. Up to 20 MB total and 50,000 rows per list.'),
        lists.length > 1 && help('If one ZIP contains everything, choose it in the first box and leave the others empty.'),
        book.controls,
        h('details', {}, h('summary', {}, 'Example files and date settings'),
          line(lists.map(list => sample(list.label, list.example))),
          help('The examples show which headings to keep. Only tick the box if your old app saved times in UTC.'),
          check('Times without an offset are UTC', utc))),
      help('Workshop keeps a private copy on the business computer for review. Nothing is added to your contacts until you approve.'),
      line(action, button('Back', pick))));
  };
  return {
    async contactLog(inputs, utc) {
      const files = [];
      for (const [section, input] of Object.entries(inputs)) {
        const chosen = input.files[0];
        if (!chosen) continue;
        if (chosen.size > 5_000_000) throw new Error('Choose files up to 5 MB each.');
        files.push({ ...await encode(chosen), section });
      }
      if (active()) await refresh('start', { source: 'contact-log', files, utc });
    },
    async start(contactLog) {
      const reply = await request('status');
      if (!active()) return;
      if (!reply.ok) { progress(reply.say || 'Could not check current transfers.'); page.replaceChildren(run('Try again', pick), button('Saved imports', saved)); return; }
      if (reply.job) { show(reply.job); return; }
      const connected = reply.options.filter(o => o.connection);
      page.replaceChildren(stack(
        group('Import from a file', help('Choose the app that made your export. No sign-in to your old app is needed here.'),
          line(reply.options.map(o => button(o.name, () => select(o)))),
          help('You can review skipped fields and records before saving.')),
        reply.history?.length > 0 && line(button('Saved imports', saved), help(reply.history.length + ' on this computer')),
        group('Other files',
          line(button('Contact log files', contactLog), button('Other spreadsheet', spreadsheet)),
          help('Use Contact log files for linked contacts, activities, categories and settings. Use Other spreadsheet for a simple list of up to 200 contacts.')),
        connected.length > 0 && h('details', {}, h('summary', {}, 'Connected accounts'),
          line(connected.map(o => button('Read from ' + o.name, () => select(o, true)))))));
    },
    stop() { clearTimeout(timer); serial++; },
  };
}
