import assert from 'node:assert/strict';
import { it } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readKits } from '../app/server/kits.mjs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, mkdir, readFile, writeFile, rm, cp, appendFile } from 'node:fs/promises';
import { maintenance } from '../app/server/maintenance.mjs';
import { hashOf } from '../app/server/secrets.mjs';

it('checks local problems, verifies portable files, keeps an existing install and starts a blank one with background work paused', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'workshop-move-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const kits = [{ id: 'sample', layout: 'sample', name: 'Example shop', operations: { camera: true } }];
  const pictures = join(root, 'pictures'), photo = 'sample/file-0001.jpg';
  await mkdir(join(pictures, 'sample'), { recursive: true });
  await writeFile(join(pictures, photo), 'a photo');
  const id = '02f207ee-da78-41ce-b904-63d0666d327e';
  const company = { profile: null, employees: [{ name: 'Private employee', phone: '', email: '', number: 'PR-1', id, left: false }] };
  const config = { industry: 'sample', secret: 'x'.repeat(44), board_key: 'original-key', pictures, company, people: [{ name: 'Partner', workshopId: id }],
    installedAt: Date.now() - 1000000,
    sampleForm: { term: 'Client', name: 'Request', service: 'Service', price: '35.00', question: 'What do you need?', workflow: 'review' },
    marketingResults: { enabled: true, costs: [{ campaign: 'a'.repeat(24), amount: '99.00', currency: 'CAD' }] },
    automation_key: 'unattended', contracts: { automation: 'auto' }, recued: 'http://127.0.0.1:7717', camera_folder: join(root, 'missing') };
  const journal = 'shifts-' + hashOf(JSON.stringify(['sample', config.secret, config.recued])).slice(0, 24) + '.json';
  await writeFile(join(root, journal), JSON.stringify({ list: { notes: ['history'], passes: { old: {} }, rules: [{ on: 'auto' }] } }));
  const options = { kits, ports: { staff: 8991, customer: 8992 }, connected: () => ({ status: 'stopped' }) };
  const owner = {}, password = 'sample-passphrase';
  const here = maintenance({ ...options, file: join(root, 'config.json'), settings: { current: config } });
  const health = await here(owner, { action: 'health' });
  assert.match(health.warnings.join(' '), /Recued.*backup.*import folder.*recent successful/);
  assert.doesNotMatch(JSON.stringify(health), /Partner|original-key/);
  const { file } = await here(owner, { action: 'create', password });
  const backup = join(health.root, file);
  assert.ok(!(await readFile(join(backup, 'index'))).includes('original-key'));
  const preview = { action: 'preview', file, password };
  await assert.rejects(here(owner, { ...preview, password: 'incorrect-passphrase' }));
  const { summary } = await here(owner, preview);
  assert.equal(summary.media, 1);
  assert.doesNotMatch(JSON.stringify(summary), /Partner|original-key|Private employee/);
  const restore = { action: 'restore', file, password, confirmed: summary.fingerprint };
  await assert.rejects(here({}, restore));
  const separate = await here(owner, restore);
  assert.equal(separate.installed, false);
  const restoredSettings = JSON.parse(await readFile(separate.location));
  assert.equal(restoredSettings.board_key, config.board_key);
  assert.equal(restoredSettings.installedAt, config.installedAt);
  assert.deepEqual(restoredSettings.sampleForm, config.sampleForm);
  assert.equal(JSON.parse(await readFile(join(root, journal))).list.rules[0].on, 'auto');
  const destination = join(root, 'destination');
  let started;
  const move = maintenance({ ...options, file: join(destination, 'config.json'), settings: { current: null }, begin: async (c) => { started = c; } });
  const copy = join((await move(owner, { action: 'health' })).root, file);
  await cp(backup, copy, { recursive: true });
  await move(owner, preview);
  await appendFile(join(copy, '1.dat'), 'damage');
  await assert.rejects(move(owner, restore));
  assert.equal(started, undefined);
  await cp(backup, copy, { recursive: true });
  await move(owner, preview);
  assert.equal((await move(owner, restore)).installed, true);
  assert.equal(await readFile(join(started.pictures, photo), 'utf8'), 'a photo');
  assert.equal(started.secret, config.secret);
  assert.deepEqual(started.marketingResults, { ...config.marketingResults, enabled: false });
  assert.deepEqual(started.company, company);
  assert.equal(started.people[0].workshopId, id);
  assert.equal(started.automation_key, undefined);
  assert.equal(started.customer_url, '');
  assert.equal(started.staff_listen.host, '127.0.0.1');
  assert.deepEqual(JSON.parse(await readFile(join(destination, journal))).list, { notes: ['history'], rules: [{ on: false }] });
});

it('finishes the restore request and keeps the owner signed in across the real setup port handover', { timeout: 30000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'workshop-handover-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const file = join(home, 'new', 'config.json'), kits = await readKits();
  const config = { industry: 'queue-desk', secret: 'x'.repeat(44), recued: 'http://127.0.0.1:1', people: [], contracts: {} };
  const password = 'private sample backup', owner = {};
  const previous = maintenance({ kits, file: join(home, 'old', 'config.json'), settings: { current: config } });
  const created = await previous(owner, { action: 'create', password });
  await cp(join(home, 'old', 'backups'), join(home, 'new', 'backups'), { recursive: true });
  const child = spawn(process.execPath, [join(import.meta.dirname, '../app/server/main.mjs'), '--setup'], {
    env: { HOME: home, USERPROFILE: home, PATH: process.env.PATH, WORKSHOP_CONFIG: file, WORKSHOP_PORT: '38734', WORKSHOP_ADDRESS: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const over = once(child, 'exit');
  t.after(async () => { if (child.exitCode === null) child.kill(); await over; });
  let output = '';
  const url = await new Promise((resolve, reject) => {
    child.once('exit', () => reject(new Error('Setup ended before opening')));
    child.stdout.on('data', (chunk) => {
      output += chunk;
      const found = output.match(/http:\/\/127\.0\.0\.1:\d+\/setup#pass=[\w-]+/);
      if (found) resolve(new URL(found[0]));
    });
  });
  const headers = { origin: url.origin, 'content-type': 'application/json' };
  const ask = async (path, body) => (await fetch(url.origin + '/api/setup' + path,
    { headers, method: body ? 'POST' : 'GET', body: JSON.stringify(body) })).json();
  const { token } = await ask('/open', { pass: url.hash.slice(6) });
  assert.ok(token);
  headers['x-setup'] = token;
  const preview = { file: created.file, password, action: 'preview' };
  const summary = await ask('/maintenance', preview);
  assert.ok(summary.ok, summary.say);
  const result = await ask('/maintenance', { ...preview, action: 'restore', confirmed: summary.summary.fingerprint });
  assert.equal(result.installed, true, result.say);
  const state = await ask('');
  assert.equal(state.kit.id, config.industry);
  assert.equal(state.kit.waiting, true);
  assert.equal(state.installed, true);
});
