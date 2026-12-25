/** The things this device has open, as Recued last told them. What this device has just sent shows at once: the answer to it lies
 *  over the last reading until a reading that began later comes in, so nothing that was done vanishes for a moment. */
const KEY = { marks: (row) => `${row.checklist}/${row.point}`, pictures: (row) => row.id };
export const nameOf = (layout, recipe, id) => `${layout}|${recipe}|${id}`;

/** Reasons that pass by themselves: a reading that failed for one of these is tried again while the thing is open. */
const PASSING = new Set(['offline', 'silent', 'paused', 'busy', 'moved', 'app']);

export const makeThings = ({ read, store, open, changed, now = Date.now, soon_ms = 800, slow_ms = 1500, retry_ms = 5000 }) => {
  const things = new Map(), timers = new Map();
  const at = (name) => { if (!things.has(name)) things.set(name, { read: null, began: 0, answer: null, problem: null, asking: null, again: false, slow: false, failed: 0, over: new Map() }); return things.get(name); };
  const lay = (one) => {
    if (one.read === null) return;
    let answer = one.read;
    for (const [key, { list, row, when }] of one.over) {
      const rows = answer[list] ?? [], there = rows.find((each) => KEY[list](each) === KEY[list](row));
      if (when <= one.began || (there?.revision !== undefined && there.revision >= row.revision)) { one.over.delete(key); continue; }
      answer = { ...answer, [list]: there ? rows.map((each) => (each === there ? { ...there, ...row } : each)) : [...rows, row] };
    }
    one.answer = answer;
  };
  /** One reading at a time. One that was asked for because of a change may not be older than that change, so another follows. What
   *  came in by then is shown all the same: in a busy shop a change can come during every reading, and the page would stand still. */
  const ask = (name, { again = false } = {}) => {
    const one = at(name);
    if (one.asking) { one.again ||= again; return one.asking; }
    const [layout, recipe, id] = name.split('|');
    one.asking = (async () => {
      let reply;
      do {
        one.again = false; const began = now(), slow = setTimeout(() => { one.slow = true; changed(name); }, slow_ms);
        reply = await read({ layout, recipe, args: { id }, reads: true }); clearTimeout(slow); one.slow = false;
        // The person signed out meanwhile, or it was changed from another screen: this answer is nobody's any more.
        if (things.get(name) !== one) return reply;
        if (reply.ok) { one.read = reply.answer; one.began = began; one.problem = null; one.failed = 0; lay(one); void store.put('kept', { name, answer: one.answer, at: began }, 'thing').catch(() => undefined); if (one.again) changed(name); }
      } while (one.again && reply.ok);
      if (!reply.ok) {
        const kept = one.answer === null ? await store.get('kept', 'thing').catch(() => null) : null;
        if (kept?.name === name) { one.read = kept.answer; one.began = kept.at ?? 0; lay(one); }
        one.problem = reply;
        if (PASSING.has(reply.why)) { clearTimeout(timers.get(name)); timers.set(name, setTimeout(() => { timers.delete(name); if (open().includes(name)) void ask(name); }, Math.min(30_000, retry_ms * 2 ** one.failed))); one.failed += 1; }
      }
      one.asking = null; changed(name);
      return reply;
    })();
    return one.asking;
  };
  const namesOf = (layout, id) => [...new Set(open())].filter((name) => name.startsWith(`${layout}|`) && name.endsWith(`|${id}`));
  const again = (layout, id) => Promise.all(namesOf(layout, id).map((name) => ask(name, { again: true })));
  return {
    ask, again,
    answer: (name) => things.get(name)?.answer ?? null,
    problem: (name) => things.get(name)?.problem ?? null,
    /** When Recued said what is shown, and whether that may be old by now: the newest is long on its way, or did not come. */
    readAt: (name) => (things.get(name)?.answer ? things.get(name).began : 0),
    behind: (name) => { const one = things.get(name); return one !== undefined && one.answer !== null && (one.slow || one.problem !== null); },
    /** Someone else changed it, perhaps many times in a row: read it again in a moment, once. */
    soon: (layout, id) => { const key = `${layout}|${id}`; if (timers.has(key) || namesOf(layout, id).length === 0) return; timers.set(key, setTimeout(() => { timers.delete(key); void again(layout, id); }, soon_ms)); },
    /** A row the shop's computer has just confirmed. */
    lay: (layout, id, list, row) => { for (const [name, one] of things) if (name.startsWith(`${layout}|`) && name.endsWith(`|${id}`)) { one.over.set(`${list} ${KEY[list](row)}`, { list, row, when: now() + 0.5 }); lay(one); } },
    /** Something done here changed this thing. A copy from before it, which no screen shows, is not shown again when the thing is
     *  opened: its next tap would go out with the old version, and the person would read that they were first themselves. */
    forget: (layout, id) => { const shown = new Set(namesOf(layout, id)); for (const name of [...things.keys()]) if (name.startsWith(`${layout}|`) && name.endsWith(`|${id}`) && !shown.has(name)) things.delete(name); },
    clear: () => { for (const timer of timers.values()) clearTimeout(timer); timers.clear(); things.clear(); },
  };
};
