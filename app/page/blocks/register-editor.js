import { newTap } from '../fields.js';
import { button, group, h, note, sheet, working } from '../ui.js';
import { custom, day, iso, labels, local, move, price, stages, valuesOf } from './register-model.js';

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
const tomorrow = () => move(day(), 1) + 'T09:00';
const valid = (controls) => controls.every((el) => !el.reportValidity || el.reportValidity());
const how = (type) => ({ contact: 'Add contact', log: 'Log activity', job: 'Add job', reminder: 'Add follow-up', sale: 'Add sale' })[type];
const kinds = ['contact', 'log', 'reminder', 'job', 'sale'];

export async function newRecord(d, person) {
  const kind = await sheet('Add to the register', (close) => h('div', {}, kinds.map((key) =>
    (!person || key !== 'contact') && button(how(key), () => close(key), { icon: 'plus' }))));
  if (kind) return edit(d, kind, { person });
}
export function edit(d, kind, { row, person = row?.person, from, draft } = {}) {
  const { db } = d, contact = kind === 'contact', old = draft?.value ?? row ?? {}, data = old.data ?? {};
  const title = row ? 'Edit ' + labels[kind].toLowerCase() : how(kind);
  const id = row?.id ?? draft?.id ?? newTap(), tap = draft?.tap ?? newTap();
  const revision = draft?.revision ?? row?._record.revision;
  if (revision !== undefined && revision !== row?._record.revision) return note('This draft is out of date. Check the latest version before editing.', 'danger');
  const customers = [...db.clients.values()].filter((c) => !c.archived || c.id === row?.client).sort((a, b) => a.name.localeCompare(b.name));
  if (!contact && !customers.length) { note('Add a contact first, then choose an activity on their page.'); return edit(d, 'contact'); }
  return boxes(title, (close) => {
    const controls = {}, extras = {}, values = {}, fields = custom(db, kind);
    const input = (key, name, type = 'text', props, fallback = '') => {
      const extra = key.startsWith('.'), k = extra ? key.slice(1) : key;
      const value = (extra ? data : old)[k] ?? fallback;
      const control = type === 'long' ? h('textarea', { rows: 3, value, ...props }) :
        Array.isArray(type) ? choose(type, value, props) : text(value, type, props);
      (extra ? extras : controls)[k] = control;
      return field(name, control);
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
    const list = [...new Set([...db.categories.map((c) => c.name), ...customers.map((c) => c.category)].filter(Boolean))];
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
      const client = input('client', 'Contact', [['', 'Select a contact'], ...customers.map((c) => [c.id, [c.name, c.data.company, c.mobile].filter(Boolean).join(' · ')])],
        { required: true, disabled: Boolean(row || from || draft?.value.data.from) }, person?.id);
      if (job) controls.client.onchange = () => {
        const chosen = db.clients.get(controls.client.value);
        for (const key of ['address', 'lat', 'lon']) extras[key].value = chosen?.data[key] ?? '';
      };
      const money = job || kind === 'sale';
      if (money) controls.amount = text(price(old), 'number', { min: 0, step: '0.01', placeholder: 'Unpriced' });
      if (log || job) controls.duration = text(old.duration || data.timed ? old.duration : '', 'number', { min: 0, step: 1 });
      const time = reminder ? dateTime('bell', 'Follow up at', tomorrow(), true) :
        dateTime('when_at', job ? 'Scheduled for' : 'Date and time', job ? '' : new Date(), log && !row);
      const stage = log ? input('.channel', 'Activity type', [['', 'Activity'], 'Call', 'Email', 'Meeting', 'Message', 'Note', 'Visit'], {}, row || draft ? '' : 'Call') :
        input('state', 'Stage', stages[kind]);
      const staff = !log && input('assignee', 'Assigned to', [['', 'Unassigned'], ...people], {}, reminder ? db.who : '');
      return [client, input('subject', 'Summary', 'long', { rows: 2, required: true }, from?.subject),
        grid(stage, time, staff, controls.duration && field('Duration in minutes', controls.duration),
          money && field('Amount', controls.amount), !reminder && dateTime('bell', 'Follow up at')),
        ...job ? places() : [],
        job && h('p', { class: 'help' }, 'The assigned worker can read this job, its notes and files. Keep private customer notes on the contact.'),
      ];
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
        next.state ??= stages[kind][0];
        for (const key of ['when_at', 'bell']) if (controls[key]) next[key] = old[key] && next[key] === local(old[key]) ? iso(old[key]) : iso(next[key]);
        if (controls.amount) { next.data.priced = next.amount !== ''; next.amount = Math.round(Number(next.amount) * 100); }
        if (controls.duration) { next.data.timed = next.duration !== ''; next.duration = Number(next.duration); }
      }
      return { ...valuesOf(next), data: next.data };
    };
    return [...body, notes, customFields.length > 0 && group('Custom fields', grid(customFields)),
      line(save(row ? 'Save changes' : 'Save ' + labels[kind].toLowerCase(), async () => {
        if (!valid(Object.values({ ...controls, ...extras, ...values }))) return;
        const value = collect();
        if (!(value.name || value.subject)) return note('Enter a name or summary.', 'danger');
        if (value.state === 'Scheduled' && !value.when_at) return note('Choose a time for scheduled work.', 'danger');
        if (!await d.write(contact ? row ? 'edits' : 'creates' : row ? 'changes' : 'adds',
          { id, tap, ...valuesOf(value), ...row && { seen: revision } }, title)) return;
        close();
        if (draft) await d.keep(null);
        await d.load(); d.open(id, contact);
      }), button('Save draft', async () => {
        if (d.draft && !draft && !confirm('Replace the existing draft on this device?')) return;
        if (await d.keep({ id, tap, kind, revision, value: collect() })) { close(); note('Draft saved on this device.'); }
      }))];
  }, true);
}

export function addNote(d, row) {
  const tap = newTap();
  return boxes('Add work note', (close) => {
    const box = h('textarea', { rows: 4, required: true });
    return [field('Work note', box), save('Save note', async () => {
      if (!box.value.trim()) return box.reportValidity();
      if (await d.write('notes', { id: row.id, tap, message: box.value.trim() }, 'Add work note')) { close(); await d.load(); }
    })];
  });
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
      for (let i = 0; i < parts; i++) {
        status.textContent = `Sending part ${i + 1} of ${parts}…`;
        const reply = await app.post(path + '/' + i, await picked.slice(i * size, (i + 1) * size).arrayBuffer(), 'PUT');
        if (!reply.ok) { status.textContent = app.reason(reply.why); return; }
      }
      const of = picked.type === 'application/pdf' || /\.pdf$/i.test(picked.name) ? 'document' : purpose.value.toLowerCase();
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
    const categories = [...new Set([...db.clients.values()].map((x) => x.category).filter(Boolean))].sort();
    const reverse = h('input', { type: 'checkbox', checked: f.reverse }), archived = h('input', { type: 'checkbox', checked: f.archived });
    return [grid(categories.length > 0 && select('category', 'Category', [['', 'Any category'], ...categories]),
      !contacts && [
        !['Sales', 'Jobs', 'My jobs', 'Dispatch', 'Map'].includes(page.tab) && select('kind', 'Kind', [['', 'All types'], ...Object.entries(labels).slice(1)]),
        select('state', 'Stage', [['', 'Any stage'], ['active', 'Unfinished'], ...Object.values(stages).flat()]),
        !d.field && select('assignee', 'Assigned to', [['', 'Anyone'], ['-', 'Unassigned'], ['me', 'Me'], ...db.people]),
        field('From', controls.from = text(f.from, 'date')), field('Through', controls.to = text(f.to, 'date')),
      ],
      fields.length > 0 && [select('field', 'Custom field', [['', 'Any field'], ...fields.map((x) => [x.id, x.label])]), field('Contains', controls.value = text(f.value))],
      select('sort', 'Sort by', [...contacts ? [] : [['', 'Date'], ['stage', 'Stage'], ['amount', 'Amount']], ['name', 'Contact name'], ...fields.map((x) => ['field-' + x.id, x.label])]),
      check('Reverse order', reverse), !d.field && check('Archived only', archived)),
      line(button('Apply', () => {
        close(); d.go({ ...page, filters: { q: f.q, ...Object.fromEntries(Object.entries(controls).map(([k, v]) => [k, v.value])), reverse: reverse.checked, archived: archived.checked } });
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
