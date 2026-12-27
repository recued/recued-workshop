/** The Workshop side of the private handoff. test/shop/remote.test.mjs
 * also runs the Recued side with an actual browser. */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { DEFAULTS, saver, writeConfig } from '../app/server/config.mjs';
import { readKits } from '../app/server/kits.mjs';
import { startApp } from '../app/server/main.mjs';
import { OwnerError } from '../app/server/owner.mjs';
import { makeRemote } from '../app/server/remote.mjs';
import { makeStandIns } from '../app/server/stand-ins.mjs';
import { freeOnes } from './helpers/named.mjs';

const kits = await readKits(), hostname = 'business.example.test';
const secret = () => randomBytes(32).toString('hex');

it('shows the app’s own address before registration and keeps a removal receipt after a lost answer', async () => {
  let registered, interrupted = true;
  const settings = { current: { customer_url: 'https://business.example.test/reception/shop' } };
  const line = { call: async (method, input) => {
    if (method === 'reception.staff.list') return { programs: [], public_port: { port: 443, listening: false } };
    if (method === 'reception.staff.set') registered = { ...input };
    if (interrupted) throw new OwnerError('silent');
    assert.equal(method, 'reception.staff.remove');
    assert.deepEqual(input, { hostname, id: registered.id, word: registered.word });
    registered = undefined;
  } };
  const owner = async () => line;
  const named = { pathWord: () => kits.find((one) => one.id === 'queue-desk').pathWord, staffNames: () => ({ line, names: [hostname] }) };
  const remote = makeRemote({ settings, named, save: (updates) => Object.assign(settings.current, updates) });
  await remote.start({}, {});
  try {
    const { choices } = await remote.api['GET /api/setup/remote']({ owner });
    assert.equal(choices[0].url, 'https://business.example.test/staff/queue');
    const enable = (url) => remote.api['POST /api/setup/remote/on']({ owner, body: { url } });
    await assert.rejects(enable(choices[0].url + '-changed'), { why: 'plan_changed' });
    assert.equal(registered, undefined);
    await assert.rejects(enable(choices[0].url), { why: 'staff_cleanup' });
    assert.deepEqual(remote.state(), { cleanup: true });
    interrupted = false;
    await remote.api['POST /api/setup/remote/off']({ owner });
    assert.equal(registered, undefined);
    assert.equal(settings.current.remote, undefined);
    assert.equal(settings.current.customer_url, 'https://business.example.test/reception/shop');
  } finally { await remote.stop(); }
});

it('keeps the photographer and reviewer on the same app with their own permissions and expiring one-use codes', async () => {
  const kit = kits.find((one) => one.id === 'event-photos'), folder = mkdtempSync(join(tmpdir(), 'workshop-remote-'));
  const file = join(folder, 'config.json'), [port] = await freeOnes(1), local = { host: '127.0.0.1', port: 0 };
  let time = Date.now();
  const now = () => time, standIns = makeStandIns({ now });
  const people = ['photographer', 'reviewer'].map((name) => ({ name, contract_id: name, job: name }));
  const relay = { id: 'local', secret: secret(), public_port: 443, hostname, word: kit.pathWord, port, devices: [] };
  const settings = { current: writeConfig({ ...DEFAULTS, people, board_key: 'board', industry: kit.id,
    pictures: join(folder, 'pictures'), staff_listen: local, customer_listen: local, remote: relay }, file) };
  const remote = makeRemote({ settings, save: saver(settings, file), standIns, now });
  const keys = new Map([['board', kit.keys.screens]]);
  const door = {
    tools: async (key) => keys.has(key) ? { ok: true, tools: new Map(keys.get(key).map((name) => [name, { name, title: name, fields: {} }])) } : { ok: false, why: 'out' },
    run: async () => ({ ok: true, answer: kit.pack.layout }),
  };
  const app = await startApp(settings.current, { folder, door, setup: { remote }, standIns });
  const ask = (path, device, proof) => new Promise((done, fail) => {
    const req = request({ host: local.host, port, path, method: proof ? 'POST' : 'GET', agent: false,
      ciphers: 'PSK-AES256-GCM-SHA384', minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2', rejectUnauthorized: false,
      pskCallback: () => ({ identity: 'workshop', psk: Buffer.from(relay.secret, 'hex') }),
      headers: { host: hostname, origin: 'https://' + hostname, 'content-type': 'application/json', ...(device && { 'x-workshop-device': device }) } },
    (res) => {
      let bytes = '';
      res.on('data', (part) => { bytes += part; });
      res.on('end', () => done({ status: res.statusCode, token: res.headers['x-workshop-device'], data: bytes ? JSON.parse(bytes) : null }));
    });
    req.on('error', fail);
    req.end(proof ? JSON.stringify({ proof }) : undefined);
  });
  const invite = async (name) => {
    const key = secret();
    keys.set(key, kit.jobs.find((role) => role.id === name).recipes);
    const standIn = standIns.give(key);
    const { link } = await remote.issue({ name, standIn, as: 'phone' });
    const url = new URL(link);
    assert.equal(url.pathname, '/staff/photos/');
    return { key, standIn, use: () => ask('/' + url.search, null, url.hash.slice(1)) };
  };
  try {
    const expired = await invite('photographer');
    time += 15 * 60_000;
    assert.equal((await expired.use()).status, 404);
    const closed = await invite('photographer');
    standIns.end(closed.standIn);
    assert.equal((await closed.use()).status, 404);
    const one = await invite('photographer');
    const attempts = await Promise.all([one.use(), one.use()]);
    assert.deepEqual(attempts.map((reply) => reply.status).sort(), [200, 404]);
    const camera = attempts.find((reply) => reply.token).token;
    const review = (await (await invite('reviewer')).use()).token;
    const sees = async (token) => Object.keys((await ask('/api/me', token)).data.tools);
    assert.ok((await sees(camera)).includes('add-event-photo'));
    assert.ok(!(await sees(camera)).includes('review-event-photo'));
    assert.ok((await sees(review)).includes('review-event-photo'));
    assert.ok(!(await sees(review)).includes('add-event-photo'));
    keys.delete(one.key);
    assert.equal((await ask('/api/me', camera)).status, 404);
    assert.deepEqual(remote.state().devices.map((device) => device.name), ['reviewer']);
    remote.revoke('reviewer');
    assert.equal((await ask('/api/me', review)).status, 404);
  } finally { await app.stop(); rmSync(folder, { recursive: true }); }
});
