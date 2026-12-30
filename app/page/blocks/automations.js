import { actions, candidates, clocksFor, defaults, dueAt, fieldsFor, kinds, messageFor, operators, recipient, stagesFor, units, validate } from '../automation.js';
import { button, group, h, note, sheet, working } from '../ui.js';
import { newTap } from '../fields.js';
import { check, choose, field, line } from './register-editor.js';
import { iso, local, showDate, zone } from './register-clock.js';

const hint = (text) => h('p', { class: 'help' }, text);
const grid = (...parts) => h('div', { class: 'rg-grid' }, parts);
const form = (...parts) => h('div', { class: 'rg-stack rg-form' }, parts);
const main = { kind: 'main' }, quiet = { kind: 'quiet' };
const submit = (label, run, options) => button(label, (e) => working(e.currentTarget, run), options);
const change = (fn) => (e) => fn(e.target.value);
const input = (label, value, set, props = {}) => field(label, h('input', { type: 'text', value, oninput: change(set), ...props }));
const toggle = (label, checked, set, disabled) => check(label, h('input', { type: 'checkbox', checked, disabled, onchange: (e) => set(e.target.checked) }));
const select = (label, choices, value, set) => {
  const available = choices.some((opt) => (Array.isArray(opt) ? opt[0] : opt) === value);
  return field(label, choose(available ? choices : [[value, 'Unavailable · choose another'], ...choices], value, { onchange: change(set) }));
};
const who = (r, people) => r.action === 'note' ? 'On this record' :
  ({ manager: 'First manager', office: 'Office inbox', assigned: r.action === 'job' ? 'Current assignee or inbox' : 'Current office assignee or inbox' })[r.owner]
    ?? people.find((p) => p.id === r.owner)?.name ?? 'Unavailable';
const destination = (action, id, people) => action === 'note' ? 'On this record' :
  id === '' ? 'Office inbox' : people.find((p) => p.id === id)?.name ?? 'Check assignment';
const summary = (r, db, people) => {
  const stage = stagesFor(db, r.kind).find(([id]) => id === r.stage)?.[1];
  const clock = clocksFor(db, r.kind).find(([id]) => id === r.clock)?.[1];
  const fields = fieldsFor(db, r.kind);
  const conditions = r.conditions.map((c) => {
    const label = fields.find(([id]) => id === c.field)?.[1] ?? 'Unavailable field';
    const value = c.field === 'assignee' ? people.find((p) => p.id === c.value)?.name : c.value;
    return [label, operators[c.op], value].filter(Boolean).join(' ');
  });
  const time = r.wait ? Math.abs(r.wait) + ' ' + units[r.unit] + (r.wait < 0 ? ' before ' : ' after ') : '';
  const hours = r.days.map((i) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]).join(', ') + ' ' + r.start + '–' + r.end + ' ' + r.zone;
  return [kinds[r.kind], stage, ...conditions, time + (clock ?? 'Unavailable'), hours, actions[r.action], who(r, people),
    r.review && 'Manager review', r.escalate > 0 && 'Escalate after ' + r.escalate + ' business days'].filter(Boolean).join(' · ');
};

function conditionRow(db, r, c, people, redraw) {
  const fields = fieldsFor(db, r.kind);
  const type = fields.find(([id]) => id === c.field)?.[2];
  const values = c.field === 'assignee' ? people.map((p) => [p.id, p.name]) :
    ['signed', 'awaiting'].includes(c.field) ? [['yes', 'Yes'], ['no', 'No']] : null;
  const options = Object.entries(operators).filter(([id]) =>
    ['is', 'not', 'empty', 'has'].includes(id) || (id === 'contains' ? !values && !type?.match(/number|date/) : type === 'number'));
  const edit = (key, v) => { c[key] = v; redraw(); };
  const suggestions = c.field === 'channel' ? ['Call', 'Email', 'Meeting', 'Message', 'Note', 'Visit', ...db.settings.channels ?? []] :
    c.field === 'category' ? [...db.categories.map((x) => x.name), ...[...db.clients.values()].map((x) => x.category)] : null;
  const list = suggestions && h('datalist', { id: 'options-' + r.conditions.indexOf(c) },
    [...new Set(suggestions.filter(Boolean))].map((value) => h('option', { value })));
  const set = (v) => { c.value = v; };
  return group('', grid(
    select('Field', fields, c.field, (v) => { c.value = ''; c.op = 'is'; edit('field', v); }),
    select('Comparison', options, c.op, (v) => edit('op', v)),
    !['empty', 'has'].includes(c.op) && (values ? select('Value', [['', 'Choose…'], ...values], c.value, set) :
      input('Value', c.value, set, { type: type || 'text', list: list?.id, maxlength: 160 }))),
  list, button('Remove condition', () => { r.conditions.splice(r.conditions.indexOf(c), 1); redraw(); }, quiet));
}

// Use an invented contact and one example record, never a copy of the register.
// Start at the selected stage and allow the manager to change the example.
function practice(r, db, people) {
  return sheet('Practice rule', () => {
    const out = form(), today = local(Date.now(), r.zone).slice(0, 10);
    const fields = fieldsFor(db, r.kind);
    const example = { customer: 'Robin Lee', subject: 'Spring visit', stage: r.stage || stagesFor(db, r.kind)[0]?.[0], date: today };
    const inputs = [...new Set(r.conditions.map((c) => c.field))].map((id) => {
      const [, label, type] = fields.find(([key]) => key === id);
      const c = r.conditions.find((x) => x.field === id);
      example[id] = ['empty', 'not'].includes(c.op) ? '' : c.value || (type === 'number' ? '50' : 'Example');
      const set = (v) => { example[id] = v; };
      if (id === 'assignee') return select(label, [['', 'Unassigned'], ...people.map((p) => [p.id, p.name])], example[id], set);
      return input(label, example[id], set, { type: type || 'text' });
    });
    const tryIt = () => {
      const client = { id: 'sample', name: example.customer, category: example.category, email: example.email, data: { company: example.company, values: {} } };
      const step = db.settings.jobSteps?.find((s) => 'step/' + s.id === example.stage);
      if (r.clock !== 'match' && !example.date) return out.replaceChildren(hint('Choose an example date.'));
      const at = iso(example.date + 'T12:00', r.zone);
      const item = { id: 'sample-work', client: client.id, kind: r.kind === 'contact' ? 'log' : r.kind, state: step?.state ?? example.stage,
        subject: example.subject, assignee: example.assignee, when_at: at, bell: at, amount: Math.round(Number(example.amount) * 100),
        data: { ...example, step: step?.id, priced: !!example.amount, awaiting: example.awaiting === 'yes', values: {} } };
      for (const [key] of fields) if (key.includes('/')) {
        const [scope, id] = key.split('/');
        (scope === 'client' ? client : item).data.values[id] = key === r.clock ? example.date : example[key];
      }
      const notes = example.signed === 'yes' ? [{ entry: item.id, event: 'Completed', report: JSON.stringify({ name: 'Robin', summary: 'Example visit', completed: at, minutes: 20, ink: [[5, 5, 10, 10]] }) }] : [];
      const matches = candidates(r, { settings: db.settings, clients: new Map([[client.id, client]]), items: [item], notes });
      out.replaceChildren(...(matches.length ? describe(r, matches[0], people) : [hint('No match. No work would be created.')]));
    };
    tryIt();
    return form(hint('Fictional example only. Change a value and try again. Nothing here is saved.'),
      grid(input('Example customer', example.customer, (v) => { example.customer = v; }),
        r.kind !== 'contact' && select('Example stage', stagesFor(db, r.kind), example.stage, (v) => { example.stage = v; }),
        r.clock !== 'match' && input('Example date', today, (v) => { example.date = v; }, { type: 'date' }), inputs),
      line(button('Try again', tryIt)), out);
  });
}
function describe(r, match, people) {
  const at = dueAt(r, match.anchor ?? Date.now());
  return [group([match.client.name, match.row.subject].filter(Boolean).join(' · '),
    h('strong', {}, messageFor(r, match)), hint([r.review && 'Ask a manager first', actions[r.action],
      destination(r.action, recipient(r, match.row, people), people), local(at, r.zone).replace('T', ' '), r.zone].filter(Boolean).join(' · ')),
    r.escalate > 0 && hint('If still matching, follow up with a manager after ' + r.escalate + ' more business days.'))];
}
function preview(r, db, people, enable) {
  const now = Date.now(), all = candidates(r, db);
  const ready = all.filter((m) => r.existing || (m.anchor !== undefined && dueAt(r, m.anchor) >= now));
  return sheet(enable ? 'Enable this rule?' : 'Preview matches', (close) => form(
    h('strong', {}, r.name), hint(summary(r, db, people)),
    h('p', {}, all.length + ' matching now · ' + ready.length + ' eligible when first enabled.'),
    hint('Examples use your open register. Workshop checks again when enabling and before acting. Completed deliveries are skipped when resuming the same rule.'),
    !r.existing && hint('Current matches are examples only unless they have a future deadline.'),
    !r.imports && hint('Imported records are excluded.'),
    (ready.length ? ready : all).slice(0, 5).map((m) => describe(r, m, people)),
    enable && line(button('Cancel', () => close(false)), button('Enable rule', () => close(true), main))));
}

function editor(d, state, base, item, send) {
  const r = structuredClone({ ...defaults(zone()), ...base });
  delete r.group;
  const db = d.db, people = state.people, draft = item ? undefined : newTap();
  return sheet(item ? 'Edit automation' : 'New automation', (close) => {
    const conditions = form(), timing = grid(), action = form(), problem = h('p', { role: 'alert' });
    const refresh = () => {
      const stages = stagesFor(db, r.kind);
      conditions.replaceChildren(...(stages.length ? [select('At stage', [['', 'Any stage'], ...stages], r.stage, (v) => { r.stage = v; })] : []),
        ...r.conditions.map((c) => conditionRow(db, r, c, people, refresh)),
        line(button('Add condition', () => { r.conditions.push({ field: 'category', op: 'is', value: '' }); refresh(); }, { disabled: r.conditions.length >= 8 })));
      timing.replaceChildren(select('Count from', clocksFor(db, r.kind), r.clock, (v) => { r.clock = v; }),
        input('Wait', r.wait, (v) => { r.wait = v === '' ? NaN : Number(v); }, { type: 'number' }),
        select('Time unit', Object.entries(units), r.unit, (v) => { r.unit = v; }));
      const targets = ['office', 'manager', ...r.kind === 'contact' ? [] : ['assigned']].map((owner) => [owner, who({ action: r.action, owner }, people)]);
      const names = people.filter((p) => p.job !== 'field' || r.action === 'job').map((p) => [p.id, p.name]);
      action.replaceChildren(grid(select('Action', Object.entries(actions).filter(([id]) => r.kind !== 'contact' || id !== 'note'), r.action, (v) => {
        r.action = v; r.owner = 'office'; if (v === 'job') r.review = true; refresh();
      }), r.action !== 'note' && select('Send work to', [...targets, ...names], r.owner, (v) => { r.owner = v; })),
      input('What should staff do?', r.message, (v) => { r.message = v; }, { maxlength: 240 }),
      hint('Use {customer} for the contact name and {subject} for the record summary. This stays inside the business.'),
      toggle('Ask a manager before acting', r.review, (v) => { r.review = v; }, r.action === 'job'),
      ...r.action === 'job' ? [hint('A manager must approve every new job.')] : []);
    };
    const save = async (mode) => {
      problem.textContent = validate(r, db, people);
      if (problem.textContent) { problem.scrollIntoView({ block: 'nearest' }); return; }
      if (mode === 'practice') return practice(r, db, people);
      if (mode === 'preview') return preview(r, db, people, false);
      if (mode === 'enable' && !await preview(r, db, people, true)) return;
      const ok = await send(mode, item, { rule: r, draft });
      if (ok) close();
    };
    refresh();
    return form(input('Rule name', r.name, (v) => { r.name = v; }, { maxlength: 80 }),
      group('When', select('Record type', Object.entries(kinds), r.kind, (v) => {
        r.kind = v; r.conditions = []; r.clock = 'match'; r.stage = ''; r.owner = 'office';
        if (v === 'contact' && r.action === 'note') r.action = 'follow';
        refresh();
      }), hint('All conditions must match.'), conditions),
      group('Timing', timing, hint('Use 0 for the next check, or a negative number before a scheduled date. Outside working hours, work waits until opening.'),
        h('details', {}, h('summary', {}, 'Working hours and holidays'),
          h('datalist', { id: 'business-zones' }, ['UTC', ...Intl.supportedValuesOf('timeZone')].map((value) => h('option', { value }))),
          grid(input('Time zone', r.zone, (v) => { r.zone = v.trim(); }, { list: 'business-zones', placeholder: 'America/Toronto' }),
            input('Start', r.start, (v) => { r.start = v; }, { type: 'time' }), input('End', r.end, (v) => { r.end = v; }, { type: 'time' })),
          line(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, i) => toggle(day, r.days.includes(i), (v) => {
            r.days = v ? [...r.days, i] : r.days.filter((n) => n !== i);
          }))),
          input('Holidays, separated by commas', r.holidays.join(', '), (v) => { r.holidays = v.split(',').map((s) => s.trim()).filter(Boolean); }, { placeholder: '2030-01-01, 2030-12-25' }))),
      group('Then', action), group('If still matching', input('Escalate to a manager after this many business days', r.escalate,
        (v) => { r.escalate = Number(v); }, { type: 'number', min: 0, max: 365 }), hint('0 turns escalation off.')),
      group('Which records?', toggle('Include imported records', r.imports, (v) => { r.imports = v; }),
        toggle('Include existing matches and overdue dates', r.existing, (v) => { r.existing = v; }),
        hint('Normally only new matches and future dates are included. Changing a rule’s conditions or timing starts a fresh check.')),
      problem, line(button('Try practice', () => save('practice')), button('Preview matches', () => save('preview'))),
      line(submit('Save paused', () => save('save')), state.enabled && submit('Save and enable', () => save('enable'), main)));
  }, { wide: true });
}

export function automations(d) {
  return sheet('Automations', (close) => {
    const body = form(hint('Reading rules…'));
    const source = (id) => d.db.entries.get(id)?.subject || d.db.clients.get(id)?.name;
    const open = (id) => source(id) && button(source(id), () => { close(); d.open(id, d.db.clients.has(id)); }, quiet);
    const send = async (action, item, fields) => {
      const reply = await d.ctx.app.post('/api/register/automations', { layout: d.ctx.layoutId, action, id: item?.id, version: item?.version, ...fields });
      if (!reply.ok) { note(reply.say || 'Connect to Workshop and try again.', 'danger'); return false; }
      draw(reply);
      if (action !== 'list') d.refresh();
      return true;
    };
    function draw(state) {
      const edit = (base, item) => editor(d, state, base, item, send);
      const operation = (text, action, item, fields) => submit(text, () => send(action, item, fields));
      const pending = (item, p) => {
        const fields = { tap: p.tap, stamp: p.stamp };
        const row = d.db.entries.get(p.source) ?? d.db.clients.get(p.source);
        const client = row?.person ?? row;
        const current = row && client && p.revisions?.[0] === row._record.revision && p.revisions?.[1] === client._record.revision;
        const action = p.escalation ? 'follow' : item.rule.action;
        return group(client?.name || 'Record', hint([p.escalation && 'Escalation', showDate(p.due), p.issue || ({
          waiting: 'Scheduled', review: 'Needs review', approved: 'Approved', sending: 'Sending', failed: 'Failed',
        })[p.status]].filter(Boolean).join(' · ')),
        row?.subject && open(p.source),
        current && h('p', {}, p.escalation ? 'Still waiting · ' + item.rule.name : messageFor(item.rule, { row, client })),
        current && hint([actions[action], destination(action, p.assignee, state.people)].join(' · ')),
        !current && p.status === 'review' && hint('Refresh rules and check the latest record before approving.'),
        item.on && !state.paused && ['review', 'failed'].includes(p.status) && line(
          p.status === 'review' && current && operation('Approve', 'approve', item, fields),
          p.status === 'failed' && operation('Retry', 'retry', item, fields), operation('Skip', 'skip', item, fields)));
      };
      const rule = (item) => group(item.rule.name, h('strong', {}, item.on ? state.paused ? 'On hold' : 'Enabled' : 'Paused'),
        hint(summary(item.rule, d.db, state.people)), item.error && h('p', { role: 'alert' }, item.error), line(
          button('Edit', () => edit(item.rule, item)), button('Duplicate', () => edit({ ...item.rule, name: item.rule.name + ' copy', existing: false })),
          item.on ? operation('Pause', 'pause', item) : state.enabled && button('Enable', () => edit(item.rule, item), main),
          !item.on && submit('Remove', async () => {
            if (await sheet('Remove ' + item.rule.name + '?', (close) => line(button('Cancel', () => close()), button('Remove rule', () => close(true), main)))) await send('remove', item);
          }, quiet)),
        item.waiting > 0 && h('details', { open: item.pending.some((p) => ['failed', 'review'].includes(p.status)) },
          h('summary', {}, item.waiting + ' pending'), item.pending.sort((a, b) => a.due - b.due).map((p) => pending(item, p))));
      const groups = new Map();
      for (const t of state.templates) {
        if (!groups.has(t.group)) groups.set(t.group, []);
        groups.get(t.group).push(t);
      }
      body.replaceChildren(...[
        hint(state.paused ? 'The owner paused rule checks in Workshop Manager. You can still save drafts.' :
          state.enabled ? 'Workshop checks enabled rules every minute while this computer and Recued are running. Staff can close the app.' :
          'Practice or save paused rules here. For live work, open Workshop setup → Automation access → Allow automations.'),
        state.problem && h('p', { role: 'alert' }, state.problem),
        state.checked && hint('Last checked ' + showDate(state.checked)),
        line(button('New rule', () => edit({}), main), submit('Refresh rules', async () => { await d.load(); await send('list'); }),
          state.enabled && operation('Check now', 'run')),
        group('My rules', state.rules.length ? state.rules.map(rule) : hint('Start with a template below. You can change every example.')),
        ...[...groups].sort(([a], [b]) => Number(b === state.recommended) - Number(a === state.recommended))
          .map(([name, rows]) => group(name, grid(rows.map((t) => button(t.name, () => edit(t)))))),
        group('History', !state.history.length && hint('No activity yet.'), state.history.map((entry) =>
          line(hint([showDate(entry.at), entry.rule, entry.result].join(' · ')), open(entry.target ?? entry.source)))),
      ].filter(Boolean));
    }
    void send('list').then((ok) => { if (!ok) body.replaceChildren(button('Try again', () => send('list'))); });
    return body;
  }, { wide: true });
}
