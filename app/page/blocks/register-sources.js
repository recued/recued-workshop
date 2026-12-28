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

export function migrationSources(d, { page, progress, report, active, pick }) {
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
      actions.append(run(phase === 'complete' ? 'Remove saved copy and report' : 'Cancel import', async () => {
        if (confirm('Delete the staged files and comparison from the Workshop computer? Already saved records stay in the register.')) {
          await refresh('clear', { id, confirmed: true }); await d.load();
        }
      }));
    }
    const counts = Object.entries(job.read).map(([name, r]) => name + ' · ' + r.count);
    page.replaceChildren(stack(
      group(job.name + (job.account ? ' · ' + job.account : ''), message,
        counts.length > 0 && help(counts.join(' · ') + ' · ' + job.pages + ' pages'),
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
      phase === 'complete' && help(job.retained ? 'Your private source copy is available here.' : 'The staged source has been removed.'),
      (job.saved > 0 || phase === 'complete') && help('To undo untouched records, open More → Import history. Undo activities before contacts.'),
      actions));
    if (phase === 'complete') void d.load();
  };
  const select = (options, connected) => {
    progress('');
    const available = options.filter(o => !connected || o.connection !== undefined);
    const section = stack();
    const choice = choose(available.map(o => [o.id, o.name]), available[0].id, { onchange: () => draw() });
    function draw() {
      const option = available.find(o => o.id === choice.value);
      const history = tick(true), utc = tick(), account = h('input', { type: 'text' }), contacts = file(true), entries = file(false);
      const action = run('Prepare comparison', async () => {
        const body = { source: option.id, connected, utc: utc.checked };
        if (connected) body.history = history.checked;
        else {
          if (!contacts.files.length || !account.value.trim()) return progress('Choose contacts and enter the same account ID for every import.');
          const selected = [contacts.files[0], ...entries.files];
          if (selected.reduce((n, f) => n + f.size, 0) > 20000000) return progress('Choose up to 20 MB in total.');
          body.files = await Promise.all(selected.map(encode)); body.account = account.value.trim();
        }
        if (active()) await refresh('start', body);
      }, main);
      section.replaceChildren(stack(connected ? (option.connection
        ? check('Include ' + option.history.toLowerCase() + ' linked to contacts', history)
        : help('Connect ' + option.name + ' in Recued. In Workshop setup, enable Import from ' + option.name + ' for managers. Reopen this view.')) :
        stack(field('Source account ID', account), help('Use the original account number. Reuse it when importing again.'),
          field('Contacts or ZIP', contacts), help('Example headings · ' + option.example),
          field(option.history + ' (optional)', entries), check('Times without an offset are UTC', utc),
          help('Choose CSV, TSV, Excel (first sheet), a JSON array or one ZIP. Up to 20 MB total and 50,000 rows per list.')),
      help('A private source copy is saved on the Workshop computer for review. No register changes until you approve.'),
      (!connected || option.connection) && action, button('Back', pick)));
    }
    page.replaceChildren(field('Source CRM', choice), section); draw();
  };
  return {
    async start() {
      const reply = await request('status');
      if (!active()) return;
      if (!reply.ok) { progress(reply.say || 'Could not check current transfers.'); page.replaceChildren(run('Try again', pick)); return; }
      if (reply.job) { show(reply.job); return; }
      return group('Move from another CRM', line(button('Vendor files', () => select(reply.options, false)),
        reply.options.some(o => o.connection !== undefined) && button('Connected CRM', () => select(reply.options, true))),
      help('Review skipped fields and records before saving. You can leave during the transfer.'));
    },
    stop() { clearTimeout(timer); serial++; },
  };
}
