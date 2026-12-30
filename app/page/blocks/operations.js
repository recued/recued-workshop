/** A shift desk always reads the live list with this person's permissions.
 * Only personal filters and unfinished text go into the browser's storage. */
import { button, group, h, note, sheet, working } from '../ui.js';
import { rowTools, shiftTools } from './shift-work.js';
import { newTap } from '../fields.js';
import { accepts, deadline, describeAlert, problem, ruleDefaults, targets } from '../operations-model.js';
import { operators, units } from '../automation.js';
import { choose, check, field, line } from './register-editor.js';
import { local } from './register-clock.js';

const main = { kind: 'main' }, quiet = { kind: 'quiet' };
const help = (text) => h('p', { class: 'help' }, text);
const stack = (...parts) => h('div', { class: 'rg-form rg-stack' }, parts);
const grid = (...parts) => h('div', { class: 'rg-grid' }, parts);
const submit = (text, fn, style) => button(text, (e) => working(e.currentTarget, fn), style);
const input = (title, value, set, type = 'text', props) => field(title, h('input', { type, value, maxlength: 180,
  oninput: (e) => set(type === 'number' ? e.target.valueAsNumber : e.target.value), ...props }));
const select = (title, options, value, set) => field(title, choose(options, value, { onchange: (e) => set(e.target.value) }));
const toggle = (label, checked, fn) => check(label, h('input', { type: 'checkbox', checked, onchange: (e) => fn(e.target.checked) }));
const date = (n) => new Date(n).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
const staff = (s, first = 'Whole team') => [['', first], ...s.staff.map((p) => [p.id, p.name])];
const nameOf = (s, id) => s.staff.find((p) => p.id === id)?.name ?? (id ? 'Former staff' : 'Whole team');
const activeFields = (s) => s.fields.filter((f) => !f.hidden);
const options = (s) => [...new Set(s.rows.map((r) => r.group).filter(Boolean))];
const stages = (s) => [['', 'Any stage'], ...Object.entries(s.stages),
  ...[...new Set(s.rows.map((r) => r.stage).filter((v) => v && !Object.hasOwn(s.stages, v)))]];
const fmt = (s, item) => [item.title, item.detail, s.stages[item.stage] || item.stage, item.assigned && nameOf(s, item.assigned)].filter(Boolean).join(' · ');

function filters(s, r, change) {
  const pick = (k) => (value) => { r[k] = value; change?.(); };
  return grid(select('Stage', stages(s), r.stage, pick('stage')),
    s.group && select(s.group, [['', 'All'], ...new Set([...options(s), ...r.group ? [r.group] : []])], r.group, pick('group')),
    !s.register && select('Custom field', [['', 'Any field'], ...activeFields(s).map((f) => [f.id, f.name])], r.field, pick('field')),
    !s.register && select('Comparison', Object.entries(operators).filter(([k]) => k !== 'lt' && k !== 'gt'), r.op, pick('op')),
    !s.register && input('Value', r.value, pick('value')));
}
function ruleEditor(s, send, template, item) {
  const r = structuredClone({ ...ruleDefaults(Intl.DateTimeFormat().resolvedOptions().timeZone), ...template });
  return sheet(item ? 'Edit rule' : 'New rule', (close) => {
    const set = (k) => (v) => { r[k] = v; };
    const examples = (practice, confirm) => {
      const now = Date.now(), sample = { id: 'example', title: 'Sample record', stage: r.stage, group: r.group || 'Example',
        since: now - 30 * 60000, times: r.times, values: { [r.field]: r.op === 'empty' ? '' : r.value || 'Example' } };
      const rows = practice ? Array.from({ length: Math.max(1, r.count) }, (_, i) => ({ ...sample, id: String(i) })) : s.rows;
      const found = targets(r, rows, now);
      return sheet(practice ? 'Practice' : confirm ? 'Enable this rule?' : 'Preview matches', (done) => stack(
        h('strong', {}, r.name), help(practice ? 'Fictional data. No work is saved.' : 'Based on the live list when you opened this screen.'),
        help(r.daily ? 'A report is prepared on selected days from ' + r.start + ' in ' + r.zone + '.' :
          found.length + ' matches · ' + (r.existing ? 'Includes current matches' : 'Current matches are examples only')),
        r.daily && help(r.message), found.slice(0, 5).map((m) => group(m.row?.title || s.label, describeAlert(r, m),
          help([local(r.daily ? m.at : deadline(r, m.at), r.zone).replace('T', ' '), r.zone, nameOf(s, r.owner)].join(' · ')))),
        confirm && line(button('Cancel', () => done(false)), button('Enable rule', () => done(true), main))));
    };
    const act = async (mode) => {
      const issue = problem(r, s);
      if (issue) return note(issue, 'danger');
      if (mode === 'practice' || mode === 'preview') return examples(mode === 'practice');
      if (mode === 'enable' && !await examples(false, true)) return;
      if (await send(mode, { id: item?.id, rule: r, version: s.version })) close();
    };
    return stack(input('Rule name', r.name, set('name')),
      !r.daily && group('When', filters(s, r), grid(
        input('Minimum matching records', r.count, set('count'), 'number', { min: 0 }),
        s.group && input('Times set aside', r.times, set('times'), 'number', { min: 0 })),
      help('0 makes one alert for each matching record. A threshold makes one alert for the whole list.'),
      s.group && toggle('Check each line separately', r.grouped, set('grouped')),
      grid(select('Count from', [['match', 'First match'], ...s.age ? [['since', s.age]] : []], r.clock, set('clock')),
        input('Wait', r.wait, set('wait'), 'number', { min: 0 }), select('Unit', Object.entries(units), r.unit, set('unit'))),
      toggle('Include existing matches', r.existing, set('existing'))),
      group(r.daily ? 'Report schedule' : 'Working hours', !r.daily && toggle('Only alert during working hours', r.hours, set('hours')),
        help('Business days use these hours. Other delays can run all day.'),
        grid(input('Time zone', r.zone, set('zone')), input(r.daily ? 'Report at' : 'Opening time', r.start, set('start'), 'time'),
          !r.daily && input('Closing time', r.end, set('end'), 'time')),
        line(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((name, i) => toggle(name, r.days.includes(i),
          (v) => { r.days = v ? [...r.days, i] : r.days.filter((n) => n !== i); }))),
        input('Holidays, separated by commas', r.holidays.join(', '), (v) => { r.holidays = v.split(',').map((d) => d.trim()).filter(Boolean); }, 'text', { placeholder: '2030-01-01' })),
      group('Then flag for staff', input('Internal message', r.message, set('message')),
        help('Use {item}, {group} and {count}. Staff see alerts inside Shift desk. No customer message goes out.'),
        select('Assigned to', staff(s), r.owner, set('owner')),
        !r.daily && input('Escalate after business days, 0 for none', r.escalate, set('escalate'), 'number', { min: 0 })),
      line(button('Try practice', () => act('practice')), button('Preview matches', () => act('preview'))),
      line(submit('Save paused', () => act('save')), s.enabled && submit('Save and enable', () => act('enable'), main)));
  }, { wide: true });
}

function rules(s, send) {
  const edit = (base, item) => ruleEditor(s, send, base, item);
  return stack(help(s.paused ? 'The owner paused rule checks in Workshop Manager. You can still save drafts.' :
    s.enabled ? 'Workshop checks about once a minute. Leave Workshop and Recued running.' :
    'Try rules and save drafts here. The owner can allow live checks under Automation access in setup.'),
  s.issue && help(s.issue), s.checked > 0 && help('Last checked ' + date(s.checked)),
  line(button('New rule', () => edit({}), main), s.enabled && submit('Check now', () => send('run'))),
  s.rules.map((item) => group(item.rule.name, help([item.on ? s.paused ? 'On hold' : 'On' : 'Paused', item.rule.message, nameOf(s, item.rule.owner)].join(' · ')),
    item.issue && help(item.issue), line(button('Edit rule', () => edit(item.rule, item)),
      button('Duplicate', () => edit({ ...item.rule, name: item.rule.name + ' copy' }), quiet),
      item.on ? submit('Pause', () => send('pause', { id: item.id })) :
        submit('Remove', () => confirm('Remove this paused rule?') && send('remove', { id: item.id }), quiet)))),
  group('Templates', grid(s.templates.map((t) => button(t.name, () => edit(t.daily ? { ...t, start: '17:00', end: '23:59' } : t))),
    !s.templates.some((t) => t.daily) && button('Daily summary', () => edit({ name: 'Daily summary', message: 'Check handover', daily: true, start: '17:00', end: '23:59' })))));
}

function fields(s, send) {
  const edit = (f = {}) => sheet(f.id ? 'Change field' : 'Add field', (close) => {
    const name = h('input', { value: f.name || '', maxlength: 50 });
    const type = choose(['text', 'number', 'date'], f.type || 'text', { disabled: !!f.id });
    const hide = h('input', { type: 'checkbox', checked: f.hidden });
    return stack(field('Field name', name), field('Type', type), check('Hide field', hide),
      submit('Save field', async () => {
        if (await send('field', { id: f.id, name: name.value, type: type.value, hidden: hide.checked, version: s.version })) close();
      }, main));
  });
  return stack(help('These details stay on the staff side. Hiding a field keeps its saved values.'),
    line(button('Add field', () => edit(), main)), s.fields.map((f) => button(f.name + (f.hidden ? ' · Hidden' : ''), () => edit(f))));
}

function reports(s) {
  const content = stack();
  const draw = (i) => {
    const result = s.reports[i];
    const counts = (title, values, label) => group(title, !Object.keys(values).length && help('None recorded.'),
      Object.entries(values).map(([key, n]) => line(h('strong', {}, String(n)), label?.[key] || key)));
    content.replaceChildren(grid(counts('On the list now', result.current, s.stages), counts('Staff activity', result.activity), counts('Actions by team member', result.team)),
      help([result.finished + ' completed', result.waits > 0 && result.average + ' min average wait across ' + result.waits + ' first calls'].filter(Boolean).join(' · ')),
      help('Counts cover changes recorded by this Workshop computer.' + (s.capped ? ' Showing the latest 2,000 actions.' : '')));
  };
  draw(0);
  return stack(line(['Last 8 hours', 'Last 24 hours', 'Last 7 days'].map((title, i) => button(title, () => draw(i)))), content);
}

export function shiftButton(ctx, source, album = '', open, before, dispatch) {
  const { app, layoutId } = ctx;
  const permissions = app.me?.layouts?.find((l) => l.id === layoutId)?.shifts;
  if (ctx.preview || !permissions?.includes(source)) return null;
  const prefix = ['shift', app.me.id, layoutId, source, album].join('|') + '|';
  const stored = (k) => app.store.get('kept', prefix + k).catch(() => null);
  const keep = (k, v) => (v == null ? app.store.remove('kept', prefix + k) : app.store.put('kept', v, prefix + k))
    .then(() => true).catch(() => { note('This device could not keep the change.', 'danger'); return false; });
  const scope = [layoutId, source, album].join('|'), count = app.shifts?.get(scope);
  const badge = h('span', { 'data-shift': scope, 'aria-hidden': 'true' }, count ? ' · ' + count : '');
  return button(['Shift desk', badge], () => {
    before?.();
    void sheet('Shift desk', (close) => {
      const body = stack(help('Opening the live list…'));
      let s, page = 'Needs attention', views = [], draft = '', forStaff = '', tap = newTap(), recovery = [], filter = { stage: '', group: '', field: '', op: 'is', value: '', assigned: '', q: '' };
      const send = async (action, data) => {
        const result = await app.post('/api/operations', { layout: layoutId, source, album, action, version: s?.version, ...data });
        if (!result.ok) {
          if (!s) body.replaceChildren(button('Retry', start), group('Recovery', recover(true)));
          note(result.say || 'Open a connection to refresh the shift desk.', 'danger'); return false;
        }
        s = result; draw(); return result;
      };
      const go = (id) => { close(); open?.(id); };
      const details = (r) => sheet(r.title, (end) => {
        const values = { ...r.values }, assignee = choose(staff(s, 'Unassigned'), r.assigned);
        return stack(help(fmt(s, r)), rowTools(s, r, send, end), !s.register && field('Responsible staff', assignee),
          !s.register && grid(activeFields(s).map((f) => input(f.name, values[f.id], (v) => { values[f.id] = Number.isNaN(v) ? '' : String(v); }, f.type, { step: 'any' }))),
          line(open && button('Open record', () => { end(); go(r.id); }), !s.register && submit('Save details', async () => {
            if (await send('details', { item: r.id, revision: r.revision, ref: r.ref, values, assigned: assignee.value })) end();
          }, main)));
      });
      const list = (rows) => rows.length ? rows.map((r) => button(fmt(s, r), () => details(r))) : help('No matching records.');
      const eventList = (events) => events.length ? events.map((e) => {
        const r = s.rows.find((r) => r.id === e.item);
        return line(help([date(e.at), e.who, e.what].join(' · ')), r && button(r.title, () => details(r), quiet));
      }) : help('No changes to show.');
      const browse = () => {
        const rows = stack();
        const refresh = () => {
          const selected = s.rows.filter((r) => accepts(filter, r) && (!filter.assigned || r.assigned === filter.assigned) &&
            fmt(s, r).toLowerCase().includes(filter.q.toLowerCase()));
          rows.replaceChildren(stack(help(selected.length + ' records'), list(selected)));
        };
        const set = (k) => (v) => { filter[k] = v; refresh(); };
        refresh();
        return stack(grid(input('Find record', filter.q, set('q')), !s.register && select('Responsible staff', staff(s, 'Anyone'), filter.assigned, set('assigned'))),
          filters(s, filter, refresh),
          line(button('Save view', () => sheet('Save view', (end) => {
            const title = h('input', { maxlength: 50 });
            return stack(field('View name', title), submit('Save view', async () => {
              if (!title.value.trim()) return;
              views = [{ title: title.value.trim(), filter }, ...views.filter((v) => v.title !== title.value.trim())].slice(0, 20);
              await keep('views', views); filter = { ...filter }; end(); draw();
            }, main));
          })), views.map((v) => line(button(v.title, () => { filter = { ...v.filter }; draw(); }),
            button('Remove ' + v.title, async () => { views = views.filter((x) => x !== v); await keep('views', views); draw(); }, quiet)))), rows);
      };
      const handover = () => {
        const saved = h('small', { role: 'status' });
        let writing = 0;
        const remember = async () => {
          draft = text.value; forStaff = assign.value;
          const n = ++writing;
          saved.textContent = '';
          if (await keep('draft', draft ? { text: draft, forStaff, tap } : null) && writing === n && draft) {
            saved.textContent = app.store.lasting ? 'Draft saved on this device' : 'Draft kept only while this page stays open';
          }
        };
        const text = h('textarea', { rows: 4, maxlength: 600, value: draft, oninput: remember });
        const assign = choose(staff(s), forStaff, { onchange: remember });
        return stack(help('Shared with staff who can see this list. Keep private customer details out of notes.'),
          field('Note for next shift', text), saved, field('For', assign), line(submit('Leave handover', async () => {
            if (!text.value.trim()) return;
            if (await send('handover', { note: text.value, assigned: assign.value, tap })) {
              draft = ''; forStaff = ''; tap = newTap(); await keep('draft', null); draw();
            }
          }, main)),
          s.notes.map((n) => group(n.who + ' · ' + date(n.at), n.note, help(nameOf(s, n.assigned)),
            n.done ? help('Completed by ' + n.done) : line(button('Manage', () => shiftTools(s, send, details, dispatch).open(s.tasks.find((t) => t.note === n.id))),
            (s.manager || !n.assigned || s.me === n.assigned) && submit('Mark done', () => send('resolve', { id: n.id }))))));
      };
      const flagged = () => s.tasks.filter((t) => !t.until && (t.flagged || t.escalated || t.kind === 'alert'));
      const attention = () => {
        const tasks = flagged(), tools = shiftTools(s, send, details, dispatch);
        return stack(tasks.map((t) => group(t.escalated ? 'Escalated' : t.kind === 'alert' ? 'Staff alert' : t.title,
          t.kind === 'alert' && t.title, help(t.reason), line(help((t.native && dispatch?.people.find(([id]) => id === t.assigned)?.[1]) || nameOf(s, t.assigned)),
            button('Manage', () => tools.open(t))))),
          s.notes.some((n) => !n.done && !s.tasks.find((t) => t.note === n.id)?.until) && button('Open handover notes', () => show('Handover')),
          !tasks.length && help('Nothing flagged.'));
      };
      // Load each extra list only when requested. Its own permissions, revision,
      // delegation and message checks still run at the original source.
      const myWork = () => {
        const lists = stack(shiftTools(s, send, details, dispatch).tabs['My work']());
        if (!album) for (const other of permissions.filter((k) => k !== source)) {
          const screen = ctx.layout.screens.find((sc) => sc.id === other);
          if (!screen?.opens) continue;
          const section = stack(help('Checking ' + screen.name + '…'));
          lists.append(section);
          const request = async (action, data) => {
            const result = await app.post('/api/operations', { layout: layoutId, source: other, action, ...data });
            if (!result.ok) {
              section.replaceChildren(help(result.say || 'Refresh to check ' + screen.name + '.'));
              if (action !== 'list') note('Check access and refresh the list.', 'danger');
              return false;
            }
            const tools = shiftTools(result, request, (row) => { close(); ctx.go(screen.opens, row.id); });
            section.replaceChildren(group(result.label, tools.tabs['My work']()));
            return result;
          };
          void request('list');
        }
        return lists;
      };
      const pendingWork = () => [...app.waiting.checks, ...app.waiting.pictures].filter((r) => r.layout === layoutId);
      const recover = (offline = false) => {
        const pending = pendingWork();
        return stack(help('Unfinished work on this device. Review the live record before submitting any draft.'),
          draft && (offline ? group('Saved handover', draft, help('Reconnect to send this note.')) : button('Resume handover', () => show('Handover'))),
          recovery.map(({ name, screen, id }) => button('Resume ' + name, () => { close(); ctx.go(screen, id); })),
          help(pending.length + ' saved changes or uploads on this device.'),
          pending.length > 0 && button('Retry pending work', () => { app.sender.kick(); note('Checking saved work.'); }));
      };
      const show = (next) => { page = next; draw(); };
      const draw = () => {
        const tabs = { 'Needs attention': attention, ...shiftTools(s, send, details, dispatch).tabs, 'My work': myWork, 'What changed': () => stack(
          s.unread > 0 && submit('Mark as read', () => send('seen', { id: s.events[0].key })), eventList(s.events.slice(0, s.unread))),
        'All records': browse, Handover: handover, 'Team history': () => stack(eventList(s.events)), Reports: () => reports(s), Recovery: recover,
        ...album && { 'Import history': () => stack(help('Recent imports for this event. Open the picture in Review and choose Hold to keep it out of delivery. The original stays in the event.'),
          eventList(s.events.filter((e) => e.type === 'import'))) },
        ...s.manager && !s.register && { 'Custom fields': () => fields(s, send), Automations: () => rules(s, send) } };
        const counts = { 'Needs attention': flagged().length, 'What changed': s.unread,
          Handover: s.notes.filter((n) => !n.done).length, Recovery: recovery.length + Number(!!draft) + pendingWork().length };
        body.replaceChildren(line(h('strong', {}, s.label), submit('Refresh', () => send('list'), quiet)),
          line(Object.keys(tabs).map((label) => button(label + (counts[label] ? ' · ' + counts[label] : ''), () => show(label), label === page ? main : quiet))),
          group(page, tabs[page]()));
      };
      async function start() {
        views = await stored('views') || [];
        const saved = await stored('draft');
        if (saved) { draft = saved.text; forStaff = saved.forStaff; tap = saved.tap; }
        const keys = await app.store.keys('kept').catch(() => []);
        recovery = keys.filter((k) => typeof k === 'string' && k.startsWith('form|' + layoutId + '|')).flatMap((k) => {
          const [, , screen, id] = k.split('|'), found = ctx.layout.screens.find((sc) => sc.id === screen);
          return found ? [{ name: found.name, screen, id }] : [];
        });
        await send('list');
      }
      void start(); return body;
    }, { wide: true });
  }, quiet);
}
