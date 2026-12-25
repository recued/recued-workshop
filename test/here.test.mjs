/** What the setup finds out by itself: who is in the shop, the address phones reach this computer at, and the Recued on it. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { addressHere, isInside, isNear } from '../app/server/network.mjs';
import { pairOwner } from '../app/server/owner.mjs';
import { codeFrom, findRecued } from '../app/server/recued.mjs';
import { asStrangers } from './helpers/strangers.mjs';

const home = mkdtempSync(join(tmpdir(), 'shop-here-')); after(() => rmSync(home, { recursive: true, force: true }));

describe('the shop’s network', () => {
  it('⛔ takes this computer and private networks for the shop, and nothing else', () => {
    for (const near of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '10.1.2.3', '172.16.0.9', '172.31.255.1', '192.168.1.44', '::ffff:192.168.1.44', '169.254.3.4', '100.100.20.3', 'fe80::1c2:3ff%en0', 'fd12:3456::1']) assert.equal(isNear(near), true, near);
    for (const far of ['8.8.8.8', '172.32.0.1', '192.169.0.1', '100.128.0.1', '11.0.0.1', '::ffff:8.8.8.8', '2001:db8::1', '', undefined, 'nonsense']) assert.equal(isNear(far), false, String(far));
  });
  it('⛔ what passes on a request from far away does not make it near', () => {
    const asks = (remoteAddress, named) => isInside({ socket: { remoteAddress }, headers: named === undefined ? {} : { 'x-forwarded-for': named } });
    for (const [from, named] of [['127.0.0.1'], ['127.0.0.1', ''], ['127.0.0.1', '192.168.1.9'], ['::ffff:127.0.0.1', '100.100.20.3'], ['192.168.1.2', 'fd12:3456::1, 10.0.0.4']]) assert.equal(asks(from, named), true, `${from} for ${named}`);
    for (const [from, named] of [['203.0.113.7'], ['203.0.113.7', '192.168.1.9'], ['127.0.0.1', '203.0.113.7'], ['127.0.0.1', '192.168.1.9, 203.0.113.7'], ['192.168.1.2', '203.0.113.7,192.168.1.3'], ['127.0.0.1', 'unknown'], ['127.0.0.1', '2001:db8::1'], [undefined, '10.0.0.4'], [undefined]]) assert.equal(asks(from, named), false, `${from} for ${named}`);
  });
  const on = (address, more = {}) => ({ address, family: 'IPv4', internal: false, ...more });
  it('finds the address phones can use, and passes over what programs made for themselves', async () => {
    const all = { lo0: [on('127.0.0.1', { internal: true })], docker0: [on('172.17.0.1')], utun4: [on('10.8.0.2')], en5: [on('192.168.7.2')], en0: [on('fe80::1', { family: 'IPv6' }), on('192.168.1.5')] };
    assert.equal(await addressHere(all, async () => '192.168.1.5'), '192.168.1.5'); assert.equal(await addressHere(all, async () => '10.8.0.2'), '192.168.7.2', 'while a VPN is on'); assert.equal(await addressHere(all, async () => undefined), '192.168.7.2');
    assert.equal(await addressHere({ lo0: all.lo0 }, async () => undefined), null); assert.equal(await addressHere({ en0: [on('203.0.113.9')] }, async () => '203.0.113.9'), null, 'a computer that is itself on the internet');
  });
});

describe('the Recued on this computer', () => {
  /** A command that prints what `recued pair` prints, or fails as it does. */
  const command = (name, script) => { const folder = join(home, name); mkdirSync(folder, { recursive: true }); const path = join(folder, 'recued'); writeFileSync(path, `#!/bin/sh\n${script}\n`); chmodSync(path, 0o755); return path; };
  const says = (port) => `Pairing code: AB12-CD34 (TTL 15 min)\\n\\nOpen one of these:\\n  http://127.0.0.1:${port}   this machine\\n  http://192.168.1.5:${port}   your network`, SAYS = says(7720);
  /** A program that listens on this computer, and what it was asked. */
  const listening = async (task, answer = (_req, res) => res.end()) => { const asked = [], server = createServer((req, res) => { asked.push(`${req.method} ${req.url}`); answer(req, res); }); await new Promise((done) => { server.listen(0, '127.0.0.1', done); }); try { return await task(server.address().port, asked); } finally { server.closeAllConnections(); await new Promise((done) => { server.close(done); }); } };
  // Windows runs no such script, and any file there can be run.
  const script = { skip: process.platform === 'win32' };
  it('is found on the path first, then where its installer puts it, and only when it can be run', script, () => {
    const one = command('one', ':'), own = command('.local/bin', ':'), dead = join(home, 'dead'); mkdirSync(dead); writeFileSync(join(dead, 'recued'), 'not a program', { mode: 0o644 });
    assert.equal(findRecued({ env: { PATH: `${dead}::${join(home, 'one')}` }, home, windows: false }), one); assert.equal(findRecued({ env: { PATH: dead }, home, windows: false }), own);
    const there = findRecued({ env: {}, home: join(home, 'nobody'), windows: false }); assert.ok(there === null || there === '/usr/local/bin/recued');
  });
  it('is found on Windows by its name there, on the path or where its installer puts it', () => {
    const at = (...folders) => { const folder = join(home, ...folders); mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, 'recued.exe'), '', { mode: 0o755 }); return join(folder, 'recued.exe'); }, own = at('local', 'recued', 'bin'), first = at('two');
    assert.equal(findRecued({ env: { Path: join(home, 'two'), LOCALAPPDATA: join(home, 'local') }, home, windows: true }), first); assert.equal(findRecued({ env: { Path: '', LOCALAPPDATA: join(home, 'local') }, home, windows: true }), own);
  });
  it('gives a code and its own address', script, async () => {
    assert.deepEqual(await codeFrom(command('good', `[ "$1 $2" = "pair --no-url-prefill" ] && printf '${SAYS}\\n'`)), { code: 'AB12-CD34', url: 'http://127.0.0.1:7720' });
  });
  it('⛔ no program of another account that waits at Recued’s address gets the owner’s code', async () => {
    const pairs = (url, who) => pairOwner({ url, code: 'AB12-CD34', ...who }).catch((error) => { assert.ok(!/AB12/.test(error.stack)); return [error.why, error.message, error.device]; }), names = ['127.0.0.1', 'localhost']; let port;
    await listening(async (at, asked) => { port = at; for (const name of names) assert.deepEqual(await pairs(`http://${name}:${at}`, asStrangers(at)), ['stranger', String(at), undefined]); assert.deepEqual(await pairs(`http://127.0.0.1:${at}`, { platform: 'freebsd' }), ['unknown', String(at), undefined]); assert.deepEqual(asked, []);
      for (const name of names) await pairs(`http://${name}:${at}`); assert.deepEqual(asked, ['POST /auth/pair', 'POST /auth/pair'], 'one of this account does'); });
    assert.deepEqual(await pairs(`http://127.0.0.1:${port}`), ['silent', 'silent', undefined], 'nothing listens there any more');
  });
  it('⛔ a code goes to the address it was typed for, and not to where that one sends on', async () => listening(async (far, reached) => listening(async (port, asked) => {
    const why = (path) => pairOwner({ url: `http://127.0.0.1:${port}${path}`, code: 'AB12-CD34' }).catch((error) => [error.why, error.message]); assert.deepEqual(await why(''), ['sent_on', `http://127.0.0.1:${far}`]); assert.deepEqual([asked, reached], [['POST /auth/pair'], []]);
    assert.equal((await why('/same'))[0], 'silent'); assert.equal((await why('/nowhere'))[0], 'silent');
  }, (req, res) => { res.writeHead(308, req.url.startsWith('/nowhere') ? {} : { location: req.url.startsWith('/same') ? '/login' : `http://127.0.0.1:${far}/auth/pair` }); res.end(); })));
  it('⛔ says so when nobody has opened this Recued yet, or when it gives no code, and never repeats what it printed', script, async () => {
    const why = async (name, script, more) => codeFrom(command(name, script), more).then(() => assert.fail(name), (error) => { assert.ok(!/AB12/.test(`${error.message}${error.stack}`), error.message); return error.why; });
    assert.equal(await why('new', `printf '${SAYS}\\nThis server has not been enrolled yet. The first device shows 24 words.\\n'`), 'new'); assert.equal(await why('broken', `printf '${SAYS}\\n'; exit 1`), 'command'); assert.equal(await why('silent', 'echo nothing to say'), 'command');
    assert.equal(await why('stuck', `printf '${SAYS}\\n'; exec sleep 20`, { seconds: 0.5 }), 'command'); assert.equal(await codeFrom(join(home, 'not-there')).catch((error) => error.why), 'command');
  });
});

describe('the setup’s own line to Recued', () => {
  it('⛔ another program can have the place by the time the line opens: it gets nothing, though Recued took the code', async () => {
    let strange = false, from, lines = 0; const recued = createServer((req, res) => { req.resume(); req.on('end', () => { res.end('{"token_id":"t","bearer":"SECRET"}'); strange = true; }); }); recued.on('connection', (socket) => { from = socket.remotePort; }); recued.on('upgrade', (_req, socket) => { lines += 1; socket.destroy(); }); await new Promise((done) => { recued.listen(0, '127.0.0.1', done); });
    // What a Mac says of the newest connection: first that it is one of this account's, and then only that the app has its own end.
    const { port } = recued.address(), ask = async () => (strange ? `p1\nf1\nn127.0.0.1:${from}->127.0.0.1:${port}\n` : `p1\nf1\nn127.0.0.1:${port}\nf2\nn127.0.0.1:${port}->127.0.0.1:${from}\n`);
    try { const error = await pairOwner({ url: `http://127.0.0.1:${port}`, code: 'GOOD', platform: 'darwin', uid: 501, ask }).then(() => assert.fail('it went there'), (failed) => failed); assert.deepEqual([error.why, typeof error.device, lines], ['silent', 'string', 0]); } finally { recued.closeAllConnections(); recued.close(); }
  });
  it('⛔ once the code went out, the device may be there, whatever came of the rest: the reason names it', async () => {
    const paired = '{"token_id":"t","bearer":"b"}', refused = '{"ok":false,"error":{"code":"invalid_code","message":"invalid_code"}}';
    /** A Recued that answers the code like this, and lets go of the line that comes after it. */
    const with_ = async (answer, onLine = (socket) => socket.destroy()) => {
      let device; const recued = createServer((req, res) => { let text = ''; req.on('data', (part) => { text += part; }); req.on('end', () => { device = JSON.parse(text).instanceId; answer(res); }); }); recued.on('upgrade', (_req, socket) => { socket.on('error', () => undefined); onLine(socket); }); await new Promise((done) => { recued.listen(0, '127.0.0.1', done); });
      try { const error = await pairOwner({ url: `http://127.0.0.1:${recued.address().port}`, code: 'GOOD' }).then(() => assert.fail('paired'), (failed) => failed); assert.match(device, /^workshop-setup-/); return [error.why, error.device === device ? 'there' : error.device]; } finally { recued.closeAllConnections(); recued.close(); }
    };
    const says = (status, text) => (res) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(text); };
    assert.deepEqual(await with_(says(200, paired)), ['silent', 'there'], 'the line did not open'); assert.deepEqual(await with_((res) => res.destroy()), ['silent', 'there'], 'the answer never came'); assert.deepEqual(await with_(says(200, '{"token_id":"t","bea')), ['other', 'there'], 'half an answer'); assert.deepEqual(await with_(says(502, 'Bad gateway')), ['other', 'there'], 'something between the two gave up');
    assert.deepEqual(await with_(says(401, refused)), ['code_wrong', undefined], 'Recued said no'); assert.deepEqual(await with_((res) => { res.writeHead(307, { location: 'http://127.0.0.1:1/auth/pair' }); res.end(); }), ['sent_on', undefined]);
  });
  /** What a Recued does that pairs whoever comes, and then `answers` the first thing asked on the line. Gives back what `leave` says of it. */
  const leftWith = async (answers) => {
    const recued = createServer((req, res) => { req.resume(); res.setHeader('content-type', 'application/json'); res.end('{"token_id":"t","bearer":"b"}'); }), asked = [], lines = [];
    recued.on('upgrade', (req, socket) => {
      const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64'), send = (kind, bytes) => socket.write(Buffer.concat([Buffer.from([0x80 | kind, bytes.length]), bytes])); socket.on('error', () => undefined); lines.push(socket);
      socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: recued.v1\r\n\r\n`);
      // What comes from the one that opened the line is covered with four bytes that go along with it.
      socket.once('data', (bytes) => { const from = (bytes[1] & 0x7f) === 126 ? 4 : 2, mask = bytes.subarray(from, from + 4), one = JSON.parse(Buffer.from(bytes.subarray(from + 4).map((byte, i) => byte ^ mask[i % 4])).toString()); asked.push(one);
        answers({ cut: () => socket.destroy(), say: (more) => send(1, Buffer.from(JSON.stringify({ type: 'rpc_result', request_id: one.request_id, ...more }))), end: (code) => { send(8, Buffer.from([code >> 8, code & 0xff])); socket.end(); } }); });
    });
    await new Promise((done) => { recued.listen(0, '127.0.0.1', done); });
    try { const owner = await pairOwner({ url: `http://127.0.0.1:${recued.address().port}`, code: 'GOOD' }), gone = await owner.leave(); assert.deepEqual(asked.map(({ method, args }) => [method, args]), [['pair.revoke', { instance_id: owner.id }]]); return gone; } finally { for (const line of lines) line.destroy(); recued.closeAllConnections(); recued.close(); }
  };
  it('⛔ is off the owner’s devices when Recued says so, or ends the line over it, and not when the line only went', async () => {
    assert.equal(await leftWith(({ say }) => say({ result: {} })), true); assert.equal(await leftWith(({ end }) => end(4003)), true, 'ended before the answer, because the device is off');
    assert.equal(await leftWith(({ say }) => say({ error: { code: 'busy', message: 'Not now.' } })), false); assert.equal(await leftWith(({ end }) => end(1001)), false, 'Recued was closed'); assert.equal(await leftWith(({ cut }) => cut()), false);
  });
});
