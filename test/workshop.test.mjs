import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { makeRegister } from '../app/server/document-register.mjs';
import { it } from 'node:test';
import { DEFAULTS, readConfig, writeConfig } from '../app/server/config.mjs';
import { readKits } from '../app/server/kits.mjs';
import { shiftFile } from '../app/server/operations.mjs';
import { hashOf } from '../app/server/secrets.mjs';
import { managerTotals } from '../app/page/manager-setup.js';
import { serveApp } from '../app/server/main.mjs';
import { nobodyAt } from '../app/server/network.mjs';
import { leavePass } from '../app/server/pass.mjs';
import { makeWorkshop } from '../app/server/workshop.mjs';
import { makeOwner } from './helpers/owner.mjs';
import { OwnerError } from '../app/server/owner.mjs';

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
  return { folder, first, file, save, start, stop, documentFor: (...args) => workshop.home.setup.documentFor(...args) };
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

const sharingRule = (view, app, record) => view.rules.find(rule => rule.app === app && rule.record.id === record);
const choice = rule => ({ app: rule.app, record: rule.record.id, version: rule.version });
const ownerOptions = owner => ({ local: 'test', askCode: async () => ({ url: address(1), code: 'test' }), pair: owner.line });

it('shows only local sharing metadata and updates the same business card choice from either setup', async t => {
  const { start, file } = await fixture(t);
  const original = readConfig(file);
  const profile = { name: 'Private name', phone: 'private phone', currency: 'CAD', zone: 'UTC', accent: '#335566', share: [] };
  writeConfig({ ...original, company: { profile }, people: [{ contract_id: 'private contract', name: 'Private staff', job: 'front-desk' }] }, file);
  const page = await start();
  const read = { action: 'read' };
  const ask = body => page.ask('/sharing', body);
  assert.equal((await page.ask('/sharing', read, { 'x-setup': 'wrong' })).why, 'closed');
  assert.equal((await page.ask('/sharing', read, { 'x-forwarded-for': '127.0.0.1' })).why, 'here');
  const view = await ask(read);
  assert.doesNotMatch(JSON.stringify(view), /private (name|phone|staff|contract)|contract_id|board_key|#pass|config\.json/i);
  assert.ok(!JSON.stringify(view).includes(original.secret));
  for (const rule of view.rules.filter(r => !r.local)) {
    const peer = sharingRule(view, rule.peer.app, rule.peer.record);
    assert.deepEqual(peer.peer, { app: rule.app, record: rule.record.id });
    assert.notEqual(peer.summary, rule.summary);
  }
  const card = sharingRule(view, 'queue-desk', 'business'), unavailable = sharingRule(view, 'customer-desk', 'business');
  const set = { ...choice(card), action: 'set', on: true, confirmed: true };
  assert.equal((await ask({ ...set, ...choice(unavailable) })).ok, false);
  assert.ok((await ask(set)).ok);
  const company = await page.ask('/company', read);
  assert.deepEqual(company.profile.share, ['queue-desk']);
  assert.equal(company.profile.phone, profile.phone);
  assert.ok((await page.ask('/company', { action: 'profile', version: company.version, profile })).ok);
  assert.equal(sharingRule(await ask(read), 'queue-desk', 'business').on, false);
  assert.equal(readConfig(file).extras, undefined);
});

it('recovers an interrupted cross-app grant and rejects stale reviews, foreign extras and unconfirmed changes', async t => {
  const packs = { 'shop-app': { version: 1 }, 'customer-desk': { version: 5 } };
  const owner = makeOwner({ packs, market: { ...packs, 'customer-records': { version: 2 } } });
  const { first, folder, save, start, stop } = await fixture(t, ownerOptions(owner));
  const target = join(folder, 'apps', 'auto-repair', 'config.json');
  const config = save('auto-repair', first + 2, target), people = [];
  for (const [name, job] of [['Owner', 'front-desk'], ['Second', 'front-desk'], ['Third', 'mechanic'], ['Wall', 'wall']]) {
    const key = await owner.call('collection.contract.mintContract', { display_name: name });
    people.push({ ...key, name, job });
  }
  writeConfig({ ...config, people }, target);
  const extra = kits.find(k => k.id === 'auto-repair').extras.find(e => e.customers);
  const grants = name => extra.recipes.filter(recipe => owner.named(name).may.has('recipe.recued-workshop/' + recipe));
  let page = await start();
  const ask = body => page.ask('/sharing', body);
  const read = async () => sharingRule(await ask({ action: 'read' }), 'auto-repair', 'customer');
  const rule = await read();
  assert.deepEqual(rule.roles, [{ name: 'Front desk', count: 2 }]);
  const set = { ...choice(rule), action: 'set', confirmed: true, on: true };
  for (const invalid of [{ confirmed: false }, { on: 'false' }, { record: 'read-customer-desk' }, { app: 'event-photos' }])
    assert.equal((await ask({ ...set, ...invalid })).ok, false);
  assert.equal(owner.lines(), 0);
  owner.before = async (method, args) => {
    if (method === 'contract.grant.write' && args.contract_id === people[1].contract_id) throw new OwnerError('silent');
  };
  assert.equal((await ask(set)).ok, false);
  assert.deepEqual(grants('Owner'), extra.recipes);
  assert.deepEqual(grants('Second'), []);
  assert.deepEqual(readConfig(target).halfway, [extra.recipe]);
  await stop();
  owner.before = null;
  page = await start();
  assert.equal((await ask(set)).ok, false);
  const retry = await read();
  assert.ok(retry.partial && !retry.on);
  assert.ok((await ask({ ...set, ...choice(retry) })).ok);
  assert.deepEqual(grants('Second'), extra.recipes);
  for (const name of ['Third', 'Wall']) assert.deepEqual(grants(name), []);
  const before = await read();
  const local = await api(leavePass(join(folder, 'apps', 'auto-repair'), first + 2).link);
  // Even if the role and account count stay the same, a replacement
  // receives the current setting and invalidates the open review.
  assert.ok((await local.ask('/off', { contract_id: people[1].contract_id })).ok);
  assert.ok((await local.ask('/person', { name: 'Second', job: 'front-desk' })).ok);
  assert.notEqual(owner.named('Second').contract_id, people[1].contract_id);
  assert.deepEqual(grants('Second'), extra.recipes);
  assert.equal((await ask({ ...set, ...choice(before), on: false })).ok, false);
  const current = await read();
  assert.deepEqual(current.roles, before.roles);
  assert.ok((await local.ask('/extra', { recipe: extra.recipe, on: false })).ok);
  assert.equal((await ask({ ...set, ...choice(current) })).ok, false);
  assert.equal((await read()).on, false);
  assert.deepEqual(grants('Owner'), []);
  assert.deepEqual(grants('Second'), []);
});

it('checks Recued grants in bounded pages without changing custom permissions or assuming an unreadable account is safe', async t => {
  const owner = makeOwner({});
  const { file, start } = await fixture(t, ownerOptions(owner));
  const people = [];
  for (let i = 0; i < 25; i++) {
    const name = 'Staff ' + i, key = await owner.call('collection.contract.mintContract', { display_name: name });
    people.push({ ...key, name, job: i ? 'counter' : 'front-desk' });
  }
  const permission = 'recipe.recued-workshop/list-shared-customers';
  for (const i of [0, 24]) owner.named('Staff ' + i).may.add(permission);
  people[2].contract_id = 'unknown';
  writeConfig({ ...readConfig(file), people }, file);
  const page = await start();
  const ask = body => page.ask('/sharing', body);
  const view = await ask({ action: 'read' });
  const check = { ...choice(sharingRule(view, 'queue-desk', 'customer')), action: 'check' };
  const first = (await ask(check)).check;
  assert.deepEqual([first.checked, first.total], [24, 25]);
  assert.deepEqual(first.issues.map(i => i.reason), ['remaining', 'unknown']);
  const last = (await ask({ ...check, offset: first.checked })).check;
  assert.deepEqual(last.issues, [{ name: 'Staff 24', role: 'Counter', reason: 'custom' }]);
  assert.equal(owner.calls.filter(([m]) => m === 'contract.grant.read').length, 25);
  assert.ok(!owner.calls.some(([m]) => m === 'contract.grant.write'));
  assert.equal(readConfig(file).extras, undefined);
});

const careOf = (page, action, extra = {}) => page.ask('/care', { action, ...extra });
const reportOf = (view, app) => view.apps.find(a => a.id === app).report;

it('keeps checks local until requested, separates import access and restores an owner pause across a restart', async t => {
  const owner = makeOwner();
  const { start, stop, save, first, folder, file } = await fixture(t, ownerOptions(owner));
  const app = 'event-photos', target = join(folder, 'apps', app, 'config.json');
  save(app, first + 2, target);
  let page = await start();
  const read = async (check = false) => reportOf(await careOf(page, 'automations', { check }), app);
  const choose = async (role, on, extra) => {
    const item = (await read()).access.find(a => a.role === role);
    return careOf(page, 'access', { role, app, on, version: item.version, confirmed: true, ...extra });
  };
  for (const [headers, reason] of [[{ 'x-setup': 'wrong' }, 'closed'], [{ 'x-forwarded-for': '127.0.0.1' }, 'here']])
    assert.equal((await page.ask('/care', { action: 'automations', check: true }, headers)).why, reason);
  assert.ok((await read()).access.every(a => !a.on && !a.grants));
  assert.equal((await choose('automation', true, { confirmed: false })).ok, false);
  assert.equal((await choose('automation', true, { role: 'imports' })).ok, false);
  assert.equal((await choose('automation', true, { app: 'queue-desk' })).ok, false);
  assert.equal(owner.lines(), 0);
  assert.ok((await choose('automation', true)).ok);
  assert.ok((await choose('imports', true)).ok);
  const config = readConfig(target);
  assert.ok(config.import_key && config.automation_key && config.import_key !== config.automation_key);
  assert.equal(readConfig(file).automation_key, undefined);
  const before = await read(true);
  for (const item of before.access) assert.equal(item.grants, 'match');
  assert.doesNotMatch(JSON.stringify(before), /key-for-|contract_id|bearer|automation_key|import_key/);
  const change = { app, role: 'automation', confirmed: true, paused: true, version: before.access[0].version };
  const calls = owner.calls.length;
  assert.ok((await careOf(page, 'pause', change)).ok);
  assert.equal((await careOf(page, 'pause', { ...change, paused: false })).ok, false);
  assert.equal(owner.calls.length, calls);
  await stop();
  page = await start();
  const held = await read();
  assert.ok(held.access[0].paused && !held.access[1].paused);
  assert.ok((await careOf(page, 'pause', { ...change, version: held.access[0].version, paused: false })).ok);
  assert.equal(readConfig(target).automation_key, config.automation_key);
  const grant = owner.named('Event Photos automations');
  const [[token, key]] = grant.keys;
  grant.keys.set(token, 'replacement');
  const replaced = await read(true);
  assert.deepEqual(replaced.access.map(item => item.grants), ['inactive', 'match']);
  assert.ok(!JSON.stringify(replaced).includes(hashOf('replacement')));
  grant.keys.set(token, key);
  grant.may.clear();
  assert.equal((await read(true)).access[0].grants, 'missing');
  assert.equal(grant.may.size, 0);
  owner.before = async (method, args) => {
    if (method === 'collection.contract.revokeContract' && args.contract_id === grant.contract_id) throw new OwnerError('silent');
  };
  assert.equal((await choose('automation', false)).ok, false);
  const failed = await read();
  assert.ok(failed.cleanup && !failed.access[0].on && failed.access[1].on);
  assert.ok(!readConfig(target).automation_key && owner.named('Event Photos automations'));
  assert.equal((await choose('automation', true)).ok, false);
  owner.before = null;
  const local = await api(leavePass(join(folder, 'apps', app), first + 2).link);
  assert.ok((await local.ask('/tidy', {})).ok);
  assert.equal((await read()).cleanup, false);
  assert.equal(owner.named('Event Photos automations'), undefined);
  assert.equal(readConfig(target).import_key, config.import_key);
});

it('reports private background activity as counts and checks Recued schedules without resuming them', async t => {
  const owner = makeOwner(), { start, save, first, folder } = await fixture(t, ownerOptions(owner));
  const app = 'auto-repair', home = join(folder, 'apps', app);
  const file = join(home, 'config.json'), config = save(app, first + 2, file);
  const { contract_id } = await owner.call('collection.contract.mintContract', { display_name: 'Worker' });
  writeConfig({ ...config, automation_key: 'unpublished', contracts: { automation: contract_id }, automation_paused: true }, file);
  const journal = shiftFile(home, config), secret = 'private customer details';
  const desk = 'customer-desk', office = join(folder, 'apps', desk), path = join(office, 'config.json');
  const other = save(desk, first + 4, path);
  writeConfig({ ...other, automation_key: 'unpublished', contracts: { automation: 'second' }, automation_paused: true }, path);
  const key = hashOf(JSON.stringify([desk, other.secret, other.recued])).slice(0, 32);
  await writeFile(join(office, 'automations-' + key + '.json'), JSON.stringify({ history: [secret], rules: [
    { on: 'second', rule: { name: secret }, seen: {
      a: { status: 'failed', issue: secret }, b: { status: 'review', source: secret },
      c: { status: 'sending', issue: secret }, d: { status: 'done', issue: secret },
    } },
  ] }));
  await writeFile(journal, JSON.stringify({ list: { rules: [{ on: contract_id, rule: { name: secret }, states: {} },
    { on: 'replaced', issue: secret }, { on: '' }], checked: 1, notes: [secret] } }));
  const { schedule } = await owner.call('schedules.create', { recipe_id: 'tell-me-each-morning',
    publisher_id: 'recued-workshop', mode: 'recurring', cron_expression: '15 8 * * *', enabled: true });
  owner.dishes.find(d => d.dish_id === schedule.dish_id).enabled = false;
  const page = await start();
  const overview = await page.ask('/manager', {});
  const { automation } = overview.apps.find(item => item.id === desk).report;
  assert.deepEqual([automation.paused, automation.review, automation.failed, automation.pending], [true, 1, 1, 1]);
  assert.doesNotMatch(JSON.stringify(overview), /private customer|unpublished|cron_expression|schedule_id|\.json/);
  const local = reportOf(await careOf(page, 'automations'), app);
  assert.deepEqual([local.state.total, local.state.enabled, local.state.problems], [3, 1, 0]);
  assert.ok(!local.state.stale && !local.schedules[0].state);
  assert.equal(owner.lines(), 0);
  const view = await careOf(page, 'automations', { check: true });
  const { review, pending, failed } = reportOf(view, desk).state;
  assert.deepEqual([review, pending, failed], [1, 1, 1]);
  const [daily] = reportOf(view, app).schedules;
  assert.deepEqual([daily.state, daily.at], ['paused', '08:15']);
  assert.equal(owner.dishes.find(d => d.dish_id === schedule.dish_id).enabled, false);
  assert.doesNotMatch(JSON.stringify(view), /private customer|unpublished|cron_expression|schedule_id|\.json/);
  await writeFile(journal, 'broken');
  assert.ok(reportOf(await careOf(page, 'automations'), app).state.unavailable);
});

it('keeps document controls local and restores immutable copies with issuing paused until numbering is checked', async t => {
  const { start, file, folder, save, first, stop, documentFor } = await fixture(t);
  writeConfig({ ...readConfig(file), customer_url: address(first + 1) }, file);
  const other = join(folder, 'apps', 'auto-repair', 'config.json');
  save('auto-repair', first + 2, other);
  await mkdir(readConfig(file).pictures, { recursive: true });
  const page = await start(), read = { action: 'read' };
  assert.equal((await page.ask('/pricing', read, { 'x-setup': 'wrong' })).why, 'closed');
  assert.equal((await page.ask('/pricing', read, { forwarded: 'for=192.0.2.1' })).why, 'here');
  const { version } = await page.ask('/pricing', read);
  const profile = { name: 'Retail', currency: 'EUR', mode: 'included', categories: [{ id: 'main', name: 'Main' }], taxes: [], rules: [] };
  const roles = ['auto-repair/front-desk', 'queue-desk/front-desk'];
  const view = await page.ask('/pricing', { action: 'publish', version, profile, roles, confirmed: true });
  assert.equal(view.profiles[0].active, 1);
  assert.equal(readConfig(other).pricing, undefined);
  assert.equal((await page.ask('/documents', read, { 'x-setup': 'wrong' })).why, 'closed');
  assert.equal((await page.ask('/documents', read, { forwarded: 'for=192.0.2.1' })).why, 'here');
  const designs = await page.ask('/documents', read);
  const { design } = designs.starters.find(d => d.design.kind === 'proposal');
  const published = await page.ask('/documents', { action: 'publish', version: designs.version, design,
    roles, issuers: ['queue-desk/front-desk'], confirmed: true });
  assert.equal(published.templates[0].active, 1);
  assert.equal(readConfig(other).documents, undefined);
  const create = () => {
    const act = body => documentFor('front-desk', body, { name: 'Sam', contract_id: 'sample' });
    const input = { id: published.templates[0].id, number: 1, date: '2026-12-31', answers: { customer: 'Anne' },
      items: [{ price: '20', category: 'main' }], pricing: { id: view.profiles[0].id, number: 1 } };
    const { review } = act({ action: 'preview', ...input });
    return act({ action: 'issue', ...input, review, confirmed: true });
  };
  const original = create();
  assert.equal(original.entry.number, 'Q-000001');
  const share = await page.ask('/documents', { action: 'invite', entry: 1, number: 'Q-000001', days: 7, confirmed: true });
  assert.ok(share.link?.startsWith(address(first + 1) + '/review#'));
  const next = await page.ask('/documents', { action: 'publish', version: published.version, ownerReview: true,
    design: designs.starters.find(d => d.design.kind === 'order').design, roles, issuers: roles, confirmed: true });
  const act = body => documentFor('front-desk', body, { name: 'Sam', contract_id: 'sample' });
  const order = { id: next.templates[1].id, number: 1, date: '2026-12-31', answers: { customer: 'Anne', work: 'Review' } };
  const { review } = act({ action: 'preview', ...order });
  assert.equal(act({ action: 'submit', ...order, review, confirmed: true }).request.state, 'pending');
  const overview = await page.ask('/manager', {});
  assert.equal(overview.pendingReviews, 1);
  assert.equal(overview.register.pending, 1);
  assert.doesNotMatch(JSON.stringify(overview.register), /Anne|Sam|sample|Review/);
  const invoicing = await page.ask('/documents', { action: 'publish', version: next.version, confirmed: true,
    design: designs.starters.find(d => d.design.kind === 'invoice').design, roles, issuers: roles, recordPayments: true });
  const bill = { id: invoicing.templates[2].id, number: 1, date: '2026-12-31', answers: { customer: 'Anne' },
    items: [{ price: '20', category: 'main' }], pricing: { id: view.profiles[0].id, number: 1 } };
  const issued = act({ action: 'issue', ...bill, review: act({ action: 'preview', ...bill }).review, confirmed: true });
  const deposit = { action: 'recordPayment', entry: issued.entry.id, number: issued.entry.number, paymentVersion: issued.account.version,
    amount: '2.32', received: issued.account.today, method: 'Cash', tap: randomUUID(), confirmed: true };
  const partial = await page.ask('/documents', deposit);
  assert.equal(partial.account.balance, '17.68');
  const app = 'queue-desk', password = 'workshop test password';
  const state = async () => reportOf(await careOf(page, 'backups', { check: true }), app);
  const backup = await careOf(page, 'backup', { app, version: (await state()).version, password, confirmed: true });
  assert.ok(backup.ok, backup.say);
  assert.ok((await state()).current);
  assert.equal(act({ ...deposit, paymentVersion: partial.account.version, tap: randomUUID() }).account.balance, '15.36');
  assert.equal((await state()).current, false);
  assert.equal(create().entry.number, 'Q-000002');
  const cancelled = await page.ask('/documents', { action: 'withdraw', id: published.templates[0].id, version: invoicing.version, confirmed: true });
  assert.equal(cancelled.templates[0].active, 0);
  assert.equal((await state()).current, false);
  const withdraw = await page.ask('/pricing', { action: 'withdraw', id: view.profiles[0].id, version: view.version, confirmed: true });
  assert.equal(withdraw.profiles[0].active, 0);
  assert.equal((await state()).current, false);
  const request = { file: backup.file, password };
  const preview = await page.ask('/maintenance', { action: 'preview', ...request });
  const restored = await page.ask('/maintenance', { action: 'restore', ...request, confirmed: preview.summary.fingerprint });
  assert.ok(restored.ok && !restored.installed);
  assert.equal(readConfig(restored.location).pricing[0].versions[0].profile.name, 'Retail');
  assert.equal(readConfig(restored.location).pricing[0].withdrawn, 0);
  assert.equal(readConfig(restored.location).documents[0].versions[0].design.title, 'Quotation');
  assert.equal(readConfig(restored.location).documents[0].active, 1);
  const archive = makeRegister({ settings: { current: readConfig(restored.location) }, folder: dirname(restored.location) });
  assert.equal(archive.numbers().paused, true);
  assert.equal(archive.history({ action: 'history' }).rows.length, 2);
  const account = archive.history({ action: 'copy', entry: deposit.entry }).account;
  assert.equal(account.balance, '17.68');
  assert.equal(account.canRecord, false);
  assert.equal(account.payments[0].prepare, undefined);
  assert.throws(() => archive.history({ ...deposit, tap: randomUUID(), paymentVersion: account.version }), /numbering/);
  assert.deepEqual(archive.history({ action: 'copy', entry: 1 }).paper, original.paper);
  assert.equal(archive.history({ action: 'copy', entry: 1 }).entry.reply.state, 'revoked');
  assert.equal(archive.reviews({ action: 'reviewList' }).rows[0].state, 'cancelled');
  assert.equal((await page.ask('/documents', { action: 'copy', entry: 1 })).entry.reply.state, 'waiting');
  assert.equal((await page.ask('/documents', { action: 'reviewList' })).rows[0].state, 'pending');
  await stop();
  const after = await start();
  const reopened = await after.ask('/pricing', read);
  assert.equal(reopened.profiles[0].withdrawn, 1);
  assert.equal((await after.ask('/documents', read)).templates[0].active, 0);
  assert.equal((await after.ask('/documents', { action: 'history' })).rows.length, 3);
  assert.equal((await after.ask('/documents', { action: 'numbers' })).paused, false);
});

it('makes independent verified backups, catches stale reviews and distinguishes reminder dates from changed live work', async t => {
  const { start, file, folder, save, first } = await fixture(t);
  const app = 'customer-desk', path = join(folder, 'apps', app, 'config.json');
  const config = save(app, first + 2, path);
  for (const c of [readConfig(file), config]) await mkdir(c.pictures, { recursive: true });
  const page = await start();
  const read = async () => reportOf(await careOf(page, 'backups', { check: true }), app);
  const before = await read();
  const password = 'workshop test password', original = { app, version: before.version, confirmed: true };
  assert.equal((await careOf(page, 'backup', { ...original, password, confirmed: false })).ok, false);
  assert.ok((await careOf(page, 'reminder', { ...original, days: 30 })).ok);
  assert.equal((await careOf(page, 'backup', { ...original, password })).ok, false);
  const request = { ...original, version: (await read()).version, password };
  assert.equal((await careOf(page, 'restore', request)).ok, false);
  const made = await careOf(page, 'backup', request);
  assert.equal(made.ok, true, made.say);
  assert.equal(made.location, join(folder, 'apps', app, 'backups', made.file));
  assert.equal((await careOf(page, 'backup', request)).ok, false);
  const local = await api(leavePass(join(folder, 'apps', app), first + 2).link);
  const preview = await local.ask('/maintenance', { action: 'preview', file: made.file, password });
  assert.ok(preview.summary.same);
  const restored = await local.ask('/maintenance', { action: 'restore', file: made.file, password, confirmed: preview.summary.fingerprint });
  assert.ok(restored.ok && !restored.installed);
  assert.notEqual(restored.location, path);
  assert.equal(readConfig(restored.location).secret, config.secret);
  assert.deepEqual(readConfig(path), config);
  const verified = await read();
  assert.ok(verified.recent && verified.current && verified.days === 30);
  const firstBackup = reportOf(await careOf(page, 'backups'), 'queue-desk');
  assert.ok(!firstBackup.recent && firstBackup.days === 7);
  await writeFile(join(folder, 'apps', app, 'logo.svg'), 'new content');
  const changed = await read();
  assert.ok(changed.recent && !changed.current);
  assert.doesNotMatch(JSON.stringify(changed), /workshop test password|\.workshop|config\.json/);
  await rm(join(made.location, 'index'));
  const missing = await read();
  assert.ok(missing.changed && !missing.recent && !missing.current);
});

it('keeps an accepted demo form local to its setup as a reusable, unpublished starter after restart', async t => {
  const { first, start, stop, folder, save, file } = await fixture(t);
  const sampleForm = { name: 'Intake sheet', term: 'Guest', question: 'Who should we ask?',
    service: 'Private consultation', price: '145.00', workflow: 'review' };
  writeConfig({ ...readConfig(file), sampleForm }, file);
  save('auto-repair', first + 2, join(folder, 'apps', 'auto-repair', 'config.json'));
  const page = await start(), read = { action: 'read' };
  const designs = await page.ask('/documents', read);
  const starter = designs.starters.find(s => s.design.name === sampleForm.name);
  assert.equal(starter.design.blocks[0].label, 'Guest');
  assert.match(starter.design.blocks[1].text, /Private consultation.*145\.00/);
  assert.equal(starter.design.blocks[2].label, sampleForm.question);
  assert.equal(designs.templates.length, 0);
  assert.doesNotMatch(JSON.stringify(await page.ask('/manager', {})), /Private consultation|Intake sheet/);
  const other = await api((await page.open('auto-repair')).link);
  assert.doesNotMatch(JSON.stringify(await other.ask('/documents', read)), /Private consultation|Intake sheet/);
  await stop();
  const again = await (await start()).ask('/documents', read);
  assert.deepEqual(again.starters.filter(s => s.design.name === sampleForm.name), [starter]);
  assert.equal(again.templates.length, 0);
});
