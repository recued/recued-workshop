/** Caddy as the app brings it, runs it and ends it. The one here is made up (test/helpers/named.mjs), and so are its makers and whoever gives certificates: nothing is fetched, and nothing goes on the internet. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer as createHttp, request } from 'node:http';
import { get } from 'node:https';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { connect } from 'node:tls';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CADDY, makeCaddy, unpacked } from '../app/server/caddy.mjs';
import { freeFrom, nobodyAt } from '../app/server/network.mjs';
import { freeOnes, made, makeCertificate, makeMakers, NAME, packed, portsOf } from './helpers/named.mjs';
import { isClosed } from './helpers/strangers.mjs';

const WINDOWS = process.platform === 'win32', HERE = `${process.platform}-${process.arch}`, [STAND_IN, BESIDE] = ['helpers/named.mjs', '../app/server/beside.mjs'].map((path) => fileURLToPath(new URL(path, import.meta.url))), PROGRAM = WINDOWS ? 'caddy.exe' : 'caddy';
const root = mkdtempSync(join(tmpdir(), 'shop-caddy-')), all = []; after(async () => { await Promise.all(all.map((one) => one.caddy.stop())); rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); }), until = async (is) => { for (let i = 0; !await is(); i += 1) { if (i > 1500) throw new Error('it never came'); await wait(10); } };
const why = async (task) => { try { await task; } catch (error) { return error.message === error.why ? error.why : [error.why, error.message]; } return assert.fail('it did not refuse'); };
let n = 0; const folderFor = () => { const folder = join(root, String(n += 1)); mkdirSync(folder); return folder; };
/** One for a test, with makers and somebody who gives certificates. `itself`: it runs the program that was fetched, and not this file in its place, which is quicker. Windows cannot run a program that is a few lines of text. `more`: what
 *  else it is made with. */
const make = ({ version = '2.0.0', folder = folderFor(), itself = false, more = {} } = {}) => {
  const its = made(version), makers = makeMakers(its.bytes), authority = join(folder, 'authority.json'), at = { folder, its, makers, logged: [], inside: join(folder, 'caddy', version), authority: (says) => writeFileSync(authority, JSON.stringify(says ?? makeCertificate(NAME))) }; at.authority();
  at.caddy = makeCaddy({ folder, caddy: { ...its.caddy, authority: pathToFileURL(authority).href }, get: makers.get, ...portsOf(), pauses: [20, 40], log: (line) => at.logged.push(line), ...(itself && !WINDOWS ? {} : { command: [process.execPath, STAND_IN] }), ...more });
  at.around = () => JSON.parse(readFileSync(join(folder, 'caddy', 'data', 'around.json'), 'utf8')); at.runs = (pid = at.around().pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }; all.push(at); return at;
};
/** Whether somebody who comes to a port gets as far as the certificate of the name, and where somebody is sent on to who forgot the https. */
const opens = ({ name, https }) => new Promise((done) => { const socket = connect({ port: https, host: '127.0.0.1', servername: name, rejectUnauthorized: false }, () => { socket.destroy(); done(true); }); socket.on('error', () => done(false)); });
const sentOn = ({ http }) => new Promise((done, fail) => { request({ port: http, host: '127.0.0.1', path: '/x?y=1', headers: { host: NAME }, agent: false }, (reply) => { reply.resume(); done([reply.statusCode, reply.headers.location]); }).once('error', fail).end(); });
const one = async (more = {}) => { const [https, http] = await freeOnes(2); return { name: NAME, port: 8791, https, http, ...more }; };

describe('fetching it', () => {
  it('⛔ there is one for every kind of computer the app runs on, all of one version, and each with its own sum', () => {
    assert.deepEqual(Object.keys(CADDY.files).sort(), ['darwin-arm64', 'darwin-x64', 'linux-arm', 'linux-arm64', 'linux-x64', 'win32-arm64', 'win32-x64']); assert.match(CADDY.version, /^\d+\.\d+\.\d+$/); const files = Object.entries(CADDY.files);
    for (const [kind, [name, size, sum]] of files) { assert.match(name, kind.startsWith('win32') ? /^windows_\w+\.zip$/ : /^(mac|linux)_\w+\.tar\.gz$/, kind); assert.match(sum, /^[0-9a-f]{64}$/, kind); assert.ok(size > 10_000_000 && size < 40_000_000, kind); }
    for (const i of [0, 1, 2]) assert.equal(new Set(files.map(([, of]) => of[i])).size, files.length, 'no two are the same'); assert.ok(CADDY.from.startsWith('https://') && CADDY.authority.startsWith('https://'));
    const none = makeCaddy({ folder: folderFor(), platform: 'sunos' }); assert.equal(none.can, false); assert.equal(make().caddy.can, true);
  });
  it('⛔ nothing of it is there before its sum is right, and then only the program and its license are', async () => {
    const at = make(), parts = []; assert.deepEqual([at.caddy.isHere(), at.caddy.isNewest()], [false, false]); at.makers.bytes = Buffer.from(at.its.bytes); at.makers.bytes[at.its.bytes.length - 9] ^= 1; assert.equal(await why(at.caddy.bring()), 'caddy_other'); assert.ok(!existsSync(join(at.folder, 'caddy')), 'nothing was written');
    at.makers.bytes = at.its.bytes; at.makers.asked.length = 0; await at.caddy.bring((part) => parts.push(part)); assert.deepEqual(at.makers.asked, [[`https://makers.example/download/v2.0.0/caddy_2.0.0_${process.platform}.${WINDOWS ? 'zip' : 'tar.gz'}`, undefined]]); assert.deepEqual([at.caddy.isHere(), at.caddy.isNewest()], [true, true]);
    assert.deepEqual(readdirSync(at.inside).sort(), ['LICENSE', PROGRAM]); assert.equal(readFileSync(join(at.inside, 'LICENSE'), 'utf8'), 'Apache License 2.0'); if (!WINDOWS) assert.equal(statSync(join(at.inside, PROGRAM)).mode & 0o777, 0o755);
    assert.equal(parts.length, 4); assert.ok(parts.every((part, i) => part > (parts[i - 1] ?? 0)), parts.join()); assert.equal(parts.at(-1), 1); await at.caddy.bring(); assert.equal(at.makers.asked.length, 1, 'it is here already');
  });
  it('⛔ goes on from where it broke off, also when nothing more comes, and starts over with one who cannot do that', async () => {
    const ranges = (at) => at.makers.asked.map(([, range]) => range), size = made('2.0.0').bytes.length, piece = Math.ceil(size / 4);
    for (const [does, asked] of [[['break'], [undefined, `bytes=${2 * piece}-`]], [['break', 'whole'], [undefined, `bytes=${2 * piece}-`]], [['silent'], [undefined, `bytes=${piece}-`]], [[503, 'break', 503], [undefined, undefined, `bytes=${2 * piece}-`, `bytes=${2 * piece}-`]]]) { const at = make({ more: { quiet: 60 } }); at.makers.does = [...does]; await at.caddy.bring(); assert.deepEqual(ranges(at), asked, does.join()); assert.ok(at.caddy.isNewest()); }
    const slow = make({ more: { quiet: 400 } }); slow.makers.does = ['slow']; await slow.caddy.bring(); assert.deepEqual(ranges(slow), [undefined], 'a slow line is no broken one');
  });
  it('⛔ takes no more than there should be, and gives up after the fourth time', async () => {
    const at = make(); at.makers.does = ['more']; assert.equal(await why(at.caddy.bring()), 'caddy_other'); assert.equal(at.makers.asked.length, 1);
    const none = make(); none.makers.does = [404, 404, 404, 404]; assert.deepEqual(await why(none.caddy.bring()), ['caddy_fetch', 'It answered 404.']); assert.equal(none.makers.asked.length, 4); none.makers.does = ['break', 'break', 'break', 'break']; assert.deepEqual(await why(none.caddy.bring()), ['caddy_fetch', 'other side closed']); assert.ok(!none.caddy.isHere());
  });
  it('stops at once when the app does', async () => { const at = make(), ends = new AbortController(); at.makers.does = ['silent']; setTimeout(() => ends.abort(), 30); const began = Date.now(); assert.equal((await why(at.caddy.bring(undefined, ends.signal)))[0], 'caddy_fetch'); assert.equal(at.makers.asked.length, 1); assert.ok(Date.now() - began < 3000); });
  it('⛔ one that was cut off while it was written is not there, and is fetched again', async () => { const at = make(); mkdirSync(at.inside, { recursive: true }); writeFileSync(join(at.inside, PROGRAM), 'half'); assert.equal(at.caddy.isHere(), false); await at.caddy.bring(); assert.ok(at.caddy.isHere()); assert.notEqual(readFileSync(join(at.inside, PROGRAM), 'utf8'), 'half'); });
  it('reads both kinds of file their makers pack', async () => {
    const files = { LICENSE: 'license\n', 'README.md': 'é'.repeat(700), caddy: Buffer.alloc(70_000, 7).toString('latin1'), empty: '' };
    for (const zip of [false, true]) assert.deepEqual(Object.fromEntries([...await unpacked(packed(files, zip), zip ? 'a.zip' : 'a.tar.gz')].map(([name, bytes]) => [name, bytes.toString('utf8')])), files);
  });
});

describe('running it', { concurrency: 4 }, () => {
  it('⛔ it is told exactly what the real one was tried with: one name, one place it leads to, and no door for anybody to change that', async () => {
    const at = make(), its = await one(); await at.caddy.bring(); await at.caddy.start(its); const file = join(at.folder, 'caddy', 'caddy.json'), told = () => JSON.parse(readFileSync(file, 'utf8')), base = join(at.folder, 'caddy'); assert.ok(isClosed(file));
    const { https_port: port } = told().apps.http; assert.ok(![its.https, its.http, its.port].includes(port)); const apps = {
      http: { https_port: port, grace_period: '3s', servers: { customers: { listen: [`127.0.0.1:${port}`], protocols: ['h1', 'h2'], automatic_https: { disable_redirects: true }, listener_wrappers: [{ wrapper: 'proxy_protocol', timeout: '5s', allow: ['127.0.0.1/32'] }, { wrapper: 'tls' }], routes: [{ match: [{ host: [NAME] }], handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: '127.0.0.1:8791' }] }], terminal: true }] } } },
      tls: { automation: { policies: [{ subjects: [NAME], issuers: [{ module: 'acme', ca: pathToFileURL(join(at.folder, 'authority.json')).href, challenges: { http: { disabled: true }, bind_host: '127.0.0.1' } }] }] } },
    };
    assert.deepEqual(told(), { admin: { disabled: true, config: { persist: false } }, logging: { logs: { default: { level: 'INFO', encoder: { format: 'json' } } } }, storage: { module: 'file_system', root: join(base, 'data') }, apps }); await at.caddy.stop();
  });
  it('⛔ it gets nothing of what the app was started with, and has no place to write to but its own', async () => {
    const at = make({ itself: true, more: { env: { ...process.env, SECRET: 'x', WORKSHOP_CONFIG: '/x', NODE_OPTIONS: '' } } }), base = join(at.folder, 'caddy'); await at.caddy.bring(); await at.caddy.start(await one()); const { env } = at.around();
    for (const name of ['SECRET', 'WORKSHOP_CONFIG', 'NODE_OPTIONS']) assert.ok(!(name in env), name); for (const name of ['HOME', 'USERPROFILE', 'XDG_DATA_HOME', 'XDG_CONFIG_HOME']) assert.equal(env[name], base, name); await at.caddy.stop();
    assert.deepEqual(readdirSync(base).sort(), ['2.0.0', 'caddy.json', 'caddy.log', 'data']); assert.match(readFileSync(join(base, 'caddy.log'), 'utf8'), /serving initial configuration/); assert.ok(isClosed(join(base, 'caddy.log')));
  });
  it('⛔ customers come to the app, at both ports, and get to it by name only; once it is ended, nobody gets in', async () => {
    const at = make(), its = await one(), without = { ...await one(), http: null }; await at.caddy.bring(); await at.caddy.start(its); await until(() => opens(its)); assert.equal(await opens({ ...its, name: 'other.example.com' }), false); assert.deepEqual(await sentOn(its), [308, `https://${NAME}/x?y=1`]);
    const inside = () => JSON.parse(readFileSync(join(at.folder, 'caddy', 'caddy.json'), 'utf8')).apps.http.https_port; await at.caddy.start(without); assert.ok(await opens(without)); assert.deepEqual(await Promise.all([its.https, its.http].map(nobodyAt)), [true, true]);
    const port = inside(); await at.caddy.stop(); assert.deepEqual(await Promise.all([without.https, port].map(nobodyAt)), [true, true]);
  });
  it('⛔ what is ended while it starts is not on afterwards, whenever that is', async () => {
    const at = make(), its = await one(); await at.caddy.bring(); for (const ms of [undefined, 0, 1, 3, 10, 40, 80]) { const up = at.caddy.start(its).then(() => 'up', (error) => error.why); if (ms !== undefined) await wait(ms); await at.caddy.stop(); const said = await up; assert.ok(['up', 'stopped', 'caddy_ended'].includes(said), said); assert.deepEqual(await Promise.all([its.https, its.http].map(nobodyAt)), [true, true], String(ms)); }
    await wait(100); assert.equal(at.caddy.trouble(), undefined); assert.deepEqual(at.logged, []); if (existsSync(join(at.folder, 'caddy', 'data', 'around.json'))) assert.ok(!at.runs()); const both = [at.caddy.start(its).catch(() => undefined), at.caddy.start(its)]; await Promise.all(both); assert.ok(at.runs()); await until(() => opens(its)); await at.caddy.stop();
  });
  it('⛔ nor is it when that is in the middle of looking for a port, or when both have just been opened', async () => {
    let go; const its = await one(), held = make({ more: { free: () => new Promise((done) => { go = done; }) } }); await held.caddy.bring(); const up = why(held.caddy.start(its)); await until(() => go); await held.caddy.stop(); go(...await freeOnes(1)); assert.equal(await up, 'stopped'); assert.deepEqual(await Promise.all([its.https, its.http].map(nobodyAt)), [true, true]); assert.ok(!existsSync(join(held.folder, 'caddy', 'caddy.json')));
    const late = make({ more: { entrance: { open: async () => { void late.caddy.stop(); }, close: async () => undefined } } }); await late.caddy.bring(); assert.equal(await why(late.caddy.start(its)), 'stopped'); await wait(150); assert.ok(!existsSync(join(late.folder, 'caddy', 'data')), 'it never ran');
  });
  it('one that had run for a while is started again at once, however often that was', async () => {
    const at = make({ more: { steady: 100, pauses: [10, 20_000] } }); await at.caddy.bring(); await at.caddy.start(await one()); for (let i = 0; i < 3; i += 1) { await wait(150); const { pid } = at.around(), began = Date.now(); process.kill(pid, 'SIGKILL'); await until(() => at.around().pid !== pid && at.caddy.trouble() === undefined); assert.ok(Date.now() - began < 10_000); } await at.caddy.stop();
  });
  it('takes a port inside that nobody has', async () => {
    const [port] = await freeOnes(1), other = createServer(); await new Promise((done) => { other.listen(port, '127.0.0.1', done); }); assert.equal(await freeFrom(port), port + 1); await new Promise((done) => { other.close(done); }); assert.equal(await freeFrom(port), port);
    // The one the app takes by itself.
    const at = make({ more: { free: undefined } }); await at.caddy.bring(); await at.caddy.start(await one()); const { https_port } = JSON.parse(readFileSync(join(at.folder, 'caddy', 'caddy.json'), 'utf8')).apps.http; assert.ok(https_port >= 8990 && https_port < 9090, String(https_port)); await at.caddy.stop();
  });
  it('⛔ who is being answered when it is ended still gets the rest, and nobody new comes in', { skip: WINDOWS }, async () => {
    const at = make(), its = await one(), answers = [], door = createHttp((_req, res) => { answers.push(res); res.write('one '); }); await new Promise((done) => { door.listen(0, '127.0.0.1', done); }); its.port = door.address().port; await at.caddy.bring(); await at.caddy.start(its); await until(() => opens(its));
    let heard = ''; const all = new Promise((done, fail) => { get({ host: '127.0.0.1', port: its.https, servername: NAME, headers: { host: NAME }, rejectUnauthorized: false, agent: false }, (reply) => { reply.on('data', (part) => { heard += part; }); reply.once('close', done); }).once('error', fail); }); await until(() => heard === 'one '); const ended = at.caddy.stop(); await wait(80); assert.equal(await opens(its), false); assert.ok(at.runs()); answers[0].end('two'); await all; assert.equal(heard, 'one two'); await ended; assert.ok(!at.runs()); door.close(); door.closeAllConnections();
  });
  it('⛔ it is over when the app is, however the app went', async () => {
    const at = make(), its = await one(); await at.caddy.bring(); await at.caddy.start(its); const { pid } = at.around(); assert.ok(at.runs(pid)); await at.caddy.stop(); assert.ok(!at.runs(pid)); await at.caddy.stop();
    // Another app, which is killed on the spot and can end nothing itself.
    const app = join(at.folder, 'app.mjs'), module = (path) => JSON.stringify(new URL(path, import.meta.url).href); writeFileSync(app, `import { makeCaddy } from ${module('../app/server/caddy.mjs')}; import { made, portsOf } from ${module('helpers/named.mjs')}; await makeCaddy({ ...portsOf(), folder: ${JSON.stringify(at.folder)}, caddy: { ...made('2.0.0').caddy, authority: ${JSON.stringify(pathToFileURL(join(at.folder, 'authority.json')).href)} }, command: [process.execPath, ${JSON.stringify(STAND_IN)}] }).start(${JSON.stringify(its)}); console.log('up'); setInterval(() => {}, 1000);`);
    const child = spawn(process.execPath, [app], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((done) => { child.stdout.once('data', done); }); const its_pid = at.around().pid; assert.notEqual(its_pid, pid); assert.ok(at.runs(its_pid)); child.kill('SIGKILL'); await until(() => !at.runs(its_pid));
  });
  it('⛔ a closed window or Ctrl+C, which every program in it hears, leaves nobody alone behind', { skip: WINDOWS }, async () => {
    const begin = async () => { const child = spawn(process.execPath, [BESIDE, process.execPath, '-e', 'console.log(process.pid); setInterval(() => {}, 1000);'], { stdio: ['pipe', 'pipe', 'inherit'] }), over = new Promise((done) => { child.once('exit', done); }), pid = Number(String(await new Promise((done) => { child.stdout.once('data', done); }))); return { child, over, pid, runs: () => { try { process.kill(pid, 0); return true; } catch { return false; } } }; };
    const first = await begin(); for (const signal of ['SIGHUP', 'SIGINT', 'SIGINT']) { first.child.kill(signal); await wait(60); assert.ok(first.runs() && first.child.exitCode === null && first.child.signalCode === null, signal); } first.child.stdin.end(); await first.over; assert.ok(!first.runs());
    const second = await begin(); second.child.kill('SIGTERM'); await second.over; assert.ok(!second.runs());
  });
  it('⛔ one that breaks off is started again, and says so; one that was ended is not', async () => {
    const at = make(), first = await one(); await at.caddy.bring(); await at.caddy.start(first); assert.equal(at.caddy.trouble(), undefined); const { pid } = at.around(); process.kill(pid, 'SIGKILL'); await until(() => at.around().pid !== pid && at.caddy.trouble() === undefined); assert.ok(at.runs()); assert.ok(await opens(first), 'it is at another port inside, and customers do not notice'); assert.deepEqual(at.logged.map((line) => line.split(':')[0]), ['Caddy ended, and is started again']);
    const last = at.around().pid; await at.caddy.stop(); await wait(120); assert.equal(at.around().pid, last); assert.ok(!at.runs()); assert.equal(at.logged.length, 1); assert.equal(at.caddy.trouble(), undefined);
  });
  it('⛔ says why it does not start, and goes on trying', async () => {
    const at = make(), its = await one(), other = createServer(); await at.caddy.bring(); await new Promise((done) => { other.listen(its.https, '127.0.0.1', done); }); assert.deepEqual(await why(at.caddy.start(its)), ['port_busy', String(its.https)]); assert.equal(at.caddy.trouble().why, 'port_busy'); assert.ok(!existsSync(join(at.folder, 'caddy', 'data')), 'without a way in, Caddy does not start, and asks for no certificate'); assert.ok(await nobodyAt(its.http));
    await new Promise((done) => { other.close(done); }); await until(() => existsSync(join(at.folder, 'caddy', 'data', 'around.json')) && at.caddy.trouble() === undefined); assert.ok(at.runs()); assert.match(at.logged[0], /^Nobody can come in, which is tried again: /); await at.caddy.stop();
    const said = async (line) => { const folder = folderFor(), file = join(folder, 'says.mjs'); writeFileSync(file, `process.stderr.write(${JSON.stringify(line)} + '\\n'); process.exit(1);`); const odd = make({ folder, more: { command: [process.execPath, file], pauses: [60_000] } }), told = await why(odd.caddy.start(await one())); await odd.caddy.stop(); return told; }, own = 'loading initial config: loading new config: http app module: start: listening on 127.0.0.1:8990: listen tcp 127.0.0.1:8990: bind: address already in use';
    assert.deepEqual(await Promise.all([JSON.stringify({ level: 'error', ts: 1, msg: own }), 'Error: something new', ''].map(said)), [['caddy_ended', own], ['caddy_ended', 'Error: something new'], 'caddy_ended']);
    assert.equal((await why(make({ more: { command: [join(root, 'nowhere')], pauses: [60_000] } }).caddy.start(its)))[0], 'caddy_ended');
  });
  it('⛔ the first no to a certificate is the last word, and each reason has its own', async () => {
    const urn = (kind, says) => `HTTP 400 urn:ietf:params:acme:error:${kind} - ${says}`, SAYS = [[urn('connection', '203.0.113.7: Timeout during connect (likely firewall problem)'), 'not_let_in'], [urn('unauthorized', 'Failed to connect to 203.0.113.7:443 for the tls-alpn-01 challenge'), 'not_let_in'], [urn('connection', '203.0.113.7: Error getting validation data'), 'not_let_in'], [urn('dns', 'DNS problem: NXDOMAIN looking up A for shop.example.com'), 'name_nowhere'],
      [urn('unauthorized', 'Cannot negotiate ALPN protocol "acme-tls/1" for tls-alpn-01 challenge'), 'other_there'], [urn('tls', 'remote error: tls: handshake failure'), 'other_there'], [urn('caa', 'CAA record for shop.example.com prevents issuance'), 'name_forbids'], [urn('rateLimited', 'too many failed authorizations (5) for "shop.example.com" in the last 1h0m0s'), 'too_often'],
      [urn('rejectedIdentifier', 'The ACME server refuses to issue a certificate for this domain name'), 'no_certificate'], ['performing request: Get "https://authority.example/directory": dial tcp: lookup authority.example: no such host', 'authority_silent']];
    await Promise.all(SAYS.map(async ([says, reason]) => {
      const at = make(), began = Date.now(); at.authority({ says }); await at.caddy.bring(); await at.caddy.start(await one()); assert.deepEqual(await why(at.caddy.certified(async () => false)), [reason, says.split(' - ')[1] ?? says], says); assert.ok(Date.now() - began < 20_000); assert.equal(at.caddy.trouble().why, reason); assert.deepEqual(at.logged, [`Caddy got no certificate: ${says}`]); await at.caddy.stop(); assert.equal(at.caddy.trouble(), undefined);
    }));
  });
  it('⛔ a no to one that is to be renewed is told while the old one is still good', async () => {
    const at = make(), its = await one(), says = 'HTTP 429 urn:ietf:params:acme:error:rateLimited - too many certificates (5) already issued'; await at.caddy.bring(); await at.caddy.start(its); await at.caddy.certified(async () => existsSync(join(at.folder, 'caddy', 'data', 'certificate.json'))); assert.equal(at.caddy.trouble(), undefined); at.authority({ renews: says });
    await at.caddy.start(its); await until(() => at.caddy.trouble() !== undefined); assert.deepEqual([at.caddy.trouble().why, at.logged], ['too_often', [`Caddy got no certificate: ${says}`]]); assert.ok(at.runs()); await at.caddy.stop();
  });
  it('waits for the certificate as long as it may take, and not after it was ended', async () => {
    const at = make(); await at.caddy.bring(); await at.caddy.start(await one()); let asked = 0; await at.caddy.certified(async () => (asked += 1) === 3); assert.equal(asked, 3); assert.equal(await why(at.caddy.certified(async () => false, 400)), 'certificate_late'); const waits = why(at.caddy.certified(async () => false)); await at.caddy.stop(); assert.equal(await waits, 'stopped');
  });
  it('⛔ an app that knows a newer one runs the one that is there until the newer has come, and then takes the old one away', async () => {
    // It was brought up to date twice, and what it knew in between never came to run.
    const old = make({ version: '2.9.0', itself: true }); await old.caddy.bring(); await make({ version: '2.10.0', folder: old.folder, itself: true }).caddy.bring(); const at = make({ version: '2.11.0', folder: old.folder, itself: true }), its = await one(), runs = () => at.around().version; assert.deepEqual([at.caddy.isHere(), at.caddy.isNewest()], [true, false]); await at.caddy.start(its); if (!WINDOWS) assert.equal(runs(), '2.10.0'); const { pid } = at.around();
    await at.caddy.bring(); assert.ok(at.caddy.isNewest()); assert.ok(at.runs(pid), 'the old one goes on meanwhile'); await at.caddy.start(its); if (!WINDOWS) assert.equal(runs(), '2.11.0'); assert.ok(!at.runs(pid)); at.caddy.tidy(); assert.deepEqual(readdirSync(join(at.folder, 'caddy')).sort(), ['2.11.0', 'caddy.json', 'caddy.log', 'data']); await at.caddy.stop();
  });
});
