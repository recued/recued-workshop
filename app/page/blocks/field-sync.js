import { oneSender } from '../store.js';

export const day = 86400000;
const temporary = new Set(['offline', 'silent', 'busy', 'paused', 'app', 'moved', 'out']);
export const mine = (data, id) => data.items.find((v) => v.id === id && v.assignee === data.who && v.kind === 'job' && !v.archived);
export function fieldCopy(data, prior, opened, now) {
  const items = data.items.filter((v) => v.kind === 'job' && !v.archived && v.assignee === data.who &&
    !['Completed', 'Cancelled'].includes(v.state));
  const history = {};
  for (const item of items) {
    const last = prior?.data.who === data.who && prior.history[item.id];
    if (last && last.at > now - day && last.client === item.client) history[item.id] = last;
    if (opened?.item?.id === item.id) {
      const { name, mobile, email, notes } = opened;
      history[item.id] = { name, mobile, email, notes, client: item.client, at: now };
    }
  }
  return { at: now, history, data: { who: data.who, preferences: data.preferences, mine: data.mine, items } };
}

export function projectField(data, opened, id, tasks, pending = true) {
  const notes = [...opened?.notes ?? []];
  const items = data.items.map((original) => {
    let row = original;
    for (const task of tasks) {
      if (task.owner !== data.who || task.args.id !== row.id) continue;
      if (task.problem) break;
      if (task.key === 'file') continue;
      const { tap, state, message, report, occurred } = task.args;
      if (task.key === 'progress') {
        if (row.last_tap === tap) continue;
        if (row._record.revision !== task.args.seen) break;
        row = { ...row, state, last_tap: tap, pending, _record: { ...row._record, revision: row._record.revision + 1 } };
      }
      if (id === row.id && !notes.some((n) => n.last_tap === tap))
        notes.unshift({ id: tap, last_tap: tap, entry: id, changed_by: 'You', pending, message: message || 'Visit · ' + state,
          report, event: state, occurred, _record: { created_at: task.at } });
    }
    return row;
  });
  const item = items.find((r) => r.id === id);
  return { data: { ...data, items }, opened: opened && item ? { ...opened, item, notes } : null };
}

async function send(task, ctx) {
  const { app, screen, layoutId } = ctx;
  if (task.ref) return app.post('/api/follow', { ref: task.ref });
  if (task.key !== 'file') return app.post('/api/run', { layout: layoutId, recipe: screen[task.key], args: task.args });
  const { file, args } = task, size = 1000000, parts = Math.ceil(file.size / size), path = '/api/picture/' + args.tap;
  for (let i = 0; i < parts; i++) {
    const part = await app.post(path + '/' + i, await file.slice(i * size, (i + 1) * size).arrayBuffer(), 'PUT');
    if (!part.ok) return part;
  }
  return app.post(path, { layout: layoutId, thing: args.id, parts, of: args.of, caption: args.caption, shown: false });
}

export const registerKey = (layout, person) => `register/${layout}/${person}/`;

// When the browser delivers a change with no page open, the next offline launch
// must still see that change. An acknowledgement never extends offline access.
function acknowledged(copy, task) {
  const id = task.args.id;
  if (!copy || !mine(copy.data, id) || task.key === 'file') return;
  const last = copy.history[id];
  const { data, opened } = projectField(copy.data, last, id, [task], false);
  if (opened) last.notes = opened.notes;
  copy.data.items = data.items.filter((v) => v.state !== 'Completed');
  if (!mine(copy.data, id)) delete copy.history[id];
  return copy;
}

// Re-read the outbox under the same lock in every tab and in Background Sync.
// No new tap or revision is minted when a response is lost.
export const sendField = (ctx, prefix, data, current) => oneSender(prefix, async () => {
  const { store } = ctx.app;
  const outbox = prefix + 'outbox';
  const mark = (task, change) => store.update('kept', outbox, (all) =>
    all?.flatMap((t) => t.args.tap !== task.args.tap ? t : change ? { ...t, ...change } : []));
  const waiting = new Set();
  let changed = false, retry = false;
  for (const task of await store.get('kept', outbox) ?? []) {
    if (!current()) break;
    const { id } = task.args;
    if (task.problem || waiting.has(id)) { waiting.add(id); continue; }
    if (task.owner !== data.who || !mine(data, id) || !ctx.can(ctx.screen[task.key === 'file' ? 'attach' : task.key])) {
      await mark(task, { problem: 'This job is no longer assigned to you or access has changed.' });
      waiting.add(id); continue;
    }
    const result = await send(task, ctx);
    if (!current()) break;
    if (result.asked) {
      await mark(task, { ref: task.key === 'file' ? undefined : result.ref });
      waiting.add(id); retry = true; continue;
    }
    if (result.why === 'gone' && task.ref) { await mark(task, { ref: undefined }); retry = true; break; }
    if (temporary.has(result.why)) { retry = true; break; }
    if (result.ok && result.answer?.done !== false) {
      await store.update('kept', prefix + 'assigned', (copy) => acknowledged(copy, task));
      await mark(task, null); changed = true;
    } else {
      await mark(task, { problem: result.say || 'Check this job with the office before continuing.' });
      waiting.add(id);
    }
  }
  return { changed, retry };
});
