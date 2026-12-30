/** What a code on the screen holds in place of a person's key. A browser keeps the address it opened in its history, and without https
 *  anyone on the network can read what a phone sends. So the code holds a stand-in: it does for the key while the code is shown, a
 *  quarter of an hour at most, and opens nothing after that. */
import { randomBytes } from 'node:crypto';

const GOOD_FOR = 15 * 60_000, SIGN = 's.';

export const makeStandIns = ({ now = Date.now } = {}) => {
  const given = new Map();
  const live = (standIn) => { const one = given.get(standIn); if (one !== undefined && now() >= one.until) { given.delete(standIn); return undefined; } return one; };
  return {
    give: (key, contract) => { for (const standIn of given.keys()) live(standIn); const standIn = `${SIGN}${randomBytes(24).toString('base64url')}`; given.set(standIn, { key, contract, until: now() + GOOD_FOR }); return standIn; },
    contractOf: (standIn) => live(standIn)?.contract,
    isGood: (standIn) => live(standIn) !== undefined,
    end: (standIn) => { given.delete(standIn); },
    revoke: contract => {
      for (const [code, entry] of given) if (entry.contract === contract) given.delete(code);
    },
    /** The key behind what a device shows. A key itself is one too; for a stand-in that is over there is none. */
    keyOf: (shown) => (typeof shown !== 'string' ? undefined : shown.startsWith(SIGN) ? live(shown)?.key : shown),
  };
};
