/** What the customers' pages do about a network that mixes answers up, or loses one. */

/** The page looks by itself while somebody taps, so two looks can be under way at once, and the one that began first may come in last. It is older than what
 *  is on the page by then. Each look takes a turn before it begins, and asks once it is back whether it is still the newest. */
export const makeTurns = () => { let began = 0, shown = 0; return () => { const mine = (began += 1); return () => { if (mine < shown) return false; shown = mine; return true; }; }; };

/** Books, and once only. A booking whose answer was lost on the way may have been made. So the page keeps its tap until it knows, in this tab's own history:
 *  a page that is loaded anew still has it, and it goes with the tab. With the same tap nothing is booked twice, and the app says what became of it.
 *  `ask(path, body)` reaches the app, `open(url)` goes to the booking, and `kept` is the browser's `history`. */
export const makeBooker = ({ ask, open, newTap, kept }) => {
  let tap = kept.state?.tap, unsure = tap !== undefined; tap ??= newTap();
  const keep = (now) => { if (unsure !== now) kept.replaceState(now ? { tap } : null, ''); unsure = now; };
  /** Once a booking is there, the next one is another: somebody with two of them goes back in their browser, to this very page. */
  const made = (url) => { keep(false); tap = newTap(); open(url); };
  /** Goes to the booking that was made although nobody heard of it, and says whether there is one. */
  const found = async () => { if (!unsure) return false; const { ok, url } = await ask('sent', { tap }); if (!ok || url === undefined) return false; made(url); return true; };
  return {
    found,
    /** What the app says of it. Without a clear yes or no it may have been made all the same. */
    send: async (args) => {
      if (await found()) return { ok: true };
      keep(true); const did = await ask('', { tap, args });
      // From here on it is the customer's own page, also while the shop has to say yes first.
      if (did.url !== undefined) made(did.url); else if (did.ok || did.why === 'said') keep(false);
      return did;
    },
  };
};
