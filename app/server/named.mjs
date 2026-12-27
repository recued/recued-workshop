/** An address with a name for the customers' page: a name from Recued, or one of the shop's own. Customers then come straight to this computer. Nobody stands on the way who
 *  could read what passes, and the router has to let them in.
 *
 *  Where Recued runs on this computer and holds the name, it opens the page under a path and keeps its own pages. For any other name the app brings Caddy
 *  (`caddy.mjs`) and asks the router itself (`router.mjs`). One press does all of it, and what does not work is taken back, so nothing stands half open. */
import { randomBytes } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { readFileSync } from 'node:fs';
import { request } from 'node:https';
import { networkInterfaces } from 'node:os';
import { isThisComputer } from './http.mjs';
import { addressHere, isHome, nobodyAt } from './network.mjs';
import { OwnerError, whyOf } from './owner.mjs';
import { makeSecrets } from './secrets.mjs';

const MINUTE = 60_000, ROUTER = 'network.auto_port_mapping', wait = (ms) => new Promise((done) => { setTimeout(done, ms).unref(); });
/** What was typed as a name the whole internet can know, or null. Names that only a shop's own network has are none. */
export const nameOf = (typed) => {
  try {
    const { hostname, port, pathname, search, hash, username } = new URL(`https://${String(typed ?? '').trim().replace(/^https?:\/\//i, '')}`), name = hostname.replace(/\.$/, '');
    return `${port}${search}${hash}${username}` === '' && pathname === '/' && /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(name) && !/\.(local|localhost|localdomain|lan|home|internal)$/.test(name) ? name : null;
  } catch { return null; }
};
/** Where a name leads now, or nothing when that cannot be told. On some computers a program answers every such question with an address it made up, from a range that is nobody's. */
const addressesOf = async (name) => {
  const names = new Resolver({ timeout: 2000, tries: 2 }), none = (error) => { if (['ENOTFOUND', 'ENODATA'].includes(error.code)) return []; throw error; };
  try { const all = (await Promise.all([names.resolve4(name).catch(none), names.resolve6(name).catch(none)])).flat(); return all.some((one) => /^198\.1[89]\./.test(one)) ? undefined : all; } catch { return undefined; }
};
/** The ports that take customers in on this computer. On Linux an ordinary account may not open the first thousand, so there the router leads to two others. Without the second
 *  one, a name typed without https:// opens nothing. */
export const portsHere = async ({ platform = process.platform, uid = process.getuid?.(), free = nobodyAt } = {}) => {
  let first = 0; if (platform === 'linux' && uid !== 0) try { first = Number(readFileSync('/proc/sys/net/ipv4/ip_unprivileged_port_start', 'utf8')); } catch { first = 1024; }
  const [https, http] = first <= 80 ? [443, 80] : [8443, 8080]; if (!await free(https)) throw new OwnerError('port_busy', String(https)); return { https, http: await free(http) ? http : null };
};
const pathOf = (word) => word ? `/reception/${word}` : '';
/** Opens the customers' page under its name, over https: at this computer itself, where neither the router nor the list of names is on the way, or out there as a phone does. Says
 *  whether the page is this app's, and whether the certificate is `good`, or `old`: some are good for months and some for days, and all are renewed with a third of that left. */
export const come = ({ name, port, word, host = '127.0.0.1', secret, trusts, ms = 5000 }) => new Promise((done) => {
  const n = randomBytes(12).toString('hex'), said = {}, asked = request({ host, port, servername: name, path: `${pathOf(word)}/here?n=${n}`, headers: { host: name }, agent: false, timeout: ms, ...(trusts ? { ca: trusts } : {}) }, (reply) => {
    const [from, to] = ['valid_from', 'valid_to'].map((is) => Date.parse(reply.socket.getPeerCertificate()[is])); said.certificate = (to - Date.now()) * 6 < to - from ? 'old' : 'good'; let text = ''; reply.setEncoding('utf8'); reply.on('data', (part) => { text += part; if (text.length > 1000) reply.destroy(); });
    reply.once('error', () => undefined); reply.once('close', () => { try { said.ours = JSON.parse(text).here === makeSecrets(secret).here('customer', n); } catch { /* another page */ } done(said); });
  });
  asked.once('timeout', () => asked.destroy()); asked.on('error', () => done(said)); asked.end();
});
const addressesHere = () => Object.values(networkInterfaces()).flat().map(({ address }) => address);
const urlOf = ({ name, port = 443, word }) => `https://${name}${port === 443 ? '' : `:${port}`}${pathOf(word)}`;

/** Keep an address that already leads here, even if a shorter one is free again. Leave every other program its word, also when it is off. */
const wordFor = (programs, port, base) => {
  const mine = programs.find((one) => one.port === port && ['shop', base].includes(one.word.replace(/-(?:[2-9]|[1-9]\d+)$/, ''))); if (mine) return mine.word;
  if (programs.length >= 20) throw new OwnerError('paths_full');
  const taken = new Set(programs.map(({ word }) => word)); let word = base; for (let n = 2; taken.has(word); n += 1) word = `${base}-${n}`; return word;
};
const call = (line, method, args = {}) => line.call(method, args).catch((error) => { throw error.why === 'unknown_method' ? new OwnerError('update_recued') : error; });
const paths = (line) => call(line, 'reception.program.list');
const reception = async (line) => (await call(line, 'exposure.get')).state.resolution.reception;
const setReception = (line, lan, on) => call(line, 'exposure.set_path_resolution', { path: 'reception', resolution: { lan, public: on } });

/** `save` keeps a change of the settings. What comes after `log` takes the place of this computer, its network and the internet in a test. */
export const makeNamed = ({ settings, save, pathWord = () => 'shop', caddy, router, log = () => {}, address = addressHere, addresses = addressesHere, leadsTo = addressesOf, ports = portsHere, trusts, open = come, system = process.platform, every = 10 * MINUTE, again = MINUTE }) => {
  const now = () => settings.current?.named, door = () => settings.current.customer_listen.port, at = (name, port, host, word) => open({ name, port, host, word, secret: settings.current.secret, trusts });
  const leads = ({ https, http }) => [[443, https], ...(http === null ? [] : [[80, http]])];
  const ends = new AbortController(), over = () => ends.signal.aborted;
  /** The work under way, for the page. The last plan, which the owner has read. The ports Caddy has, or null. What is wrong since, and how the certificate was last. */
  let work = null, planned = null, runs = null, failed, unled, certificate, timer, coming = null;
  const shut = async () => { runs = null; await Promise.all([caddy.stop(), router.leave()]); };

  /** Recued's own names, where Recued runs on this very computer: only there it can lead one to this app. In a container, “this computer” is the container, and then its address in
   *  the network is none of this one's. */
  const recuedHere = async (owner) => {
    if (!isThisComputer(new URL(settings.current.recued).hostname)) return undefined;
    const line = await owner(), ask = (method) => line.call(method).catch((error) => { if (error.why === 'silent') throw error; return {}; });
    const { urls = [] } = await ask('network.local_urls'), its = urls.filter(({ kind }) => kind === 'lan').map(({ url }) => new URL(url).hostname.replace(/^\[|\]$/g, '')); if (its.length > 0 && !its.some((one) => addresses().includes(one))) return undefined;
    return { line, ask, rows: (await ask('collection.hostname.list')).hostnames ?? [] };
  };
  const isGood = ({ enabled, ownership_status, cert_fingerprint }) => enabled && ownership_status === 'verified' && cert_fingerprint !== undefined;
  /** What is in the way before anything is done, as far as this computer can tell. The list of names may be an hour behind here, so it is the owner's word whether to go on. */
  const inTheWay = async (name, outside) => {
    const to = await leadsTo(name); if (to === undefined) return []; if (to.length === 0) return [{ why: 'leads_nowhere', say: outside }];
    const home = to.find((one) => isHome(one)); return home ? [{ why: 'leads_inside', say: home }] : outside !== undefined && !to.includes(outside) ? [{ why: 'leads_elsewhere', say: to[0], outside }] : [];
  };
  /** What would be done for a name, and what is in the way. Nothing is changed by asking. */
  const plan = async (owner, typed) => {
    planned = null; const name = nameOf(typed), { staff_url, recued } = settings.current; if (name === null) throw new OwnerError('not_a_name');
    const its = await recuedHere(owner), row = its?.rows.find(({ hostname }) => hostname === name);
    if (row?.program_port !== undefined) throw new OwnerError('name_program');
    if (row && isGood(row)) {
      const { programs, reception_public, public_port } = await paths(its.line), word = wordFor(programs, door(), pathWord()), says = await its.ask('network.port_mapping');
      const warns = says.cgnat ? [{ why: 'no_own_address' }] : await inTheWay(name);
      planned = { by: 'recued', name, word, port: public_port.port, opens: !reception_public, asks: says.enabled !== true };
      return { ...planned, url: urlOf(planned), warns };
    }
    if ([staff_url, recued].some((url) => new URL(url).hostname === name)) throw new OwnerError('name_in_use');
    if (row && /^recued_acme/.test(row.cert_source)) throw new OwnerError('name_waits'); if (!caddy.can) throw new OwnerError('no_caddy');
    const [to, its_router] = await Promise.all([runs ?? ports(), router.look().catch(() => undefined)]), { stands, outside } = its_router ?? {};
    planned = { by: 'caddy', name }; return { ...planned, caddy: { ...caddy.about, here: caddy.isNewest() }, system, to: { address: its_router?.from ?? await address(), ...to },
      // Without an address of the shop's own there is nothing a name could lead to.
      warns: stands === 'shared' ? [{ why: 'no_own_address' }] : [...(stands === undefined ? [{ why: 'router_silent' }] : stands === 'behind' ? [{ why: 'router_behind' }] : []), ...await inTheWay(name, stands === 'own' ? outside : undefined)] };
  };

  /** What Recued says its router did. It asks in the background, so its word may take a moment, and a no from before `since` is an old one. */
  const routerSays = async (line, since) => {
    for (let i = 0; ; i += 1) {
      const { outcome, cgnat, support, held_by, detail, unavailable, checked_at = 0 } = await line.call('network.port_mapping'), no = checked_at >= since && (unavailable !== undefined || ['unavailable', 'failed'].includes(outcome));
      if (cgnat) return new OwnerError('no_own_address'); if (['mapped', 'foreign_ok'].includes(outcome)) return undefined; if (['conflict', 'foreign_conflict'].includes(outcome)) return new OwnerError('router_taken', held_by);
      if (no || i >= 40 || over()) return outcome === 'failed' && support === 'enabled' ? new OwnerError('router_refuses', detail) : new OwnerError('router_silent'); await wait(500);
    }
  };
  /** Restore a path only while it still leads here. Somebody may have changed it since, even during the check. */
  const takeBack = async (line, word, before) => {
    const one = (await paths(line)).programs.find((row) => row.word === word); if (one?.port !== door()) return;
    if (!before) await call(line, 'reception.program.remove', { word });
    else if (!before.enabled && one.enabled) await call(line, 'reception.program.set', { word, port: before.port, enabled: false });
  };
  const keepAddress = (named) => { save({ named, customer_url: urlOf(named) }); return named; };
  /** One path at Recued's own name. The owner has agreed to the address and switches on the page they read. */
  const throughRecued = async (line, { name, word, port, opens, asks }, step) => {
    step('recued'); const was = now(), { hostname } = await call(line, 'collection.hostname.get', { hostname: name });
    if (hostname?.program_port !== undefined) throw new OwnerError('name_program');
    if (!hostname || !isGood(hostname)) throw new OwnerError('name_waits');
    const agreed = ({ programs, reception_public, public_port }, mayOpen) => {
      if (port !== public_port.port || word !== wordFor(programs, door(), pathWord()) || (!reception_public && !mayOpen)) throw new OwnerError('plan_changed');
      return programs.find((one) => one.word === word);
    };
    const current = await paths(line), switching = was?.by === 'caddy'; let before = agreed(current, opens), opened = false, sent = false, asked = 0;
    // Caddy had the port that Recued needs now.
    if (switching) await shut();
    try {
      if (!current.reception_public) {
        const switches = await reception(line);
        if (!switches.public) { opened = true; await setReception(line, switches.lan, true); }
      }
      // While the port was changing hands somebody could have taken the word.
      if (switching || !current.reception_public) before = agreed(await paths(line), false);
      sent = true;
      const result = await call(line, 'reception.program.set', { word, port: door(), enabled: true }), { listening, failure } = result.public_port;
      if (!result.reception_public || result.public_port.port !== port) throw new OwnerError('plan_changed');
      if (!listening) throw { port_in_use: new OwnerError('port_busy', String(port)), permission_denied: new OwnerError('port_denied', String(port)) }[failure] ?? new OwnerError('recued_port', String(port));
      // Straight to that path on this computer, without the router on the way.
      if (!(await at(name, port, undefined, word)).ours) throw new OwnerError('recued_apart');
      step('router'); if (!(await line.call('network.port_mapping')).enabled) {
        if (!asks) throw new OwnerError('plan_changed');
        asked = Date.now(); await line.call('server.setConfigField', { key: ROUTER, value: true });
      }
      const closed = await routerSays(line, asked); work.to = { address: await address(), outside: port, https: port, http: null }; if (closed) work.router = whyOf(closed); failed = undefined;
      if (over()) throw new OwnerError('stopped');
      return keepAddress({ by: 'recued', name, word, ...(port === 443 ? {} : { port }), ...(opened || was?.opened ? { opened: true } : {}), ...(closed ? { by_hand: work.to.address } : {}) });
    } catch (error) {
      // A change may have reached Recued even when its answer did not reach us. Try each part even if another fails.
      let left = false; const undo = async (back) => { try { await back(); } catch { left = true; } };
      if (sent) await undo(() => takeBack(line, word, before));
      if (opened) await undo(async () => { const switches = await reception(line); if (switches.public) await setReception(line, switches.lan, false); });
      if (asked) await undo(() => line.call('server.setConfigField', { key: ROUTER, value: false }));
      if (left) throw new OwnerError('check_reception'); throw error;
    }
  };
  /** Caddy opens it under any other name. Let's Encrypt comes to the name from the internet before it gives a certificate, so with one it is certain that customers get in. */
  const throughCaddy = async (name, step) => {
    const was = now(); step('bring'); await caddy.bring((part) => { work.part = part; }, ends.signal);
    try {
      await caddy.stop(); runs = await ports(); work.to = { address: await address(), ...runs };
      step('router'); const led = await router.lead(leads(runs), was?.led).catch((error) => { work.router = whyOf(error); });
      step('start'); await caddy.start({ name, port: door(), ...runs });
      step('certificate'); await caddy.certified(async () => { ({ certificate } = await at(name, runs.https)); return certificate !== undefined; });
      // The router let Let's Encrypt in, so somebody has set it, whatever it said to the app.
      if (!(await at(name, runs.https)).ours) throw new OwnerError('app'); work.router = undefined; failed = undefined; unled = undefined; return { by: 'caddy', name, ...(led ? { led } : { by_hand: work.to.address }) };
    } catch (error) { await shut(); throw error; }
  };
  const STEPS = { recued: ['recued', 'router', 'look'], caddy: ['bring', 'router', 'start', 'certificate', 'look'] };
  /** Does what the owner has read, in the background: to fetch something can take minutes. */
  const begin = async (owner, typed) => {
    if (work?.running) return; const plan = planned, { by, name } = plan ?? {}, was = now(); if (name === undefined || name !== nameOf(typed) || (was && was.name !== name)) throw new OwnerError('other');
    const line = by === 'recued' ? await owner() : undefined; if (work?.running) return; work = { running: true, by, name, steps: STEPS[by], at: STEPS[by][0], part: 0 };
    const step = (id) => { if (over()) throw new OwnerError('stopped'); work.at = id; };
    work.going = (async () => {
      try {
        const named = by === 'recued' ? await throughRecued(line, plan, step) : keepAddress(await throughCaddy(name, step)); keep();
        // Many routers do not let a computer inside come in by its own name. So a no here is no last word.
        step('look'); work.answers = (await at(name, named.port ?? 443, name, named.word)).ours === true; work.done = true;
      } catch (error) { if (!(error instanceof OwnerError)) log(`${name}: ${error?.stack ?? error}`); work.failed = whyOf(error); } finally { work.running = false; }
      // It was on before, and was only tried once more. Then it goes on as it was.
      if (work.failed && was && !over()) void start();
    })();
  };
  /** Reception and its port may still serve other pages. Only the app's path goes. */
  const off = async (owner) => {
    const one = now(); if (one === undefined || work?.running) return;
    if (one.by === 'recued') await takeBack(await owner(), one.word); else await shut();
    clearInterval(timer); failed = undefined; unled = undefined; certificate = undefined; work = null; save({ named: undefined, ...(settings.current.customer_url === urlOf(one) ? { customer_url: '' } : {}) });
  };

  /** Opens the page the way a customer's browser does, as far as this computer can, and sees how its certificate is. */
  const look = async () => {
    const one = now(); if (one === undefined || work?.running) return; const said = await at(one.name, one.by === 'recued' ? one.port : runs?.https, undefined, one.word); ({ certificate } = said);
    if (one.by === 'recued') { if (!said.ours && !failed) log(`Recued does not open the customers’ page at “${urlOf(one)}” any more.`); failed = said.ours ? undefined : new OwnerError('recued_apart'); }
  };
  /** Asks the router for another hour, wherever this computer is now. */
  const ask = async () => {
    const one = now(); if (one?.by !== 'caddy' || runs === null || work?.running) return; const mine = () => now() === one && !over();
    try { const led = await router.lead(leads(runs), one.led); if (unled) log('The router lets customers in again.'); unled = undefined; if (led !== one.led && mine()) save({ named: { by: 'caddy', name: one.name, led } }); } catch (error) { if (!unled && one.led) log(`The router does not lead customers here any more: ${error.message}`); unled = error; }
  };
  /** Where somebody has set the router by hand, it leads to the address this computer had then. */
  const moved = async () => { const { by_hand } = now() ?? {}, here = await address(); return by_hand && here !== null && here !== by_hand ? new OwnerError('router_old', by_hand) : undefined; };
  /** By the clock on the wall: a computer that has slept is not where it was, and the router's hour may be over. */
  const keep = () => {
    let last = Date.now(); clearInterval(timer);
    timer = setInterval(() => { if (Date.now() - last < every) return; last = Date.now(); void ask().then(look).catch((error) => log(String(error?.stack ?? error))); }, Math.min(every, MINUTE)); timer.unref();
  };
  const comeUp = async () => {
    const one = now(), stays = () => !over() && now()?.name === one.name; if (one?.by === 'recued') keep(); if (one?.by !== 'caddy') return;
    for (let free; free === undefined;) {
      try { if (!caddy.isHere()) await caddy.bring(undefined, ends.signal); free = await ports(); } catch (error) { if (!stays()) return; if (failed?.why !== error.why) log(`“${one.name}” is not open: ${error.message}`); failed = error; await wait(again); }
      // Meanwhile the owner may have turned it off, or on once more.
      if (!stays() || runs !== null || work?.running) return; if (free) { runs = free; failed = undefined; }
    }
    // The router first: a certificate that has to be renewed now needs the way in. A Caddy that does not start says why, and goes on trying by itself.
    const run = () => caddy.start({ name: one.name, port: door(), ...runs }).catch(() => undefined); keep(); await ask(); if (!stays() || runs === null) return; await run(); await look();
    // The app was brought up to date, and knows a newer one. The one that is here serves until that has come.
    if (!caddy.isNewest()) await caddy.bring(undefined, ends.signal).then(() => (stays() && runs !== null && !work?.running ? run() : undefined), (error) => log(`Caddy ${caddy.about.version} is not here yet: ${error.message}`)); if (caddy.isNewest()) caddy.tidy();
  };
  /** What was on is on again when the app starts. Nobody waits for that, and what does not work is tried again. */
  const start = () => { coming ??= comeUp().catch((error) => log(String(error?.stack ?? error))).finally(() => { coming = null; }); return coming; };
  /** What is wrong with what is on, or nothing. Where somebody leads the port by hand, a router that does not answer is nothing wrong. */
  const trouble = async () => failed ?? caddy.trouble() ?? (now().led ? unled : await moved()) ?? (certificate === 'old' ? new OwnerError('certificate_old') : undefined);
  const about = async () => {
    const one = now(); if (one === undefined) return undefined; const wrong = work?.running ? undefined : await trouble();
    return { by: one.by, name: one.name, url: urlOf(one), ...(one.opened ? { opened: true } : {}), ...(wrong ? { trouble: whyOf(wrong), to: { address: await address(), ...(runs ?? { outside: one.port, https: one.port ?? 443, http: null }) } } : {}) };
  };
  const shown = () => { if (work === null) return undefined; const { going, ...rest } = work; return rest; };
  /** What needs the owner's line to Recued may be under way when the page is closed. The line stays until it is through. */
  const settled = async () => { if (work?.running && work.by === 'recued') await work.going; };
  return {
    start, settled, pathWord, trusts,
    staffNames: async (owner) => {
      const here = await recuedHere(owner);
      if (!here) throw new OwnerError('staff_here');
      return { line: here.line, names: here.rows.filter((row) => isGood(row) && row.program_port === undefined).map(({ hostname }) => hostname) };
    },
    /** What is on, and how far the work is. */
    now: async () => ({ on: await about(), work: shown() }),
    /** Whether the app itself has to ask the router now and then. */
    asksRouter: () => now()?.by === 'caddy',
    stop: async () => { ends.abort(); clearInterval(timer); await caddy.stop(); await Promise.race([work?.going, wait(8000)]); await Promise.all([caddy.stop(), router.leave()]); },
    api: {
      /** What is on, how far the work is, and Recued's names to choose from. One that opens another program has no paths. Without Recued there are none to show, and somebody can still type one. */
      'GET /api/setup/name': async ({ owner, url }) => {
        if (url.searchParams.has('by_itself')) return { on: await about(), work: shown() };
        const [names] = await Promise.all([now() ? [] : recuedHere(owner).then((its) => (its?.rows ?? []).filter((row) => isGood(row) && row.program_port === undefined).map(({ hostname }) => hostname), () => []), ask().then(look)]); return { on: await about(), work: shown(), names };
      },
      'POST /api/setup/name': async ({ owner, body: { name } }) => ({ plan: await plan(owner, name) }),
      'POST /api/setup/name/on': async ({ owner, body: { name } }) => { await begin(owner, name); return {}; },
      'POST /api/setup/name/off': async ({ owner }) => { await off(owner); return {}; },
    },
  };
};
