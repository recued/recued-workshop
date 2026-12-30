import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { DEFAULTS, readConfig, writeConfig } from '../app/server/config.mjs';
import { readKits } from '../app/server/kits.mjs';
import { shiftFile } from '../app/server/operations.mjs';
import { managerTotals } from '../app/page/manager-setup.js';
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
    method: body ? 'POST' : 'GET', headers: { origin, connection: 'close', 'content-type': 'application/json', 'x-setup': token, ...headers },
    body: JSON.stringify(body),
  })).json();
  const opened = await ask('/open', { pass: url.hash.split('=')[1] });
  assert.equal(opened.ok, true);
  token = opened.token;
  return { ask, list: async () => (await ask('/apps', { action: 'list' })).apps,
    open: id => ask('/apps', { action: 'open', id }) };
};

async function fixture(t, options = {}) {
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
      log: () => {}, create: spec => serveApp(spec, { local: null, address: async () => '127.0.0.1', ...options }) });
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
  const overview = await home.ask('/manager', {});
  assert.deepEqual(overview.apps.filter(a => a.report).map(a => a.id), ['queue-desk']);
  assert.equal(managerTotals(overview.apps).open.minimum, true);
  assert.equal(await nobodyAt(first + 4), true);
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

it('reports activity from separate app folders only to local setup and leaves no data on staff links', async t => {
  const { folder, file, first, save, start } = await fixture(t);
  const original = readConfig(file);
  const photos = join(folder, 'apps', 'event-photos');
  const second = save('event-photos', first + 2, join(photos, 'config.json'));
  const past = new Date();
  past.setDate(past.getDate() - 1);
  const event = (what, at = Date.now()) => ({ what, who: 'Private person', at });
  const line = { source: 'line', events: [event('Gave a number'), event('Called next', past.valueOf())],
    notes: [{ id: 'pending', at: Date.now(), note: 'Private handover' }], rules: [] };
  await writeFile(shiftFile(folder, original), JSON.stringify({ 'line/': line }));
  const album = { source: 'people', album: 'private-album', events: [event('Photo imported')], notes: [], rules: [] };
  await writeFile(shiftFile(photos, second), JSON.stringify({ 'people/private-album': album }));
  const home = await start();
  assert.equal((await home.ask('/manager', {}, { 'x-setup': 'other' })).why, 'closed');
  assert.equal((await home.ask('/manager', {}, { 'x-forwarded-for': '127.0.0.1' })).why, 'here');
  assert.equal((await fetch(address(first) + '/manager', { headers: { forwarded: 'for=192.0.2.1' } })).status, 404);
  assert.equal((await fetch(address(first + 1) + '/manager')).status, 404);
  const report = await home.ask('/manager', {});
  assert.equal(report.ok, true);
  for (const path of [photos, folder]) await assert.rejects(access(join(path, 'backups')), { code: 'ENOENT' });
  assert.doesNotMatch(JSON.stringify(report), /private[- ](person|handover|album)|config\.json|setup#|pass=|contract_id/i);
  for (const config of [original, second]) assert.ok(!JSON.stringify(report).includes(config.secret));
  assert.deepEqual(managerTotals(report.apps), { running: 2, installed: 2, counted: 2,
    today: { value: 2, minimum: false }, yesterday: { value: 1, minimum: false },
    open: { value: 1, minimum: false }, escalated: 0 });
  for (const item of report.apps.filter(a => a.port)) {
    assert.equal(item.report.at, report.at);
    assert.ok(item.report.lists.every(l => l.issue === 'offline'));
  }
  const other = await api((await home.open('event-photos')).link);
  assert.equal((await home.ask('/manager', {})).why, 'closed');
  await writeFile(shiftFile(folder, original), '{');
  const partial = managerTotals((await other.ask('/manager', {})).apps);
  assert.equal(partial.counted, 1);
  assert.deepEqual(partial.today, { value: 1, minimum: true });
  await writeFile(shiftFile(photos, second), '{');
  assert.equal(managerTotals((await other.ask('/manager', {})).apps).today.value, null);
});

it('keeps the lower bound for each day separate from handovers and excludes unfinished setups', () => {
  const report = { shifts: { counts: { today: 2, yesterday: 1 }, limited: { today: false, yesterday: true },
    handovers: { open: 3, escalated: 2 } } };
  const apps = [{ state: 'running', port: 8790, report }, { state: 'resume' }, { state: 'available' }];
  assert.deepEqual(managerTotals(apps), { installed: 1, running: 1, counted: 1, escalated: 2,
    today: { value: 2, minimum: false }, yesterday: { value: 1, minimum: true }, open: { value: 3, minimum: false } });
});

it('keeps shared details local, reviews stale saves and offers the design when installing another app', async t => {
  const { start, file, stop } = await fixture(t);
  const home = await start();
  const read = { action: 'read' };
  assert.equal((await home.ask('/company', read, { 'x-setup': 'wrong' })).why, 'closed');
  assert.equal((await home.ask('/company', read, { forwarded: 'for=10.0.0.5' })).why, 'here');
  const { version } = await home.ask('/company', read);
  const profile = { name: 'Private studio', email: 'private@example.com', phone: '800', address: 'Water road', hours: 'Weekdays',
    accent: '#174232', logo: '', zone: 'America/Vancouver', currency: 'CAD', share: ['queue-desk'] };
  const save = changes => home.ask('/company', { action: 'profile', version, profile: { ...profile, ...changes } });
  for (const invalid of [{ share: ['event-photos'] }, { zone: 'Not real' }, { currency: 'DEF' }, { logo: 'javascript:void 0' }])
    assert.equal((await save(invalid)).ok, false);
  assert.deepEqual((await save({ secret: 'forbidden' })).profile, profile);
  assert.equal((await save({ name: 'Stale' })).ok, false);
  assert.deepEqual(readConfig(file).company.profile, profile);
  assert.doesNotMatch(JSON.stringify(await home.ask('/manager', {})), /private@example|Water road/);
  assert.equal((await home.ask('', undefined, { forwarded: 'for=10.0.0.5' })).apps.design, undefined);
  const next = await api((await home.open('customer-desk')).link);
  assert.deepEqual((await next.ask('')).apps.design, { name: profile.name, accent: profile.accent, logo: '' });
  assert.equal((await next.ask('/company', read)).why, 'here');
  await stop();
  assert.deepEqual((await (await start()).ask('/company', read)).profile, profile);
});

it('links by account, preserves separate staff records and retries only unfinished revocations after restart', async t => {
  const revoked = [];
  let fail = true;
  const owner = { open: () => true, leave: async () => true, call: async (method, { contract_id }) => {
    assert.equal(method, 'collection.contract.revokeContract');
    revoked.push(contract_id);
    if (contract_id === 'private-queue' && fail) throw new Error('connection lost');
  } };
  const { start, stop, save, first, folder, file } = await fixture(t, {
    local: 'test', askCode: async () => ({ url: address(1), code: 'test' }), pair: async () => owner,
  });
  const photoFile = join(folder, 'apps', 'event-photos', 'config.json');
  const original = readConfig(file), photos = save('event-photos', first + 2, photoFile);
  const account = (job, contract_id, extra = {}) => ({ name: 'Lee', job, contract_id, ...extra });
  const desk = account('counter', 'private-queue', { member: 'local-id' });
  const event = account('photographer', 'private-photo', { employee: 'portrait-id', employeeSince: 123 });
  writeConfig({ ...original, people: [desk, account('front-desk', 'admin', { name: 'Owner' }), account('wall', 'screen')] }, file);
  writeConfig({ ...photos, people: [event] }, photoFile);
  let page = await start();
  const read = () => page.ask('/company', { action: 'read' });
  let view = await read();
  const change = async body => {
    const got = await page.ask('/company', { version: view.version, confirmed: true, ...body });
    if (got.ok) view = got;
    return got;
  };
  assert.deepEqual(view.apps.map(a => a.accounts.length), [1, 1]);
  assert.doesNotMatch(JSON.stringify(view), /private-|portrait-id|local-id|contract_id|Owner|Wall screen/);
  const add = number => change({ action: 'employee', employee: { number, name: 'Lee' } });
  const id = (await add('B1')).selected;
  assert.equal((await add('b1')).ok, false);
  const other = (await add('B2')).selected;
  assert.deepEqual(view.apps.map(a => a.accounts[0].employee), [null, null]);
  const [a, b] = view.apps.map(app => ({ app: app.id, account: app.accounts[0].ref }));
  assert.equal((await change({ action: 'grant', id, ...a, job: 'wall', name: 'Bad' })).ok, false);
  assert.equal((await change({ action: 'link', id, ...a, confirmed: false })).ok, false);
  assert.ok((await change({ action: 'link', id, ...a })).ok);
  assert.equal((await change({ action: 'link', id: other, ...a })).ok, false);
  assert.deepEqual(readConfig(photoFile).people, [{ ...event, workshopId: id }]);
  assert.ok((await change({ action: 'unlink', id, ...a })).ok);
  assert.deepEqual(readConfig(photoFile).people, [event]);
  page = await api((await page.open('event-photos')).link);
  for (const target of [a, b]) assert.ok((await change({ action: 'link', id, ...target })).ok);
  assert.equal(readConfig(photoFile).company, undefined);
  assert.deepEqual(readConfig(file).people[0], { ...desk, workshopId: id });
  assert.deepEqual(revoked, []);
  const leave = () => change({ action: 'leave', id });
  assert.deepEqual((await leave()).failed, ['Queue Desk']);
  assert.equal(view.employees[0].left, false);
  assert.deepEqual(readConfig(photoFile).people, []);
  await stop();
  fail = false;
  page = await start();
  view = await read();
  assert.deepEqual((await leave()).failed, []);
  assert.equal(view.employees[0].left, true);
  assert.equal(view.employees[1].left, false);
  assert.deepEqual(revoked, ['private-photo', 'private-queue', 'private-queue']);
  assert.deepEqual(readConfig(file).people.map(p => p.contract_id), ['admin', 'screen']);
  assert.ok((await change({ action: 'return', id })).ok);
  assert.deepEqual(view.apps.map(a => a.accounts), [[], []]);
});

it('does not mark a linked employee as gone if an upgraded app cannot identify their old role', async t => {
  const { folder, file, first, save, start } = await fixture(t);
  const id = 'e702655e-ca8c-4e74-b858-372dfa2501c6';
  const company = { employees: [{ name: 'Lee', number: 'X', id }] };
  writeConfig({ ...readConfig(file), company }, file);
  const path = join(folder, 'apps', 'customer-desk', 'config.json');
  const old = { name: 'Lee', job: 'retired-role', contract_id: 'previous', workshopId: id };
  writeConfig({ ...save('customer-desk', first + 2, path), people: [old] }, path);
  const page = await start();
  const view = await page.ask('/company', { action: 'read' });
  assert.ok(view.apps.find(a => a.id === 'customer-desk').unavailable);
  const got = await page.ask('/company', { action: 'leave', id, confirmed: true, version: view.version });
  assert.equal(got.ok, false);
  assert.deepEqual(readConfig(file).company, company);
  assert.deepEqual(readConfig(path).people, [old]);
});
