/** Work stays attached to the live row, handover or rule occurrence. A claim
 * changes who follows up. It cannot change a business record or dismiss a live issue. */
import { randomBytes, randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { hashOf } from './secrets.mjs';
import { OPENED } from './door.mjs';

const hour = 3600000;
const stamp = (value) => hashOf(JSON.stringify(value)).slice(0, 24);
const text = (v, n) => typeof v === 'string' && v.trim() && v.length <= n;
const date = (v) => v === '' || (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v);

export function workList(s, rows, alerts, at) {
  const tasks = [];
  const add = (key, kind, title, owner, item, reason, revision, extra = {}) => {
    const state = s.work?.[key] ?? {};
    const assigned = kind === 'alert' ? (state.assigned ?? owner) : owner;
    const condition = stamp([reason, extra.triggers, extra.liveRevision]);
    const current = state.owner === assigned && state.reason === condition;
    tasks.push({ key, kind, title, assigned, item, reason, condition, ...extra,
      token: stamp([key, revision, owner, reason, state]), automatic: !!extra.escalated, escalated: !!(extra.escalated || (current && state.escalated)),
      until: current && !extra.escalated && state.until > at ? state.until : 0 });
  };
  const byRow = new Map();
  for (const a of alerts) {
    if (a.item) {
      if (!byRow.has(a.item)) byRow.set(a.item, []);
      byRow.get(a.item).push(a);
    } else add('alert/' + a.id, 'alert', a.message, a.owner, undefined, a.summary || 'Staff alert', a.id,
      { daily: a.daily, escalated: a.escalated, alert: a.id });
  }
  for (const r of rows) {
    const reasons = byRow.get(r.id) ?? [];
    const owner = r.assigned || reasons.find((a) => a.owner)?.owner || '';
    const pending = r.plan?.parts?.filter((p) => !p.received).length;
    const need = r.plan?.required && !r.plan.checked;
    const delivery = r.guest && r.stage === 'covered' && r.delivery && r.delivery !== 'sent' && !r.plan?.delivered;
    if (!reasons.length && !pending && !need && !delivery && !r.attention && (r.closed || (!r.work && !owner))) continue;
    const reason = [...new Set([r.attention, ...reasons.map((a) => a.message), pending && pending + ' parts outstanding',
      need && r.plan.required, delivery && 'Check delivery'].filter(Boolean))].join(' · ') || r.stage;
    add('row/' + r.id, 'row', r.title, owner, r.id, reason, [r.revision, r.ref, reasons.map((a) => a.id)],
      { triggers: reasons.map((a) => a.id), liveRevision: r.revision, escalated: reasons.some((a) => a.escalated), native: !!r.native, when: r.when, flagged: reasons.length > 0 || !!r.attention || !!pending || !!need || !!delivery });
  }
  for (const n of s.notes) if (!n.done) add('note/' + n.id, 'note', n.note, n.assigned, undefined, 'Handover', n.at, { note: n.id });
  return tasks.sort((a, b) => Number(b.escalated) - Number(a.escalated) || Number(!!a.until) - Number(!!b.until) || (a.when || Infinity) - (b.when || Infinity));
}

export function changeTask({ s, rows, alerts, at, actor, me, body, manager, check, staff, record }) {
  const task = workList(s, rows, alerts, at).find((t) => t.key === body.key);
  check(task && task.token === body.token, 'The work changed. Refresh before acting.');
  const owns = task.assigned === me, available = !task.assigned || !staff.some((p) => p.id === task.assigned);
  const op = body.op;
  const state = { owner: task.assigned, reason: task.condition, change: randomUUID(), escalated: task.escalated };
  check(owns || manager || (available && op === 'take'), 'Ask the responsible person or a manager to hand this over.');
  let description;
  if (['take', 'assign'].includes(op)) {
    check(!task.native && (op !== 'take' || available));
    const next = op === 'take' ? me : body.to;
    const target = staff.find((p) => p.id === next);
    check((target || next === '') && next !== task.assigned);
    state.owner = next;
    if (task.kind === 'note') s.notes.find((n) => n.id === task.note).assigned = next;
    if (task.kind === 'row') {
      const key = '/' + task.item, row = rows.find((r) => r.id === task.item);
      s.details[key] = { ...s.details[key], assigned: next, version: row.ref + 1 };
    }
    description = op === 'take' ? 'Took responsibility' : target ? 'Delegated to ' + target.name : 'Returned to team';
  } else if (op === 'snooze') {
    check(Number.isSafeInteger(body.until) && body.until > at && body.until <= at + 31 * 24 * hour && !task.escalated, 'Choose a future time within 31 days.');
    state.until = body.until;
    description = 'Scheduled follow-up';
  } else if (op === 'resume') {
    check(task.until || (manager && task.escalated && !task.automatic));
    state.escalated = false;
    description = 'Resumed follow-up';
  } else if (op === 'escalate') {
    check(!task.escalated);
    state.escalated = true;
    description = 'Escalated to manager';
  } else if (op === 'complete') {
    check(task.kind === 'note' || task.daily, 'Update the original record first. Live issues clear when the condition ends.');
    if (task.note) Object.assign(s.notes.find((n) => n.id === task.note), { done: actor, closed: at });
    if (task.daily) for (const r of s.rules) for (const entry of Object.values(r.states)) if (entry.id === task.alert) entry.done = at;
    description = 'Completed ' + (task.note ? 'a handover' : 'daily review');
  } else check(false);
  if (task.kind === 'alert') state.assigned = state.owner;
  s.work ??= {};
  if (op === 'complete') delete s.work[task.key];
  else s.work[task.key] = state;
  record(s, description, at, actor, task.item);
}

export function updatePlan({ s, row, spec, body, at, actor, check, record }) {
  const features = spec.tools;
  check(row && features && row.ref === body.ref && row.revision === body.revision);
  const key = '/' + row.id, old = s.details[key], p = body.plan;
  let plan;
  if (features.parts) {
    check(Array.isArray(p?.parts) && p.parts.length <= 50 && Number.isSafeInteger(p.minutes) && p.minutes >= 0 && p.minutes <= 60000);
    plan = { minutes: p.minutes, parts: p.parts.map((part) => {
      check(text(part.name, 100) && typeof part.supplier === 'string' && part.supplier.length <= 100 &&
        Number.isSafeInteger(part.quantity) && part.quantity > 0 && part.quantity <= 10000 && date(part.due) &&
        ['needed', 'ordered', 'received'].includes(part.state), 'Check part names, quantities and dates.');
      const last = old?.plan?.parts.find((a) => a.id === part.id);
      return { id: last?.id || randomUUID(), name: part.name.trim(), supplier: part.supplier, quantity: part.quantity, due: part.due,
        state: part.state, ordered: part.state !== 'needed' ? last?.ordered || at : 0, received: part.state === 'received' ? last?.received || at : 0 };
    }) };
  } else {
    check(features.shots && row.guest && typeof p.required === 'string' && p.required.length <= 300 && (!p.checked || p.required.trim()));
    const delivered = old?.plan?.delivered?.revision === row.revision ? old?.plan?.delivered : undefined;
    if (p.delivered !== undefined) check(row.delivery && row.stage === 'covered' && typeof p.delivered === 'boolean');
    plan = { required: p.required.trim(), checked: !!p.checked,
      delivered: p.delivered === false ? null : delivered || (p.delivered ? { at, by: actor, revision: row.revision } : null) };
  }
  s.details[key] = { ...old, plan, version: row.ref + 1 };
  record(s, features.parts ? 'Updated parts and time' : 'Updated shot requirements', at, actor, row.id);
}

export function communicate({ s, row, body, actor, me, at, manager, check, record, spec }) {
  check(manager || spec.register);
  s.templates ??= [];
  if (body.action === 'template') {
    check(manager && text(body.name, 70) && text(body.text, 1500));
    const prior = s.templates.find((p) => p.id === body.id);
    if (body.id) check(prior && prior.version === body.version);
    else check(s.templates.length < 30);
    const next = { id: prior?.id ?? randomUUID(), name: body.name.trim(), text: body.text.trim(), version: (prior?.version || 0) + 1 };
    if (prior) Object.assign(prior, next); else s.templates.push(next);
    record(s, 'Saved message template', at, actor);
    return;
  }
  s.messages ??= [];
  const prior = s.messages.find((m) => m.id === body.id && m.item === body.item);
  if (body.action === 'approve') {
    check(row && row.ref === body.ref && row.revision === body.revision);
    check(body.confirmed === true && text(body.text, 2000) && text(body.recipient, 254) && ['Email', 'SMS', 'Manual'].includes(body.channel));
    check(body.channel !== 'Email' || /^[^\s@,;?]+@[^\s@,;?]+$/.test(body.recipient));
    check(body.channel !== 'SMS' || /^\+?[\d ]{5,24}$/.test(body.recipient));
    const options = [...spec.messages ?? [], ...s.templates];
    const template = options.find((p) => p.id === body.template);
    check(template && (template.version || 0) === body.revisionOfTemplate);
    s.messages.unshift({ id: randomUUID(), item: row.id, user: me, channel: body.channel,
      name: template.name, at, actor, status: 'Approved' });
    s.messages.length = Math.min(s.messages.length, 300);
    record(s, 'Approved message', at, actor, row.id);
  } else {
    check(prior && prior.status === body.status && (prior.user === me || manager) &&
      ({ Approved: ['Sent', 'Cancelled', 'Failed'], Sent: ['Confirmed delivered', 'Failed'] })[prior.status]?.includes(body.result));
    Object.assign(prior, { status: body.result, checked: at, by: actor });
    record(s, 'Message · ' + body.result, at, actor, prior.item);
  }
}

export function traffic(s, rows, at) {
  const day = 86400000;
  const events = s.events.filter((e) => e.at > at - day * 7);
  const arrivals = events.filter((e) => e.type === 'start').map((e) => e.at);
  const lines = new Map(), ahead = new Map();
  let samples = 0;
  // Ignore pauses between shifts when measuring the current pace. First
  // waits from this same service provide a fallback on quieter days.
  for (const e of events) {
    if (e.type !== 'called' || !e.group) continue;
    if (!lines.has(e.group)) lines.set(e.group, { recent: [], total: 0, n: 0 });
    const group = lines.get(e.group);
    if (e.at >= at - 2 * hour && group.recent.length < 12) group.recent.push(e.at);
    if (Number.isFinite(e.wait)) { group.n++; group.total += e.wait; samples++; }
  }
  const status = rows.map((r) => {
    const count = ahead.get(r.group) || 0;
    if (r.stage === 'waiting') ahead.set(r.group, count + 1);
    const { recent = [], total, n } = lines.get(r.paceGroup || r.group) || {};
    const pace = recent.length >= 2 ? (recent[0] - recent.at(-1)) / (recent.length - 1) : null;
    const left = pace ? pace * (count + 1) : n ? total / n - Math.max(0, at - r.since) : null;
    const link = s.passes?.['/' + r.id];
    return { id: r.id, ahead: count, minutes: r.stage === 'waiting' && left != null ? Math.max(1, Math.round(left / 60000)) : null,
      expires: link?.expires > at && link.start === r.since ? link.expires : 0 };
  });
  return { arrivals, samples, status };
}

export async function issuePass({ s, row, spec, body, at, actor, check, record, config }) {
  check(spec.tools?.waiting && row && body.revision === row.revision && body.since === row.since && config.customer_url);
  const key = '/' + row.id;
  s.passes ??= {};
  for (const [name, pass] of Object.entries(s.passes)) if (pass.expires <= at) delete s.passes[name];
  if (body.action === 'revokePass') {
    delete s.passes[key]; record(s, 'Stopped status link', at, actor, row.id); return;
  }
  const token = randomBytes(24).toString('hex'), expires = at + 24 * hour;
  const url = config.customer_url.replace(/\/+$/, '') + '/wait/' + token;
  const image = await QRCode.toDataURL(url, { margin: 2 });
  s.passes[key] = { hash: hashOf(token), start: row.since, expires };
  record(s, 'Created status link', at, actor, row.id);
  return { url, image, expires };
}

// A single opaque, revocable pass. Never return names, notes, internal ids or the list.
export async function waitingPage({ read, sources, shop, now, config }, token) {
  if (!config.customer_url || !/^[a-f0-9]{48}$/.test(token)) return;
  const spec = Object.values(sources).find((v) => v.tools?.waiting);
  if (!spec) return;
  const s = Object.values(read()).find((v) => sources[v.source] === spec && !v.album);
  const hash = hashOf(token);
  const entry = Object.entries(s?.passes || {}).find(([, p]) => p.hash === hash && p.expires > now());
  if (!entry) return;
  if (!(shop.board(spec.read)?.at > now() - 5000)) await shop.readBoard(spec.read, OPENED);
  const live = shop.board(spec.read);
  if (!live || live.at < now() - 10000) return { busy: true };
  const rows = spec.rows(live.data, now()), row = rows.find((r) => '/' + r.id === entry[0] && r.since === entry[1].start);
  if (!row) return;
  const { ahead, minutes } = traffic(s, rows, now()).status.find((p) => p.id === row.id);
  return { number: row.title, stage: spec.stages[row.stage], where: row.stage === 'called' ? row.where : '',
    ahead: row.stage === 'waiting' ? ahead : null, minutes };
}
