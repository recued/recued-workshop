/** Whose program has the other end of a connection. What each computer prints about that is recorded from real ones (fixtures/connections.json), so
 *  all three are read here, on whichever this runs. The rest asks this very computer about programs of its own. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createSecure } from 'node:https';
import { connect, createServer } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import tls from 'node:tls';
import { WebSocket, fetch } from 'undici';
import { ASKS, exactly, heldBy, makeWay } from '../app/server/listener.mjs';
import { asStrangers } from './helpers/strangers.mjs';

const folder = mkdtempSync(join(tmpdir(), 'shop-ends-')); after(() => rmSync(folder, { recursive: true, force: true }));
const recorded = JSON.parse(readFileSync(new URL('./fixtures/connections.json', import.meta.url), 'utf8'));
/** The app's side of a connection, as the recording has it. */
const ends = ({ port, from }, address = '127.0.0.1', to = address) => ({ remoteAddress: to, remotePort: port, localAddress: address, localPort: from, destroyed: false });
let files = 0; const table = (text) => { const file = join(folder, `table-${(files += 1)}`); writeFileSync(file, text); return file; };
/** What a computer of each kind says about one recorded connection. `change` makes something else of what it prints. */
const SAYS = {
  linux: (one, change = (text) => text) => ({ platform: 'linux', uid: recorded.linux.uid, tables: [one.tcp, one.tcp6].map((text) => table(change(text))) }),
  darwin: (one, change = (text) => text) => ({ platform: 'darwin', uid: 501, ask: async () => change(one.lsof) }),
  win32: (one, change = (text) => text) => ({ platform: 'win32', uid: undefined, name: () => 'owner', ask: async (command) => change({ netstat: one.netstat, tasklist: one.tasklist, whoami: recorded.win32.whoami }[command], command) }),
};
const holds = (platform, name, change, more = {}) => { const one = recorded[platform][name]; return heldBy(ends(one, name === 'by_ipv6' ? '::1' : '127.0.0.1'), { pauses: [], ...SAYS[platform](one, change), ...more }); };

describe('what a computer says of a connection', () => {
  it('⛔ tells this account’s programs from another’s, on Linux, a Mac and Windows', async () => {
    const all = { linux: { ours: 'ours', every_address: 'ours', by_ipv6: 'ours', computer: 'ours', stranger: 'stranger', stranger_every_address: 'stranger', waits: 'not_yet' }, darwin: { ours: 'ours', every_address: 'ours', by_ipv6: 'ours', stranger: 'stranger', waits: 'not_yet' }, win32: { ours: 'ours', stranger: 'stranger' } };
    for (const [platform, cases] of Object.entries(all)) for (const [name, is] of Object.entries(cases)) assert.equal(await holds(platform, name), is, `${platform}, ${name}`);
  });
  it('⛔ who listens there does not say who has this one: that one is looked at', async () => {
    // Recued listens, and the connection was made a moment before, to a program that had its place until then.
    const { port, from } = recorded.linux.ours, hex = (n) => n.toString(16).toUpperCase(), taken = (text) => text.split('\n').map((row) => (row.includes(`0100007F:${hex(port)} 0100007F:${hex(from)} 01`) ? row.replace(' 1002 ', ' 1001 ') : row)).join('\n'); assert.equal(await holds('linux', 'ours', taken), 'stranger');
    const asked = [], other = (text, command, ...args) => { if (command === 'tasklist') asked.push(args); return text; }; const { netstat } = recorded.win32.ours, held = (row) => row.includes('ESTABLISHED') && row.trim().startsWith(`TCP    127.0.0.1:${recorded.win32.ours.port} `), split = netstat.split('\n').map((row) => (held(row) ? row.replace(/\d+(\r?)$/, '9999$1') : row)).join('\n'); assert.notEqual(split, netstat);
    const one = { ...recorded.win32.ours, netstat: split }, ask = async (command, ...args) => other({ netstat: one.netstat, tasklist: recorded.win32.stranger.tasklist, whoami: recorded.win32.whoami }[command], command, ...args);
    assert.equal(await heldBy(ends(one), { ...SAYS.win32(one), pauses: [], ask }), 'stranger'); assert.deepEqual(asked, [['/fi', 'PID eq 9999', '/fi', 'USERNAME eq shop-pc\\owner', '/fo', 'csv', '/nh']]);
    // Whatever a Mac keeps to itself is another account's, also while a program of this one listens at the same port of another address.
    assert.equal(await holds('darwin', 'stranger', (text) => `${text}f20\nn192.168.1.5:445\n`), 'stranger');
  });
  it('⛔ one that nobody has taken up is no answer, whichever account stands beside it', async () => {
    const { waits } = recorded.linux; assert.match(waits.tcp, / 1001 +0 0 /, 'this Linux names the one that listens'); assert.equal(await holds('linux', 'waits', (text) => text.replace(/ 1001( +0 0 )/, '    0$1')), 'not_yet', 'an older one names the computer');
    assert.equal(await holds('win32', 'ours', (text, command) => (command === 'netstat' ? text.replace(/(ESTABLISHED +)\d+(\r?\n)/, '$10$2') : text)), 'not_yet');
  });
  it('⛔ a computer that does not say is not one that says yes', async () => {
    for (const [platform, name] of [['linux', 'ours'], ['darwin', 'ours'], ['win32', 'ours']]) assert.equal(await holds(platform, name, () => ''), 'unknown', platform);
    assert.equal(await heldBy(ends(recorded.linux.ours), { platform: 'linux', uid: 1002, tables: [join(folder, 'none')], pauses: [] }), 'unknown'); assert.equal(await heldBy(ends(recorded.linux.ours), { platform: 'freebsd', uid: 1002, pauses: [] }), 'unknown');
    for (const silent of ['whoami', 'tasklist']) assert.equal(await holds('win32', 'ours', (text, command) => (command === silent ? '' : text)), 'unknown', silent); assert.equal(await holds('win32', 'ours', (text, command) => (command === 'whoami' ? 'b\uFFFDro\\owner\r\n' : text)), 'unknown', 'letters it cannot print');
    // Not even the app's own end is on the list: so it is not a list of these.
    assert.equal(await holds('darwin', 'stranger', () => 'p1\nf2\nn127.0.0.1:1->127.0.0.1:2\n'), 'unknown');
  });
  it('⛔ on Windows the number of a program that ended can be that of one that asks: it does not count', async () => {
    for (const program of ['tasklist.exe', 'NETSTAT.EXE', 'conhost.exe']) assert.equal(await holds('win32', 'ours', (text, command) => (command === 'tasklist' ? text.replace('node.exe', program) : text)), 'stranger', program);
    const { tasklist } = recorded.win32.ours; assert.equal(await holds('win32', 'ours', (text, command) => (command === 'tasklist' ? tasklist.replace(/","\d+"/, '","1"') : text)), 'stranger', 'another program than the one asked for');
  });
  it('on Windows it asks once what the account belongs to, and gives its name as it is and not as `whoami` prints it', async () => {
    const asked = [], one = recorded.win32.ours, known = {}, says = SAYS.win32(one), ask = async (command, ...args) => { asked.push([command, ...args].join(' ')); return command === 'whoami' ? 'shop-pc\\jos\uFFFD mu\uFFFDoz\r\n' : says.ask(command); };
    for (let i = 0; i < 2; i += 1) assert.equal(await heldBy(ends(one), { ...says, pauses: [], known, ask, name: () => 'José Muñoz' }), 'ours'); assert.equal(asked.filter((line) => line === 'whoami').length, 1); assert.ok(asked.filter((line) => line.startsWith('tasklist')).every((line) => line.includes('USERNAME eq shop-pc\\José Muñoz ')));
  });
  it('waits for a Recued that is busy, but not without end, and not for a connection that is over', async () => {
    const { waits } = recorded.darwin, busy = (times) => { let looks = 0; return { looks: () => looks, ask: async () => { looks += 1; return looks > times ? `${waits.lsof}f16\nn127.0.0.1:${waits.port}->127.0.0.1:${waits.from}\n` : waits.lsof; } }; }, says = { platform: 'darwin', uid: 501, pauses: [1, 1, 1] };
    const soon = busy(2); assert.equal(await heldBy(ends(waits), { ...says, ask: soon.ask }), 'ours'); assert.equal(soon.looks(), 3); const never = busy(100); assert.equal(await heldBy(ends(waits), { ...says, ask: never.ask }), 'not_yet'); assert.equal(never.looks(), 4);
    const over = ends(waits), cut = busy(100); assert.equal(await heldBy(over, { ...says, ask: async () => { over.destroyed = true; return cut.ask(); } }), 'not_yet'); assert.equal(cut.looks(), 1); assert.equal(await heldBy({ destroyed: true }, { ...says, ask: () => assert.fail('it has no ends any more') }), 'not_yet');
  });
  it('⛔ whatever address leads to this computer is looked at, and another computer is not', async () => {
    const no = { ask: () => assert.fail('nothing here knows'), platform: 'darwin' }; for (const to of ['192.168.1.9', '10.0.0.4']) assert.equal(await heldBy(ends(recorded.darwin.ours, '192.168.1.5', to), no), 'away', to); assert.equal(await heldBy(ends(recorded.darwin.ours, '2001:db8::5', '2001:db8::9'), no), 'away');
    // By the address it has on the network, and by another one for home.
    const at = (address, name) => heldBy(ends(recorded.darwin[name], address), { platform: 'darwin', uid: 501, pauses: [], ask: async () => recorded.darwin[name].lsof.replaceAll('127.0.0.1', address.includes(':') ? `[${address}]` : address) }); for (const address of ['192.168.1.5', '2001:db8::5']) assert.deepEqual([await at(address, 'ours'), await at(address, 'stranger')], ['ours', 'stranger'], address);
    const { port, from } = recorded.linux.stranger; assert.equal(await heldBy({ ...ends({ port, from }), remoteAddress: '127.0.0.2' }, { ...SAYS.linux(recorded.linux.stranger, (text) => text.replace(/^(\s+\d+: )0100007F(:1B5B 0100007F:[0-9A-F]{4} 01)/m, '$10200007F$2')), pauses: [] }), 'stranger');
    assert.deepEqual(['http://localhost:7717', 'http://LOCALHOST', 'http://localhost.example:1', 'https://localhost:7717'].map(exactly), ['http://127.0.0.1:7717', 'http://127.0.0.1', 'http://localhost.example:1', 'https://localhost:7717']);
  });
});

describe('the way to Recued', () => {
  /** A program on this computer that takes whatever comes, and what came. */
  const taking = async (task, { host = '127.0.0.1', answer = 'HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\nok' } = {}) => {
    const open = new Set(), came = { lines: 0, over: 0, text: '' }, server = createServer((socket) => { open.add(socket); came.lines += 1; socket.on('error', () => undefined); socket.on('close', () => { came.over += 1; }); socket.on('data', (bytes) => { came.text += bytes; if (came.text.includes('\r\n\r\n')) socket.end(answer); }); });
    await new Promise((done) => { server.listen(0, host, done); }); try { return await task(server.address().port, came); } finally { server.close(); for (const socket of open) socket.destroy(); }
  };
  const SECRET = { headers: { authorization: 'Bearer SECRET', connection: 'close' } }, why = (sent) => sent.then(async (reply) => `answered ${await reply.text()}`, ({ cause }) => cause.why ?? cause.code), soon = async (is) => { for (let i = 0; !is(); i += 1) { assert.ok(i < 400, 'it never came'); await new Promise((done) => { setTimeout(done, 5); }); } };
  // Only at addresses for home: a Mac asks its owner about a program that listens to the network.
  const HOMES = [['127.0.0.1', '127.0.0.1'], ...(Object.values(networkInterfaces()).flat().some((one) => one.address === '::1') ? [['::1', '[::1]']] : [])];
  it('leads to this account’s own programs', async () => { const way = makeWay(); for (const [host, name] of HOMES) await taking(async (port, came) => { assert.equal(await why(fetch(`http://${name}:${port}/`, { dispatcher: way, ...SECRET })), 'answered ok', host); assert.match(came.text, /Bearer SECRET/); }, { host }); });
  it('⛔ not one byte goes to a program of another account, neither from a call nor from a line that stays open', async () => {
    for (const [host, name] of HOMES) await taking(async (port, came) => {
      let opened = 0; const way = makeWay({ ...asStrangers(port), opened: () => { opened += 1; } }); assert.equal(await why(fetch(`http://${name}:${port}/`, { dispatcher: way, ...SECRET })), 'stranger', host);
      const line = new WebSocket(`ws://${name}:${port}/ws`, { protocols: ['recued.v1', 'bearer.SECRET'], dispatcher: way }); line.addEventListener('error', () => undefined); await new Promise((done) => { line.addEventListener('close', done); });
      await soon(() => came.over === 2); assert.deepEqual([came.lines, came.text, opened], [2, '', 0], 'and it lets go of both');
    }, { host });
  });
  it('⛔ nor to one that the computer does not say anything about, nor when asking it breaks', async () => taking(async (port, came) => {
    const broken = { platform: 'darwin', uid: 501, ask: () => Promise.reject(new Error('it broke')) }; for (const [i, who] of [{ platform: 'freebsd' }, broken].entries()) { assert.equal(await why(fetch(`http://127.0.0.1:${port}/`, { dispatcher: makeWay(who), ...SECRET })), 'unknown'); await soon(() => came.over === i + 1); assert.equal(came.text, ''); }
  }));
  it('where nobody listens, it says that', async () => { const port = await taking(async (at) => at); assert.equal(await why(fetch(`http://127.0.0.1:${port}/`, { dispatcher: makeWay(), ...SECRET })), 'ECONNREFUSED'); });
  it('⛔ on a Mac it asks about this account’s programs only, also when it could see everyone’s', { skip: process.platform !== 'darwin' }, async () => taking(async (port) => { assert.match(await ASKS.darwin(process.getuid(), port), new RegExp(`n127\\.0\\.0\\.1:${port}\\n`)); assert.equal(await ASKS.darwin(4_000_000, port), ''); }));
  it('on a Mac it asks about the program it knows, and about all of this account’s once that is not the one', { skip: process.platform !== 'darwin' }, async () => taking(async (port) => {
    const asked = [], way = makeWay({ ask: (...all) => { asked.push(all.slice(2)); return ASKS.darwin(...all); } }), again = () => why(fetch(`http://127.0.0.1:${port}/`, { dispatcher: way, ...SECRET })); for (let i = 0; i < 2; i += 1) assert.equal(await again(), 'answered ok'); const last = asked.at(-1); assert.deepEqual(last, ['-p', String(process.pid)]); assert.deepEqual(asked.slice(0, -1).filter((one) => one.length > 0), []);
    const known = { pid: '1' }, socket = connect({ port, host: '127.0.0.1' }); await new Promise((done) => { socket.once('connect', done); }); try { assert.equal(await heldBy(socket, { known }), 'ours'); assert.equal(known.pid, String(process.pid)); } finally { socket.destroy(); }
  }));
  const openssl = (() => { try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); return typeof tls.setDefaultCACertificates === 'function'; } catch { return false; } })();
  it('⛔ with https the certificate says who answers: one that nobody vouches for gets nothing, and the computer is not asked', { skip: !openssl }, async () => {
    const key = join(folder, 'key.pem'), cert = join(folder, 'cert.pem'); execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=shop', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
    const heard = [], server = createSecure({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => { heard.push(req.headers.authorization); res.end('ok'); }); await new Promise((done) => { server.listen(0, '127.0.0.1', done); }); const before = tls.getCACertificates('default');
    const ask = () => why(fetch(`https://127.0.0.1:${server.address().port}/`, { dispatcher: makeWay({ ask: () => assert.fail('asked'), tables: [], platform: 'darwin' }), ...SECRET }));
    try { assert.equal(await ask(), 'DEPTH_ZERO_SELF_SIGNED_CERT'); assert.deepEqual(heard, []); tls.setDefaultCACertificates([...before, readFileSync(cert, 'utf8')]); assert.equal(await ask(), 'answered ok'); assert.deepEqual(heard, ['Bearer SECRET']); } finally { tls.setDefaultCACertificates(before); server.closeAllConnections(); server.close(); }
  });
});
