import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { DEFAULTS, readConfig, writeConfig } from '../app/server/config.mjs';
import { readKits } from '../app/server/kits.mjs';
import { serveApp } from '../app/server/main.mjs';
import { nobodyAt } from '../app/server/network.mjs';
import { leavePass } from '../app/server/pass.mjs';
import { makeWorkshop } from '../app/server/workshop.mjs';

const kits = await readKits();
const address = port => 'http://127.0.0.1:' + port;
const api = async link => {
  const url = new URL(link), origin = url.origin;
  let token = '';
  const ask = async (path, body, headers) => (await fetch(origin + '/api/setup' + path, {
    method: body ? 'POST' : 'GET', headers: { origin, 'content-type': 'application/json', 'x-setup': token, ...headers },
    body: JSON.stringify(body),
  })).json();
  const opened = await ask('/open', { pass: url.hash.split('=')[1] });
  assert.equal(opened.ok, true);
  token = opened.token;
  return { ask, list: async () => (await ask('/apps', { action: 'list' })).apps,
    open: id => ask('/apps', { action: 'open', id }) };
};

async function fixture(t) {
  const folder = await mkdtemp(join(tmpdir(), 'workshop-apps-'));
  const file = join(folder, 'config.json');
  let first, workshop;
  do { first = 20000 + Math.floor(Math.random() * 25000); }
  while (!(await Promise.all(Array.from({ length: 8 }, (_, i) => nobodyAt(first + i)))).every(Boolean));
  const save = (industry, port, path = file) => writeConfig({ ...DEFAULTS, industry, recued: address(1),
    staff_listen: { host: '127.0.0.1', port }, customer_listen: { host: '127.0.0.1', port: port + 1 },
    staff_url: address(port), people: [], pictures: join(folder, 'photos-' + industry) }, path);
  save('queue-desk', first);
  const start = async () => {
    const settings = { current: readConfig(file) };
    workshop = makeWorkshop({ kits, file, settings, first, ports: { staff: first, customer: first + 1 },
      log: () => {}, create: spec => serveApp(spec, { local: null, address: async () => '127.0.0.1' }) });
    await workshop.start();
    return api(leavePass(folder, first).link);
  };
  const stop = async () => { await workshop?.stop(); workshop = null; };
  t.after(async () => { await stop(); await rm(folder, { force: true, recursive: true }); });
  return { folder, first, file, save, start, stop };
}

it('keeps the existing app usable when other settings are damaged or a saved port is occupied, then retries in place', async t => {
  const { folder, first, save, file, start } = await fixture(t);
  const previous = await readFile(file, 'utf8');
  const cabinet = join(folder, 'apps', 'auto-repair', 'config.json');
  const saved = save('auto-repair', first + 2, cabinet);
  const damaged = join(folder, 'apps', 'event-photos');
  await mkdir(damaged);
  await writeFile(join(damaged, 'config.json'), '{');
  const blocker = createServer(socket => socket.end());
  t.after(() => { if (blocker.listening) blocker.close(); });
  await new Promise(resolve => blocker.listen(first + 2, '127.0.0.1', resolve));
  const home = await start();
  const apps = await home.list();
  assert.deepEqual(apps.filter(a => a.state === 'failed').map(a => a.id).sort(), ['auto-repair', 'event-photos']);
  assert.equal(apps.find(a => a.current).id, 'queue-desk');
  assert.ok(!JSON.stringify(apps).includes(saved.secret));
  assert.equal((await home.open('queue-desk')).ok, false);
  assert.equal((await home.open('../config')).ok, false);
  assert.equal((await home.open('auto-repair')).ok, false);
  assert.equal((await home.ask('/apps', { action: 'open', id: 'customer-desk' }, { forwarded: 'for=192.0.2.1' })).why, 'here');
  assert.equal((await home.ask('')).installed, true);
  await new Promise(resolve => blocker.close(resolve));
  const { link } = await home.open('auto-repair');
  assert.equal(new URL(link).origin, address(first + 2));
  const second = await api(link);
  assert.equal((await second.ask('')).kit.id, 'auto-repair');
  assert.equal((await home.ask('')).why, 'closed');
  assert.equal((await second.ask('/open', { pass: new URL(link).hash.split('=')[1] })).why, 'pass');
  assert.equal(await readFile(file, 'utf8'), previous);
  assert.deepEqual(readConfig(cabinet), saved);
});

it('limits a second setup to the chosen app, resumes its own choices after restart and keeps unused apps stopped', async t => {
  const { folder, first, start, stop } = await fixture(t);
  const home = await start();
  const add = await home.open('auto-repair');
  const other = await api(add.link);
  const state = await other.ask('');
  assert.equal(state.recued.url, address(1));
  assert.deepEqual(state.kits.map(k => k.id), ['auto-repair']);
  assert.equal(state.by_itself, undefined);
  assert.equal(state.recued.installer, undefined);
  assert.equal((await other.ask('/install', { kit: 'queue-desk' })).ok, false);
  assert.equal((await other.ask('/progress', { draft: { kit: 'auto-repair', start: false, plan: { preset: 'full', options: ['mail'] } } })).ok, true);
  const port = Number(new URL(add.link).port);
  assert.ok(port > first + 1);
  assert.equal(await nobodyAt(port + 1), true);
  await stop();
  const again = await start();
  assert.equal(await nobodyAt(port), true);
  const available = await again.list();
  assert.equal(available.find(a => a.id === 'auto-repair').state, 'resume');
  assert.equal(available.find(a => a.id === 'customer-desk').state, 'available');
  const resume = await api((await again.open('auto-repair')).link);
  assert.equal((await resume.ask('')).recued.resume.plan.preset, 'full');
  assert.equal((await resume.ask('/end', { pass: leavePass(join(folder, 'apps', 'auto-repair'), port).pass })).ok, false);
  assert.equal(await nobodyAt(first), false);
});
