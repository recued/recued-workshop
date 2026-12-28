/** One clock for Workshop's background checks. Requests and checks share a
 * single writer. Bursts of staff changes need only one fresh reading. */
export function ruleRunner({ check, failed, interval = 60000, active }) {
  let timer, soon, checking, last = Promise.resolve(), stopped = false;
  const exclusive = (fn) => {
    const next = last.then(fn);
    last = next.catch(() => {});
    return next;
  };
  const tick = () => checking ??= exclusive(async () => {
    if (!stopped && active()) await check();
  }).catch(failed).finally(() => { checking = undefined; });
  function wake() {
    if (stopped || !active() || soon) return;
    soon = setTimeout(() => { soon = null; void tick(); }, 1200);
    soon.unref();
  }
  return {
    exclusive, tick, wake, stopped: () => stopped,
    start() { timer = setInterval(() => void tick(), interval); timer.unref(); wake(); },
    stop() { stopped = true; clearInterval(timer); clearTimeout(soon); return last; },
  };
}
