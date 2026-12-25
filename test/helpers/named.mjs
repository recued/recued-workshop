#!/usr/bin/env node
/** What a customers' page with a name needs around it, made up for the tests: a Caddy, somebody who gives certificates, and a router. They say what the real ones do, in
 *  their own words (Caddy 2.11.9, MiniUPnPd 2.3.1), and all of it stays on this computer. Run as a program, this file is the Caddy. */
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createServer as createFront } from 'node:https';
import { createServer as createBare } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSecureContext } from 'node:tls';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateRawSync, gzipSync } from 'node:zlib';
import { makeCaddy } from '../../app/server/caddy.mjs';
import { DEFAULTS, readConfig, saver, writeConfig } from '../../app/server/config.mjs';
import { makeEntrance } from '../../app/server/entrance.mjs';
import { come, makeNamed } from '../../app/server/named.mjs';
import { nobodyAt } from '../../app/server/network.mjs';
import { OwnerError } from '../../app/server/owner.mjs';
import { makeRouter } from '../../app/server/router.mjs';
import { makeSecrets } from '../../app/server/secrets.mjs';

const ME = fileURLToPath(import.meta.url), HOUR = 3_600_000, DAY = 24 * HOUR, wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const listen = (server, port = 0) => new Promise((done, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', () => done(server.address().port)); });
const end = (server) => new Promise((done) => { server.closeAllConnections(); server.close(done); });
/** Ports that nobody has right now, for somebody who takes them in a moment. They are none of those that a computer gives out by itself, or another program could get one meanwhile, and each program that runs tests looks in a part of its own. */
const FIRST = 10_000 + (process.pid % 85) * 256; let next = Math.floor(Math.random() * 256);
export const freeOnes = async (count) => { const ports = []; for (let i = 0; ports.length < count; i += 1) { if (i > 1000) throw new Error('nothing is free'); const server = createServer(), port = FIRST + next; next = (next + 1) % 256; if (await listen(server, port).then(() => true, () => false)) { ports.push(port); await end(server); } } return ports; };

/** A certificate for a name that vouches for itself, so that no key has to lie in these files. A test trusts it by its `cert`. Each is called something of its own: of two that are called the same, only one is ever found. */
export const makeCertificate = (name, { from = Date.now() - HOUR, to = from + 90 * DAY } = {}) => {
  const der = (tag, ...parts) => { const body = Buffer.concat(parts.map((part) => Buffer.from(part))), size = body.length; return Buffer.concat([Buffer.from([tag, ...(size < 128 ? [size] : size < 256 ? [0x81, size] : [0x82, size >> 8, size & 255])]), body]); };
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }), algorithm = der(0x30, der(0x06, [0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02])), who = der(0x30, der(0x31, der(0x30, der(0x06, [0x55, 0x04, 0x03]), der(0x0c, Buffer.from(`${name} ${randomBytes(4).toString('hex')}`)))));
  const at = (time) => der(0x17, Buffer.from(`${new Date(time).toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`)), names = der(0xa3, der(0x30, der(0x30, der(0x06, [0x55, 0x1d, 0x11]), der(0x04, der(0x30, der(0x82, Buffer.from(name)))))));
  const says = der(0x30, der(0xa0, der(0x02, [2])), der(0x02, [1, ...randomBytes(8)]), algorithm, who, der(0x30, at(from), at(to)), who, publicKey.export({ type: 'spki', format: 'der' }), names), bytes = der(0x30, says, algorithm, der(0x03, [0], sign('sha256', says, privateKey)));
  return { cert: `-----BEGIN CERTIFICATE-----\n${bytes.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`, key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
};
/** Takes in whoever comes to a name over https, and passes them on: to the port that `to()` says, or nobody. `given()` is the certificate, once there is one, and `who` says where somebody comes from who was passed on already. */
const front = (name, given, to, who = (socket) => socket.remoteAddress) => { const server = createFront({ SNICallback: (asked, done) => { const one = asked === name ? given() : undefined; done(null, one && createSecureContext(one)); } }, (req, res) => {
  const { 'x-forwarded-for': _said, ...headers } = req.headers, port = to(req), nobody = () => { if (!res.headersSent) res.writeHead(502); res.end(); }; if (port === undefined) { res.end('another program'); return; }
  const on = request({ host: '127.0.0.1', port, path: req.url, method: req.method, headers: { ...headers, 'x-forwarded-for': who(req.socket).replace('::ffff:', '') } }, (reply) => { res.writeHead(reply.statusCode, reply.headers); reply.pipe(res); }); on.once('error', nobody); req.pipe(on); server.busy += 1; res.once('close', () => { server.busy -= 1; });
}); server.busy = 0; return server; };
/** The public port at a name, with a certificate the app can check. */
export const makeFront = async (name, to, given = makeCertificate(name)) => { const server = front(name, () => given, to), port = await listen(server); return { port, cert: given.cert, end: () => end(server) }; };

/** Reads the line in which somebody is announced (the PROXY protocol), and has `server` go on with what they say themselves. Who comes without one is nobody it knows. */
const announced = (server, from) => createBare((socket) => {
  let got = Buffer.alloc(0); socket.on('error', () => undefined); socket.on('data', function read(part) {
    got = Buffer.concat([got, part]); const ends = got.indexOf('\r\n'), who = /^PROXY TCP[46] (\S+) \S+ \d+ \d+\r\n/.exec(got.toString('latin1', 0, 110))?.[1]; if (who === undefined) { if (got.length > 110 || !'PROXY '.startsWith(got.toString('latin1', 0, 6))) socket.destroy(); return; }
    socket.off('data', read); socket.pause(); from.set(socket.remotePort, who); socket.unshift(got.subarray(ends + 2)); server.emit('connection', socket);
  });
});
/** A file that is there as a whole or not at all, also when somebody is killed while they write it. */
const put = (file, says) => { writeFileSync(`${file}~`, JSON.stringify(says)); renameSync(`${file}~`, file); };
/** The Caddy. Who gives certificates is a file here: what it holds is given, and with `says` it is a no. `renews` is the no to one that is to be renewed. */
const caddy = async ([does, flag, file]) => {
  if (does !== 'run' || flag !== '--config') throw new Error(`Error: unknown command ${does}`);
  const log = (level, msg, more = {}) => process.stderr.write(`${JSON.stringify({ level, ts: Date.now() / 1000, msg, ...more })}\n`), { storage: { root }, apps: { http: { https_port, servers: { customers: { listen: [here], listener_wrappers: [{ wrapper }], routes: [{ match: [{ host: [name] }], handle: [{ upstreams: [{ dial }] }] }] } } }, tls: { automation: { policies: [{ issuers: [{ ca }] }] } } } } = JSON.parse(readFileSync(file, 'utf8'));
  log('info', 'using config from file', { file }); mkdirSync(root, { recursive: true }); const kept = join(root, 'certificate.json'), has = () => (existsSync(kept) ? JSON.parse(readFileSync(kept, 'utf8')) : undefined); put(join(root, 'around.json'), { pid: process.pid, env: process.env, version: process.env.STAND_IN_VERSION });
  const from = new Map(); if (here !== `127.0.0.1:${https_port}` || wrapper !== 'proxy_protocol') throw new Error('Error: only this computer, and only who is announced');
  const its = front(name, has, () => Number(dial.split(':')[1]), (socket) => from.get(socket.remotePort) ?? ''); try { await listen(announced(its, from), https_port); } catch (error) { log('error', `loading initial config: loading new config: http app module: start: listening on ${here}: listen tcp ${here}: bind: ${error.code}`); process.exit(1); }
  log('info', 'serving initial configuration'); 
  // Asked to end, it still answers who has asked, for as long as it was told.
  process.once('SIGTERM', () => { const until = Date.now() + 3000, end = () => { if (its.busy > 0 && Date.now() < until) { setTimeout(end, 5); return; } log('info', 'shutdown complete', { signal: 'SIGTERM', exit_code: 0 }); process.exit(0); }; end(); });
  const { renews } = JSON.parse(readFileSync(new URL(ca), 'utf8')); if (renews && has()) log('error', 'could not get certificate from issuer', { logger: 'tls.renew', identifier: name, issuer: 'here', error: renews });
  for (let attempt = 1; has() === undefined; attempt += 1) {
    const { says: error, ...given } = JSON.parse(readFileSync(new URL(ca), 'utf8')), more = { logger: 'tls.obtain', identifier: name }; if (error === undefined) { put(kept, given); log('info', 'certificate obtained successfully', { ...more, issuer: 'here' }); return; }
    log('error', 'could not get certificate from issuer', { ...more, issuer: 'here', error }); log('error', 'will retry', { ...more, error: `[${name}] Obtain: [${name}] solving challenge: ${name}: [${name}] authorization failed: ${error} (ca=${ca})`, attempt, retrying_in: 60 }); await wait(60_000);
  }
};

/** What its makers pack: their license, their words, and the program. */
export const packed = (files, zip = false) => {
  const all = Object.entries(files).map(([name, text]) => [Buffer.from(name), Buffer.from(text)]); if (!zip) return gzipSync(Buffer.concat([...all.flatMap(([name, bytes]) => { const head = Buffer.alloc(512); name.copy(head); head.write(`${bytes.length.toString(8).padStart(11, '0')} `, 124, 'latin1'); head.write('        0', 148, 'latin1'); head.write(`${head.reduce((sum, one) => sum + one, 0).toString(8).padStart(6, '0')}\0`, 148, 'latin1'); return [head, bytes, Buffer.alloc((512 - bytes.length % 512) % 512)]; }), Buffer.alloc(1024)]));
  let at = 0; const list = [], pieces = all.flatMap(([name, bytes]) => {
    const small = deflateRawSync(bytes), own = Buffer.alloc(30), row = Buffer.alloc(46); own.writeUInt32LE(0x04034b50); own.writeUInt16LE(8, 8); for (const [i, one] of [crc32(bytes), small.length, bytes.length].entries()) { own.writeUInt32LE(one, 14 + 4 * i); row.writeUInt32LE(one, 16 + 4 * i); } own.writeUInt16LE(name.length, 26); own.writeUInt16LE(4, 28); row.writeUInt32LE(0x02014b50); row.writeUInt16LE(8, 10); row.writeUInt16LE(name.length, 28); row.writeUInt32LE(at, 42);
    // The two places can say different lengths for what stands between the name and the file.
    list.push(row, name); const piece = [own, name, Buffer.alloc(4), small]; at += piece.reduce((sum, one) => sum + one.length, 0); return piece;
  }), ends = Buffer.alloc(22); ends.writeUInt32LE(0x06054b50); ends.writeUInt16LE(all.length, 8); ends.writeUInt16LE(all.length, 10); ends.writeUInt32LE(list.reduce((sum, one) => sum + one.length, 0), 12); ends.writeUInt32LE(at, 16); return Buffer.concat([...pieces, ...list, ends]);
};
/** Somebody who has the file, in pieces, and can break off. `asked` is what was asked of them. `does`: `slow`, `break` after half of what is left, `whole` whatever part was asked for, `silent` after the first piece, `more` than there is, or a number such as 404. */
export const makeMakers = (bytes) => {
  const at = { asked: [], does: [], bytes }; at.get = async (url, { headers = {}, signal } = {}) => {
    const does = at.does.shift(), from = does === 'whole' ? 0 : Number(/bytes=(\d+)-/.exec(headers.range)?.[1] ?? 0), left = at.bytes.subarray(from); at.asked.push([url, headers.range]); if (typeof does === 'number') return { ok: false, status: does, body: [] };
    return { ok: true, status: from > 0 ? 206 : 200, body: (async function* pieces() {
      const size = Math.max(1, Math.ceil(left.length / 4)); for (let i = 0; i * size < left.length; i += 1) { if (does === 'break' && i === 2) throw new TypeError('terminated', { cause: new Error('other side closed') }); if (does === 'slow') { await wait(130); signal.throwIfAborted(); } if (does === 'silent' && i === 1) await new Promise((_done, fail) => { signal.addEventListener('abort', () => fail(signal.reason), { once: true }); }); yield left.subarray(i * size, (i + 1) * size); }
      if (does === 'more') for (;;) yield Buffer.alloc(1000);
    })() };
  }; return at;
};
/** The table of a version that is made up, for this computer: Windows gets a zip. Its program is this file. */
export const made = (version, zip = process.platform === 'win32') => {
  const files = { LICENSE: 'Apache License 2.0', 'README.md': 'Caddy', [zip ? 'caddy.exe' : 'caddy']: `#!/bin/sh\nSTAND_IN_VERSION=${version} exec "${process.execPath}" "${ME}" "$@"\n` }, bytes = packed(files, zip), sum = createHash('sha256').update(bytes).digest('hex');
  return { bytes, sum, caddy: { version, from: 'https://makers.example/download', authority: 'https://authority.example/directory', files: { [`${process.platform}-${process.arch}`]: [`${process.platform}.${zip ? 'zip' : 'tar.gz'}`, bytes.length, sum] } } };
};

/** A router. `led` is what it leads where, by its port outside. `is` changes it: what `kind` it calls itself, its address `outside`, `prefix` for one that writes its words with one, `forever` for one that leads only for good, `mute` for one that does not say what it
 *  leads, `none` for the number by which it says that it leads nothing, `no` for a number it always answers with, `page` for one that answers with a page for people, `silent` for one that does not answer at all. */
export const makeStandInRouter = async (is = {}) => {
  const at = { kind: 'WANIPConnection:2', outside: '203.0.113.7', prefix: '', led: new Map(), told: [], ...is }, held = new Set();
  const server = createServer(async (req, res) => {
    let text = ''; for await (const part of req) text += part; if (at.silent) { held.add(res); return; } const send = (status, says) => { res.writeHead(status, { 'content-type': 'text/xml; charset="utf-8"', connection: 'close' }); res.end(says); }, p = at.prefix;
    if (req.url === '/moved') { res.writeHead(302, { location: `${at.url}` }); res.end(); return; }
    if (req.method === 'GET') { send(200, `<?xml version="1.0"?>\n<${p}root xmlns="urn:schemas-upnp-org:device-1-0">${at.base ? `<${p}URLBase>${at.base}</${p}URLBase>` : ''}<${p}device>${[['Layer3Forwarding:1', '/ctl/L3F'], [at.kind, at.control ?? '/ctl/IPConn'], ['WANIPv6FirewallControl:1', '/ctl/IP6FCtl']].map(([kind, url]) => `<${p}service><${p}serviceType>urn:schemas-upnp-org:service:${kind}</${p}serviceType><${p}serviceId>x</${p}serviceId><${p}SCPDURL>/x.xml</${p}SCPDURL><${p}controlURL>${url}</${p}controlURL></${p}service>`).join('')}</${p}device></${p}root>${at.long ? ' '.repeat(300_000) : ''}`); return; }
    const [, kind, action] = /^"urn:schemas-upnp-org:service:(\S+)#(\w+)"$/.exec(req.headers.soapaction ?? '') ?? [], given = Object.fromEntries([...text.matchAll(/<(New\w+)>([^<]*)<\/\1>/g)].map(([, name, value]) => [name, value])), port = Number(given.NewExternalPort), one = at.led.get(port);
    const wrap = (says) => `<?xml version="1.0"?>\n<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body>${says}</s:Body></s:Envelope>\n`, yes = (values = {}) => send(200, wrap(`<u:${action}Response xmlns:u="urn:schemas-upnp-org:service:${kind}">${Object.entries(values).map(([name, value]) => `<${name}>${value}</${name}>`).join('')}</u:${action}Response>`));
    const no = (code, says) => send(500, wrap(`<s:Fault><faultcode>s:Client</faultcode><faultstring>UPnPError</faultstring><detail><UPnPError xmlns="urn:schemas-upnp-org:control-1-0"><errorCode>${code}</errorCode><errorDescription>${says}</errorDescription></UPnPError></detail></s:Fault>`));
    at.told.push(action === 'GetExternalIPAddress' ? action : `${action} ${port}`); if (at.page) { send(200, '<html><body>Please sign in</body></html>'); return; } if (kind !== at.kind) { no(401, 'Invalid Action'); return; } if (at.no) { no(at.no, 'Action not authorized'); return; }
    if (action === 'GetExternalIPAddress') { if (at.outside === undefined) no(501, 'Action Failed'); else yes({ NewExternalIPAddress: at.outside }); return; }
    if (action === 'GetSpecificPortMappingEntry') { if (at.mute) no(401, 'Invalid Action'); else if (one === undefined) no(at.none ?? 714, 'NoSuchEntryInArray'); else yes({ NewInternalPort: one.inside, NewInternalClient: one.to, NewEnabled: one.off ? 0 : 1, NewPortMappingDescription: one.name, NewLeaseDuration: one.for }); return; }
    if (action === 'DeletePortMapping') { at.led.delete(port); yes(); return; }
    if (one !== undefined && one.to !== given.NewInternalClient) { no(718, 'ConflictInMappingEntry'); return; } if (at.forever && given.NewLeaseDuration !== '0') { no(725, 'OnlyPermanentLeasesSupported'); return; }
    at.led.set(port, { to: given.NewInternalClient, inside: Number(given.NewInternalPort), name: given.NewPortMappingDescription, for: Number(given.NewLeaseDuration) }); yes();
  }), port = await listen(server); at.url = `http://127.0.0.1:${port}/rootDesc.xml`; at.moved = `http://127.0.0.1:${port}/moved`;
  /** Where each port leads now, in one line. */
  at.leads = () => [...at.led].map(([outside, one]) => `${outside} ${one.to}:${one.inside} ${one.name}`).sort(); at.end = async () => { for (const res of held) res.destroy(); await end(server); };
  /** The app's own side of it, for a computer at `here`. */
  at.router = (more = {}) => makeRouter({ address: async () => at.here ?? '192.168.1.5', search: async () => (at.gone ? [] : [at.url]), isInside: (host) => host === '127.0.0.1', ...more }); return at;
};

/** The ports of this computer, for a Caddy in a test: only it itself gets in, and nobody else is given the port inside. */
export const portsOf = () => ({ free: async () => (await freeOnes(1))[0], entrance: makeEntrance({ host: '127.0.0.1' }) });

const running = []; export const endNames = async () => { for (const one of running.splice(0)) await one.end(); };
export const NAME = 'shop.example.com', PRO = 'ada.recued.net', US = '192.168.1.5';
/** Recued keeps the root for itself. Only a check of the right path can find the app on this port. */
export const makeNames = async (names = [{ hostname: PRO }], { apart = false, way = {} } = {}) => {
  const all = names.map((one) => ({ enabled: true, ownership_status: 'verified', cert_source: 'recued_acme_tls_alpn', cert_fingerprint: 'f', ...one })), state = { lan: US, programs: [], ...way };
  const front = await makeFront(all[0].hostname, (req) => {
    const path = /^\/reception\/([^/]+)\//.exec(req.url); if (apart || !state.open || !path || all[0]?.program_port !== undefined) return undefined;
    req.url = req.url.slice(path[0].length - 1); return state.programs.find((one) => one.word === path[1] && one.enabled)?.port;
  });
  state.port ??= front.port; running.push(front); return { names: all, front, way: state };
};
/** What the app gets in place of the makers of Caddy, the authority, the router, the list of names and the internet. `at` says how all of those are, and can change while it runs. */
export const inPlace = (at, log) => ({
  caddy: makeCaddy({ folder: at.folder, caddy: { ...at.its.caddy, authority: pathToFileURL(join(at.folder, 'authority.json')).href }, get: (...all) => at.makers.get(...all), ...portsOf(), pauses: [20, 40], log, command: [process.execPath, ME] }), log,
  router: makeRouter({ address: async () => at.router.here ?? US, search: async () => (at.router.gone ? [] : [at.router.url]), isInside: (host) => host === '127.0.0.1' }), address: async () => at.router.here ?? US, addresses: () => ['127.0.0.1', US],
  leadsTo: async () => at.names, ports: async () => { if (at.taken) throw at.taken; if (!await nobodyAt(at.ports.https)) throw new OwnerError('port_busy', String(at.ports.https)); return at.ports; }, again: 30, trusts: [at.given.cert, ...(at.recued?.cert ? [at.recued.cert] : [])],
  // Nothing asks the internet for a name here. One that comes back in through the router finds the same page, and one that does not finds nobody.
  open: (one) => come({ ...one, ...(one.host === undefined ? {} : { host: '127.0.0.1', port: at.comesBack ? (one.word ? one.port : at.ports.https) : 1 }) }),
});
/** The way with a name, whole: the app's customers' door, and around it the Caddy, the router and the authority of this file. `config`: what the settings say. `more`: what else it is made with. `is` is what the router is, and `cert` how long the certificate is good. `within`: the setup whose page it stands on. Then the settings are those of that one. */
export const startNamed = async ({ within, config = {}, folder = within?.folder ?? mkdtempSync(join(tmpdir(), 'shop-named-')), is = {}, cert = {}, version = '2.0.0', recued, more = {} } = {}) => {
  // One that ran before has its certificate already.
  const file = join(folder, 'config.json'), kept = existsSync(file), has = join(folder, 'caddy', 'data', 'certificate.json'), at = { folder, file, logged: [], given: existsSync(has) ? JSON.parse(readFileSync(has, 'utf8')) : makeCertificate(NAME, cert), recued, names: ['203.0.113.7'], comesBack: false, taken: undefined, broken: false }, authority = join(folder, 'authority.json'); at.authority = (next) => writeFileSync(authority, JSON.stringify(next ?? at.given)); at.authority();
  const door = createServer((req, res) => { const url = new URL(req.url, 'http://x'); at.visitor = req.headers['x-forwarded-for']; res.end(at.broken ? 'another page' : url.pathname === '/here' ? JSON.stringify({ here: makeSecrets(settings.current.secret).here('customer', url.searchParams.get('n')) }) : 'the page'); }), doorPort = await listen(door), [https, http] = await freeOnes(2);
  if (!kept && !within) writeConfig({ ...DEFAULTS, recued: 'http://192.168.1.9:7717', staff_url: 'http://192.168.1.5:8790', customer_listen: { host: '127.0.0.1', port: doorPort }, ...config }, file); const settings = within?.settings ?? { current: { ...readConfig(file), customer_listen: { host: '127.0.0.1', port: doorPort } } }, its = made(version), log = (line) => at.logged.push(line);
  Object.assign(at, { settings, door: doorPort, ports: { https, http }, its, makers: makeMakers(its.bytes), router: await makeStandInRouter(is) }); const around = inPlace(at, log); at.caddy = around.caddy; at.named = makeNamed({ settings, save: saver(settings, file), ...around, ...more });
  const owner = async () => { if (recued === undefined) throw new Error('nobody asks Recued'); return recued.owner; };
  /** What the page asks. A refusal comes back as `[why, what it says]`. */
  at.ask = async (path = '', body, by_itself = false) => { try { return await at.named.api[`${body === undefined ? 'GET' : 'POST'} /api/setup/name${path}`]({ owner, body, url: new URL(`http://x/${by_itself ? '?by_itself' : ''}`) }); } catch (error) { if (error.why === undefined) throw error; return [error.why, error.message]; } };
  at.done = async () => { for (;;) { const said = await at.ask('', undefined, true); if (!said.work?.running) return said; await wait(5); } };
  at.on = async (name = NAME) => { const { plan } = await at.ask('', { name }); assertPlan(plan); await at.ask('/on', { name }); return at.done(); };
  /** What the Caddy that runs was given, or was last. */
  at.around = () => JSON.parse(readFileSync(join(folder, 'caddy', 'data', 'around.json'), 'utf8')); at.runs = () => { try { process.kill(at.around().pid, 0); return true; } catch { return false; } };
  at.end = async ({ keep = false } = {}) => { await at.named.stop(); await Promise.all([end(door), at.router.end()]); if (!keep && !within) rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }; running.push(at); return at;
};
const assertPlan = (plan) => { if (plan === undefined) throw new Error('it made no plan'); };

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(ME)) await caddy(process.argv.slice(2));
