/** A field phone can opt into a one-day copy of assigned work. An office
 * register never passes through this module. Each queued tap keeps its
 * original job, worker, revision and id, including after a lost response. */
import { button, group, h, note, sheet, working } from '../ui.js';

const day = 86400000;
const temporary = new Set(['offline', 'silent', 'busy', 'paused', 'app', 'moved', 'out']);
const mine = (data, id) => data.items.find((v) => v.id === id && v.assignee === data.who && v.kind === 'job' && !v.archived);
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

export function projectField(data, opened, id, tasks) {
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
        row = { ...row, state, last_tap: tap, pending: true, _record: { ...row._record, revision: row._record.revision + 1 } };
      }
      if (id === row.id && !notes.some((n) => n.last_tap === tap))
        notes.unshift({ id: tap, last_tap: tap, entry: id, changed_by: 'You', pending: true, message: message || 'Visit · ' + state,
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

export function fieldPhone(ctx, prefix, refresh) {
  const { app, screen, layoutId } = ctx, { store } = app;
  const copy = prefix + 'assigned', outbox = prefix + 'outbox', enabled = prefix + 'offline';
  const read = (key) => store.get('kept', key);
  const update = (task) => store.update('kept', outbox, task);
  const person = app.me.id;
  let syncing = false, stopped = false, retry;
  const phone = { on: false, cached: false, tasks: [] };
  const current = () => !stopped && app.me?.id === person;
  const later = () => { clearTimeout(retry); if (current()) retry = setTimeout(refresh, 6000); };
  phone.stop = () => { stopped = true; clearTimeout(retry); };
  phone.save = async (key, args, owner, file) => {
    const task = { key, args, owner, at: Date.now(), file };
    try {
      if (!current() || !await read(enabled)) return false;
      await update((all = []) => all.some((t) => t.args.tap === args.tap) ? all : [...all, task]);
      return true;
    } catch {
      note('This device could not keep the change. Free some space before trying again.', 'danger');
      return false;
    }
  };
  const mark = async (task, change) => update((all) => all?.flatMap((t) => t.args.tap !== task.args.tap ? t : change ? { ...t, ...change } : []));
  const sync = async (data) => {
    if (syncing || !current()) return false;
    syncing = true;
    const waiting = new Set();
    let changed = false;
    try {
      for (const task of phone.tasks) {
        if (!current()) break;
        const { id } = task.args;
        if (task.problem || waiting.has(id)) { waiting.add(id); continue; }
        if (task.owner !== data.who || !mine(data, id) || !ctx.can(screen[task.key === 'file' ? 'attach' : task.key])) {
          await mark(task, { problem: 'This job is no longer assigned to you or access has changed.' });
          waiting.add(id); continue;
        }
        const result = await send(task, ctx);
        if (!current()) break;
        if (result.asked) {
          await mark(task, { ref: task.key === 'file' ? undefined : result.ref });
          waiting.add(id); later(); continue;
        }
        if (result.why === 'gone' && task.ref) { await mark(task, { ref: undefined }); later(); break; }
        if (temporary.has(result.why)) { later(); break; }
        if (result.ok && result.answer?.done !== false) {
          await mark(task, null); changed = true;
        } else {
          await mark(task, { problem: result.say || 'Check this job with the office before continuing.' });
          waiting.add(id);
        }
      }
    } finally { syncing = false; }
    return changed;
  };
  const get = (recipe, args = {}) => app.post('/api/run', { layout: layoutId, recipe, args, reads: true });
  const load = async (id) => {
    const now = Date.now();
    phone.on = store.lasting && !!await read(enabled);
    phone.cached = false;
    let result = await get(screen.from), data = result.answer, opened;
    if (!current()) return {};
    phone.tasks = await read(outbox) ?? [];
    const saved = phone.on && await read(copy);
    if (!result.ok || !Array.isArray(data?.items)) {
      if (!phone.on || result.why !== 'offline' || !saved || saved.at < now - day) {
        if (saved && (saved.at < now - day || ['out', 'off', 'said'].includes(result.why))) await store.remove('kept', copy);
        return {};
      }
      phone.cached = true;
      data = saved.data;
      if (id && mine(data, id)) {
        const last = saved.history[id];
        opened = { files: [], notes: [], ...(last?.at > now - day ? last : {}) };
      }
      later();
    } else {
      if (phone.tasks.length) {
        const changed = await sync(data);
        phone.tasks = await read(outbox) ?? [];
        if (changed) {
          result = await get(screen.from);
          if (!result.ok || !result.answer?.items || !current()) { later(); return {}; }
          data = result.answer;
        }
      }
      if (id && mine(data, id)) {
        const reply = await get(screen.opensJob, { id });
        if (reply.ok) opened = reply.answer;
        else if (saved) delete saved.history[id];
      }
      if (phone.on && current() && await read(enabled)) {
        try { await store.put('kept', fieldCopy(data, saved, opened, now), copy); }
        catch { note('Could not refresh the offline copy on this phone.', 'danger'); }
      }
    }
    return projectField(data, opened, id, phone.tasks);
  };
  // A live update may arrive while an earlier read is still catching up. Serialize
  // refreshes so that an older assignment cannot replace the most recent copy.
  let last = Promise.resolve();
  phone.load = (id) => {
    const next = last.then(() => current() ? load(id) : {});
    last = next.catch(() => {});
    return next;
  };
  phone.settings = () => sheet('Offline work', (close) => {
    const act = (title, action) => button(title, (e) => working(e.currentTarget, async () => {
      await action(); close(); refresh();
    }));
    return h('div', {}, h('p', {}, 'Use only on your own device. Open jobs and notes you have viewed are available for up to 24 hours after a successful refresh. Open each job before leaving to keep the contact details.'),
      h('p', {}, 'Keep this page open when you return to coverage. Notes, files, time and reports sync automatically. Signing out or clearing browser data can erase unsent work.'),
      !store.lasting ? h('p', {}, 'Allow storage on this device first.') :
        !phone.on ? act('Keep my jobs offline', () => store.put('kept', true, enabled)) :
          phone.tasks.length ? act('Try sync now', async () => update((all) => all?.map((t) => ({ ...t, problem: undefined })))) :
          act('Remove offline copy', async () => { await store.remove('kept', enabled); await store.remove('kept', copy); }),
      phone.tasks.map((t) => group(t.args.state || (t.key === 'file' ? 'Attachment' : 'Work note'),
        h('p', {}, t.problem ?? 'Waiting to sync'), h('p', { class: 'help' }, new Date(t.at).toLocaleString()),
        t.args.message || t.args.caption,
        t.problem && act('Discard unsent changes for this job', async () => {
          if (confirm('Discard all unsent work for this job from this device?')) await update((all) => all?.filter((x) => x.args.id !== t.args.id));
        }))));
  });
  phone.banner = () => {
    const n = phone.tasks.length, blocked = phone.tasks.some((t) => t.problem);
    if (!phone.on && !n) return null;
    return button([phone.cached ? 'Offline copy' : 'Offline work', blocked ? 'Review unsent work' : n ? n + ' waiting to sync' : phone.cached ? 'No changes to send' : 'Up to date'].join(' · '), phone.settings,
      { icon: blocked ? 'warn' : 'waiting', kind: blocked ? 'plain' : 'quiet' });
  };
  return phone;
}
