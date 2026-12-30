/** Shared staff-register rules. Workshop watches the register on the business
 * computer. Recued owns every contact, every task and the right to create it.
 * The private journal holds rule settings and delivery receipts, never a
 * snapshot of the register. Only the kit may specify which recipes to call. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { actions, candidates, defaults, dueAt, inHours, messageFor, recipient, validate } from '../page/automation.js';
import { finished, prepare } from '../page/blocks/register-model.js';
import { writePrivately } from './config.mjs';
import { ruleRunner } from './rule-runner.mjs';
import { OWN } from './door.mjs';

const key = () => randomBytes(12).toString('hex');
const digest = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);
const running = (item, config) => !!config.automation_key && !!item.on && item.on === config.contracts?.automation;
const sourceOf = (item, match) => digest(item.rule.kind, match.row.id, match.client.id, match.anchor);
const waitMessage = 'Check that Recued is running and automation access is enabled in Workshop setup.';
// Retain only the validated fields, in a stable order, even if an older editor
// submits extra presentation data. A rename alone does not start a new timer.
const savedRule = (r) => ({
  ...Object.fromEntries(Object.keys(defaults(r.zone)).map((k) => [k, r[k]])),
  conditions: r.conditions.map(({ field, op, value }) => ({ field, op, value: ['empty', 'has'].includes(op) ? '' : value })),
  days: [...new Set(r.days)].sort(), holidays: [...new Set(r.holidays)].sort(),
});

function instruction(rule, match, state) {
  const { row, client } = match;
  const action = state.escalation ? 'follow' : rule.action;
  const text = state.escalation ? 'Still waiting · ' + rule.name : messageFor(rule, match);
  const tap = state.tap;
  if (action === 'note') return { recipe: 'note', args: { id: row.id, message: text, tap } };
  if (state.assignee === null) return null;
  const job = action === 'job';
  const details = { automatic: tap, ...(row.kind && { from: row.id }) };
  return { recipe: 'create', args: { id: 'auto-' + tap, tap, client: client.id, kind: job ? 'job' : 'reminder',
    state: job ? 'Pending' : 'Open', subject: text, details: JSON.stringify(details),
    assignee: state.assignee,
    ...(job ? {} : { bell: new Date(state.due).toISOString() }) } };
}

export function makeAutomations({ kit, folder, config, door, shop, now = Date.now, log = () => {} }) {
  const { recipes, templates } = kit.automations;
  const file = join(folder, 'automations-' + digest(kit.id, config.secret, config.recued) + '.json');
  const people = () => (config.people ?? []).filter((p) => p.job !== 'wall').map((p) => ({ id: p.contract_id, job: p.job, name: p.name }));
  let checked = 0, problem = '';
  // Skip disk writes on unchanged checks. A fresh read resets the comparison,
  // including after an interrupted write or a restored journal.
  let previous;
  const read = () => {
    previous = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    return previous === undefined ? { rules: [], history: [] } : JSON.parse(previous);
  };
  const save = (book) => {
    const text = JSON.stringify(book);
    if (text !== previous) writePrivately(file, text);
    previous = text;
  };
  const record = (book, item, result, state, actor) => {
    book.history.unshift({ at: now(), rule: item.rule.name, result, source: state?.source, target: state?.target, actor });
    book.history.length = Math.min(book.history.length, 150);
  };
  const view = (book) => ({
    ok: true, templates, recommended: kit.intro?.presets?.find((p) => p.id === config.startPlan?.preset)?.name,
    people: people(), enabled: !!config.automation_key && !config.automation_paused, paused: !!config.automation_paused, checked, problem,
    history: book.history, rules: book.rules.map((item) => {
      const { id, version, rule, error } = item;
      const pending = Object.values(item.seen).filter((s) => !['ignored', 'done'].includes(s.status));
      return { id, version, rule, error, on: running(item, config), waiting: pending.length,
        pending: pending.map(({ source, status, tap, due, stamp, escalation, issue, assignee, revisions }) =>
          ({ source, status, tap, due, stamp, escalation, issue, assignee, revisions })) };
    }),
  });
  const connect = async () => {
    const token = config.automation_key;
    if (!token || stopped()) throw new Error(waitMessage);
    const result = await door.tools(token, OWN);
    const active = () => !stopped() && token === config.automation_key;
    if (!active() || !result.ok) throw new Error(waitMessage);
    const call = (name, args, ref) => {
      const tool = result.tools.get(recipes[name]);
      if (!active() || !tool) throw new Error(waitMessage);
      return ref ? door.follow(token, ref) : door.run(token, tool, args, OWN);
    };
    const response = await call('read', {});
    if (!response.ok || !Array.isArray(response.answer?.clients) || !Array.isArray(response.answer?.items) ||
        response.answer.who !== config.contracts.automation || !active()) throw new Error(waitMessage);
    return { db: prepare(response.answer), call, active };
  };

  const observe = (book, item, db, baseline) => {
    const rule = item.rule, matches = candidates(rule, db), open = new Map(), staff = people();
    for (const match of matches) {
      const id = sourceOf(item, match);
      open.set(id, match);
      let state = item.seen[id];
      if (!state) {
        const due = dueAt(rule, match.anchor ?? now());
        const skip = baseline && !rule.existing && (match.anchor === undefined || due < now());
        state = item.seen[id] = { source: match.row.id, tap: key(), due, status: skip ? 'ignored' : 'waiting' };
      }
      if (state.status === 'done' || state.status === 'ignored') continue;
      if (state.related) {
        const generated = db.entries.get(state.related);
        if (!generated || generated.archived || finished(generated)) {
          state.status = 'done';
          record(book, item, 'Stopped · work resolved', state);
          continue;
        }
      }
      state.revisions = [match.row._record.revision, match.client._record.revision];
      state.assignee = recipient(rule, match.row, staff, state.escalation);
      const revision = digest(state.revisions, match.client.id, state.assignee);
      if (state.stamp !== revision && (state.status === 'approved' ||
          (rule.review && state.status === 'sending' && !state.ref))) state.status = 'review';
      state.stamp = revision;
    }
    for (const [id, state] of Object.entries(item.seen)) if (!open.has(id)) {
      if (!['done', 'ignored'].includes(state.status)) record(book, item, 'Stopped · conditions changed', state);
      delete item.seen[id];
    }
    return open;
  };

  const processOne = async (book, item, state, match, session) => {
    const r = item.rule;
    if (['done', 'ignored', 'failed', 'review'].includes(state.status) || state.due > now() ||
        state.next > now() || !inHours(r, now()) || !session.active()) return;
    if (r.review && state.status === 'waiting') {
      state.status = 'review';
      record(book, item, 'Awaiting manager review', state);
      return;
    }
    const request = instruction(r, match, state);
    const fail = (why) => {
      state.status = 'failed';
      state.issue = why;
      record(book, item, why, state);
    };
    if (!request) return fail('Check the staff assignment');
    const written = request.recipe === 'note' ? session.db.notes.some((n) => n.id === state.tap && n.entry === match.row.id) :
      session.db.entries.get(request.args.id)?.data.automatic === state.tap;
    let reply;
    if (!written) {
      // Persist the original tap before calling Recued. A restart after the
      // write and before its reply reconciles the receipt on the next read.
      state.status = 'sending';
      save(book);
      if (!session.identified) {
        const identity = await session.call('identify', { name: 'Workshop automation' });
        if (!identity.ok || identity.answer?.id !== config.contracts.automation) throw new Error(waitMessage);
        session.identified = true;
      }
      reply = await session.call(request.recipe, request.args, state.ref);
      if (reply.asked) {
        state.ref = reply.ref ?? state.ref;
        state.issue = 'Waiting for Recued approval';
        return;
      }
      // A failed status lookup is not permission to submit the request again.
      // Keep following the original approval unless Recued says it is gone.
      if (reply.ok || reply.why === 'gone' || reply.why === 'no') delete state.ref;
      if (!reply.ok || !reply.answer?.done) {
        if (['silent', 'busy', 'paused', 'app', 'gone'].includes(reply.why) && (state.attempts || 0) < 4) {
          state.attempts = (state.attempts ?? 0) + 1;
          state.next = now() + 60000 * 2 ** (state.attempts - 1);
          state.issue = 'Retry scheduled';
          record(book, item, state.issue, state);
          return;
        }
        return fail(reply.why === 'no' ? 'Declined by Recued' : 'Could not deliver · check Recued');
      }
    }
    state.target = request.args.id;
    state.status = 'done';
    record(book, item, state.escalation ? 'Escalated to a manager' : actions[r.action] + ' · done', state);
    shop.touched(kit.layout, state.target);
    if (!state.escalation && r.escalate) {
      item.seen[sourceOf(item, match)] = { source: state.source, tap: key(), escalation: true,
        ...(request.recipe === 'create' && { related: state.target }),
        due: dueAt(r, now(), r.escalate, 'business'), status: 'waiting' };
    }
    save(book);
  };

  const scan = async (book, decision, actor) => {
    const session = await connect();
    let accepted = false, left = 20;
    for (const item of book.rules) {
      if (!running(item, config)) continue;
      const error = validate(item.rule, session.db, people());
      if (error && item.error !== error) record(book, item, error);
      item.error = error;
      if (error) continue;
      const matches = observe(book, item, session.db, false);
      const open = inHours(item.rule, now());
      for (const [id, match] of matches) {
        const state = item.seen[id];
        if (decision) {
          if (decision.id !== item.id || decision.version !== item.version || decision.tap !== state.tap || decision.stamp !== state.stamp) continue;
          if (state.status === 'review' && decision.action === 'approve') state.status = 'approved';
          else if (state.status === 'failed' && decision.action === 'retry') {
            state.status = item.rule.review ? 'review' : 'waiting';
            delete state.next; delete state.attempts;
          } else if (['review', 'failed'].includes(state.status) && decision.action === 'skip') state.status = 'done';
          else continue;
          accepted = true;
          delete state.issue;
          record(book, item, { approve: 'Approved', retry: 'Retry requested', skip: 'Skipped' }[decision.action], state, actor);
        }
        if (open && left > 0 && !['ignored', 'done', 'review', 'failed'].includes(state.status) && state.due <= now() && !(state.next > now())) {
          await processOne(book, item, state, match, session);
          left--;
        }
      }
    }
    checked = now(); problem = '';
    save(book);
    return !decision || accepted;
  };

  const handle = (body, actor, office) => exclusive(async () => {
    const book = read();
    const fail = (say) => ({ ok: false, why: 'said', say });
    const { action, id, version } = body;
    if (action === 'list') return view(book);
    if (config.automation_paused && !['pause', 'remove', 'save'].includes(action))
      return fail('The owner paused rule checks in Workshop Manager.');
    if (action === 'run' || ['approve', 'skip', 'retry'].includes(action)) {
      if (!config.automation_key) return fail(waitMessage);
      const accepted = await scan(book, action === 'run' ? null : body, actor);
      return accepted ? view(book) : fail('The record changed. Refresh and review it again.');
    }
    const prior = book.rules.find((item) => item.id === id);
    if (id && (!prior || prior.version !== version)) return fail('This rule changed on another screen. Refresh it first.');
    if (action === 'remove' && prior && !running(prior, config)) {
      book.rules = book.rules.filter((item) => item !== prior);
      record(book, prior, 'Removed', null, actor);
    } else if (action === 'pause' && prior) {
      prior.on = null; prior.version++;
      record(book, prior, 'Paused', null, actor);
    } else if (['save', 'enable'].includes(action)) {
      // A phone may lose the reply to its first save. Reusing that editor's
      // reference must never enable a second copy or overwrite a later edit.
      const created = !prior && typeof body.draft === 'string' && /^[a-f0-9]{24}$/.test(body.draft) ?
        digest(actor, body.draft) : key();
      const replay = !prior && book.rules.find((item) => item.id === created);
      if (replay) {
        if (replay.version !== 1 || running(replay, config) !== (action === 'enable')) return fail('Already saved. Refresh the rules to see the latest changes.');
        return JSON.stringify(replay.rule) === JSON.stringify(savedRule(body.rule)) ? view(book) :
          fail('This rule has already been saved. Refresh and open it to make changes.');
      }
      if (!prior && book.rules.length >= 50) return fail('Keep up to 50 rules. Remove an unused one first.');
      const on = action === 'enable';
      const db = on ? (await connect()).db : await office();
      const error = validate(body.rule, db, people());
      if (error) return fail(error);
      const rule = savedRule(body.rule);
      const same = prior && JSON.stringify({ ...prior.rule, name: rule.name }) === JSON.stringify(rule);
      const completed = Object.fromEntries(Object.entries(prior?.seen ?? {}).filter(([, s]) => s.status === 'done'));
      const item = { id: prior?.id ?? created, rule, version: (prior?.version ?? 0) + 1,
        on: on ? config.contracts.automation : null, seen: same ? prior.seen : completed };
      if (on) observe(book, item, db, true);
      if (prior) book.rules[book.rules.indexOf(prior)] = item;
      else book.rules.push(item);
      record(book, item, on ? 'Enabled' : 'Saved paused', null, actor);
    } else return fail('Choose a rule to change.');
    save(book);
    if (action === 'enable') wake();
    return view(book);
  }).catch(() => ({ ok: false, why: 'said', say: waitMessage }));

  const { exclusive, tick, wake, start, stop, stopped } = ruleRunner({
    active: () => !!config.automation_key && !config.automation_paused,
    check: async () => {
      const book = read();
      if (book.rules.some((item) => running(item, config))) await scan(book);
    },
    failed: () => {
      if (!problem) log('Automation check could not finish. Check Recued and Workshop storage.');
      problem = waitMessage;
    },
  });
  return {
    layout: kit.layout, handle, tick, wake, start, stop, exclusive, health: () => ({ checked, problem: !!problem }),
    importsEnabled: () => !!config.automation_key && read().rules.some(item => running(item, config) && item.rule.imports),
    can: (person) => [recipes.read, recipes.manage, recipes.create, recipes.note].every((name) => person.tools?.has(name)),
  };
}
