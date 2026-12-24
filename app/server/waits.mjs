/** What customers sent that waits until the owner says yes, by link: a booking (`book`), a change to one (`change`), an answer to what was offered
 *  (`answer`) and a question (`ask`). Whoever opens the link sees it as it was sent, with nothing left to tap, the owner is asked once, and the page is told
 *  one time what came of it. It is kept in a file: an owner may answer the next morning, and the computer was off meanwhile. Recued keeps its side too, and
 *  for a month what came of it. In the file is what the page has to show and the ref of the run, and nothing of who sent it. */
import { existsSync, readFileSync } from 'node:fs';
import { writePrivately } from './config.mjs';
import { parsed } from './layout.mjs';

const STILL = new Set(['silent', 'paused', 'busy', 'out']);
const readIn = (file) => {
  let all; if (file && existsSync(file)) try { all = parsed(readFileSync(file, 'utf8')); } catch { /* what waits is still with Recued, and its links say so once it is there */ }
  return Array.isArray(all) ? all.filter((one) => Array.isArray(one) && typeof one[0] === 'string' && one[1] !== null && typeof one[1] === 'object') : [];
};

/** `follow(ref)` asks Recued what became of a run, and `over(of, one)` is called once one is settled. */
export const makeWaits = ({ follow, over = () => {}, most = 2000, file }) => {
  const kept = new Map(readIn(file)), name = (of, hash) => `${of} ${hash}`, last = new Map();
  const set = (key, one) => { kept.delete(key); if (one !== undefined) { if (kept.size >= most) kept.delete(kept.keys().next().value); kept.set(key, one); } if (file) writePrivately(file, JSON.stringify([...kept])); };
  return {
    /** One thing after the other for each link. Somebody whose connection broke sends the same once more while the first is still being done, and that has to find
     *  what came of the first, or the owner would be asked twice. */
    inTurn: async (hash, task) => {
      const mine = (last.get(hash) ?? Promise.resolve()).then(task), over = mine.catch(() => undefined); last.set(hash, over);
      try { return await mine; } finally { if (last.get(hash) === over) last.delete(hash); }
    },
    /** What still waits, and a booking also once it came to nothing: that is nowhere else, so whoever opens its link later still reads it. */
    get: (of, hash) => { const one = kept.get(name(of, hash)); return one?.ref !== undefined || of === 'book' ? one : undefined; },
    put: (of, hash, one) => set(name(of, hash), one),
    /** What came of it, or nothing while it still waits. It is said again until it was `told`: Recued may not answer for the rest of what the page shows. */
    settle: async (of, hash) => {
      const key = name(of, hash), one = kept.get(key); if (one?.said !== undefined || one?.ref === undefined) return one?.said;
      const outcome = await follow(one.ref); if (outcome.asked || STILL.has(outcome.why)) return undefined;
      const { ref: _ref, ...rest } = one, done = outcome.ok === true && outcome.answer?.done !== false;
      // It is over, and Recued does not know how: the page shows how things stand, and it can be sent again. Of a booking and a question it shows nothing, so that is said.
      const said = outcome.why === 'gone' && of !== 'book' && of !== 'ask' ? undefined : { of, do: one.do, done, why: outcome.answer?.why, say: outcome.ok ? outcome.answer?.say : outcome.say };
      if (kept.get(key) === one) set(key, said && { ...rest, said });
      over(of, one); return said;
    },
    told: (of, hash) => { const key = name(of, hash), { said, ...rest } = kept.get(key) ?? {}; if (said !== undefined) set(key, of === 'book' && !said.done ? rest : undefined); },
  };
};
