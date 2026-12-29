import { button, copyText, group, h, note, working } from './ui.js';
import { updatesPanel } from './updates-setup.js';

const help = (text) => h('p', { class: 'help' }, text);
const date = (time) => new Date(Number(time)).toLocaleString();
const field = (label, control) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), control);
const password = () => h('input', { type: 'password', autocomplete: 'new-password', maxlength: 512 });

export async function maintenancePanel({ installed, asked, refuse, load, report }) {
  const panel = h('div', { class: 'form' });
  const run = (text, task) => button(text, (e) => working(e.currentTarget, task));
  const request = async (action, body = {}) => {
    const result = await asked('/maintenance', { action, ...body });
    if (result.ok) return result;
    refuse(result);
  };
  const refresh = async (message) => {
    const data = await request('health');
    if (!data) return;
    const { backups, root, backup } = data;
    const warnings = h('div', { class: 'care-result' }), last = h('div', { class: 'care-result' });
    const health = (current) => {
      Object.assign(data, current);
      report?.(current);
      warnings.replaceChildren(...(current.warnings.length ? current.warnings.map((warning) => h('p', {}, warning)) :
        [help('No current warnings for Recued, local storage or background work. Check unsent work on each phone.')]));
      const copy = current.backup;
      last.replaceChildren(...(copy?.file ? [help('Last checked copy made ' + date(copy.at)),
        help('Verified ' + date(copy.verified) + ' · Next reminder ' + date(copy.due))] : []));
    };
    health(data);
    const first = password(), repeat = password(), existing = password(), preview = h('div', { role: 'status' });
    const days = h('select', {}, [1, 7, 30].map((n) => h('option', { value: n, selected: n === backup?.days },
      n === 1 ? 'Daily' : n === 7 ? 'Weekly' : 'Every 30 days')));
    const progress = h('div', { role: 'status' });
    const save = run('Save reminder', async () => {
      if (await request('reminder', { days: Number(days.value) })) await refresh('Backup reminder saved.');
    });
    const copy = run('Copy folder location', async () => note(await copyText(root) ? 'Folder location copied.' : 'Select the folder location to copy it.'));
    const choice = h('select', {}, backups.map((name) => h('option', { value: name }, date(name.slice(0, 13)) + ' · ' + name.slice(14, 20))));
    let version = 0;
    choice.onchange = existing.oninput = () => { version++; preview.replaceChildren(); };
    const create = run('Make encrypted backup', async () => {
      if (!first.value || first.value !== repeat.value) {
        progress.replaceChildren(help('Enter the same passphrase twice.')); return;
      }
      progress.replaceChildren(help('Saving and checking every file. Leave Workshop open until the check finishes.'));
      const got = await request('create', { password: first.value });
      first.value = repeat.value = '';
      if (got) {
        await refresh('Backup created and verified. ' + got.summary.count + ' files checked. Copy the entire folder called ' + got.file + ' to another drive.');
        panel.scrollIntoView({ block: 'start' });
      } else progress.replaceChildren(help('No new backup confirmed. Check the message and try again.'));
    });
    const check = run('Preview restore', async () => {
      const file = choice.value, turn = ++version;
      preview.replaceChildren(help('Checking every file…'));
      const got = await request('preview', { file, password: existing.value });
      preview.replaceChildren();
      if (!got || turn !== version || file !== choice.value) return;
      const s = got.summary;
      if (installed) {
        const current = await request('health');
        if (current) health(current);
        if (turn !== version) return;
      }
      preview.append(group(s.app + ' · ' + date(s.at),
        help('All files verified. This preview is valid for 15 minutes.' + (s.workshop ? ' Made with Workshop ' + s.workshop + '.' : '')),
        installed && !s.same && help('This backup is from a different installation. It does not count toward this computer’s backup reminder.'),
        help(s.people + ' staff · ' + s.count + ' files · ' + s.media + ' media files · ' + (s.size / 1048576).toFixed(1) + ' MB'),
        help('This copy uses Recued at ' + s.recued + '. Check the address and restore Recued separately if moving it too.'),
        help(installed ? 'This makes a private copy alongside the current installation. It stays stopped. Keep the copy secure. It includes access keys.'
          : 'Stop Workshop on the old computer first. This starts locally. Set up phone and customer addresses again and review background access before enabling it.'),
        run(installed ? 'Restore a separate copy' : 'Restore and start here', async () => {
          if (!confirm(installed ? 'Save this restored copy on disk?' : 'Is the old Workshop stopped and the original Recued available?')) return;
          const restored = await request('restore', { file, password: existing.value, confirmed: s.fingerprint });
          existing.value = '';
          preview.replaceChildren();
          if (restored?.installed) await load();
          else if (restored) preview.append(help('Restored. The private configuration is at ' + restored.location));
        })));
    });
    panel.replaceChildren(...[
      message && h('p', { role: 'status' }, message),
      installed && updatesPanel({ data, request, makeCopy: () => { first.focus(); first.scrollIntoView({ block: 'center' }); },
        onStatus: (update) => { data.update = update; report?.(data); } }),
      installed && group('Business health', warnings),
      help('Workshop saves settings, local work and saved media. Back up Recued separately for business records. Finish uploads and sync phones first. Pause changes and imports during backup.'),
      installed && group('Back up this computer', last,
        field('Remind me in setup', days), help('Workshop shows reminders when you open setup. You choose when to make a copy.'), save,
        help('Use a new passphrase of at least 12 characters. Keep it separately. It cannot be recovered.'),
        field('Backup passphrase', first), field('Repeat passphrase', repeat), create, progress),
      group('Move or restore', help('Copy the entire .workshop folder into the following folder on the new computer. Use only backups you made.'),
        h('p', { class: 'command' }, root), h('div', { class: 'row' }, copy, run('Check again', () => refresh())),
        backups.length ? [field('Backup', choice), field('Saved passphrase', existing), check] : help('No backups found here.')),
      preview,
    ].filter(Boolean));
  };
  await refresh();
  return panel;
}
