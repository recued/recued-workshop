/** Remote staff use the same app and roles as on site. The only public listener
 * belongs to Recued. A separate, mutually authenticated loopback connection
 * never grants access to local setup, key sign-in or Recued's file callback. */
import { randomBytes } from 'node:crypto';
import { createServer, get } from 'node:https';
import QRCode from 'qrcode';
import { handler, json, jsonOf } from './http.mjs';
import { OwnerError } from './owner.mjs';
import { makeSecrets, same } from './secrets.mjs';

const id = () => randomBytes(16).toString('hex');
const YEAR = 365 * 86400_000;
const missing = (req, res) => { req.resume(); res.writeHead(404); res.end(); };
const address = ({ hostname, public_port, word }) => `https://${hostname}${public_port === 443 ? '' : ':' + public_port}/staff/${word}`;
const identity = ({ hostname, word, id: installation }) => ({ hostname, word, id: installation });
const call = (line, action, args) => line.call('reception.staff.' + action, args).catch((error) => {
  if (error.why === 'unknown_method') throw new OwnerError('update_recued');
  throw error;
});

/** Test the exact public path and the certificate locally, including the
 * return trip into this running installation. No staff login is issued. */
const checkPath = (binding, challenge, trusts) => new Promise((done) => {
  const url = new URL(address(binding));
  const req = get({ host: '127.0.0.1', port: binding.public_port, servername: binding.hostname,
    headers: { host: url.host }, path: url.pathname + '/?pair=' + challenge, agent: false,
    signal: AbortSignal.timeout(5000), ...(trusts ? { ca: trusts } : {}) }, (res) => {
    let text = '';
    res.setEncoding('utf8');
    res.on('data', (chunk) => { text += chunk; if (text.length > 200) res.destroy(); });
    res.on('close', () => done(res.complete && res.statusCode === 200 && same(text, makeSecrets(binding.secret).here('staff', challenge))));
  });
  req.on('error', () => done(false));
});

/** Only the random reference reaches the address bar on the server. The
 * single-use proof stays in the fragment until the browser posts it. */
const pairingPage = (res) => {
  const nonce = randomBytes(18).toString('base64');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
    'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` });
  res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Open Workshop</title><p>Connecting this phone…</p><script nonce="${nonce}">
    const proof = location.hash.slice(1), target = location.pathname + location.search;
    history.replaceState(null, '', location.pathname);
    fetch(target, {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({proof})})
      .then(r => r.json()).then(result => {
        if (!result.ok) throw Error();
        // Changing only the name fragment leaves this pairing page in place.
        history.replaceState(null, '', location.pathname + (result.name ? '#name=' + encodeURIComponent(result.name) : ''));
        location.reload();
      }).catch(() => document.querySelector('p').textContent = 'This code did not work. Ask for a new remote code.');
    </script></html>`);
};

export const makeRemote = ({ settings, save, named, standIns, now = Date.now, log = () => {}, trusts }) => {
  const saved = () => settings.current?.remote;
  const streams = new Map();
  let active, server, app, shop, grant, probe;
  const good = (one) => one.until > now() && settings.current.people?.some((person) => person.contract_id === one.contract_id);
  const devices = () => (saved()?.devices ?? []).filter(good);
  const listed = () => devices().map(({ name, id, since }) => ({ name, id, since }));
  const registered = (key) => devices().some((device) => device.id === key);
  const forget = (where) => {
    if (!saved()) return;
    const kept = devices().filter((one) => !where(one));
    save({ remote: { ...saved(), devices: kept } });
    for (const [res, key] of streams) if (!registered(key)) { res.end('event: out\ndata: {}\n\n'); streams.delete(res); }
  };
  const available = (one) => one && active && one.binding === active && now() < one.until && standIns.isGood(one.standIn);
  const issue = async (device) => {
    if (!active || !device || device.as === 'wall' || !standIns.isGood(device.standIn)) throw new OwnerError('staff_code');
    const person = settings.current.people.find((p) => p.name === device.name);
    if (!person) throw new OwnerError('staff_code');
    const one = { binding: active, id: id(), proof: randomBytes(32).toString('base64url'),
      name: person.name, contract_id: person.contract_id, as: device.as, standIn: device.standIn, until: now() + 15 * 60_000 };
    grant = one;
    const link = address(active) + '/?pair=' + one.id + '#' + one.proof;
    return { link, svg: await QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) };
  };
  const pair = async (req, res, ref) => {
    const one = grant;
    if (!available(one) || ref !== one.id) return missing(req, res);
    if (req.method === 'GET') return pairingPage(res);
    if (req.method !== 'POST') return missing(req, res);
    const { proof } = await jsonOf(req, 500);
    if (typeof proof !== 'string' || !same(proof, one.proof) || grant !== one || !available(one)) return missing(req, res);
    const key = standIns.keyOf(one.standIn);
    const read = await shop.who(key, { newest: true, strict: true });
    if (!read.ok || grant !== one || !available(one)) return missing(req, res);
    grant = undefined;
    const device = { id: id(), contract_id: one.contract_id, name: one.name, since: now(), until: now() + YEAR };
    if (!good(device)) return missing(req, res);
    const token = active.secrets.seal({ id: device.id, key, as: one.as });
    save({ remote: { ...saved(), devices: [...devices(), device] } });
    return json(res, 200, { ok: true, name: one.name === 'Owner' ? '' : one.name }, { 'x-workshop-device': token });
  };

  const serve = async (req, res, url) => {
    const binding = active;
    if (!binding || req.headers.host !== binding.host || (req.method !== 'GET' && req.method !== 'HEAD'
      && req.headers.origin !== 'https://' + binding.host)) return missing(req, res);
    const ref = url.pathname === '/' && url.searchParams.get('pair');
    if (ref && ref === probe && req.method === 'GET') { res.end(binding.secrets.here('staff', ref)); return; }
    if (saved()?.id !== binding.id || saved().off) return missing(req, res);
    if (ref) return pair(req, res, ref);
    const session = binding.secrets.unseal(req.headers['x-workshop-device'] ?? '');
    if (!session || !registered(session.id)) return missing(req, res);
    const path = url.pathname;
    if (!(app.files.has(path) || /^\/p\//.test(path)
      || /^\/api\/(?:me|look|run|customers|live|offer|follow|draft|album|operations|training|pricing|documents|shortlist|companies|prospects|register\/(?:export|automations|migration|search)|picture(?:\/[^/]+){1,2})$/.test(path))) return missing(req, res);
    // The static shell cannot change state. Check Recued afresh before staff
    // data, including media, downloads and a live subscription.
    if (path === '/' || !app.files.has(path)) {
      const read = await shop.who(session.key, { newest: true, strict: true });
      if (active !== binding || !registered(session.id)) return missing(req, res);
      if (!read.ok) {
        if (read.why !== 'out') return json(res, 503, { ok: false, why: read.why });
        forget((entry) => entry.id === session.id);
        return missing(req, res);
      }
      req.workshopStaff = { ...session, person: read.person };
    }
    if (path === '/api/live') {
      streams.set(res, session.id);
      res.once('close', () => streams.delete(res));
    }
    return app.route(req, res, url);
  };
  const listen = async (port) => {
    const local = createServer({
      ciphers: 'PSK-AES256-GCM-SHA384', minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2',
      pskCallback: (_, who) => active && who === 'workshop' ? Buffer.from(active.secret, 'hex') : null,
    }, handler(serve, log));
    await new Promise((done, fail) => { local.once('error', fail); local.listen(port, '127.0.0.1', done); });
    server = local;
    return local.address().port;
  };
  const close = async () => {
    active = undefined; grant = undefined; probe = undefined;
    const old = server;
    server = undefined;
    if (old) await new Promise((done) => { old.close(done); old.closeAllConnections(); });
  };
  const activate = (row) => { active = { ...row, host: new URL(address(row)).host, secrets: makeSecrets(row.secret) }; };
  const check = async () => {
    if (!active) return false;
    probe = id();
    try { return await checkPath(active, probe, trusts); } finally { probe = undefined; }
  };
  const choices = async (owner) => {
    if (!app || !named?.staffNames) throw new OwnerError('staff_here');
    const { line, names } = await named.staffNames(owner);
    if (!names.length) return { choices: [] };
    const { programs, public_port } = await call(line, 'list', {});
    const word = named.pathWord();
    return { line, choices: names.map((hostname) => {
      const row = { hostname, word, public_port: public_port.port };
      return { ...row, url: address(row), taken: programs.some((one) => one.hostname === hostname && one.word === word) };
    }) };
  };
  const remove = async (owner) => {
    const row = saved();
    if (!row) return;
    save({ remote: { ...identity(row), off: true } });
    await close();
    try {
      await call(await owner(), 'remove', identity(row));
      save({ remote: undefined });
    } catch { throw new OwnerError('staff_cleanup'); }
  };
  const enable = async (owner, body) => {
    if (saved()) throw new OwnerError('plan_changed');
    const { choices: current, line } = await choices(owner);
    const choice = current.find((one) => !one.taken && one.url === body.url);
    if (!choice) throw new OwnerError('plan_changed');
    const { hostname, word, public_port } = choice;
    const row = { hostname, word, public_port, id: id() };
    // The removal receipt survives a closed connection, crash or failed save.
    save({ remote: { ...identity(row), off: true } });
    try {
      row.port = await listen(0);
      const result = await call(line, 'set', row);
      if (result.public_port?.port !== public_port || !result.public_port.listening || !/^[a-f0-9]{64}$/.test(result.secret)) throw new OwnerError('staff_unavailable');
      row.secret = result.secret;
      activate(row);
      if (!await check()) throw new OwnerError('staff_unavailable');
      save({ remote: { ...row, devices: [] } });
    } catch (error) {
      await remove(owner);
      throw error instanceof OwnerError ? error : new OwnerError('staff_unavailable');
    }
  };
  return {
    start: async (runtime, team) => {
      app = runtime; shop = team;
      const row = saved();
      if (!row || row.off) return;
      try { await listen(row.port); activate(row); }
      catch { log('Remote staff access could not start. Check it in Workshop setup.'); }
    },
    stop: close, check, issue, cancel: () => { grant = undefined; },
    revoke: (contract) => {
      if (grant?.contract_id === contract) grant = undefined;
      if (saved()?.devices?.some((one) => one.contract_id === contract)) forget((entry) => entry.contract_id === contract);
    },
    state: () => !saved() ? {} : saved().off ? { cleanup: true } : { url: address(saved()), running: !!active,
      devices: listed() },
    api: {
      'GET /api/setup/remote': async ({ owner }) => saved() ? { connected: await check(), devices: listed() } : { choices: (await choices(owner)).choices },
      'POST /api/setup/remote/on': async ({ owner, body }) => { await enable(owner, body); return {}; },
      'POST /api/setup/remote/off': async ({ owner }) => { await remove(owner); return {}; },
      'POST /api/setup/remote/revoke': async ({ body }) => {
        if (!registered(body.id)) throw new OwnerError('plan_changed');
        forget((entry) => entry.id === body.id);
        return {};
      },
    },
  };
};
