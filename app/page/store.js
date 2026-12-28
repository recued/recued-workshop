/** What this phone keeps for itself: points and pictures that wait to be sent, the form being filled in, and the thing that was
 *  open, so a page the phone closed opens where it was. Everything goes when the owner turns its key off. */

// Pages and their worker open the same database. Each remote app has its own path.
export const base = globalThis.location ? new URL('./', location.href).pathname : '/';
const NAME = base.startsWith('/staff/') ? 'shop:' + base : 'shop';
export const oneSender = (kind, work) => globalThis.navigator?.locks
  ? navigator.locks.request(NAME + ':' + kind, work) : work();

/** A persistence request can be declined and space figures are approximate.
 * Even with both checks, only a completed write counts as saved. */
export async function storageState(store, storage, ask = false) {
  if (!store.lasting) return 'unavailable';
  let kept;
  try {
    kept = await storage?.persisted?.();
    if (!kept && ask && storage?.persist) kept = await storage.persist();
  } catch { /* The browser decides. */ }
  try {
    const { usage, quota } = await storage.estimate();
    if (quota - usage < 25_000_000) return 'low';
  } catch { /* Some browsers do not report remaining space. */ }
  return kept ? 'protected' : 'temporary';
}
const STORES = { kept: undefined, checks: 'key', pictures: 'id', pieces: undefined };
const opened = () => new Promise((done, fail) => {
  const ask = indexedDB.open(NAME, 1);
  ask.onupgradeneeded = () => { for (const [name, keyPath] of Object.entries(STORES)) ask.result.createObjectStore(name, keyPath ? { keyPath } : undefined); };
  ask.onsuccess = () => { ask.result.onversionchange = () => ask.result.close(); done(ask.result); };
  ask.onerror = () => fail(ask.error); ask.onblocked = () => fail(new Error('blocked'));
});

/** Without the phone's storage (a private window), the same calls work in memory: nothing outlives the page, but it works. */
export const inMemory = () => {
  const all = Object.fromEntries(Object.keys(STORES).map((name) => [name, new Map()]));
  const key = (k) => JSON.stringify(k);
  return {
    lasting: false,
    get: async (store, k) => all[store].get(key(k))?.value,
    all: async (store) => [...all[store].values()].map((one) => one.value),
    keys: async (store) => [...all[store].values()].map((one) => one.k),
    put: async (store, value, k) => { const own = k ?? value[STORES[store]]; all[store].set(key(own), { k: own, value }); },
    remove: async (store, k) => { all[store].delete(key(k)); },
    update: async (store, k, task, remove) => {
      const value = task(all[store].get(key(k))?.value);
      if (value === null) all[store].delete(key(k));
      else if (value !== undefined) all[store].set(key(k), { k, value });
      if (remove !== undefined && value !== undefined) all[store].delete(key(remove));
      return value;
    },
    clear: async () => { for (const map of Object.values(all)) map.clear(); },
  };
};

export const openStore = async () => {
  let db; try { db = await opened(); } catch { return inMemory(); }
  /** Done means written: an answer comes when the change is in the phone's storage, not when it was asked for. */
  const change = (store, task) => new Promise((done, fail) => {
    const work = db.transaction(store, 'readwrite'); task(work.objectStore(store));
    work.oncomplete = () => done(); work.onabort = work.onerror = () => fail(work.error ?? new Error('not kept'));
  });
  const read = (store, task) => new Promise((done, fail) => { const ask = task(db.transaction(store).objectStore(store)); ask.onsuccess = () => done(ask.result); ask.onerror = () => fail(ask.error); });
  return {
    lasting: true,
    get: (store, key) => read(store, (s) => s.get(key)),
    all: (store) => read(store, (s) => s.getAll()),
    keys: (store) => read(store, (s) => s.getAllKeys()),
    put: (store, value, key) => change(store, (s) => (key === undefined ? s.put(value) : s.put(value, key))),
    remove: (store, key) => change(store, (s) => s.delete(key)),
    /** Reads and writes in one step, so of two changes at the same moment neither is lost. `task` gives the new value, `null` to
     *  remove it, or nothing to leave it as it is. */
    // A submitted draft disappears in the same transaction that keeps its outgoing work.
    update: (store, key, task, remove) => new Promise((done, fail) => {
      const work = db.transaction(store, 'readwrite'), box = work.objectStore(store), ask = box.get(key); let value;
      ask.onsuccess = () => {
        value = task(ask.result);
        if (value === null) box.delete(key);
        else if (value !== undefined) { if (box.keyPath === null) box.put(value, key); else box.put(value); }
        if (remove !== undefined && value !== undefined) box.delete(remove);
      };
      work.oncomplete = () => done(value); work.onabort = work.onerror = () => fail(work.error ?? new Error('not kept'));
    }),
    /** All of it or none: what is left behind would go out under the next person's name. */
    clear: () => new Promise((done, fail) => {
      const names = Object.keys(STORES), work = db.transaction(names, 'readwrite'); for (const name of names) work.objectStore(name).clear();
      work.oncomplete = () => done(); work.onabort = work.onerror = () => fail(work.error ?? new Error('not cleared'));
    }),
  };
};
export const isFull = (error) => error?.name === 'QuotaExceededError' || /quota/i.test(String(error?.message ?? ''));
