import { checkSchedule } from './register-schedule.js';
import { zone } from './register-clock.js';
import { fieldDraft } from './field-draft.js';
import { nextDay, occurrences } from './register-work.js';
import { newTap } from '../fields.js';
import { button, group, h, note, sheet, working } from '../ui.js';
import { custom, iso, labels, local, prepare, price, stages, valuesOf } from './register-model.js';

export const line = (...children) => h('div', { class: 'row' }, children);
export const field = (label, input) => {
  input.setAttribute('aria-label', label);
  return h('label', { class: 'field' }, h('span', { class: 'label' }, label), input);
};
export const check = (label, input) => h('label', { class: 'field check' }, input, label);
export const choose = (options, value, props = {}) => h('select', props, options.map((opt) => {
  const [id, name] = Array.isArray(opt) ? opt : [opt, opt];
  return h('option', { value: id, selected: value === id }, name);
}));
const text = (value, type = 'text', props) => h('input', { type, value, ...props });
const grid = (...children) => h('div', { class: 'rg-grid' }, children);
const save = (label, run) => button(label, (event) => working(event.currentTarget, run), { kind: 'main' });
const boxes = (title, render, wide = false) => sheet(title, (close) => h('div', { class: 'rg-form' }, render(close)), { wide });
const tomorrow = () => iso(nextDay());
const valid = (controls) => controls.every((el) => !el.reportValidity || el.reportValidity());
const how = (type) => ({ contact: 'Add contact', log: 'Log activity', job: 'Add job', reminder: 'Add follow-up', sale: 'Add sale' })[type];
const kinds = ['contact', 'log', 'reminder', 'job', 'sale'];

export async function newRecord(d, person) {
  const kind = await sheet('Add to the register', (close) => h('div', {}, kinds.map((key) =>
    (!person || key !== 'contact') && button(how(key), () => close(key), { icon: 'plus' }))));
  if (kind) return edit(d, kind, { person });
}
export function edit(d, kind, { row, person = row?.person, from, draft, siteId, equipmentId } = {}) {
  const { db } = d, contact = kind === 'contact', old = draft?.value ?? row ?? {}, data = old.data ?? {};
  const guidance = contact && d.ctx.screen.guidance;
  const title = row ? 'Edit ' + labels[kind].toLowerCase() : how(kind);
  const id = row?.id ?? draft?.id ?? newTap(), tap = draft?.tap ?? newTap();
  const revision = draft?.revision ?? row?._record.revision;
  if (revision !== undefined && revision !== row?._record.revision) return note('This draft is out of date. Check the latest version before editing.', 'danger');
  const customers = [...db.clients.values()].filter((c) => !c.archived || c.id === row?.client).sort((a, b) => a.name.localeCompare(b.name));
  if (!contact && !customers.length && !db.window?.active) { note('Add a contact first, then choose an activity on their page.'); return edit(d, 'contact'); }
  return boxes(title, (close) => {
    const repeats = !row && ['job', 'reminder'].includes(kind);
    const frequency = choose([['', 'Once'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']], draft?.frequency);
    const count = text(draft?.count ?? 3, 'number', { min: 2, max: 52, step: 1 });
    const times = field('Total occurrences', count);
    frequency.onchange = () => { times.hidden = !frequency.value; };
    frequency.onchange();
    const awaiting = h('input', { type: 'checkbox', checked: data.awaiting });
    const site = choose([]), equipment = choose([]);
    const controls = {}, extras = {}, values = {}, fields = custom(db, kind);
    const input = (key, name, type = 'text', props, fallback = '') => {
      const extra = key.startsWith('.'), k = extra ? key.slice(1) : key;
      const value = (extra ? data : old)[k] ?? fallback;
      const control = type === 'long' ? h('textarea', { rows: 3, value, ...props }) :
        Array.isArray(type) ? choose(type, value, props) : text(value, type, props);
      (extra ? extras : controls)[k] = control;
      const box = field(guidance?.labels?.[k] ?? name, control);
      if (!row && guidance?.required?.includes(k)) {
        control.required = true;
        box.append(h('small', { class: 'help' }, 'Required'));
      }
      return box;
    };
    const dateTime = (key, label, fallback = '', required = false) => {
      controls[key] = text(local(old[key] ?? (row || draft ? '' : fallback)), 'datetime-local', { required });
      return field(label, controls[key]);
    };
    const places = () => [
      input('.address', contact ? 'Address' : 'Visit address', 'text', {}, person?.data.address ?? ''),
      h('details', {}, h('summary', {}, 'Map coordinates'), grid(...['lat', 'lon'].map((k, i) =>
        input('.' + k, i ? 'Longitude' : 'Latitude', 'number', { step: 'any', min: i ? -180 : -90, max: i ? 180 : 90 }, person?.data[k] ?? '')))),
    ];
    const categoryId = 'categories-' + tap;
    const list = [...new Set([...db.categories.map((c) => c.name), ...(db.window?.categories ?? customers.map((c) => c.category))].filter(Boolean))];
    const contactFields = () => [
      grid(input('name', 'Display name', 'text', { required: true }), input('.company', 'Company'),
        input('mobile', 'Mobile', 'tel'), input('email', 'Email', 'email'),
        input('category', 'Category', 'text', { list: categoryId }), input('.birthday', 'Birthday', 'date')),
      h('datalist', { id: categoryId }, list.map((name) => h('option', { value: name }))),
      ...places(),
      h('details', { open: Boolean(row || draft) }, h('summary', {}, 'More contact details'),
        grid(input('.firstName', 'First name'), input('.lastName', 'Last name'), input('.work', 'Work phone', 'tel'),
          input('.home', 'Home phone', 'tel'), input('.fax', 'Fax'), input('.gender', 'Gender'))),
    ];
    const activityFields = () => {
      const job = kind === 'job', reminder = kind === 'reminder', log = kind === 'log';
      const people = new Map(db.people);
      if (old.assignee && !people.has(old.assignee)) people.set(old.assignee, 'Former staff');
      let contacts = db.clients;
      const choices = matches => [['', 'Select a contact'], ...matches.map(c =>
        [c.id, [c.name, c.data.company, c.mobile, c.email].filter(Boolean).join(' · ')])];
      const client = input('client', 'Contact', choices(customers), { required: true, disabled: Boolean(row || from || draft?.value.data.from) }, person?.id);
      const locations = () => contacts.get(controls.client.value)?.data.sites ?? [];
      const chosen = () => locations().find((s) => s.id === site.value);
      const fillSite = (pick, initial) => {
        const place = chosen();
        equipment.replaceChildren(...choose([['', 'No equipment'], ...(place?.equipment ?? []).map((x) => [x.id, x.name])], pick).children);
        if (!initial) {
          const source = place ?? contacts.get(controls.client.value)?.data;
          for (const key of ['address', 'lat', 'lon']) extras[key].value = source?.[key] ?? '';
        }
      };
      const fillLocations = (initial) => {
        site.replaceChildren(...choose([['', 'Primary address'], ...locations().map((s) => [s.id, s.name])], initial ? data.site ?? siteId : '').children);
        fillSite(initial ? data.equipment ?? equipmentId : '', initial && !siteId);
      };
      if (job) {
        site.onchange = () => fillSite('');
        controls.client.onchange = () => fillLocations(false);
      }
      const money = job || kind === 'sale';
      if (money) controls.amount = text(price(old), 'number', { min: 0, step: '0.01', placeholder: 'Unpriced' });
      if (log || job) controls.duration = text(old.duration || data.timed ? old.duration : '', 'number', { min: 0, step: 1 });
      const time = reminder ? dateTime('bell', 'Follow up at', tomorrow(), true) :
        dateTime('when_at', job ? 'Scheduled for' : 'Date and time', job ? '' : new Date(), log && !row);
      const channels = new Set(['Call', 'Email', 'Meeting', 'Message', 'Note', 'Visit', ...db.settings.channels ?? [], data.channel].filter(Boolean));
      const special = db.settings.jobSteps?.find((s) => s.id === data.step && s.state === old.state);
      const stage = log ? input('.channel', 'Activity type', [['', 'Activity'], ...channels], {}, row || draft ? '' : 'Call') :
        input('state', 'Stage', [...stages[kind], ...job ? (db.settings.jobSteps ?? []).map((s) => [s.id, s.label + ' · ' + s.state]) : []]);
      if (job && special) controls.state.value = special.id;
      const staff = input('assignee', log ? 'Follow-up owner' : 'Assigned to', [['', 'Unassigned'], ...people], {}, reminder ? db.who : '');
      const find = text('', 'search', { placeholder: 'Name, phone or email', maxlength: 512 });
      const count = h('span', { class: 'help', role: 'status' });
      let timer, request = 0;
      const lookup = () => {
        const current = ++request;
        clearTimeout(timer);
        controls.client.replaceChildren(...choose(choices([])).children);
        if (job) fillLocations(false);
        count.textContent = 'Searching…';
        timer = setTimeout(async () => {
          const answer = await d.query({ page: { tab: 'Contacts', filters: { q: find.value } } });
          if (current !== request || !find.isConnected) return;
          if (!answer) { count.textContent = 'Search again to choose a contact.'; return; }
          contacts = prepare(answer).clients;
          const matches = [...contacts.values()].filter(c => !c.archived);
          controls.client.replaceChildren(...choose(choices(matches)).children);
          count.textContent = answer.window?.total > matches.length ? 'First ' + matches.length + ' matches. Type more to narrow the list.' :
            matches.length ? '' : 'No matching contacts.';
        }, 220);
      };
      const searchable = db.window && !controls.client.disabled;
      if (searchable) {
        find.oninput = lookup;
        if (!controls.client.value) lookup();
      }
      const fields = [searchable && field('Find a contact', find), searchable && count, client, input('subject', 'Summary', 'long', { rows: 2, required: true }, from?.subject),
        grid(stage, time, staff, controls.duration && field('Duration in minutes', controls.duration),
          money && field('Amount', controls.amount), !reminder && dateTime('bell', 'Follow up at')),
        h('p', { class: 'help' }, 'Times in ' + zone()),
        !reminder && grid(input('.action', 'Next action'), check('Awaiting reply', awaiting)),
        repeats && grid(field('Repeat', frequency), times),
        job && repeats && input('.contract', 'Service contract (optional)', 'text', { maxlength: 120 }),
        job && grid(field('Service location', site), field('Equipment', equipment)),
        ...job ? places() : [],
        job && h('p', { class: 'help' }, 'The assigned worker can read this job, its notes and files. Keep private customer notes on the contact.'),
      ];
      if (job) fillLocations(true);
      return fields;
    };
    const body = contact ? contactFields() : activityFields();
    if (extras.address) extras.address.addEventListener('input', () => {
      if (!extras.lat.value && !extras.lon.value) return;
      extras.lat.value = ''; extras.lon.value = '';
      note('Address changed. Add the new coordinates to place it on the map.');
    });
    const notes = input('.notes', 'Notes', 'long', {}, from?.data.notes ?? '');
    const customFields = fields.map((f) => {
      const value = data.values?.[f.id] ?? '';
      const el = ['number', 'date'].includes(f.type) ? text(value, f.type, { step: 'any' }) : h('textarea', { rows: 2, value });
      values[f.id] = el;
      return field(f.label, el);
    });
    const read = (inputs) => Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value.trim()]));
    const collect = () => {
      const next = { ...old, ...read(controls), data: { ...data, ...read(extras), values: { ...data.values, ...read(values) } } };
      if (from) next.data.from = from.id;
      if (!contact) {
        next.kind = kind;
        if (kind !== 'reminder') next.data.awaiting = awaiting.checked;
        if (kind === 'job') {
          const custom = db.settings.jobSteps?.find((s) => s.id === next.state);
          next.data.step = custom?.id;
          if (custom) next.state = custom.state;
          next.data.site = site.value;
          next.data.equipment = equipment.value;
          next.data.siteName = site.value ? site.selectedOptions[0].text : '';
          next.data.equipmentName = equipment.value ? equipment.selectedOptions[0].text : '';
        }
        next.state ??= stages[kind][0];
        for (const key of ['when_at', 'bell']) if (controls[key]) next[key] = old[key] && next[key] === local(old[key]) ? iso(old[key]) : iso(next[key]);
        if (controls.amount) { next.data.priced = next.amount !== ''; next.amount = Math.round(Number(next.amount) * 100); }
        if (controls.duration) { next.data.timed = next.duration !== ''; next.duration = Number(next.duration); }
      }
      return { ...valuesOf(next), data: next.data };
    };
    const collectSafely = () => {
      try { return collect(); } catch (error) { note(error.message, 'danger'); return null; }
    };
    return [...body, notes, customFields.length > 0 && group('Custom fields', grid(customFields)),
      line(save(row ? 'Save changes' : 'Save ' + labels[kind].toLowerCase(), async () => {
        if (!valid(Object.values({ ...controls, ...extras, ...values }))) return;
        const value = collectSafely(); if (!value) return;
        if (!(value.name || value.subject)) return note('Enter a name or summary.', 'danger');
        if (!row && guidance) {
          for (const key of guidance.required ?? []) {
            const control = controls[key] ?? extras[key];
            if (!control.value.trim()) { control.focus(); return note('Please fill in ' + control.getAttribute('aria-label') + '.', 'danger'); }
          }
          if (guidance.confirm && !confirm('Are the details correct? Save this new contact?')) return;
        }
        if (value.state === 'Scheduled' && !value.when_at) return note('Choose a time for scheduled work.', 'danger');
        if (value.data.action && !value.bell) return note('Choose when to follow up on the next action.', 'danger');
        let series;
        try { series = occurrences(value, frequency.value, Number(count.value), id); }
        catch (error) { return note(error.message, 'danger'); }
        if (!row && kind === 'job' && value.data.contract && !frequency.value) return note('Choose a repeat interval for the service contract.', 'danger');
        if (kind === 'job') {
          const issues = await checkSchedule(d, series, row ? [row.id] : []);
          if (!issues) return;
          if (issues.length && !confirm(issues.slice(0, 6).join('\n') + '\nSave despite ' + issues.length + ' scheduling warning(s)?')) return;
        }
        if (series.length > 1 && !confirm(`Schedule ${series.length} occurrences through ${local(series.at(-1).when_at || series.at(-1).bell).slice(0, 10)}?`)) return;
        for (const [i, one] of series.entries()) {
          if (!await d.write(contact ? row ? 'edits' : 'creates' : row ? 'changes' : 'adds',
            { id: i ? id + '-' + i : id, tap: i ? tap + '-' + i : tap, ...valuesOf(one), ...row && { seen: revision } }, title)) {
            if (i) { await d.load(); close(); note(`Saved ${i} of ${series.length}. Check the calendar before adding the remaining dates.`, 'danger'); }
            return;
          }
        }
        close();
        if (draft) await d.keep(null);
        await d.load(); d.open(id, contact);
      }), button('Save draft', async () => {
        if (d.draft && !draft && !confirm('Replace the existing draft on this device?')) return;
        const value = collectSafely(); if (!value) return;
        if (await d.keep({ id, tap, kind, revision, frequency: frequency.value, count: count.value, value })) { close(); note('Draft saved on this device.'); }
      }))];
  }, true);
}

export function addNote(d, row) {
  const tap = newTap();
  return boxes('Add work note', (close) => {
    const draft = fieldDraft(d, row, 'note', close);
    const box = h('textarea', { rows: 4, required: true, value: draft.value.message ?? '' });
    box.oninput = () => draft.change(box.value ? { message: box.value } : null);
    return [field('Work note', box), draft.controls, save('Save note', async () => {
      if (!box.value.trim()) return box.reportValidity();
      await draft.submit(async () => {
        if (await d.write('notes', { id: row.id, tap, message: box.value.trim(), occurred: new Date().toISOString() }, 'Add work note')) { close(); await d.load(); }
      });
    })];
  }).then(() => d.phone?.closed(d.page.id));
}

export function attachment(d, row) {
  const { app, layoutId } = d.ctx;
  return boxes('Attach a file', (close) => {
    const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,application/pdf', required: true });
    const caption = text(''), purpose = choose(['Photo', 'Before', 'After']);
    const status = h('p', { role: 'status' });
    return [field('Photo or PDF', file), field('Photo type', purpose), field('Caption', caption), status, save('Attach file', async () => {
      if (!file.reportValidity()) return;
      const picked = file.files[0], id = newTap(), path = '/api/picture/' + id, size = 1_000_000, parts = Math.ceil(picked.size / size);
      if (picked.size === 0 || picked.size > 20_000_000) return note('Choose a photo or PDF up to 20 MB.', 'danger');
      const of = picked.type === 'application/pdf' || /\.pdf$/i.test(picked.name) ? 'document' : purpose.value.toLowerCase();
      if (d.phone?.on) {
        if (await d.phone.save('file', { id: row.id, tap: id, of, caption: caption.value || picked.name }, d.db.who, picked)) {
          close(); await d.load();
        }
        return;
      }
      for (let i = 0; i < parts; i++) {
        status.textContent = `Sending part ${i + 1} of ${parts}…`;
        const reply = await app.post(path + '/' + i, await picked.slice(i * size, (i + 1) * size).arrayBuffer(), 'PUT');
        if (!reply.ok) { status.textContent = app.reason(reply.why); return; }
      }
      const result = await d.ctx.settle(await app.post(path, { layout: layoutId, thing: row.id, parts, of, caption: caption.value || picked.name, shown: false }), 'Attach file');
      if (result.done) { close(); await d.load(); } else status.textContent = 'File could not be attached.';
    })];
  });
}

export function settings(d) {
  const { db } = d;
  return boxes('Custom fields', (close) => {
    const list = h('div', { class: 'rg-stack' });
    const fields = [];
    const add = (f) => {
      const label = text(f.label, 'text', { required: true }), enabled = h('input', { type: 'checkbox', checked: f.enabled !== false });
      const scope = choose([['entry', 'All activities'], ...kinds.map((k) => [k, labels[k]])], f.for, { disabled: Boolean(f.id) });
      const type = choose(['text', 'date', 'number'], f.type, { disabled: Boolean(f.id) });
      const row = h('div', { class: 'rg-definition' }, field('Field name', label), field('Use on', scope), field('Type', type), check('Show', enabled),
        button('Move up', () => { if (row.previousElementSibling) list.insertBefore(row, row.previousElementSibling); }),
        !f.id && button('Remove', () => row.remove(), { kind: 'quiet' }));
      fields.push({ row, label, read: () => ({ ...f, id: f.id ?? newTap(), label: label.value.trim(), enabled: enabled.checked, for: scope.value, type: type.value }) });
      list.append(row);
    };
    db.fields.forEach(add);
    const categories = h('textarea', { value: db.categories.map((c) => c.name).join('\n'), rows: 3 });
    return [h('p', {}, 'Add the details your team records. Renaming, moving or hiding a field keeps existing values.'),
      list, line(button('Add field', () => add({}), { icon: 'plus' })),
      field('Suggested categories, one per line', categories),
      save('Save settings', async () => {
        const active = [...list.children].map((el) => fields.find((x) => x.row === el));
        if (!valid(active.map((x) => x.label))) return;
        const next = active.map((x) => x.read());
        if (next.some((x) => !x.label) || new Set(next.map((x) => x.label.toLowerCase())).size !== next.length) return note('Give each field a distinct name.', 'danger');
        const names = [...new Set(categories.value.split('\n').map((x) => x.trim()).filter(Boolean))];
        const details = { ...db.settings, fields: next, categories: names.map((name) => db.categories.find((c) => c.name === name) ?? { id: newTap(), name }) };
        if (await d.write('settings', { id: 'settings', seen: db.preferences?._record.revision ?? 0, tap: newTap(), details: JSON.stringify(details) }, 'Save settings')) {
          await d.load(); close();
        }
      })];
  }, true);
}
export function filter(d) {
  const { db, page } = d, f = page.filters, contacts = page.tab === 'Contacts';
  return boxes('Filters and order', (close) => {
    const controls = {};
    const select = (key, name, choices) => field(name, controls[key] = choose(choices, f[key]));
    const fields = db.fields.filter((x) => x.enabled !== false && (x.for === 'contact') === contacts);
    const categories = db.window?.categories ?? [...new Set([...db.clients.values()].map((x) => x.category).filter(Boolean))].sort();
    const late = h('input', { type: 'checkbox', checked: f.overdue });
    const series = h('input', { type: 'checkbox', checked: Boolean(f.series) });
    const reverse = h('input', { type: 'checkbox', checked: f.reverse }), archived = h('input', { type: 'checkbox', checked: f.archived });
    return [grid(categories.length > 0 && select('category', 'Category', [['', 'Any category'], ...categories]),
      !contacts && [
        !['Sales', 'Jobs', 'My jobs', 'Dispatch', 'Map'].includes(page.tab) && select('kind', 'Kind', [['', 'All types'], ...Object.entries(labels).slice(1)]),
        select('state', 'Stage', [['', 'Any stage'], ['active', 'Unfinished'], ...Object.values(stages).flat()]),
        db.settings.jobSteps?.length > 0 && select('step', 'Business stage', [['', 'All stages'], ...db.settings.jobSteps.map((s) => [s.id, s.label])]),
        !d.field && select('assignee', 'Assigned to', [['', 'Anyone'], ['-', 'Unassigned'], ['me', 'Me'], ...db.people]),
        field('From', controls.from = text(f.from, 'date')), field('Through', controls.to = text(f.to, 'date')),
      ],
      fields.length > 0 && [select('field', 'Custom field', [['', 'Any field'], ...fields.map((x) => [x.id, x.label])]), field('Contains', controls.value = text(f.value))],
      select('sort', 'Sort by', [...contacts ? [] : [['', 'Date'], ['stage', 'Stage'], ['amount', 'Amount']], ['name', 'Contact name'], ...fields.map((x) => ['field-' + x.id, x.label])]),
      !contacts && check('Overdue follow-ups only', late), f.series && check('Only this series', series),
      check('Reverse order', reverse), !d.field && check('Archived only', archived)),
      line(button('Apply', () => {
        close(); d.go({ ...page, filters: { q: f.q, overdue: late.checked, series: series.checked ? f.series : '',
          ...Object.fromEntries(Object.entries(controls).map(([k, v]) => [k, v.value])), reverse: reverse.checked, archived: archived.checked } });
      }, { kind: 'main' }), button('Clear filters', () => { close(); d.go({ ...page, filters: {} }); }))];
  });
}
export function saveView(d) {
  return boxes('Save view', (close) => {
    const name = text('', 'text', { required: true }), shared = h('input', { type: 'checkbox' });
    return [field('View name', name), !d.field && check('Share with the office', shared), save('Save view', async () => {
      if (!name.value.trim()) return name.reportValidity();
      const { tab, filters, format } = d.page;
      const details = JSON.stringify({ name: name.value.trim(), page: { tab, filters, format } });
      if (await d.write('saves', { tap: newTap(), details, ...!d.field && { shared: shared.checked } }, 'Save view')) { await d.load(); close(); }
    })];
  });
}
