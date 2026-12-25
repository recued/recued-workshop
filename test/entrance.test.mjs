/** Where customers come in on the way with a name. Everybody here is this computer itself, and nobody else gets in. */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { request } from 'node:http';
import { connect, createServer } from 'node:net';
import { networkInterfaces } from 'node:os';
import { after, describe, it } from 'node:test';
import { makeEntrance } from '../app/server/entrance.mjs';
import { addressHere, nobodyAt } from '../app/server/network.mjs';
import { freeOnes, NAME } from './helpers/named.mjs';

const HERE = '127.0.0.1', wait = (ms) => new Promise((done) => { setTimeout(done, ms); }), until = async (is) => { for (let i = 0; !await is(); i += 1) { if (i > 1500) throw new Error('it never came'); await wait(10); } };
const sum = (bytes) => createHash('sha256').update(bytes).digest('hex'), why = async (task) => { try { await task; } catch (error) { return [error.why, error.message]; } return assert.fail('it did not refuse'); };
const ends = []; after(async () => { for (const end of ends) await end(); });

/** An entrance, and behind it a program that does what `does` says with everybody who is passed on to it, and hangs up when they do. `their` is what each of them has said there, the line in front included. */
const make = async ({ host = HERE, does = () => undefined, ends: hangs = (socket) => socket.end(), ...is } = {}) => {
  const [https, http, to] = await freeOnes(3), their = [], inside = createServer({ allowHalfOpen: true }, (socket) => { const one = { socket, got: Buffer.alloc(0), over: false }; their.push(one); socket.on('error', () => undefined); socket.on('data', (part) => { one.got = Buffer.concat([one.got, part]); }); socket.on('end', () => { one.over = true; hangs(socket, one); }); does(socket, one); });
  await new Promise((done) => { inside.listen(to, HERE, done); }); const entrance = makeEntrance({ ...(host === 'all' ? {} : { host }), ...is }), at = { https, http, to, their, entrance, inside, open: (more = {}) => entrance.open({ name: NAME, https, http, to: () => at.to, ...more }) };
  ends.push(async () => { await entrance.close(); for (const { socket } of their) socket.destroy(); inside.close(); }); return at;
};
/** Somebody who comes in. `heard()` is what they have heard so far, and `all` everything, once the other side has hung up or put them out. With `slow` they begin to listen only when `listens()` is called. */
const visit = async (at, { host = HERE, slow = false } = {}) => {
  const socket = connect({ port: at.https, host, allowHalfOpen: true }), parts = [], heard = () => String(Buffer.concat(parts)), listens = () => socket.on('data', (part) => parts.push(part)); if (!slow) listens();
  const all = new Promise((done) => { for (const is of ['end', 'close']) socket.once(is, () => done(Buffer.concat(parts))); }); await new Promise((done) => { for (const is of ['connect', 'error']) socket.once(is, done); }); socket.on('error', () => undefined); const one = { socket, all, heard, listens, over: false }; void all.then(() => { one.over = true; }); return one;
};
/** Whether somebody got in: the program behind says so to everybody. */
const isIn = async (one) => { await until(() => one.over || one.heard() !== ''); return one.heard() !== ''; };
const line = (one) => one.got.toString('latin1', 0, one.got.indexOf('\r\n') + 2), said = (one) => one.got.subarray(one.got.indexOf('\r\n') + 2);
const ask = (at, { path = '/', host = NAME, method = 'GET' } = {}) => new Promise((done) => { request({ host: HERE, port: at.http, path, method, headers: { host }, agent: false }, (reply) => { reply.resume(); done([reply.statusCode, reply.headers.location]); }).once('error', () => done('nothing')).end(); });

describe('who comes in', { concurrency: 4 }, () => {
  it('⛔ is announced in one line, and then all of it is passed on as it is, in both directions, however much and however slow', async () => {
    const big = randomBytes(3_000_000), back = randomBytes(5_000_000), at = await make({ ends: (socket, one) => { assert.equal(sum(said(one)), sum(big)); socket.end(back); } }); await at.open();
    const one = await visit(at, { slow: true }), { localPort } = one.socket; one.socket.write(big.subarray(0, 10)); await until(() => at.their[0] && said(at.their[0]).length === 10); assert.equal(line(at.their[0]), `PROXY TCP4 127.0.0.1 127.0.0.1 ${localPort} ${at.https}\r\n`); one.socket.end(big.subarray(10));
    // They hear nothing for a while, and the program behind has long hung up by then.
    await until(() => at.their[0].over); await wait(150); one.listens(); assert.equal(sum(await one.all), sum(back)); await until(() => one.socket.destroyed); assert.equal(at.their.length, 1);
  });
  it('is announced with an address of the newer kind just the same', { skip: !Object.values(networkInterfaces()).flat().some(({ address }) => address === '::1') }, async () => {
    const at = await make({ host: '::1', does: (socket) => socket.end('yes') }); await at.open(); const one = await visit(at, { host: '::1' }), { localPort } = one.socket; assert.equal(String(await one.all), 'yes'); assert.equal(line(at.their[0]), `PROXY TCP6 ::1 ::1 ${localPort} ${at.https}\r\n`);
  });
  it('comes from everywhere, unless one address of this computer is named', async (t) => {
    const address = await addressHere(); if (address === null) { t.skip('it is on no network'); return; } const [all, only] = [await make({ host: 'all', does: (socket) => socket.end('yes') }), await make({ does: (socket) => socket.end('yes') })]; await all.open(); await only.open();
    const heard = async (at) => String(await (await visit(at, { host: address })).all); assert.deepEqual([await heard(all), await heard(only)], ['yes', '']); assert.match(line(all.their[0]), new RegExp(`^PROXY TCP4 ${address} ${address} `)); await all.entrance.close();
  });
  it('⛔ and breaks off, or finds nobody behind, disturbs nobody else', async () => {
    const at = await make({ does: (socket, one) => socket.on('data', () => { if (String(said(one)) === 'hello') socket.write('yes'); }) }); await at.open(); const stays = await visit(at), goes = await visit(at); goes.socket.write('hel'); await until(() => at.their.length === 2 && at.their[1].got.length > 0); goes.socket.resetAndDestroy(); await until(() => at.their[1].socket.destroyed || at.their[1].over);
    stays.socket.write('hello'); assert.ok(await isIn(stays)); const [nobody] = await freeOnes(1), { to } = at; at.to = nobody; assert.equal(await isIn(await visit(at)), false); at.to = to; const last = await visit(at); last.socket.write('hello'); assert.ok(await isIn(last));
    // The program behind breaks off in the middle.
    at.their.at(-1).socket.resetAndDestroy(); await last.all; stays.socket.write('!'); await until(() => String(said(at.their[0])) === 'hello!');
  });
  it('and never hangs up is gone all the same, some time after the program behind is', async () => {
    const at = await make({ rest: 60, does: (socket) => socket.end('bye') }); await at.open(); const one = await visit(at); let gone = false; one.socket.once('close', () => { gone = true; }); assert.equal(String(await one.all), 'bye'); await wait(200); for (let i = 0; i < 100 && !gone; i += 1) { one.socket.write('?'); await wait(10); } assert.ok(gone); assert.equal(String(said(at.their[0])), '', 'none of it got there');
  });
  it('⛔ and stays without a word cannot keep everybody else out', async () => {
    const at = await make({ each: 3, all: 5, does: (socket) => socket.write('yes') }); await at.open(); const first = await visit(at), come = async (to, count) => { const all = []; for (let i = 0; i < count; i += 1) all.push(await isIn(await visit(to))); return all; }; assert.ok(await isIn(first)); assert.deepEqual(await come(at, 3), [true, true, false], 'the fourth from one address');
    first.socket.destroy(); await until(async () => (await come(at, 1))[0]); assert.deepEqual(await come(at, 1), [false]); const many = await make({ all: 2, does: (socket) => socket.write('yes') }); await many.open(); assert.deepEqual(await come(many, 3), [true, true, false], 'the third of all');
  });
});

describe('the way in', { concurrency: 4 }, () => {
  it('⛔ once it closes it takes in nobody more; who is here hears the rest until it is over, and then nobody is left', async () => {
    const at = await make({ does: (socket) => socket.write('one ') }); await at.open(); const one = await visit(at); assert.ok(await isIn(one)); const half = await visit({ https: at.http }); half.socket.write('GET / HTTP/1.1\r\nhost: '); await wait(30); let over; const closing = at.entrance.close(new Promise((done) => { over = done; })); assert.deepEqual(await Promise.all([at.https, at.http].map(nobodyAt)), [true, true]);
    at.their[0].socket.write('two'); await until(() => one.heard() === 'one two'); assert.ok(!one.socket.destroyed); await half.all; over(); await closing; assert.equal(String(await one.all), 'one two'); await until(() => at.their[0].socket.destroyed || at.their[0].over); await at.entrance.close(); await at.open(); assert.equal(await nobodyAt(at.https), false, 'and it opens again');
  });
  it('⛔ says which port it does not get, and does without the one for http', async () => {
    const taken = async (port) => { const other = createServer(); await new Promise((done) => { other.listen(port, HERE, done); }); return () => new Promise((done) => { other.close(done); }); };
    const at = await make(), free = await taken(at.https); assert.deepEqual(await why(at.open()), ['port_busy', String(at.https)]); await at.entrance.close(); assert.ok(await nobodyAt(at.http)); await free(); const other = await taken(at.http); await at.open(); assert.equal(await nobodyAt(at.https), false); await at.entrance.close(); await other(); await at.open({ http: null }); assert.deepEqual(await Promise.all([at.https, at.http].map(nobodyAt)), [false, true]);
    await at.open(); assert.ok(await nobodyAt(at.http), 'it is open already'); await at.entrance.close(); const stopped = why(at.open()); await at.entrance.close(); assert.equal((await stopped)[0], 'stopped'); assert.deepEqual(await Promise.all([at.https, at.http].map(nobodyAt)), [true, true]);
  });
  it('says so when this computer does not let the account have a port', { skip: process.platform === 'win32' || process.getuid() === 0 }, async (t) => {
    const at = await make(), said_ = await at.open({ https: 81, http: null }).then(() => null, (error) => [error.why, error.message]); if (said_ === null) { t.skip('here it may'); return; } assert.deepEqual(said_, ['port_denied', '81']);
  });
  it('⛔ sends who forgot the https to the same place with it, and tells nobody else the name', async () => {
    const at = await make(); await at.open(); for (const [path, to] of [['/', '/'], ['/book?a=1&b=%20', '/book?a=1&b=%20'], ['//else.example.com/', '//else.example.com/'], ['http://else.example.com/x', '/'], ['*', '/']]) assert.deepEqual(await ask(at, { path }), [308, `https://${NAME}${to}`], path);
    assert.deepEqual(await ask(at, { method: 'POST', path: '/x' }), [308, `https://${NAME}/x`]); for (const host of [`${NAME}:80`, NAME.toUpperCase()]) assert.equal((await ask(at, { host }))[0], 308, host); for (const host of ['else.example.com', '203.0.113.7', '', 'a b', `${NAME}.else.example.com`]) assert.equal(await ask(at, { host }), 'nothing', host); assert.equal(at.their.length, 0);
  });
});
