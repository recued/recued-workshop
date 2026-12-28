import { scheduleIssues } from './register-schedule.js';
import { newTap } from '../fields.js';
import { button, group, h, note, sheet, working } from '../ui.js';
import { check, choose, field, line } from './register-editor.js';
import { day, finished, join, labels, stages, valuesOf } from './register-model.js';
import { duplicatePairs, mergeValues } from './register-work.js';
import { zone } from './register-clock.js';

const input = (value = '', props) => h('input', { type: 'text', value, ...props });
const stack = (...children) => h('div', { class: 'rg-stack rg-form' }, children);
const grid = (...children) => h('div', { class: 'rg-grid' }, children);
const submit = (label, task) => button(label, (e) => working(e.currentTarget, task), { kind: 'main' });
const saveSettings = async (d, db, next, title) => d.write('settings',
  { id: 'settings', seen: db.preferences?._record.revision ?? 0, tap: newTap(), details: JSON.stringify({ ...db.settings, ...next }) }, title);

export function chooseZone(d) {
  const current = d.db.zone ?? '';
  return sheet('Time zone', (close) => {
    const zones = [...new Set(['UTC', ...Intl.supportedValuesOf('timeZone'), current].filter(Boolean))].sort();
    const choice = choose([['', 'Use device time'], ...zones], current);
    return stack(field('Display times in', choice), h('p', { class: 'help' },
      'Currently ' + zone() + '. This follows your staff account. Saved dates and times keep their original instant.'),
      submit('Save time zone', async () => {
        const details = JSON.stringify({ zone: choice.value });
        if (await d.write('saves', { tap: newTap(), details, ...!d.field && { shared: false } }, 'Set time zone')) {
          await d.load(); close(); d.go({ ...d.page, date: day() });
        }
      }));
  });
}
export function vocabulary(d) {
  const db = d.db;
  return sheet('Business terms', (close) => {
    const fields = ['Contacts', 'Activity', 'Jobs', 'Sales', 'Follow-ups', 'Dispatch'].map((name) => [name, input(db.settings.words?.[name], { placeholder: name, maxlength: 24 })]);
    const channels = h('textarea', { value: (db.settings.channels ?? []).join('\n'), rows: 3 });
    const steps = [], list = stack();
    const add = (s = {}) => {
      const label = input(s.label, { maxlength: 50 }), base = choose(stages.job, s.state);
      const control = grid(field('Stage name', label), field('Counts as', base));
      if (s.id) base.disabled = true;
      else control.append(button('Remove', () => control.remove(), { kind: 'quiet' }));
      list.append(control); steps.push({ label, base, control, id: s.id ?? newTap() });
    };
    (db.settings.jobSteps ?? []).forEach(add);
    return stack(group('Names on the main screens', grid(fields.map(([name, el]) => field(name, el)))),
      field('Extra activity types, one per line', channels),
      group('Job stages', h('p', { class: 'help' }, 'Give a stage your own name. Its underlying stage controls reports, waiting lists and worker actions.'),
        list, button('Add stage', () => add(), { icon: 'plus' })),
      submit('Save business terms', async () => {
        const jobSteps = steps.filter((s) => list.contains(s.control)).map((s) => ({ id: s.id, state: s.base.value, label: s.label.value.trim() }));
        const names = [...stages.job, ...jobSteps.map((s) => s.label)].map((v) => v.toLowerCase());
        if (names.includes('') || new Set(names).size !== names.length) return note('Use a unique name for each stage.', 'danger');
        const words = Object.fromEntries(fields.map(([key, el]) => [key, el.value.trim()]));
        const next = { words, jobSteps, channels: [...new Set(channels.value.split('\n').map((v) => v.trim()).filter(Boolean))] };
        if (await saveSettings(d, db, next, 'Save business terms')) { await d.load(); close(); }
      }));
  }, { wide: true });
}
export function locationEditor(d, person, site = {}) {
  const id = site.id ?? newTap();
  return sheet(site.id ? 'Edit location' : 'Add location', (close) => {
    const name = input(site.name), address = input(site.address);
    const lat = input(site.lat, { type: 'number', step: 'any', min: -90, max: 90 });
    const lon = input(site.lon, { type: 'number', step: 'any', min: -180, max: 180 });
    address.oninput = () => { lat.value = ''; lon.value = ''; };
    const assets = [], list = stack();
    const add = (asset = {}) => {
      const title = input(asset.name), serial = input(asset.serial), prior = h('textarea', { value: asset.notes ?? '', rows: 2 });
      const box = stack(grid(field('Equipment name', title), field('Serial number', serial)), field('History and service details', prior));
      if (!asset.id) box.append(button('Remove', () => box.remove(), { kind: 'quiet' }));
      assets.push({ box, read: () => ({ ...asset, id: asset.id ?? newTap(), name: title.value.trim(), serial: serial.value.trim(), notes: prior.value.trim() }) });
      list.append(box);
    };
    (site.equipment ?? []).forEach(add);
    return stack(field('Location name', name), field('Service address', address),
      h('details', {}, h('summary', {}, 'Map coordinates'), grid(field('Latitude', lat), field('Longitude', lon))),
      group('Equipment', list, button('Add equipment', () => add(), { icon: 'plus' })),
      submit('Save location', async () => {
        const equipment = assets.filter((x) => list.contains(x.box)).map((x) => x.read());
        if (!name.value.trim() || equipment.some((x) => !x.name)) return note('Name the location and each piece of equipment.', 'danger');
        if (!lat.reportValidity() || !lon.reportValidity() || !!lat.value !== !!lon.value) return note('Use both coordinates or leave both blank.', 'danger');
        const updated = { ...site, id, name: name.value.trim(), address: address.value.trim(), lat: lat.value, lon: lon.value, equipment };
        const sites = person.data.sites ?? [], next = site.id ? sites.map((s) => s.id === id ? updated : s) : [...sites, updated];
        if (await d.change(person, { data: { ...person.data, sites: next } })) close();
      }));
  });
}
export function duplicates(d) {
  const pairs = duplicatePairs(d.db.clients.values());
  const summary = (person) => join(person.name, person.data.company, person.mobile, person.email, person.data.address, person.external_id);
  return sheet('Possible duplicates', (close) => {
    const choosePair = async (keep, other) => {
      const args = mergeValues(keep, other);
      const move = d.db.items.filter((x) => x.client === other.id);
      const agree = await sheet('Review merge', (done) => stack(
        group('Keep', summary(keep)), group('Archive', summary(other)),
        h('p', {}, `Move ${move.length} linked records. Fill empty fields and keep both sets of notes and locations. Where details differ, the retained contact wins. The original stays in the archive.`),
        line(button('Cancel', () => done(false)), button('Merge contacts', () => done(true), { kind: 'main' }))));
      if (!agree) return;
      if (await d.write('merge', { ...args, tap: newTap() }, 'Merge contacts')) { await d.load(); close(); d.open(keep.id, true); }
    };
    return stack(h('p', {}, pairs.length ? 'These are suggestions. Family members and colleagues may share a phone or email.' : 'No matching names, phone numbers or email addresses.'),
      pairs.map(({ first, second, matches }) => group(matches.join(' and ') + ' match',
        line(summary(first), submit('Keep first', () => choosePair(first, second))),
        line(summary(second), submit('Keep second', () => choosePair(second, first))))));
  }, { wide: true });
}
export function bulk(d, rows) {
  const contacts = d.page.tab === 'Contacts', db = d.db;
  const live = rows.filter((r) => !r.archived && (contacts || !finished(r)));
  return sheet(contacts ? 'Edit categories' : 'Edit work', (close) => {
    const all = h('input', { type: 'checkbox' }), items = live.map((row) => ({ row, box: h('input', { type: 'checkbox' }) }));
    all.onchange = () => { for (const x of items) if (!x.box.disabled) x.box.checked = all.checked; };
    const member = choose([['', 'No change'], ['-', 'Unassigned'], ...db.people]);
    const state = choose([['', 'No change'], ...stages.job.filter((s) => !['Working', 'Completed'].includes(s))]);
    const category = input(), feedback = h('p', { role: 'status' });
    const repeat = d.page.filters.series;
    return stack(repeat && h('p', {}, 'Only the selected occurrences in this series will change.'),
      contacts ? field('New category', category) : grid(field('Assign to', member), field('Job stage', state)),
      check('Select all shown', all), h('div', { class: 'sheet-rows' }, items.map(({ row: r, box }) =>
        check(join(r.name || r.subject, r.person?.name, labels[r.kind], r.state, (r.when_at || r.bell) && day(r.when_at || r.bell)), box))),
      feedback, submit('Apply changes', async () => {
        const picked = items.filter((x) => x.box.checked && !x.box.disabled);
        if (!picked.length || (contacts ? !category.value.trim() : !member.value && !state.value)) return note('Choose records and a change.', 'danger');
        if (state.value && picked.some(({ row }) => row.kind !== 'job' || (state.value === 'Scheduled' && !row.when_at)))
          return note('Choose only jobs. Scheduled jobs need a time.', 'danger');
        const patch = contacts ? { category: category.value.trim() } : { ...state.value && { state: state.value }, ...member.value && { assignee: member.value === '-' ? '' : member.value } };
        const selected = new Set(picked.map(({ row }) => row.id));
        const warnings = contacts ? [] : scheduleIssues({ ...db, items: db.items.filter((r) => !selected.has(r.id)) },
          picked.map(({ row }) => ({ ...row, ...patch })));
        const warning = warnings.length ? warnings.slice(0, 6).join('\n') + '\n' + warnings.length + ' scheduling warning(s). ' : '';
        if (!confirm(warning + `Update ${picked.length} records? Each record is checked before saving.`)) return;
        let n = 0;
        for (const { row, box } of picked) {
          const args = { ...valuesOf({ ...row, ...patch }), id: row.id, seen: row._record.revision, tap: newTap() };
          if (!await d.write(contacts ? 'edits' : 'changes', args, 'Bulk update')) break;
          box.disabled = true; box.checked = false; n++; feedback.textContent = `Updated ${n} of ${picked.length}`;
        }
        await d.load();
        if (n === picked.length) { close(); note(feedback.textContent, 'success'); }
        else feedback.textContent = `Stopped after ${n} updates. Review the latest records before continuing.`;
      }));
  }, { wide: true });
}
