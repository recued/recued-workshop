/** One attempt from an installed app. A worker never signs in, replays a draft
 * or substitutes cached permissions for a fresh answer from the shop. */
import { makeSender } from './send.js';
import { day, mine, registerKey, sendField } from './blocks/field-sync.js';

export const tag = 'workshop-send';
export async function canReopen(store, now = Date.now()) {
  const access = await store.get('kept', 'remoteAccess');
  return !!access && access.at <= now && access.at > now - day &&
    access.id === (await store.get('kept', 'me'))?.id && await store.get('kept', 'was') === undefined;
}

export async function background(store, request) {
  const saved = await store.get('kept', 'me');
  if (!saved?.id || await store.get('kept', 'was') !== undefined) return true;
  const me = await request('/api/me', undefined, 'GET');
  if (!me.ok || saved.id !== me.id) {
    if (me.ok || me.why === 'out') await store.remove('kept', 'remoteAccess');
    return me.ok || me.why === 'out';
  }
  const current = async () => (await store.get('kept', 'me'))?.id === me.id && await store.get('kept', 'was') === undefined;
  const post = async (path, body, method) => {
    if (!await current()) return { ok: false, why: 'out' };
    return request(path, body, method, 'sync-' + me.id);
  };
  const sender = makeSender({ store, post, changed() {}, sent() {} });
  let done = await sender.drain() === true;
  for (const { id: layoutId, layout } of me.layouts) {
    const screen = layout.screens.find((s) => s.block === 'register' && s.view === 'field');
    if (!screen) continue;
    const prefix = registerKey(layoutId, me.id);
    if (!(await store.get('kept', prefix + 'outbox'))?.some((t) => !t.problem)) continue;
    const can = (recipe) => recipe !== undefined && Object.hasOwn(me.tools, recipe);
    if (!can(screen.from)) {
      await store.remove('kept', prefix + 'assigned');
      continue;
    }
    const reply = await post('/api/run', { layout: layoutId, recipe: screen.from, args: {}, reads: true });
    if (!reply.ok || !Array.isArray(reply.answer?.items)) { done = false; continue; }
    if (!await current()) return true;
    // A reassignment learned while the app was closed takes effect on the
    // next offline opening too. Never refresh the one-day clock here.
    await store.update('kept', prefix + 'assigned', (copy) => {
      if (!copy) return;
      if (copy.data.who !== reply.answer.who) return null;
      copy.data.items = copy.data.items.filter((item) => {
        const job = mine(reply.answer, item.id);
        if (job && job.client === item.client && !['Completed', 'Cancelled'].includes(job.state)) return true;
        delete copy.history[item.id];
        return false;
      });
      return copy;
    });
    const ctx = { app: { post, store }, screen, layoutId, can };
    const result = await sendField(ctx, prefix, reply.answer, () => true);
    if (result.retry) done = false;
  }
  return done;
}
