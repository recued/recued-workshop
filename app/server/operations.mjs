/** Workshop-private shift notes and rules. Record titles and contact data come
 * from a fresh read with the caller's grants and are never journalled here. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hashOf } from './secrets.mjs';
import { writePrivately } from './config.mjs';
import { OWN } from './door.mjs';
import { isId } from './pictures.mjs';
import { changeTask, communicate, issuePass, traffic, updatePlan, waitingPage, workList } from './shift-work.mjs';
import { ruleRunner } from './rule-runner.mjs';
import { inHours } from '../page/automation.js';
import { deadline, describeAlert, problem, report, ruleDefaults, targets } from '../page/operations-model.js';

class ShiftError extends Error {}
const check = (condition, say = 'This changed. Refresh the shift desk and try again.') => {
  if (!condition) throw new ShiftError(say);
};
const short = (v, limit = 100) => typeof v === 'string' && v.trim() && v.length <= limit;
const empty = (source, album, spec) => ({ source, album, version: 0, events: [], rules: [], notes: [], details: {}, read: {}, times: {},
  fields: spec.fields.map((name, i) => ({ name, id: 'base' + i, type: 'text' })) });
export const eventLimit = 2000;
const record = (s, what, at, who, item, type, wait) => {
  s.events.unshift({ key: randomUUID(), what, at, who, item, type, wait });
  if (s.events.length > eventLimit) s.events.length = eventLimit;
};
const idOf = (source, album) => source + '/' + (album || '');
const clean = (r) => Object.fromEntries(Object.keys(ruleDefaults('UTC')).map((k) => [k, r[k]]));

export const shiftFile = (folder, config, industry = config.industry) => join(folder, 'shifts-' + hashOf(JSON.stringify([industry, config.secret, config.recued])).slice(0, 24) + '.json');

// Only counts go to setup. A stored assignment can outlive the live row.
// Never infer that someone's business work is finished from this journal.
export function handoverCounts(folder, config) {
  const result = new Map();
  const add = (id, key) => {
    if (!id) return;
    const row = result.get(id) ?? { notes: 0, assignments: 0 };
    row[key]++;
    result.set(id, row);
  };
  try {
    const file = shiftFile(folder, config);
    if (existsSync(file)) for (const list of Object.values(JSON.parse(readFileSync(file, 'utf8')))) {
      for (const note of list.notes) if (!note.done) add(note.assigned, 'notes');
      for (const detail of Object.values(list.details)) add(detail.assigned, 'assignments');
      for (const [key, task] of Object.entries(list.work ?? {})) if (key.startsWith('alert/')) add(task.assigned, 'assignments');
    }
    return result;
  } catch { return null; }
}

export function makeOperations({ kit, folder, shop, door, config, matches, now = Date.now, log = () => {} }) {
  const { sources, events, manage } = kit.operations;
  const file = shiftFile(folder, config, kit.id);
  const read = () => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const save = (book) => writePrivately(file, JSON.stringify(book));
  const enabled = () => !!kit.operations.access && !!config.automation_key && !!config.contracts?.automation;
  const running = (item) => enabled() && item.on === config.contracts.automation;
  const lead = (person) => person.tools.has(manage);
  const accessible = (person, source) => typeof source === 'string' && Object.hasOwn(sources, source) && person.tools?.has(sources[source].read) && person.tools.has('set-up-shop-phone');
  const list = (person) => Object.keys(sources).filter((k) => accessible(person, k));
  const team = (source) => (config.people ?? []).filter((p) => p.job !== 'wall' && kit.jobs.find((j) => j.id === p.job)?.recipes.includes(sources[source].read))
    .map((p) => ({ name: p.name, id: p.contract_id }));
  const scope = (book, source, album) => book[idOf(source, album)] ??= empty(source, album || '', sources[source]);
  const describe = (s) => {
    const { label, stages, group, age, templates, register, tools } = sources[s.source];
    return { label, stages, group, age, templates, register, tools, fields: s.fields };
  };
  const snapshot = async (s, call, person) => {
    const spec = sources[s.source];
    const result = await call(spec.read, s.album ? { album: s.album } : {});
    check(result.ok && result.answer, 'The live list is unavailable. Check access and try again.');
    if (s.album) await matches.fill(kit.layout, s.album, result.answer);
    let delivery;
    if (spec.delivery && person?.tools.has(spec.delivery)) {
      const got = await call(spec.delivery, { album: s.album });
      if (got.ok) delivery = got.answer;
    }
    const rows = spec.rows(result.answer, now(), delivery);
    return rows.map((r) => {
      const data = s.details['/' + r.id];
      const plan = data?.plan && { ...data.plan };
      if (plan?.delivered && (!r.delivery || r.stage !== 'covered' || plan.delivered.revision !== r.revision)) delete plan.delivered;
      return { ...r, computed: spec.computed?.(plan), ref: data?.version ?? 0, assigned: r.native ? r.assigned || '' : data?.assigned ?? '', plan, times: s.times['/' + r.id]?.times ?? 0,
        values: Object.fromEntries(s.fields.filter((f) => !f.hidden).map((f) => [f.id, data?.values?.[f.id] ?? ''])) };
    });
  };
  const run = (s, rows, item, baseline = false) => {
    const r = item.rule, at = now(), active = {};
    const issue = problem(r, describe(s)) || (r.owner && !team(s.source).some((p) => p.id === r.owner) ? 'Choose a current staff member.' : '');
    if (issue && issue !== item.issue) record(s, issue, at, 'Workshop');
    item.issue = issue;
    if (issue) return;
    for (const m of targets(r, rows, at)) {
      const key = hashOf(m.key), old = item.states[key];
      const state = active[key] = old ?? { id: randomUUID(), since: m.at, due: r.daily ? at : deadline(r, m.at), skip: baseline && !r.existing && !r.daily };
      if (state.skip || state.done || state.due > at || ((r.hours || r.unit === 'business') && !r.daily && !inHours(r, at))) continue;
      if (!state.sent) {
        state.sent = at;
        if (r.daily) {
          const summary = report(rows, s.events, at - 86400000);
          state.summary = [rows.length + ' on list', summary.finished + ' completed',
            summary.waits && summary.average + ' min average wait'].filter(Boolean).join(' · ');
        }
        record(s, 'Flagged · ' + r.name, at, 'Workshop', m.row?.id, 'alert');
      } else if (!state.escalated && r.escalate && at >= deadline(r, state.sent, true)) {
        state.escalated = at;
        record(s, 'Escalated · ' + r.name, at, 'Workshop', m.row?.id, 'alert');
      }
    }
    item.states = active;
  };
  const currentAlerts = (s, rows) => s.rules.flatMap((item) => {
    if (!running(item) || item.issue) return [];
    return targets(item.rule, rows, now()).flatMap((m) => {
      const state = item.states[hashOf(m.key)];
      if (!state?.sent || state.done || state.rest > now()) return [];
      return [{ id: state.id, daily: item.rule.daily, at: state.sent, item: m.row?.id, owner: item.rule.owner, escalated: !!state.escalated,
        message: describeAlert(item.rule, m), summary: state.summary }];
    });
  });

  // Only a count crosses the live channel. Opening the list always requires
  // a fresh read, even for someone who has just received a notification.
  const counts = (s) => ({ scope: [kit.layout, s.source, s.album].join('|'),
    count: s.notes.filter((n) => !n.done).length + s.rules.filter((r) => running(r) && !r.issue)
      .reduce((total, r) => total + Object.values(r.states).filter((state) => state.sent && !state.done && !(state.rest > now())).length, 0) });
  const notify = (s) => shop.shift?.(counts(s), (person) => accessible(person, s.source));
  const connected = (screen) => {
    if (screen.as === 'wall') return;
    try {
      for (const s of Object.values(read())) if (accessible(screen.person, s.source)) screen.send('shift', counts(s));
    } catch { log('Cannot read shift notifications.'); }
  };
  const withGrant = async (s, token, grant) => {
    const recipe = sources[s.source].read;
    check(grant.ok && grant.tools.has(recipe) && token === config.automation_key, 'Check automation access in Workshop setup.');
    const rows = await snapshot(s, (_, args) => door.run(token, grant.tools.get(recipe), args, OWN));
    check(token === config.automation_key && !runner.stopped());
    return rows;
  };
  const checkAll = async () => {
    const book = read(), token = config.automation_key;
    const scopes = Object.values(book).filter((s) => s.rules.some(running));
    if (!scopes.length) return;
    const grant = await door.tools(token, OWN);
    for (const s of scopes) {
      if (runner.stopped() || token !== config.automation_key) return;
      try {
        const rows = await withGrant(s, token, grant);
        for (const item of s.rules.filter(running)) run(s, rows, item);
        s.checked = now(); s.issue = '';
      } catch { s.issue = 'Check Recued and the automation permission in setup.'; }
    }
    save(book);
    for (const s of scopes) notify(s);
  };
  const runner = ruleRunner({ active: () => enabled() && !config.automation_paused, check: checkAll, failed: () => log('Unable to refresh shift alerts.') });

  // Called only for completed staff recipes. Record the result once, including
  // when a phone retries an action after a dropped acknowledgement.
  const changed = (person, recipe, args, outcome) => {
    const event = Object.hasOwn(events, recipe) && events[recipe];
    if (!event || !outcome.ok || !outcome.answer?.done || outcome.answer.already) return;
    const [source, label, type, prefix = ''] = event, spec = sources[source];
    const album = spec.album ? args.album : '';
    if (spec.album && !isId(album)) return;
    const value = outcome.answer.id || args.id || args.tap;
    const id = short(value, 160) ? value : undefined;
    return runner.exclusive(() => {
      const book = read(), s = scope(book, source, album), at = now();
      const tap = short(args.tap, 160) && hashOf([recipe, args.tap, id].join('/'));
      if (tap && s.events.some((e) => e.tap === tap)) return;
      const data = s.times['/' + id] ??= {};
      if (type === 'start') data.start = at;
      if (type === 'repeat') data.times = (data.times ?? 0) + 1;
      const wait = type === 'called' && data.start != null && !data.called ? at - data.start : undefined;
      if (type === 'called') data.called = true;
      const item = id && prefix + id;
      record(s, label, at, person.staff?.name || 'Staff ' + person.id.slice(0, 5), item, type, wait);
      s.events[0].tap = tap;
      if (spec.tools?.waiting) s.events[0].group = spec.groupOf?.(args, outcome.answer);
      if (!['start', 'called', 'repeat'].includes(type)) {
        if (type === 'finished' || !Object.keys(data).length) delete s.times['/' + id];
      }
      save(book); runner.wake();
    }).catch(() => log('Could not save a shift activity.'));
  };

  const handle = (person, body, call) => runner.exclusive(async () => {
    const { action, source, album = '' } = body;
    check(accessible(person, source));
    const spec = sources[source], manager = lead(person);
    check(spec.album ? isId(album) : album === '');
    const book = read(), s = scope(book, source, album), at = now();
    const actor = person.staff?.name || 'Staff ' + person.id.slice(0, 5);
    const rows = await snapshot(s, call, person);
    const row = rows.find((r) => r.id === body.item), staff = team(source);
    const canAssign = (id) => id === '' || staff.some((p) => p.id === id);
    const version = () => check(body.version === s.version);
    const me = person.staff?.id;
    const options = { s, rows, row, spec, me, staff, body, at, manager, actor, config, record, check };
    let pass;
    if (action === 'task') {
      changeTask({ ...options, alerts: currentAlerts(s, rows) });
    } else if (action === 'plan') {
      updatePlan(options);
    } else if (['template', 'approve', 'receipt'].includes(action)) {
      communicate(options);
    } else if (['pass', 'revokePass'].includes(action)) {
      pass = await issuePass(options);
    } else if (action === 'handover') {
      check(short(body.note, 600), 'Write a short note for the next shift.');
      check(canAssign(body.assigned));
      const id = isId(body.tap) ? hashOf(person.id + '/' + body.tap) : randomUUID();
      if (!s.notes.some((n) => n.id === id)) {
        check(s.notes.filter((n) => !n.done).length < 100, 'Complete an open handover before adding another.');
        s.notes.unshift({ id, note: body.note.trim(), at, who: actor, assigned: body.assigned });
        if (s.notes.length > 100) s.notes.splice(s.notes.findLastIndex((n) => n.done), 1);
        record(s, 'Left a handover', at, actor);
      }
    } else if (action === 'resolve') {
      const note = s.notes.find((n) => n.id === body.id);
      check(note && !note.done && (manager || !note.assigned || note.assigned === me));
      note.done = actor; note.closed = at;
      record(s, 'Completed a handover', at, actor);
    } else if (action === 'seen') {
      check(s.events.some((e) => e.key === body.id));
      s.read[person.id] = body.id;
    } else if (action === 'details') {
      check(!spec.register && row && row.ref === body.ref && row.revision === body.revision && s.version === body.version);
      check(canAssign(body.assigned) && (manager || !row.assigned || row.assigned === me || row.assigned === body.assigned));
      const key = '/' + row.id, values = { ...s.details[key]?.values };
      for (const field of s.fields.filter((f) => !f.hidden)) {
        const value = body.values?.[field.id];
        check(typeof value === 'string' && value.length <= 300 &&
          (!value || field.type === 'text' || (field.type === 'number' ? Number.isFinite(Number(value)) :
          /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)))), 'Check the custom fields.');
        values[field.id] = value;
      }
      s.details[key] = { ...s.details[key], version: row.ref + 1, values, assigned: body.assigned };
      record(s, 'Updated staff details', at, actor, row.id);
    } else if (action === 'field') {
      version();
      check(!spec.register && manager && short(body.name, 50) && ['number', 'date', 'text'].includes(body.type));
      const f = s.fields.find((f) => f.id === body.id);
      if (body.id) check(f && f.type === body.type);
      else check(s.fields.length < 30, 'Keep up to 30 fields.');
      check(!s.fields.some((other) => other !== f && other.name.toLowerCase() === body.name.trim().toLowerCase()), 'Use a different name.');
      if (f) Object.assign(f, { name: body.name.trim(), hidden: body.hidden === true });
      else s.fields.push({ id: randomUUID(), name: body.name.trim(), type: body.type });
      record(s, 'Changed custom fields', at, actor); s.version++;
    } else if (action === 'ack') {
      const alert = currentAlerts(s, rows).find((a) => a.id === body.id);
      check(alert && (!alert.owner || alert.owner === person.staff?.id || manager));
      for (const item of s.rules) for (const state of Object.values(item.states)) if (state.id === body.id) {
        if (alert.daily) state.done = at;
        else state.rest = at + 3600000;
      }
      record(s, alert.daily ? 'Reviewed summary' : 'Review again in one hour', at, actor, alert.item);
    } else if (['save', 'enable', 'pause', 'remove', 'run'].includes(action)) {
      version();
      check(manager && spec.templates);
      check(!config.automation_paused || !['run', 'enable'].includes(action), 'The owner paused rule checks in Workshop Manager.');
      const item = s.rules.find((r) => r.id === body.id);
      if (body.id) check(item);
      if (action === 'run') {
        check(enabled(), 'Allow automations in setup.');
        const token = config.automation_key, live = await withGrant(s, token, await door.tools(token, OWN));
        for (const one of s.rules.filter(running)) run(s, live, one);
        s.checked = at; s.issue = '';
      } else if (action === 'pause' || action === 'remove') {
        check(item && (action !== 'remove' || !running(item)));
        item.on = '';
        if (action === 'remove') s.rules.splice(s.rules.indexOf(item), 1);
        record(s, (action === 'remove' ? 'Removed · ' : 'Paused · ') + item.rule.name, at, actor);
        s.version++;
      } else {
        const error = problem(body.rule, describe(s));
        check(!error, error); check(canAssign(body.rule.owner));
        check(item || s.rules.length < 40, 'Keep up to 40 rules.');
        const rule = clean(body.rule), on = action === 'enable';
        check(!on || enabled(), 'Allow automations in setup.');
        const next = { id: item?.id ?? randomUUID(), rule, on: on ? config.contracts.automation : '',
          states: item && JSON.stringify(item.rule) === JSON.stringify(rule) ? item.states : {} };
        if (on) {
          const token = config.automation_key;
          run(s, await withGrant(s, token, await door.tools(token, OWN)), next, true);
          s.checked = at; s.issue = '';
        }
        if (item) s.rules[s.rules.indexOf(item)] = next;
        else s.rules.push(next);
        s.version++;
        record(s, (on ? 'Enabled · ' : 'Saved paused · ') + rule.name, at, actor);
      }
    } else check(action === 'list');
    if (action !== 'list') {
      if (s.work) {
        const keys = new Set(workList(s, rows, currentAlerts(s, rows), at).map((t) => t.key));
        for (const key of Object.keys(s.work)) if (!keys.has(key)) delete s.work[key];
      }
      save(book);
      notify(s);
      if (['details', 'plan', 'enable'].includes(action)) runner.wake();
    }
    const fresh = ['details', 'field', 'plan', 'task'].includes(action) ? await snapshot(s, call, person) : rows;
    const alerts = currentAlerts(s, fresh);
    const tasks = workList(s, fresh, alerts, now());

    const seen = s.events.findIndex((e) => e.key === s.read[person.id]);
    return { ok: true, ...describe(s), manager, staff, me: person.staff?.id, rows: fresh, version: s.version,
      notes: s.notes, events: s.events.slice(0, 250).map(({ tap, ...e }) => e), unread: seen < 0 ? s.events.length : seen,
      enabled: enabled() && !config.automation_paused, paused: !!config.automation_paused, checked: s.checked, issue: s.issue, alerts, tasks, pass,
      communication: manager || spec.register ? [...spec.messages ?? [], ...s.templates ?? []] : [],
      messages: (s.messages ?? []).filter((m) => manager || m.user === me),
      ...(spec.tools?.waiting && { traffic: traffic(s, fresh, now()), online: !!config.customer_url }),
      reports: [8, 24, 168].map((hours) => report(fresh, s.events, at - hours * 3600000)), capped: s.events.length >= eventLimit,
      rules: manager ? s.rules.map(({ id, rule, issue, on }) => ({ id, rule, issue, on: running({ on }) })) : [] };
  }).catch((error) => ({ ok: false, why: 'said', say: error instanceof ShiftError ?
    error.message : 'Refresh the list and check your access.' }));
  return { ...runner, layout: kit.layout, waiting: (token) => waitingPage({ read, sources, shop, now, config }, token), list, accessible, handle, changed, connected, tracks: (recipe) => Object.hasOwn(events, recipe) };
}
