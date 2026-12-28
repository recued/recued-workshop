/** A field phone can opt into a one-day copy of assigned work. An office
 * register never passes through this module. Each queued tap keeps its
 * original job, worker, revision and id, including after a lost response. */
import { button, group, h, note, sheet, working } from '../ui.js';
import { draftOf } from './field-draft.js';
import { day, fieldCopy, mine, projectField, sendField } from './field-sync.js';
export { fieldCopy, projectField } from './field-sync.js';

export function fieldPhone(ctx, prefix, refresh) {
  const { app, screen, layoutId } = ctx, { store } = app;
  const copy = prefix + 'assigned', outbox = prefix + 'outbox', enabled = prefix + 'offline';
  const place = prefix + 'place', drafts = prefix + 'draft/';
  const draftKey = (kind, id) => drafts + kind + '/' + id;
  const draftKeys = async () => (await store.keys('kept')).filter((k) => typeof k === 'string' && k.startsWith(drafts));
  const read = (key) => store.get('kept', key);
  const update = (task) => store.update('kept', outbox, task);
  const person = app.me.id;
  let stopped = false, retry;
  const phone = { on: false, cached: false, tasks: [], drafts: {}, unfinished: [] };
  const current = () => !stopped && app.me?.id === person;
  const later = () => { clearTimeout(retry); if (current()) retry = setTimeout(refresh, 6000); };
  phone.stop = () => { stopped = true; clearTimeout(retry); };
  phone.restore = async () => store.lasting && await read(enabled) && read(place);
  phone.remember = (id, editor) => {
    if (!phone.on || !current()) return;
    void (id ? store.put('kept', { id, editor }, place) : store.remove('kept', place)).catch(() => undefined);
  };
  phone.draft = (row, kind) => phone.on && draftOf(phone.drafts[kind], row, phone.who);
  phone.keep = async (row, kind, owner, value) => {
    if (!phone.on || !current() || owner !== phone.who) throw new Error('Work is no longer open');
    const key = draftKey(kind, row.id);
    const entry = value && { owner, id: row.id, client: row.client, revision: row._record.revision, kind, value };
    if (entry) await store.put('kept', entry, key);
    else await store.remove('kept', key);
    phone.drafts[kind] = entry;
    phone.unfinished = phone.unfinished.filter((item) => item.id !== row.id || item.kind !== kind);
    if (entry) phone.unfinished.push({ id: row.id, subject: row.subject, kind });
  };
  phone.closed = (id) => { if (current()) { phone.remember(id); refresh(); } };
  phone.save = async (key, args, owner, file) => {
    const task = { key, args, owner, at: Date.now(), file };
    try {
      if (!await read(enabled) || !current()) return false;
      const kind = key === 'notes' ? 'note' : args.report ? 'report' : undefined;
      await store.update('kept', outbox, (all = []) => all.some((t) => t.args.tap === args.tap) ? all : [...all, task],
        kind && draftKey(kind, args.id));
      if (kind) delete phone.drafts[kind];
      app.defer?.();
      if (file) void app.checkStorage?.();
      return true;
    } catch {
      note('This device could not keep the change. Free some space before trying again.', 'danger');
      return false;
    }
  };
  const get = (recipe, args = {}) => app.post('/api/run', { layout: layoutId, recipe, args, reads: true });
  const load = async (id) => {
    const now = Date.now();
    phone.on = store.lasting && !!await read(enabled);
    phone.cached = false;
    let result = await get(screen.from), data = result.answer, opened;
    if (!current()) return {};
    phone.tasks = await read(outbox) ?? [];
    let saved = phone.on && await read(copy);
    if (!result.ok || !Array.isArray(data?.items)) {
      if (!phone.on || result.why !== 'offline' || !saved || saved.at < now - day) {
        if (saved && (saved.at < now - day || ['out', 'off', 'said'].includes(result.why))) await store.remove('kept', copy);
        return {};
      }
      phone.cached = true;
      data = saved.data;
      phone.copyReady = true;
      if (id && mine(data, id)) {
        const last = saved.history[id];
        opened = { files: [], notes: [], ...(last?.at > now - day ? last : {}) };
      }
      later();
    } else {
      if (phone.tasks.length) {
        const { changed, retry } = await sendField(ctx, prefix, data, current);
        if (retry) { later(); app.defer?.(); }
        phone.tasks = await read(outbox) ?? [];
        if (changed) {
          result = await get(screen.from);
          if (!result.ok || !result.answer?.items || !current()) { later(); return {}; }
          data = result.answer;
          saved = phone.on && await read(copy);
        }
      }
      if (id && mine(data, id)) {
        const reply = await get(screen.opensJob, { id });
        if (reply.ok) opened = reply.answer;
        else if (saved) delete saved.history[id];
      }
      if (phone.on && current() && await read(enabled)) {
        try {
          await store.put('kept', fieldCopy(data, saved, opened, now), copy);
          phone.copyReady = true;
        } catch {
          phone.copyReady = false;
          note('Could not refresh the offline copy on this phone.', 'danger');
        }
      }
    }
    phone.who = data.who;
    const unfinished = [], currentDrafts = {};
    if (phone.on) {
      for (const key of await draftKeys()) {
        const entry = await read(key);
        const row = entry && mine(data, entry.id);
        if (!row || !draftOf(entry, row, data.who)) continue;
        unfinished.push({ id: row.id, subject: row.subject, kind: entry.kind });
        if (opened && row.id === id) currentDrafts[entry.kind] = entry;
      }
    }
    phone.unfinished = unfinished;
    phone.drafts = currentDrafts;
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
      try { await action(); close(); refresh(); }
      catch { note('Could not change offline storage. Check the free space on your phone.', 'danger'); }
    }));
    return h('div', {}, h('p', {}, 'Use only on your own device. Open jobs and notes you have viewed are available for up to 24 hours after a successful refresh. Open each job before leaving to keep the contact details.'),
      h('p', {}, 'Unfinished notes, reports and signatures stay on this phone. Submit them when ready. Signing out or clearing browser data can erase drafts and unsent work.'),
      phone.on && h('p', {}, app.offlineReady && phone.copyReady ? 'Ready to reopen offline.' : 'Offline opening is not ready. Keep this page open.'),
      h('p', {}, app.background ? 'This browser can send in the background. Reopen to check for anything waiting.' : 'Reopen when connected and wait for Synced with office.'),
      app.storage?.message && h('p', { role: 'status' }, app.storage.message),
      !store.lasting ? h('p', {}, 'Allow storage on this device first.') :
        !phone.on ? act('Keep my jobs offline', async () => { void app.checkStorage?.(true); await store.put('kept', true, enabled); }) :
          phone.tasks.length ? act('Try sync now', async () => update((all) => all?.map((t) => ({ ...t, problem: undefined })))) :
          act('Remove offline copy', async () => {
            const keys = await draftKeys();
            if (keys.length && !confirm('Also remove ' + keys.length + ' unfinished draft(s) from this phone?')) return;
            if ((await read(outbox))?.length) return note('Send your waiting work first.', 'danger');
            for (const key of [...keys, place, copy, enabled]) await store.remove('kept', key);
          }),
      phone.unfinished.map((draft) => group(draft.kind === 'note' ? 'Unfinished note' : 'Unfinished report',
        button(draft.subject, () => { close(); phone.openDraft(draft); }, { kind: 'quiet' }))),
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
    const state = blocked ? 'Review unsent work' : n ? 'Saved on phone · ' + n + ' waiting to sync' :
      phone.unfinished.length ? 'Unfinished draft on phone' : phone.cached ? 'No changes to send' : 'Synced with office';
    const atRisk = (n > 0 || phone.unfinished.length > 0) && app.storage?.state === 'temporary';
    return h('div', {}, button([phone.cached ? 'Offline copy' : 'Offline work', state].join(' · '), phone.settings,
      { icon: blocked ? 'warn' : 'waiting', kind: blocked ? 'plain' : 'quiet' }),
      atRisk && h('p', { class: 'help' }, app.storage.message));
  };
  return phone;
}
