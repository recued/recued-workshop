/** A name on the internet for the customers' page, from the press to the page behind it. Caddy, whoever gives certificates, the router and Recued are made up (test/helpers/named.mjs and owner.mjs); the way from one to the next is the app's own, over real connections on
 *  this computer. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { come, nameOf, portsHere } from '../app/server/named.mjs';
import { readKits } from '../app/server/kits.mjs';
import { OwnerError } from '../app/server/owner.mjs';
import { endNames, freeOnes, makeCertificate, makeNames, makeStandInRouter, NAME, PRO, startNamed, US as ME } from './helpers/named.mjs';
import { makeOwner } from './helpers/owner.mjs';

after(endNames);
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); }), until = async (is) => { for (let i = 0; !await is(); i += 1) { if (i > 1500) throw new Error('it never came'); await wait(10); } };
const URN = (kind, says) => `HTTP 400 urn:ietf:params:acme:error:${kind} - ${says}`, LED = (at, ip = ME) => [`443 ${ip}:${at.ports.https} Recued Workshop`, `80 ${ip}:${at.ports.http} Recued Workshop`], fileOf = (at) => JSON.parse(readFileSync(at.file, 'utf8'));
/** The page as a customer opens it, and what comes back. */
const opened = (at) => come({ name: NAME, port: at.ports.https, secret: at.settings.current.secret, trusts: [at.given.cert] });
/** An app beside a Recued that has names. `names` and `way`: as in the made-up Recued, and `apart` when it does not find the app. */
const withRecued = async ({ names, way = {}, apart = false, old = false, ...more } = {}) => {
  const { names: all, front, way: state } = await makeNames(names, { apart, way });
  const owner = makeOwner({ names: all, way: state, old }), at = await startNamed({ recued: { owner, cert: front.cert }, ...more, config: { recued: 'http://127.0.0.1:7717', ...more.config } }); return Object.assign(at, { owner, front, changes: () => owner.calls.filter(([method]) => /set|remove/.test(method)).map(([, args]) => args) });
};

describe('a name', () => {
  it('⛔ counts only when the whole internet can know it, however somebody writes it', () => {
    for (const [typed, name] of [['shop.example.com', NAME], [' HTTPS://Shop.Example.com/ ', NAME], ['http://shop.example.com', NAME], ['shop.example.com.', NAME], ['ada.recued.net', PRO], ['taller-rueda.es', 'taller-rueda.es'], ['münchen.example', 'xn--mnchen-3ya.example']]) assert.equal(nameOf(typed), name, typed);
    for (const typed of ['', undefined, null, 'shop', 'localhost', 'shop.local', 'shop.lan', 'my.home', 'x.internal', '192.168.1.5', '203.0.113.7', '[::1]', 'shop.example.com:8443', 'shop.example.com/book', 'shop.example.com?a', 'ada@shop.example.com', '-a.example.com', 'a b.example.com', 'shop..example.com', 'shop_1.example.com', '*.example.com', {}]) assert.equal(nameOf(typed), null, String(typed));
  });
  it('⛔ each kind of computer takes customers in at the ports an ordinary account may open there', async () => {
    const free = async () => true, except = (taken) => async (port) => port !== taken; for (const platform of ['darwin', 'win32']) assert.deepEqual(await portsHere({ platform, uid: 501, free }), { https: 443, http: 80 }); assert.deepEqual(await portsHere({ platform: 'linux', uid: 0, free }), { https: 443, http: 80 });
    const file = '/proc/sys/net/ipv4/ip_unprivileged_port_start', low = existsSync(file) && Number(readFileSync(file, 'utf8')) <= 80; assert.deepEqual(await portsHere({ platform: 'linux', uid: 1000, free }), low ? { https: 443, http: 80 } : { https: 8443, http: 8080 });
    assert.deepEqual(await portsHere({ platform: 'darwin', free: except(80) }), { https: 443, http: null }, 'only who forgets the https misses that one'); await assert.rejects(portsHere({ platform: 'darwin', free: except(443) }), (error) => error.why === 'port_busy' && error.message === '443');
  });
});

describe('⛔ what would be done is said first, and asking changes nothing', { concurrency: 4 }, () => {
  const untouched = (at) => { assert.deepEqual(at.makers.asked, []); assert.equal(at.router.led.size, 0); assert.ok(!existsSync(join(at.folder, 'caddy'))); assert.equal(at.settings.current.named, undefined); if (at.owner) assert.deepEqual(at.changes(), []); };
  it('for a name of the shop’s own: which program comes from where, where the router has to lead, and what stands in the way', async () => {
    const at = await startNamed(), plan = async () => (await at.ask('', { name: NAME })).plan, size = at.its.bytes.length; assert.deepEqual(await plan(), { by: 'caddy', name: NAME, caddy: { version: '2.0.0', size, here: false }, system: process.platform, to: { address: ME, ...at.ports }, warns: [] });
    const warns = async (is) => { Object.assign(at.router, { outside: '203.0.113.7', gone: false }, is.router); at.names = 'names' in is ? is.names : ['203.0.113.7']; return (await plan()).warns; };
    for (const [is, all] of [[{ names: undefined }, []], [{ names: [] }, [{ why: 'leads_nowhere', say: '203.0.113.7' }]], [{ names: ['198.51.100.4'] }, [{ why: 'leads_elsewhere', say: '198.51.100.4', outside: '203.0.113.7' }]], [{ names: ['192.168.1.5'] }, [{ why: 'leads_inside', say: ME }]], [{ names: ['2001:db8::7', '203.0.113.7'] }, []], [{ router: { gone: true } }, [{ why: 'router_silent' }]],
      [{ router: { gone: true }, names: ['198.51.100.4'] }, [{ why: 'router_silent' }]], [{ router: { outside: '100.64.0.9' }, names: [] }, [{ why: 'no_own_address' }]], [{ router: { outside: '192.168.0.2' } }, [{ why: 'router_behind' }]], [{ router: { outside: undefined } }, []]]) assert.deepEqual((await warns(is)).map((one) => ({ ...one, ...(one.say === undefined ? {} : { say: one.say }) })), all, JSON.stringify(is));
    untouched(at);
  });
  it('for a name of Recued’s: the address, and whether to open Reception or ask the router', async () => {
    const at = await withRecued({ way: { port: 443 } }), { plan } = await at.ask('', { name: PRO });
    assert.deepEqual(plan, { by: 'recued', name: PRO, word: 'shop', port: 443, url: `https://${PRO}/reception/shop`, opens: true, asks: true, warns: [] });
    Object.assign(at.owner.way, { asks: true, open: true, cgnat: true }); at.names = []; const again = (await at.ask('', { name: PRO })).plan;
    assert.deepEqual([again.opens, again.asks, again.warns.map((one) => one.why)], [false, false, ['no_own_address']]); at.owner.way.cgnat = false; assert.deepEqual((await at.ask('', { name: PRO })).plan.warns.map((one) => one.why), ['leads_nowhere']);
    assert.deepEqual((await at.ask()).names, [PRO]); assert.equal((await at.ask('', { name: NAME })).plan.by, 'caddy', 'a name it does not have'); untouched(at);
  });
  it('keeps a name that leads to another program, and tells the owner when Recued does not know paths', async () => {
    const at = await withRecued(); await at.ask('', { name: PRO }); at.owner.names[0].program_port = 3000;
    assert.equal((await at.ask('', { name: PRO }))[0], 'name_program'); assert.equal((await at.ask('/on', { name: PRO }))[0], 'other'); assert.deepEqual((await at.ask()).names, [], 'nobody is offered what cannot be'); untouched(at);
    const old = await withRecued({ old: true }); assert.equal((await old.ask('', { name: PRO }))[0], 'update_recued'); untouched(old);
    const full = await withRecued({ way: { programs: Array.from({ length: 20 }, (_, i) => ({ word: `another-${i}`, port: 3000, enabled: false })) } }); assert.equal((await full.ask('', { name: PRO }))[0], 'paths_full'); untouched(full);
  });
  it('a name of Recued’s without its certificate has to wait; one that Recued cannot lead here is not offered', async () => {
    for (const is of [{ cert_fingerprint: undefined }, { ownership_status: 'pending' }, { enabled: false }]) { const at = await withRecued({ names: [{ hostname: PRO, ...is }] }); assert.deepEqual((await at.ask()).names, []); assert.equal((await at.ask('', { name: PRO }))[0], 'name_waits', JSON.stringify(is)); assert.equal((await withRecued({ names: [{ hostname: PRO, cert_source: 'manual_upload', ...is }] }).then((one) => one.ask('', { name: PRO }))).plan.by, 'caddy'); }
    // Recued runs in a container here: what it calls this computer is the container. One on another computer is not even asked.
    const inside = await withRecued({ way: { lan: '172.17.0.2' } }); assert.deepEqual((await inside.ask()).names, []); assert.equal((await inside.ask('', { name: PRO })).plan.by, 'caddy'); const other = await withRecued({ config: { recued: 'http://192.168.1.9:7717' } }); assert.deepEqual((await other.ask()).names, []); assert.equal((await other.ask('', { name: PRO })).plan.by, 'caddy'); assert.deepEqual(other.owner.calls, []);
    // An older one says less, and one that does not answer says so.
    const silent = await withRecued(); silent.owner.failOn(1, { gone: true }); assert.equal((await silent.ask('', { name: PRO }))[0], 'silent'); assert.deepEqual((await silent.ask()).names, [], 'somebody can still type a name');
  });
  it('⛔ Caddy cannot take a name from the staff or Recued, and nothing goes on without a plan', async () => {
    const at = await startNamed({ config: { staff_url: `https://${NAME}`, recued: 'https://recued.example.com' } }); for (const [name, why] of [[NAME, 'name_in_use'], ['recued.example.com', 'name_in_use'], ['shop', 'not_a_name'], ['', 'not_a_name']]) assert.equal((await at.ask('', { name }))[0], why, name); assert.equal((await at.ask('/on', { name: 'other.example.com' }))[0], 'other');
    await at.ask('', { name: 'other.example.com' }); assert.equal((await at.ask('/on', { name: 'more.example.com' }))[0], 'other', 'not the one that was read'); at.taken = new OwnerError('port_busy', '443'); assert.deepEqual(await at.ask('', { name: 'other.example.com' }), ['port_busy', '443']); untouched(at);
  });
});

describe('through Caddy', { concurrency: 4 }, () => {
  it('⛔ one press: the program comes, the router leads here, the certificate is there, and customers get the page, and nobody else’s', async () => {
    const at = await startNamed(), said = await at.on(), url = `https://${NAME}`; assert.deepEqual(said.on, { by: 'caddy', name: NAME, url }); const { work } = said; assert.deepEqual([work.done, work.failed, work.router, work.answers, work.at, work.steps], [true, undefined, undefined, false, 'look', ['bring', 'router', 'start', 'certificate', 'look']]); assert.ok(!('going' in work));
    assert.deepEqual(at.router.leads(), LED(at)); assert.deepEqual([at.settings.current.customer_url, at.settings.current.named], [url, { by: 'caddy', name: NAME, led: ME }]); assert.deepEqual([fileOf(at).customer_url, fileOf(at).named], [url, { by: 'caddy', name: NAME, led: ME }]); assert.deepEqual(await opened(at), { certificate: 'good', ours: true }); assert.equal(at.visitor, '127.0.0.1');
    assert.deepEqual(await new Promise((done) => { get({ host: '127.0.0.1', port: at.ports.http, path: '/book', headers: { host: NAME } }, (reply) => { reply.resume(); done([reply.statusCode, reply.headers.location]); }); }), [308, `https://${NAME}/book`]); assert.deepEqual(await come({ name: 'other.example.com', port: at.ports.https, secret: 'x', trusts: [at.given.cert] }), {}, 'under another name there is nothing');
    // Off again: nothing is open, and the program stays for the next time.
    assert.deepEqual(await at.ask('/off', {}), {}); assert.deepEqual([at.router.leads(), at.runs(), at.settings.current.customer_url, at.settings.current.named], [[], false, '', undefined]); assert.ok(!('named' in fileOf(at))); assert.deepEqual(await at.ask('', undefined, true), { on: undefined, work: undefined }); assert.equal((await at.ask('', { name: NAME })).plan.caddy.here, true); at.comesBack = true; const again = await at.on(); assert.deepEqual([again.work.done, again.work.answers], [true, true]); assert.equal(at.makers.asked.length, 1);
  });
  it('⛔ whatever fails, nothing stays open: no way in, no program that runs, and no address that leads nowhere', async () => {
    const FAILS = [['caddy_fetch', 'bring', (at) => { at.makers.does = [404, 404, 404, 404]; }], ['caddy_other', 'bring', (at) => { at.makers.bytes = Buffer.alloc(at.its.bytes.length, 1); }], ['port_busy', 'bring', (at) => { let n = 0; Object.defineProperty(at, 'taken', { get: () => ((n += 1) > 1 ? new OwnerError('port_busy', '443') : undefined) }); }], ['not_let_in', 'certificate', (at) => at.authority({ says: URN('connection', 'Timeout during connect') })],
      ['too_often', 'certificate', (at) => at.authority({ says: URN('rateLimited', 'too many failed authorizations (5)') })], ['app', 'certificate', (at) => { at.broken = true; }]];
    for (const [why, step, breaks] of FAILS) {
      const at = await startNamed({ config: { customer_url: 'https://shop.trycloudflare.com' } }); breaks(at); const { on, work } = await at.on(); assert.deepEqual([work.failed?.why, work.at, on, work.done], [why, step, undefined, undefined]); assert.deepEqual(at.router.leads(), [], why); assert.deepEqual([at.settings.current.named, at.settings.current.customer_url], [undefined, 'https://shop.trycloudflare.com'], 'the address of before stays'); if (step === 'certificate') assert.ok(!at.runs(), why); await at.end(); at.end = async () => undefined;
    }
  });
  it('a router that does not do it is no end: somebody can have set it by hand, and the page says where it has to lead', async () => {
    const at = await startNamed({ is: { no: 606 } }), { work, on } = await at.on(); assert.equal(work.done, true); assert.equal(work.router, undefined, 'the certificate came, so it leads here'); assert.deepEqual(at.settings.current.named, { by: 'caddy', name: NAME, by_hand: ME }); assert.equal(on.trouble, undefined, 'one that nobody asked to do it is no trouble');
    // It leads to the address this computer had then.
    at.router.here = '192.168.1.31'; assert.deepEqual((await at.ask()).on.trouble, { why: 'router_old', say: ME }); assert.equal((await at.ask()).on.to.address, '192.168.1.31');
    const shut = await startNamed({ is: { gone: true } }); shut.authority({ says: URN('connection', 'Timeout during connect') }); const no = (await shut.on()).work; assert.deepEqual([no.failed.why, no.router, no.to], ['not_let_in', { why: 'router_silent' }, { address: ME, ...shut.ports }]);
  });
  it('⛔ pressed twice, or stopped in the middle, it is done once and leaves nothing', async () => {
    const at = await startNamed(); await at.ask('', { name: NAME }); await Promise.all([at.ask('/on', { name: NAME }), at.ask('/on', { name: NAME })]); await at.ask('/off', {}); const { work } = await at.done(); assert.equal(work.done, true, 'off waits until it is through'); assert.equal(at.makers.asked.length, 1);
    for (const step of ['bring', 'certificate']) { const one = await startNamed(); if (step === 'bring') one.makers.does = ['silent']; else one.authority({ says: undefined, cert: 'no certificate', key: 'x' }); await one.ask('', { name: NAME }); await one.ask('/on', { name: NAME }); await until(async () => (await one.ask('', undefined, true)).work.at === step); const began = Date.now(); await one.named.stop(); assert.ok(Date.now() - began < 7000, step); assert.deepEqual(one.router.leads(), []); assert.equal(one.settings.current.named, undefined); if (step === 'certificate') assert.ok(!one.runs()); }
  });
});

describe('from then on', { concurrency: 4 }, () => {
  /** An app that had the name before, and starts again. */
  const before = async (how = async () => undefined) => { const first = await startNamed(); await first.on(); await first.end({ keep: true }); first.end = async () => undefined; assert.equal(first.router.leads().length, 0); await how(first); return first.folder; };
  it('⛔ it is on again when the app starts, asks the router for another hour, and all of it ends with the app', async () => {
    const at = await startNamed({ folder: await before(), more: { every: 40 } }); assert.deepEqual(at.settings.current.named, { by: 'caddy', name: NAME, led: ME }); await at.named.start(); assert.deepEqual(await opened(at), { certificate: 'good', ours: true }); assert.deepEqual(at.router.leads(), LED(at)); assert.deepEqual(at.makers.asked, []); assert.equal((await at.ask('', undefined, true)).on.trouble, undefined);
    for (const one of at.router.led.values()) one.for = 1; await until(() => [...at.router.led.values()].every((one) => one.for === 3600)); at.router.here = '192.168.1.8'; await until(() => at.settings.current.named.led === '192.168.1.8'); assert.deepEqual(at.router.leads(), LED(at, '192.168.1.8')); assert.deepEqual(at.logged, []); await at.named.stop(); assert.deepEqual([at.router.leads(), at.runs()], [[], false]);
  });
  it('⛔ what is wrong is said, once in the log and as long as it lasts on the page, and is over when it works again', async () => {
    const at = await startNamed({ folder: await before(), more: { every: 40 } }), trouble = async () => (await at.ask('', undefined, true)).on.trouble; await at.named.start(); at.router.gone = true; await until(async () => (await trouble())?.why === 'router_silent'); await wait(150); assert.deepEqual(at.logged, ['The router does not lead customers here any more: router_silent']); at.router.gone = false; await until(async () => await trouble() === undefined); assert.equal(at.logged.at(-1), 'The router lets customers in again.');
    process.kill(at.around().pid, 'SIGKILL'); await until(() => at.logged.some((line) => line.startsWith('Caddy ended'))); await until(async () => await trouble() === undefined && (await opened(at)).ours); await at.ask('/off', {}); assert.equal(await trouble().catch(() => undefined), undefined);
  });
  it('⛔ a port that another program has when the app starts is waited for, and the owner reads that meanwhile', async () => {
    const at = await startNamed({ folder: await before() }); at.taken = new OwnerError('port_busy', '443'); const up = at.named.start(); await until(async () => (await at.ask('', undefined, true)).on.trouble?.why === 'port_busy'); await wait(100); assert.deepEqual(at.logged, [`“${NAME}” is not open: 443`]); at.taken = undefined; await up; assert.equal((await opened(at)).ours, true); assert.equal((await at.ask('', undefined, true)).on.trouble, undefined);
    // Turned off while it waits, it does not come back.
    const off = await startNamed({ folder: await before() }); off.taken = new OwnerError('port_busy', '443'); const waits = off.named.start(); await wait(60); await off.ask('/off', {}); off.taken = undefined; await waits; assert.deepEqual(await opened(off), {}); assert.equal(off.settings.current.named, undefined);
  });
  it('a new try takes the place of the one that runs: the port it has is the app’s own', async () => { const at = await startNamed(); await at.on(); const { pid } = at.around(), { on, work } = await at.on(); assert.deepEqual([work.done, on.trouble, work.failed], [true, undefined, undefined]); assert.notEqual(at.around().pid, pid); assert.equal((await opened(at)).ours, true); assert.equal(at.makers.asked.length, 1); });
  it('a new try that fails leaves what was on as it was, and it goes on by itself', async () => {
    const at = await startNamed({ folder: await before() }); await at.named.start(); assert.equal((await at.ask('', { name: NAME })).plan.by, 'caddy'); at.taken = new OwnerError('port_busy', '443'); await at.ask('/on', { name: NAME }); const { work } = await at.done(); assert.equal(work.failed.why, 'port_busy'); assert.equal(at.settings.current.named.name, NAME); at.taken = undefined; await until(async () => (await opened(at)).ours === true); assert.deepEqual(at.router.leads(), LED(at));
    assert.equal((await at.ask('', { name: 'other.example.com' })).plan.name, 'other.example.com'); assert.equal((await at.ask('/on', { name: 'other.example.com' }))[0], 'other', 'one at a time');
  });
  it('a certificate that nobody renews is said before customers read of it', async () => {
    const DAY = 86_400_000, from = Date.now() - 80 * DAY, at = await startNamed({ folder: await before((one) => writeFileSync(join(one.folder, 'caddy', 'data', 'certificate.json'), JSON.stringify(makeCertificate(NAME, { from, to: from + 90 * DAY })))) }); await at.named.start(); assert.deepEqual((await at.ask('', undefined, true)).on.trouble, { why: 'certificate_old' });
  });
  it('⛔ an app that was brought up to date opens the page with the Caddy that is there, and goes over to the newer one by itself', async () => {
    const folder = await before(), at = await startNamed({ folder, version: '2.1.0' }); at.makers.does = ['silent']; const up = at.named.start(); await until(async () => at.makers.asked.length === 1 && (await opened(at)).ours === true); assert.deepEqual(readdirSync(join(folder, 'caddy')).filter((name) => /^\d/.test(name)), ['2.0.0'], 'the newer one is on its way'); await at.named.stop(); await up;
    const next = await startNamed({ folder, version: '2.1.0' }); await next.named.start(); assert.equal((await opened(next)).ours, true); assert.deepEqual(readdirSync(join(folder, 'caddy')).filter((name) => /^\d/.test(name)), ['2.1.0']); assert.equal(next.makers.asked.length, 1);
  });
});

describe('through Recued', { concurrency: 4 }, () => {
  const LEADS = (at, word = 'shop') => ({ word, port: at.door, enabled: true }), BACK = { word: 'shop' }, ASKS = { key: 'network.auto_port_mapping', value: true }, STOPS = { ...ASKS, value: false };
  const OPEN = { path: 'reception', resolution: { lan: true, public: true } }, CLOSED = { path: 'reception', resolution: { lan: true, public: false } };
  it('⛔ one press opens Reception, leads a path here and asks the router. Turning it off takes back just the path', async () => {
    const at = await withRecued({ way: { inside: true, says: [{ outcome: 'idle' }, { outcome: 'mapped' }] } }); at.comesBack = true;
    const { on, work } = await at.on(PRO), url = `https://${PRO}:${at.front.port}/reception/shop`; assert.deepEqual([work.done, work.steps, work.router, work.answers, on], [true, ['recued', 'router', 'look'], undefined, true, { by: 'recued', name: PRO, url, opened: true }]); assert.deepEqual(at.changes(), [OPEN, LEADS(at), ASKS]);
    assert.deepEqual([at.settings.current.customer_url, at.settings.current.named], [url, { by: 'recued', name: PRO, word: 'shop', port: at.front.port, opened: true }]); assert.deepEqual([at.makers.asked, at.router.told], [[], []], 'the app itself fetches and asks nothing'); assert.equal((await at.ask()).on.trouble, undefined);
    await at.ask('/off', {}); assert.deepEqual(at.changes().slice(3), [BACK]); assert.deepEqual([at.settings.current.customer_url, at.settings.current.named, at.owner.way.programs, at.owner.way.open, at.owner.way.asks], ['', undefined, [], true, true]);
  });
  it('uses the app’s path for new customers and keeps the previous Reception address on upgrade', async () => {
    const kits = await readKits();
    for (const [industry, word] of [['event-photos', 'photos'], ['auto-repair', 'repair']]) {
      const kit = kits.find((one) => one.id === industry);
      const programs = [], at = await withRecued({ way: { open: true, asks: true, programs }, more: { pathWord: () => kit.pathWord } });
      const { plan } = await at.ask('', { name: PRO });
      assert.equal(plan.url, `https://${PRO}:${at.front.port}/reception/${word}`);
      programs.push({ word: 'shop-2', port: at.door, enabled: true });
      assert.equal((await at.on(PRO)).on.url, `https://${PRO}:${at.front.port}/reception/shop-2`);
    }
  });
  it('leaves other programs their words and keeps a link that works, also when a shorter one is free again', async () => {
    const programs = [{ word: 'shop', port: 3000, enabled: true }, { word: 'shop-2', port: 3001, enabled: false }], at = await withRecued({ way: { open: true, asks: true, programs }, config: { staff_url: `https://${PRO}` } });
    const { on } = await at.on(PRO); assert.equal(on.url, `https://${PRO}:${at.front.port}/reception/shop-3`); assert.equal(on.opened, undefined); assert.deepEqual(at.changes(), [LEADS(at, 'shop-3')]);
    programs.shift(); programs[1].enabled = false; assert.equal((await at.on(PRO)).on.url, on.url); assert.deepEqual(programs[1], LEADS(at, 'shop-3'));
    await at.ask('/off', {}); assert.deepEqual(programs, [{ word: 'shop-2', port: 3001, enabled: false }]); assert.equal(at.owner.way.open, true);
  });
  it('⛔ what the owner changed since stays theirs', async () => {
    const at = await withRecued(); await at.on(PRO); at.settings.current.customer_url = 'https://offers.example'; at.owner.way.programs[0].port = 3000;
    await at.ask('/off', {}); assert.equal(at.settings.current.customer_url, 'https://offers.example'); assert.equal(at.owner.way.programs[0].port, 3000); assert.equal(at.settings.current.named, undefined);
    const gone = await withRecued(); await gone.on(PRO); gone.owner.names.length = 0; await gone.ask('/off', {}); assert.deepEqual(gone.owner.way.programs, [], 'the path holds at other names too');
  });
  it('⛔ a press cannot open Reception without warning or take a path, a port or a name that was another when the owner read the plan', async () => {
    for (const [change, why] of [[(one) => { one.way.open = false; }, 'plan_changed'], [(one) => { one.way.port = 8443; }, 'plan_changed'], [(one) => one.way.programs.push({ word: 'shop', port: 3000, enabled: true }), 'plan_changed'], [(one) => { one.names[0].program_port = 3000; }, 'name_program']]) {
      const at = await withRecued({ way: { open: true } }); await at.ask('', { name: PRO }); change(at.owner); await at.ask('/on', { name: PRO }); assert.equal((await at.done()).work.failed.why, why); assert.deepEqual(at.changes(), []);
    }
    const at = await withRecued({ way: { open: true, asks: true } }); await at.ask('', { name: PRO }); at.owner.way.asks = false; await at.ask('/on', { name: PRO }); assert.equal((await at.done()).work.failed.why, 'plan_changed', 'the router’s switch'); assert.deepEqual([at.owner.way.programs, at.owner.way.asks], [[], false]);
  });
  it('⛔ an app that ends while the router is asked leaves no path behind', async () => {
    const at = await withRecued({ way: { open: true, asks: true, says: [{ outcome: 'idle' }] } }); await at.ask('', { name: PRO }); await at.ask('/on', { name: PRO }); await until(async () => (await at.ask('', undefined, true)).work.at === 'router'); await at.named.stop(); assert.deepEqual([at.owner.way.programs, at.settings.current.named], [[], undefined]);
  });
  it('a word taken while Reception opens stays with whoever took it, and a change to the shop’s own network stays too', async () => {
    const at = await withRecued({ way: { inside: true } }), theirs = { word: 'shop', port: 3000, enabled: true };
    at.owner.after = (method) => { if (method === 'exposure.set_path_resolution') { at.owner.after = null; at.owner.way.programs.push(theirs); at.owner.way.inside = false; } };
    assert.equal((await at.on(PRO)).work.failed.why, 'plan_changed'); assert.deepEqual(at.owner.way.programs, [theirs]); assert.deepEqual(at.changes(), [OPEN, { path: 'reception', resolution: { lan: false, public: false } }]);
  });
  it('⛔ where it does not work, the path and the switches go back to what they were', async () => {
    for (const [is, why] of [[{ way: { failure: 'port_in_use' } }, 'port_busy'], [{ way: { failure: 'permission_denied' } }, 'port_denied'], [{ way: { failure: 'tls_load_failed' } }, 'recued_port'], [{ apart: true }, 'recued_apart']]) {
      const at = await withRecued(is), { on, work } = await at.on(PRO); assert.deepEqual([work.failed?.why, on, at.owner.way.programs, at.owner.way.open, at.owner.way.inside, at.settings.current.customer_url], [why, undefined, [], false, false, ''], why); assert.notEqual(at.owner.way.asks, true);
    }
    const cut = await withRecued({ way: { inside: true } }); cut.owner.after = (method) => { if (method === 'server.setConfigField') cut.owner.failOn(1); }; const { work } = await cut.on(PRO); assert.equal(work.failed.why, 'silent'); assert.deepEqual(cut.changes(), [OPEN, LEADS(cut), ASKS, BACK, CLOSED, STOPS]);
    const before = await withRecued({ way: { open: true, asks: true }, apart: true }), off = { ...LEADS(before, 'shop-2'), enabled: false }; before.owner.way.programs.push({ ...off });
    assert.equal((await before.on(PRO)).work.failed.why, 'recued_apart'); assert.deepEqual(before.changes(), [LEADS(before, 'shop-2'), off]); assert.deepEqual(before.owner.way.programs, [off]);
  });
  it('takes back even a change whose answer was lost, and a change it could not save', async () => {
    for (const lost of ['reception.program.set', 'exposure.set_path_resolution', 'save']) {
      const at = await withRecued({ more: lost === 'save' ? { save: () => { throw new OwnerError('other'); } } : {} });
      at.owner.after = (method) => { if (method === lost) { at.owner.after = null; throw new OwnerError('silent'); } };
      const { work } = await at.on(PRO); assert.equal(work.failed.why, lost === 'save' ? 'other' : 'silent'); assert.deepEqual(at.owner.way.programs, []); assert.equal(at.owner.way.open, false); assert.notEqual(at.owner.way.asks, true);
    }
  });
  it('if taking a path back fails, it still closes Reception and tells the owner to check', async () => {
    const at = await withRecued({ apart: true }); at.owner.before = (method) => { if (method === 'reception.program.remove') throw new OwnerError('silent'); };
    assert.equal((await at.on(PRO)).work.failed.why, 'check_reception'); assert.equal(at.owner.way.open, false); assert.deepEqual(at.owner.way.programs, [LEADS(at)]);
  });
  it('a router that does not do it is told, with where it has to lead, and is no end', async () => {
    for (const [says, router] of [[{ outcome: 'unavailable' }, { why: 'router_silent' }], [{ outcome: 'failed', detail: 'no' }, { why: 'router_refuses', say: 'no' }], [{ outcome: 'conflict', held_by: '192.168.1.77' }, { why: 'router_taken', say: '192.168.1.77' }], [{ outcome: 'foreign_conflict' }, { why: 'router_taken' }], [{ unavailable: 'no_gateway' }, { why: 'router_silent' }], [{ outcome: 'mapped', cgnat: true }, { why: 'no_own_address' }], [{ outcome: 'foreign_ok' }, undefined]]) {
      const at = await withRecued({ way: { says: [{ outcome: 'idle', checked_at: 1 }, { ...says, checked_at: Date.now() + 60_000 }] } }), { work } = await at.on(PRO); assert.equal(work.done, true); assert.deepEqual(work.router, router, JSON.stringify(says)); assert.deepEqual(work.to, { address: ME, outside: at.front.port, https: at.front.port, http: null }); assert.equal(at.settings.current.named.by_hand, router && ME);
    }
    // What Recued found before it was told to ask is an old answer.
    const at = await withRecued({ way: { says: [{ outcome: 'unavailable', unavailable: 'no_gateway', checked_at: 1 }, { outcome: 'unavailable', unavailable: 'no_gateway', checked_at: 1 }, { outcome: 'mapped' }] } }); assert.deepEqual([(await at.on(PRO)).work.router, at.settings.current.named.by_hand], [undefined, undefined]);
  });
  it('⛔ says when Recued does not open it any more, and a line to Recued that is let go of stays until the work is through', async () => {
    const at = await withRecued(); await at.on(PRO); at.owner.way.programs.length = 0; assert.deepEqual((await at.ask()).on.trouble, { why: 'recued_apart' }); assert.deepEqual(at.logged, [`Recued does not open the customers’ page at “${at.settings.current.customer_url}” any more.`]); assert.equal((await at.on(PRO)).work.done, true); assert.equal((await at.ask()).on.trouble, undefined); assert.equal(at.settings.current.named.opened, true, 'it was the app that opened Reception');
    const slow = await withRecued({ way: { says: [{ outcome: 'idle' }, { outcome: 'idle' }, { outcome: 'mapped' }] } }); await slow.ask('', { name: PRO }); await slow.ask('/on', { name: PRO }); assert.equal(slow.settings.current.named, undefined); await slow.named.settled(); assert.equal(slow.settings.current.named.name, PRO); await slow.named.settled();
  });
  it('⛔ a name can go from Caddy to Recued, which needs the same port, and the other way round', async () => {
    const at = await withRecued({ names: [{ hostname: NAME, enabled: false, cert_source: 'manual_upload' }] }); assert.equal((await at.on()).work.by, 'caddy'); assert.ok(at.runs()); at.owner.names[0] = { ...at.owner.names[0], enabled: true }; at.owner.before = (method) => { if (method === 'reception.program.set') at.ran = at.runs(); }; at.owner.way.failure = 'port_in_use';
    const no = await at.on(); assert.deepEqual([no.work.by, no.work.failed.why, at.ran], ['recued', 'port_busy', false]); await until(async () => (await opened(at)).ours === true); assert.equal(at.settings.current.named.by, 'caddy', 'what was on goes on');
  });
});

it('no router is asked and nothing is fetched by an app without a name', async () => {
  const at = await startNamed(); await at.named.start(); await at.ask(); await wait(50); await at.named.stop(); assert.deepEqual([at.router.told, at.makers.asked, existsSync(join(at.folder, 'caddy'))], [[], [], false]); const [free] = await freeOnes(1); assert.deepEqual(await come({ name: NAME, port: free, secret: 'x' }), {}); const other = await makeStandInRouter(); await other.end();
});
