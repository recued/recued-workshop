/** What customers sent that waits until the owner says yes, by link: a booking (`book`), a change to one (`change`), and an answer to what was offered
 *  (`answer`). Whoever opens the link sees it as it was sent, with nothing left to tap, the owner is asked once, and the page is told one time what came
 *  of it. It lasts as long as the app runs: after that a page shows how things stand. */
const STILL = new Set(['silent', 'paused', 'busy', 'out']);

/** `follow(ref)` asks Recued what became of a run, and `over(of, one)` is called once one is settled. */
export const makeWaits = ({ follow, over = () => {}, most = 2000 }) => {
  const kept = new Map(), name = (of, hash) => `${of} ${hash}`, get = (of, hash) => kept.get(name(of, hash));
  const put = (of, hash, one) => { kept.delete(name(of, hash)); if (kept.size >= most) kept.delete(kept.keys().next().value); kept.set(name(of, hash), one); };
  return {
    get, put,
    /** What came of it, or nothing while it still waits. */
    settle: async (of, hash) => {
      const one = get(of, hash); if (one?.ref === undefined) return undefined;
      const outcome = await follow(one.ref); if (outcome.asked || STILL.has(outcome.why)) return undefined;
      const done = outcome.ok === true && outcome.answer?.done !== false;
      // A booking that came to nothing is nowhere else, so whoever opens its link later still reads that.
      if (get(of, hash) === one) { if (of === 'book' && !done) put(of, hash, { ...one, ref: undefined }); else kept.delete(name(of, hash)); }
      over(of, one);
      // Recued no longer knows of it: the page shows how things stand, and it can be sent again.
      return outcome.why === 'gone' && of !== 'book' ? undefined : { of, do: one.do, done, why: outcome.answer?.why, say: outcome.ok ? outcome.answer?.say : outcome.say };
    },
  };
};
