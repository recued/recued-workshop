/** Sends what waits on this phone: points of a checklist first, then pictures, one piece at a time. A thing leaves the phone
 *  only after the shop's computer has said it has it, so a dropped network or a closed page loses nothing. */

import { oneSender } from './store.js';

const later = (tries) => Math.min(30_000, 1500 * 2 ** Math.min(tries, 5));
/** These say nothing about the thing itself: the same call is made again later, `out` once the person is signed in again. */
const NOT_NOW = new Set(['offline', 'silent', 'paused', 'busy', 'moved', 'app', 'out']);
const VALUES = ['mark', 'note', 'reading'], valuesOf = (from) => Object.fromEntries(VALUES.map((name) => [name, from?.[name] ?? '']));
const same = (a, b) => VALUES.every((name) => (a?.[name] ?? '') === (b?.[name] ?? ''));

export const makeSender = ({ post, store, changed, sent, defer = () => {} }) => {
  let running = false, again = false, tries = 0, timer = 0, stopped = false;

  /** One point. `held` is a send the owner was asked about, with the mark it carries: nothing newer goes before it is answered,
   *  or the two would race.
   *  `tried` is what was sent and never answered: found there later, it is this phone's own mark and not someone else's. */
  const check = async (key) => {
    const one = await store.update('checks', key, (row) => (row && !row.held && row.state === 'waiting' && !row.tried?.some((t) => same(t, row.args)) ? { ...row, tried: [...(row.tried ?? []), valuesOf(row.args)] } : undefined)) ?? await store.get('checks', key);
    if (one === undefined || (one.state !== 'waiting' && one.state !== 'asked')) return true;
    const carried = one.held?.stamp ?? one.stamp;
    const reply = one.held ? await post('/api/follow', { ref: one.held.ref }) : await post('/api/run', { layout: one.layout, recipe: one.runs, args: one.args });
    if (NOT_NOW.has(reply.why)) return false;
    const done = reply.ok && reply.answer?.done === true;
    if (done) sent({ kind: 'check', of: one, answer: reply.answer });
    let went = true;
    await store.update('checks', key, (row) => {
      if (row === undefined) return undefined;
      const { held, tried = [], other, say, why, ...rest } = row, newer = row.stamp !== carried;
      if (reply.asked) { went = 'asked'; return { ...row, held: { ref: reply.ref ?? one.held.ref, stamp: carried }, state: newer ? 'waiting' : 'asked' }; }
      if (done && !newer) return null;
      // Marked again while this was on its way: that one follows this answer.
      if (done) { went = 'again'; return { ...rest, state: 'waiting', args: { ...row.args, seen: reply.answer.revision } }; }
      if (reply.ok && tried.some((t) => same(t, reply.answer))) { went = 'again'; return { ...rest, state: 'waiting', args: { ...row.args, seen: reply.answer.revision } }; }
      if (reply.ok) return { ...rest, state: 'first', other: reply.answer };
      // Recued no longer knows the run it asked about, or there is a newer mark than the one that was refused: send as it is now.
      if (reply.why === 'gone' || newer) { went = 'again'; return { ...rest, tried, state: 'waiting' }; }
      return { ...rest, state: 'refused', say: reply.say, why: reply.why };
    });
    changed();
    return went;
  };

  const picture = async (one) => {
    for (const [, n] of (await store.keys('pieces')).filter(([id]) => id === one.id)) {
      const bytes = await store.get('pieces', [one.id, n]); if (bytes === undefined) continue;
      const reply = await post(`/api/picture/${one.id}/${n}`, bytes, 'PUT');
      if (!reply.ok) return NOT_NOW.has(reply.why) || reply.why === undefined ? false : refuse(one, reply);
      await store.remove('pieces', [one.id, n]);
    }
    // Still being recorded: the rest follows.
    if (one.state === 'recording') return true;
    if (one.parts === 0) { await store.remove('pictures', one.id); return true; }
    const reply = await post(`/api/picture/${one.id}`, { layout: one.layout, thing: one.thing, parts: one.parts, of: one.of, caption: one.caption, seconds: one.seconds, shown: one.shown });
    if (NOT_NOW.has(reply.why)) return false;
    if (reply.asked) { await store.update('pictures', one.id, (row) => row && { ...row, state: 'asked' }); changed(); return 'asked'; }
    // Cut off before its first second was over: there is nothing to keep.
    if (reply.reason === 'picture_empty') { await store.remove('pictures', one.id); changed(); return true; }
    if (!reply.ok) return refuse(one, reply);
    sent({ kind: 'picture', of: one, answer: reply.answer });
    await store.remove('pictures', one.id); changed();
    return true;
  };
  const refuse = async (one, reply) => {
    await store.update('pictures', one.id, (row) => row && { ...row, state: 'refused', why: reply.missing ? 'picture_missing' : reply.reason ?? reply.why, say: reply.say, gone: reply.gone });
    changed(); return true;
  };

  /** Everything that can go now, oldest first. `false` when the network or Recued is not there, so it waits as a whole. While
   *  the owner is asked whether this person may do something, the rest of the same kind waits for that answer: a list of twenty
   *  points is one question to them, not twenty. */
  const all = async () => {
    const asks = (one) => one.state === 'asked' || one.held !== undefined, order = (a, b) => Number(asks(b)) - Number(asks(a)) || a.at - b.at, asked = new Set();
    for (const one of (await store.all('checks')).filter((c) => c.state === 'waiting' || c.state === 'asked').sort(order)) {
      if (asked.has(one.runs) && !asks(one)) continue;
      let went = 'again'; for (let turn = 0; turn < 5 && went === 'again'; turn += 1) went = await check(one.key);
      if (went === false) return false; if (went === 'asked') asked.add(one.runs);
    }
    for (const one of (await store.all('pictures')).filter((p) => p.thing && ['waiting', 'asked', 'recording'].includes(p.state)).sort(order)) {
      const kind = `pictures of ${one.layout}`; if (asked.has(kind) && !asks(one)) continue;
      const went = await picture(one); if (went === false) return false; if (went === 'asked') asked.add(kind);
    }
    return asked.size > 0 ? 'asked' : true;
  };
  const drain = () => oneSender('shared', () => stopped ? true : all());
  const run = async () => {
    if (running) { again = true; return; }
    running = true; clearTimeout(timer);
    try {
      let went;
      do { again = false; went = await drain(); } while (again && went !== false && !stopped);
      if (stopped) return;
      if (went === true) tries = 0; else { defer(); tries = went === 'asked' ? 1 : tries + 1; timer = setTimeout(run, later(tries)); }
    } catch { tries += 1; timer = setTimeout(run, later(tries)); } finally { running = false; changed(); }
  };
  return {
    drain,
    kick: () => { tries = 0; void run(); },
    stop: () => { stopped = true; clearTimeout(timer); },
    /** A recording the phone cut off ends where it was cut: what was kept is a video that plays up to there. Most of its pieces
     *  have left this phone by then, so the shop's computer counts them. */
    recover: async () => {
      const pieces = await store.keys('pieces');
      // A file that was still being copied from the phone's pictures is not all here. It is still in the phone's pictures.
      for (const one of (await store.all('pictures')).filter((p) => p.state === 'choosing')) { for (const key of pieces.filter(([id]) => id === one.id)) await store.remove('pieces', key); await store.remove('pictures', one.id); }
      for (const one of (await store.all('pictures')).filter((p) => p.state === 'recording')) await store.put('pictures', { ...one, state: 'waiting', parts: null });
    },
  };
};
