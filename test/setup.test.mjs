/** The setup page's side of the server, asked as the page asks it, with a made-up Recued behind it. `shop/install.test.mjs` presses
 *  the same buttons in a browser, with a real one. */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { readConfig } from '../app/server/config.mjs';
import { turnOff } from '../app/server/install.mjs';
import { mergeLayout } from '../app/server/layout.mjs';
import { appAt } from '../app/server/main.mjs';
import { OwnerError } from '../app/server/owner.mjs';
import { leavePass } from '../app/server/pass.mjs';
import { workshop } from '../app/server/updates.mjs';
import { makeSecrets } from '../app/server/secrets.mjs';
import { makeNames, NAME, PRO, US } from './helpers/named.mjs';
import { makeOwner } from './helpers/owner.mjs';
import { makeStandInTailscale } from './helpers/tailscale.mjs';
import { ALL_THREE, blocked, endAll, FORMS, HERE, keyOf, KIT, makeComputer, MARKET, MINUTE, NEW, passOf, slowly, standInOf, start, startWithName, THERE, until } from './helpers/setup.mjs';
import { PRICES, RATES } from '../industries/auto-repair/usual.mjs';
import { isClosed } from './helpers/strangers.mjs';

afterEach(endAll);

it('releases the temporary owner device immediately when Recued lacks the required setup capability', async () => {
  const at = await start({ owner: makeOwner({ old: true }) }), page = await at.open();
  assert.equal((await page.ask('/check-recued', {})).why, 'old');
  assert.equal((await page.ask('')).recued.connected, false);
  assert.deepEqual(at.owner.devices(), []);
  assert.deepEqual(at.begun, []);
});

it('rejects a different app’s answers, Recued or staff address before installing any pack or issuing keys', async () => {
  const at = await start(), page = await at.open();
  const checked = await page.ask('/check-recued', {});
  assert.equal(checked.recued.checked, true);
  const count = at.owner.calls.length;
  const setup = { recued: HERE, start: false, network: checked.network, plan: { preset: 'small', options: ['mail'] } };
  const submit = (patch) => page.ask('/install', { ...NEW, setup: { ...setup, ...patch } });
  for (const patch of [{ plan: { preset: 'service', options: [] } }, { plan: { preset: 'small', options: ['wall'] } },
    { recued: THERE }, { start: 'false' }, { network: 'http://example.org' }]) assert.equal((await submit(patch)).ok, false);
  assert.equal((await page.ask('/install', { kit: 'event-photos', setup })).ok, false);
  at.address = async () => '192.168.1.6';
  assert.match((await submit({})).say, /network changed/);
  assert.equal(at.owner.calls.length, count);
  assert.equal(at.settings.current, null);
  assert.equal((await page.ask('')).work, null);
});

it('a network change during installation undoes the new keys and never starts a listener on the other network', async () => {
  const at = await start(), page = await at.open();
  const { recued, network } = await page.ask('/check-recued', {});
  let looked = false;
  at.address = async () => { if (looked) return '192.168.1.7'; looked = true; return '192.168.1.5'; };
  const setup = { recued: recued.url, network, start: false, plan: { preset: 'small', options: [] } };
  assert.equal((await page.ask('/install', { ...NEW, setup })).ok, true);
  const { work } = await at.done(page);
  assert.match(work.failed.say, /network changed/);
  assert.equal(work.at, 'app');
  assert.deepEqual(at.names(), []);
  assert.deepEqual(at.begun, []);
  assert.equal(readConfig(at.file), null);
});

describe('who the page opens for', () => {
  const BEN = { industry: 'auto-repair', people: [{ name: 'Ben', job: 'mechanic', contract_id: 'c1' }] };
  it('⛔ whoever has not shown that they are the owner learns nothing and can do nothing', async () => {
    const at = await startWithName({ config: BEN }), page = at.page(), only = { ok: false, why: 'closed', installed: true };
    assert.deepEqual(await page.ask(''), only); await at.open(); for (const token of ['', 'made-up', 'é'.repeat(32)]) { page.token = encodeURIComponent(token); for (const path of ['', '/ask?i=0', '/layout', '/name', '/name?by_itself']) assert.deepEqual(await page.ask(path), only, path); }
    for (const path of ['/recued', '/install', '/tidy', '/person', '/code', '/off', '/moved', '/hide', '/by-itself', '/tailscale', '/extra', '/ask', '/look', '/logo', '/layout', '/layout/do', '/layout/allow', '/address', '/screens', '/looked', '/name', '/name/on', '/name/off', '/close']) assert.deepEqual(await page.ask(path, { contract_id: 'c1', kit: 'auto-repair', name: NAME }), only, path);
    assert.deepEqual([at.paired, at.asked, at.owner.calls, at.its.router.told], [[], 0, [], []]);
  });
  it('⛔ before the install no code opens it: anybody’s Recued could give one', async () => {
    const at = await start(), page = at.page(); for (const url of [undefined, 'http://evil.example']) assert.deepEqual(await page.ask('/open', { code: 'GOOD', url }), { ok: false, why: 'here' });
    assert.deepEqual(await page.ask(''), { ok: false, why: 'closed', installed: false }); assert.deepEqual(at.paired, []);
  });
  it('⛔ another website cannot press a button in it, and what opens it is no cookie, which every program at this address would be sent', async () => {
    const at = await start(), page = await at.open(); assert.equal(page.cookie, null); assert.ok(page.token.length >= 32);
    for (const headers of [{ origin: 'https://elsewhere.example' }, { 'sec-fetch-site': 'cross-site' }]) assert.deepEqual(await page.ask('/install', NEW, headers), { why: 'page' }); assert.equal((await page.ask('')).work, null);
  });
  it('⛔ a website whose name leads to this computer gets nothing at all', async () => {
    const at = await start(), asks = (host, path, body) => new Promise((done, fail) => { const req = request({ host: '127.0.0.1', port: at.port, path, method: body ? 'POST' : 'GET', headers: { host, origin: `http://${host}`, 'content-type': 'application/json' } }, async (reply) => { let said = ''; for await (const piece of reply) said += piece; done([reply.statusCode, said]); }); req.on('error', fail); req.end(body); });
    for (const path of ['/', '/setup', '/setup.js', '/api/setup', '/api/look']) for (const host of [`evil.example:${at.port}`, '127.0.0.1.evil.example', 'localhost.evil.example']) assert.deepEqual(await asks(host, path), [403, '{"why":"page"}'], `${host}${path}`);
    assert.equal((await asks('evil.example', '/api/setup/open', JSON.stringify({ pass: at.pass() })))[0], 403); for (const host of [`127.0.0.1:${at.port}`, `localhost:${at.port}`, `[::1]:${at.port}`]) assert.equal((await asks(host, '/setup'))[0], 200, host);
  });
  it('⛔ the link on this computer works once, for ten minutes, and no other account can read it', async () => {
    const at = await start(), { link, file } = leavePass(at.folder, 8790), pass = passOf({ link }); assert.match(link, /^http:\/\/127\.0\.0\.1:8790\/setup#pass=[\w-]{32}$/, 'by its number: a name can lead to somebody else’s program');
    assert.ok(isClosed(file)); assert.ok(readFileSync(file, 'utf8').includes(`location.replace("${link}")`));
    for (const wrong of ['x'.repeat(32), 'é'.repeat(32), pass.slice(1), '', null, 7, { pass }]) assert.equal((await at.page().ask('/open', { pass: wrong })).why, 'pass');
    const page = at.page(); assert.equal((await page.ask('/open', { pass })).ok, true); assert.equal((await page.ask('')).ok, true); assert.equal((await at.page().ask('/open', { pass })).why, 'pass'); assert.ok(!existsSync(file));
    const late = at.pass(); at.time += 11 * MINUTE; assert.equal((await at.page().ask('/open', { pass: late })).why, 'pass');
  });
  it('⛔ a program that only says it is this app is not believed, nor one that passes the question on', async () => {
    const at = await start(), other = mkdtempSync(join(tmpdir(), 'shop-other-')), relay = createServer((req, res) => { void (async () => { const reply = await fetch(`http://127.0.0.1:${at.port}${req.url}`); res.end(await reply.text()); })(); }); await new Promise((done) => { relay.listen(0, '127.0.0.1', done); });
    try {
      at.pass(); assert.deepEqual(await appAt(at.port, at.folder), { port: at.port, by_itself: false, version: workshop }); assert.equal(await appAt(relay.address().port, at.folder), undefined, 'passed on'); assert.equal(await appAt(1, at.folder), undefined, 'nobody there');
      leavePass(other, at.port); assert.equal(await appAt(at.port, other), undefined, 'another one’s settings'); await at.open(); assert.equal(await appAt(at.port, at.folder), undefined, 'nothing lies there');
    } finally { relay.closeAllConnections(); relay.close(); rmSync(other, { recursive: true, force: true }); }
  });
  it('⛔ later a code from its own Recued opens it too: on this computer or over https, never where somebody could read along', async () => {
    const at = await start({ config: { ...BEN, recued: THERE } }), page = at.page(), from = (origin) => ({ origin, 'x-forwarded-host': origin && new URL(origin).host });
    for (const origin of ['http://192.168.1.5:8790', 'http://staff.example', undefined]) assert.equal((await page.ask('/open', { code: 'GOOD' }, from(origin))).why, 'not_private', origin); assert.deepEqual(at.paired, []);
    assert.equal((await page.ask('/open', { code: 'wrong' })).why, 'code_wrong'); assert.equal((await page.ask('/open', { code: ' ' })).why, 'code_wrong');
    // The app knows where its Recued is: nobody can point it at another one.
    assert.equal((await page.ask('/open', { code: 'GOOD', url: 'http://evil.example' })).ok, true); assert.deepEqual(at.paired.at(-1), { url: THERE, code: 'GOOD' }); const phone = at.page(); assert.equal((await phone.ask('/open', { code: 'GOOD' }, from('https://staff.example'))).ok, true); assert.equal((await phone.ask('')).ok, true);
    const other = at.page(); let why; for (let i = 0; i < 6; i += 1) ({ why } = await other.ask('/open', { code: 'wrong' })); assert.equal(why, 'often'); const tried = at.paired.length; assert.equal((await other.ask('/open', { code: 'GOOD' })).why, 'often'); assert.equal(at.paired.length, tried);
    assert.equal((await phone.ask('/recued', { code: 'GOOD' })).ok, true, 'whoever tries outside does not lock out who is in'); at.time += 61_000; assert.equal((await other.ask('/open', { code: 'GOOD' })).ok, true);
  });
  it('there is one page at a time, and one nobody uses closes; both let go of Recued', async () => {
    const at = await start({ config: BEN }), now = () => [at.owner.lines(), at.owner.left()], first = await at.open(); assert.equal((await first.ask('/ask?i=0')).ok, true); assert.deepEqual(now(), [1, 0]);
    const second = await at.open(); assert.equal((await first.ask('')).why, 'closed'); assert.equal((await second.ask('/ask?i=0')).ok, true); assert.deepEqual(now(), [1, 1]);
    at.time += 14 * MINUTE; assert.equal((await second.ask('')).ok, true); at.time += 16 * MINUTE; assert.equal((await second.ask('')).why, 'closed'); assert.deepEqual(now(), [0, 2]);
    const third = await at.open(); await third.ask('/ask?i=0'); assert.equal((await third.ask('/close', {})).ok, true); assert.deepEqual(now(), [0, 3]); assert.equal((await third.ask('')).why, 'closed');
  });
  it('⛔ no line to Recued outlives the page it was for, also when the page closes while it is being made', async () => {
    const at = await start({ config: BEN }), now = () => [at.owner.lines(), at.owner.left()];
    /** `closes` is under way when the line comes; what it gives back is over some time after that. */
    const slow = async (closes) => { const page = await at.open(), many = at.paired.length, go = slowly(at), asked = page.ask('/ask?i=0'); await until(() => at.paired.length > many); const over = await closes(page); await new Promise((done) => { setTimeout(done, 20); }); go(); await over?.(); return asked; };
    assert.equal((await slow((page) => { const closing = page.ask('/close', {}); return () => closing; })).ok, true); assert.deepEqual(now(), [0, 1]);
    assert.equal((await slow(async () => { at.time += 16 * MINUTE; assert.equal((await at.page().ask('')).why, 'closed'); })).why, 'closed', 'nobody used it any more'); assert.deepEqual(now(), [0, 2]);
    await slow(() => { const ending = at.stop(); return () => ending; }); assert.deepEqual(now(), [0, 3], 'the program ended');
  });
  it('⛔ says that it is off the owner’s devices only when Recued confirmed that, and the next line takes off what a cut one could not', async () => {
    const at = await start({ config: BEN }), first = await at.open(); assert.deepEqual(await first.ask('/close', {}), { ok: true, gone: true }, 'it never was one'); const page = await at.open(); await page.ask('/ask?i=0'); assert.equal(at.owner.devices().length, 1);
    // Recued went away and came back: the page gets a new line, and the old device goes with that.
    at.owner.failOn(1, { gone: true }); assert.equal((await page.ask('/ask?i=0')).why, 'silent'); at.owner.back(); const [old] = at.owner.devices(); assert.equal((await page.ask('/ask?i=0')).ok, true); assert.equal(at.owner.devices().length, 1); assert.ok(!at.owner.devices().includes(old));
    at.owner.failOn(1, { gone: true }); await page.ask('/ask?i=0'); assert.deepEqual(await page.ask('/close', {}), { ok: true, gone: false }); assert.match(at.logged.join(), /Settings → Devices/); assert.equal((await page.ask('')).why, 'closed', 'it is closed here all the same'); at.owner.back();
    const next = await at.open(); assert.equal(at.owner.devices().length, 1); await next.ask('/ask?i=0'); assert.deepEqual(await next.ask('/close', {}), { ok: true, gone: true }); assert.deepEqual(at.owner.devices(), []);
  });
  it('⛔ a device whose line never opened is not forgotten: closing says so, and the next line takes it off', async () => {
    const at = await start({ config: BEN }), page = await at.open(); at.breaks = true; assert.equal((await page.ask('/ask?i=0')).why, 'silent'); const [old] = at.owner.devices(); assert.ok(old); assert.deepEqual(await page.ask('/close', {}), { ok: true, gone: false }); assert.match(at.logged.join(), /Settings → Devices/);
    at.breaks = false; const next = await at.open(); await next.ask('/ask?i=0'); assert.equal(at.owner.devices().length, 1); assert.ok(!at.owner.devices().includes(old)); assert.deepEqual(await next.ask('/close', {}), { ok: true, gone: true }); assert.deepEqual(at.owner.devices(), []);
    const far = await start({ local: null }), alone = await far.open(); far.breaks = true; assert.equal((await alone.ask('/recued', { code: 'GOOD', url: THERE })).why, 'silent'); assert.deepEqual(await alone.ask('/close', {}), { ok: true, gone: false }, 'with a code that was typed too');
  });
  it('⛔ a page that only looks again by itself stays open no longer for it', async () => {
    const at = await start({ config: BEN }), page = await at.open(); at.time += 14 * MINUTE; assert.equal((await page.ask('?by_itself')).ok, true); at.time += 2 * MINUTE; assert.equal((await page.ask('?by_itself')).why, 'closed');
  });
  it('it is a device of the owner’s only once a button needs that', async () => {
    const at = await start({ config: BEN }), page = await at.open(); await page.ask(''); await page.ask('/hide', {}); await page.ask('/address', { door: 'customer', url: '' }); assert.equal(at.asked, 0);
    await page.ask('/ask?i=0'); await page.ask('/ask?i=0'); assert.equal(at.asked, 1); assert.deepEqual(at.paired, [{ url: HERE, code: 'FROM-THE-COMMAND' }]);
  });
  it('⛔ a Recued on another computer is never mistaken for the one that happens to be here', async () => {
    const at = await start({ config: { ...BEN, recued: THERE } }), page = await at.open(); assert.equal((await page.ask('/ask?i=0')).why, 'code'); assert.deepEqual(at.paired, []); assert.equal(at.asked, 0, 'a code made here could end the one that the owner has in hand');
    assert.equal((await page.ask('/recued', { code: 'GOOD' })).ok, true); assert.equal((await page.ask('/ask?i=0')).ok, true); assert.deepEqual(at.paired, [{ url: THERE, code: 'GOOD' }]);
    const none = await start({ local: null }), alone = await none.open(); assert.deepEqual((await alone.ask('')).recued, { here: false, connected: false, url: null }); assert.equal((await none.press(alone)).work.failed.why, 'code');
    assert.equal((await alone.ask('/recued', { code: 'GOOD', url: 'not an address' })).why, 'address'); assert.equal((await alone.ask('/recued', { code: 'GOOD', url: 'localhost:7717' })).ok, true); assert.equal(none.paired.pop().url, HERE, 'never by a name'); assert.equal((await alone.ask('/recued', { code: 'GOOD', url: '192.168.1.9:7717' })).ok, true); assert.equal((await alone.ask('')).recued.connected, true);
    assert.equal((await none.press(alone)).work.done, true); assert.equal(none.settings.current.recued, THERE);
  });
  it('⛔ nor when the line to it is cut before anything is installed', async () => {
    const at = await start(), page = await at.open(); await page.ask('/recued', { code: 'GOOD', url: THERE }); at.owner.failOn(1, { gone: true }); assert.equal((await at.press(page)).work.failed.why, 'silent'); at.owner.back();
    assert.equal((await at.press(page)).work.failed.why, 'code'); assert.deepEqual((await page.ask('')).recued, { here: true, connected: false, url: THERE }); assert.deepEqual(at.paired.map((one) => one.url), [THERE]);
    assert.equal((await page.ask('/recued', { code: 'GOOD' })).ok, true); assert.equal((await at.press(page)).work.done, true); assert.equal(at.settings.current.recued, THERE);
  });
});

describe('the install', () => {
  it('first says all it will do, by the names Recued has for it', async () => {
    const at = await start(), page = await at.open(), said = await page.ask(''), kit = said.kits.find((one) => one.id === 'auto-repair');
    assert.deepEqual([said.installed, said.network, said.pictures, said.unfinished, said.damaged], [undefined, 'http://192.168.1.5:8790', join(at.folder, 'pictures'), [], undefined]); assert.deepEqual([kit.packs, kit.mails, kit.notifies], [['Auto Repair', 'Shop App'], ['Auto Repair'], ['Auto Repair']]);
    assert.ok(kit.screens.includes('See the cars')); assert.ok(kit.customers.length >= 3); assert.equal(kit.jobs[0].recipes.length, KIT.jobs[0].recipes.length); assert.ok(!JSON.stringify(said).includes('see-cars'), 'no ids'); assert.deepEqual([at.asked, readdirSync(at.folder)], [0, []]);
  });
  it('⛔ writes down the app’s keys for this account alone, and nothing that is the owner’s', async () => {
    const at = await start(), { said } = await at.installed(), kept = JSON.parse(readFileSync(at.file, 'utf8')); assert.deepEqual([at.file, kept.pictures].map(isClosed), [true, true]);
    const [screens, customers, you] = ['Auto Repair: screens', 'Auto Repair: customers’ page', 'Owner'].map((name) => at.owner.named(name));
    assert.deepEqual([kept.recued, kept.industry, kept.board_key, kept.page_key, kept.contracts], [HERE, 'auto-repair', keyOf(screens), keyOf(customers), { screens: screens.contract_id, customers: customers.contract_id }]);
    assert.deepEqual(kept.people, [{ name: 'Owner', job: 'front-desk', contract_id: you.contract_id }]); assert.deepEqual(readdirSync(at.folder).sort(), ['config.json', 'pictures']);
    assert.deepEqual([kept.staff_url, kept.customer_url, kept.staff_listen, kept.customer_listen], ['http://192.168.1.5:8790', '', { host: '0.0.0.0', port: 8790 }, { host: '127.0.0.1', port: 8791 }], 'the shop’s network reaches one door, the internet none'); assert.deepEqual(at.begun.length, 1);
    // A person’s key is nowhere: not in the settings, and not in the code on the screen either.
    assert.match(said.device.link, /^http:\/\/192\.168\.1\.5:8790\/#in=s\.[\w-]{32}&as=phone$/); assert.equal(at.standIns.keyOf(standInOf(said.device)), keyOf(you)); assert.match(said.device.svg, /^<svg/); for (const text of [JSON.stringify(said), readFileSync(at.file, 'utf8')]) assert.ok(!text.includes(keyOf(you))); assert.deepEqual(at.logged, []);
    assert.equal((await (await at.open()).ask('/install', NEW)).why, 'already');
  });
  it('⛔ when the app cannot start with it, everything is taken back', async () => {
    const at = await start({ begin: async () => { throw new Error('the port is taken'); } }), page = await at.open(), { work, kits: again, unfinished } = await at.press(page);
    assert.equal(work.failed.why, 'app'); assert.deepEqual([at.names(), unfinished], [[], []]); assert.ok(!existsSync(at.file)); assert.ok(again.length > 0); assert.match(at.logged.join(), /the port is taken/);
  });
  it('⛔ when the program is stopped halfway, no key stays behind', async () => {
    const at = await start({ owner: makeOwner({ market: MARKET }) }), page = await at.open(); let reached = false; at.owner.before = () => new Promise((done) => { setTimeout(done, 1); }); at.owner.after = (method) => { reached ||= method === 'chat.inbound_token.issue'; };
    await page.ask('/install', NEW); await until(() => reached); assert.ok(at.names().length > 0); assert.equal((await page.ask('/close', {})).why, 'busy'); assert.equal((await page.ask('/recued', { code: 'GOOD' })).why, 'busy');
    await at.stop(); assert.deepEqual(at.names(), []); assert.deepEqual([at.owner.lines(), at.owner.left()], [0, 1]); assert.deepEqual(readdirSync(at.folder), []); assert.deepEqual(at.begun, []);
  });
  it('⛔ another window cannot cut into it, and opens once it is over', async () => {
    const at = await start(), page = await at.open(), go = slowly(at); await page.ask('/install', NEW); await until(() => at.paired.length === 1); const pass = at.pass(), other = at.page(); assert.equal((await other.ask('/open', { pass })).why, 'busy');
    go(); assert.equal((await at.done(page)).work.done, true); assert.deepEqual(at.names(), ALL_THREE); assert.equal((await other.ask('/open', { pass })).ok, true); assert.equal((await page.ask('')).why, 'closed');
  });
  it('⛔ wherever Recued goes away in it, the page knows what is still on there, and the next press turns that off first', async () => {
    const whole = await start(); await whole.installed(); const all = whole.owner.calls.length; let some = 0;
    for (let nth = 1; nth <= all; nth += 1) {
      const at = await start(), page = await at.open(); at.owner.failOn(nth, { gone: true }); const { work, unfinished } = await at.press(page), on = at.names(), what = `call ${nth}, ${at.owner.calls[nth - 1][0]}`;
      assert.equal(work.failed.why, 'silent', what); assert.deepEqual(unfinished.map((one) => one.name).sort(), on, what); if (on.length > 0) some += 1; assert.ok(!existsSync(at.file), what);
      at.owner.back(); const again = await at.press(page); assert.equal(again.work.done, true, what); assert.deepEqual(at.names(), ALL_THREE, what); assert.deepEqual(again.unfinished, [], what);
    }
    assert.ok(all > 20 && some > 10, `${all} calls, ${some} of them after something was made`);
  });
  it('⛔ a call that fails while Recued is there leaves nothing on', async () => {
    const whole = await start(); await whole.installed(); for (let nth = 1; nth <= whole.owner.calls.length; nth += 1) { const at = await start(), page = await at.open(); at.owner.failOn(nth); const { work, unfinished } = await at.press(page); assert.equal(work.done, undefined); assert.deepEqual([at.names(), unfinished], [[], []], at.owner.calls[nth - 1][0]); }
  });
  it('⛔ what it had made when the computer went off is turned off by the next one that runs', async () => {
    const at = await start(), page = await at.open(); at.owner.after = (method) => { if (method === 'chat.inbound_token.issue') at.owner.failOn(1, { gone: true }); }; await at.press(page); at.owner.after = null; assert.ok(at.names().length > 0); at.owner.back();
    const next = await start({ folder: at.folder, owner: at.owner }), one = await next.open(), many = at.names().length; assert.equal((await one.ask('')).unfinished.length, many); assert.deepEqual(await one.ask('/tidy', {}), { ok: true, off: many, unfinished: [] }, 'also when the line it needed did it already'); assert.deepEqual([at.names(), (await one.ask('')).unfinished], [[], []]); assert.deepEqual(readdirSync(at.folder), []);
  });
  it('⛔ turns off nothing the app uses, whatever is written down, and nothing that was made in another Recued', async () => {
    const at = await start(), { page } = await at.installed(), { contract_id: stray } = await at.owner.call('collection.contract.mintContract', { display_name: 'Stray' }), file = join(at.folder, 'unfinished.json'), mine = at.owner.alive().map((one) => one.contract_id);
    await page.ask('/close', {}); writeFileSync(file, JSON.stringify([...mine.map((contract_id) => ({ recued: HERE, contract_id })), { recued: THERE, contract_id: 'c-there' }])); const again = await at.open(); assert.equal((await again.ask('/ask?i=0')).ok, true);
    assert.deepEqual(at.names(), ALL_THREE); assert.equal(at.owner.contracts.get(stray).off, true); assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), [{ recued: THERE, contract_id: 'c-there' }]);
  });
  it('⛔ says that something was turned off only when it was, and which Recued has the rest', async () => {
    const at = await start(), { page } = await at.installed(), made = async (display_name) => (await at.owner.call('collection.contract.mintContract', { display_name })).contract_id, stray = await made('Ben'), other = await made('Cara'), file = join(at.folder, 'unfinished.json');
    await page.ask('/ask?i=0'); writeFileSync(file, JSON.stringify([{ recued: HERE, contract_id: stray, name: 'Ben' }, { recued: HERE, contract_id: other, name: 'Cara' }, { recued: THERE, contract_id: 'c-there', name: 'Owner' }]));
    const ben = { contract_id: stray, name: 'Ben' }, there = { contract_id: 'c-there', name: 'Owner', elsewhere: THERE }; assert.equal((await page.ask('')).unfinished.length, 3);
    // Recued is there, and will not do it for one of them now.
    at.owner.before = (method, { contract_id }) => { if (method === 'collection.contract.revokeContract' && contract_id === stray) throw new OwnerError('busy_now', 'Recued is busy.'); };
    assert.deepEqual(await page.ask('/tidy', {}), { ok: false, why: 'busy_now', say: 'Recued is busy.', unfinished: [ben, there] }); assert.ok(at.names().includes('Ben') && !at.names().includes('Cara')); assert.deepEqual((await page.ask('')).unfinished, [ben, there]);
    assert.equal((await page.ask('/looked', { contract_id: stray })).why, 'other', 'this page can do it itself'); at.owner.before = null; assert.deepEqual(await page.ask('/tidy', {}), { ok: true, off: 1, unfinished: [there] }); assert.ok(!at.names().includes('Ben'));
    // One that the app uses stands there when it stopped just after saving. It was not left on, and it stays on.
    const { contract_id } = at.owner.named('Owner'), both = () => writeFileSync(file, JSON.stringify([{ recued: HERE, contract_id, name: 'Owner' }, { recued: THERE, contract_id: 'c-there', name: 'Owner' }])); both(); assert.deepEqual((await page.ask('')).unfinished, [there]); both(); assert.deepEqual(await page.ask('/tidy', {}), { ok: true, off: 0, unfinished: [there] }); assert.deepEqual(at.names(), ALL_THREE);
    assert.deepEqual(await page.ask('/looked', { contract_id: 'c-there' }), { ok: true, unfinished: [] }); assert.ok(!existsSync(file));
  });
  it('⛔ a list that cannot be read is not an empty one: it is kept, the owner is told, and what can be read of it is still turned off', async () => {
    const at = await start(), { page } = await at.installed(), { contract_id } = await at.owner.call('collection.contract.mintContract', { display_name: 'Ben' }), file = join(at.folder, 'unfinished.json'), aside = `${file}.damaged`, cut = '[{"recued":"http://127.0.0.1:7717","contract_id":"c-9';
    writeFileSync(file, cut); const said = await page.ask(''); assert.deepEqual([said.unfinished, said.damaged, readFileSync(aside, 'utf8')], [[], true, `${cut}\n`]); assert.ok(isClosed(aside));
    // A second one is kept with the first, and work goes on with a list of its own.
    writeFileSync(file, JSON.stringify([{ recued: HERE, contract_id, name: 'Ben' }, { recued: HERE }, { contract_id: 'c-of-nowhere', name: 'Eve' }])); assert.equal((await page.ask('/person', { name: 'Dee', job: 'mechanic' })).ok, true); assert.deepEqual((await page.ask('')).unfinished.map((one) => one.name), ['Ben']); assert.equal((await page.ask('/tidy', {})).ok, true); assert.deepEqual(at.names(), ['Auto Repair: customers’ page', 'Auto Repair: screens', 'Dee', 'Owner']);
    const kept = readFileSync(aside, 'utf8').trim().split('\n'); assert.equal(kept.length, 2); assert.equal(kept[0], cut); assert.deepEqual([(await page.ask('')).damaged, existsSync(file)], [true, false]); assert.deepEqual(await page.ask('/looked', {}), { ok: true, unfinished: [] }); assert.ok(!existsSync(aside));
  });
  it('⛔ what cannot be written down is turned off on the spot, and the page hears what is on whatever went wrong', async () => {
    const at = await start(), { page } = await at.installed(), add = (name) => page.ask('/person', { name, job: 'mechanic' }), goneAfter = (method) => { at.owner.after = (one) => { if (one === method) at.owner.failOn(1, { gone: true }); }; }, back = () => { at.owner.after = null; at.owner.back(); };
    let free = blocked(at, 'unfinished.json'); assert.deepEqual(await add('Ben'), { ok: false, why: 'app', unfinished: [] }); assert.deepEqual(at.names(), ALL_THREE); assert.match(at.logged.join('\n'), /POST \/api\/setup\/person: .*EISDIR/); assert.ok(!/still on/.test(at.logged.join('\n')));
    goneAfter('collection.contract.mintContract'); assert.equal((await add('Ben')).why, 'app'); assert.match(at.logged.join('\n'), /“Ben” is still on in Recued, and the app could not write that down/); assert.ok(at.names().includes('Ben')); back(); await turnOff({ call: at.owner.call }, at.owner.named('Ben').contract_id); free();
    // It is made, and then the settings cannot be saved: nobody was given its key.
    free = blocked(at, 'config.json'); assert.deepEqual(await add('Cara'), { ok: false, why: 'app', unfinished: [] }); assert.deepEqual(at.names(), ALL_THREE); goneAfter('chat.inbound_token.issue'); const no = await add('Cara'); assert.deepEqual([no.why, no.unfinished.map((one) => one.name)], ['app', ['Cara']]); assert.ok(at.names().includes('Cara')); back(); free();
    assert.equal((await page.ask('/tidy', {})).off, 1); assert.deepEqual(at.names(), ALL_THREE); assert.equal((await add('Cara')).ok, true);
  });
  it('a failed try is over once Recued is connected anew, and not before', async () => {
    const at = await start({ local: null }), page = await at.open(); await page.ask('/recued', { code: 'GOOD', url: THERE }); at.owner.failOn(1, { gone: true }); assert.equal((await at.press(page)).work.failed.why, 'silent'); at.owner.back(); assert.equal((await page.ask('')).work.failed.why, 'silent');
    assert.equal((await page.ask('/recued', { code: 'wrong', url: THERE })).why, 'code_wrong'); assert.equal((await page.ask('')).work.failed.why, 'silent'); assert.equal((await page.ask('/recued', { code: 'GOOD', url: THERE })).ok, true); const said = await page.ask(''); assert.deepEqual([said.work, said.recued.connected], [null, true]); assert.equal((await at.press(page)).work.done, true);
    assert.equal((await page.ask('/recued', { code: 'GOOD' })).ok, true); assert.equal((await page.ask('')).work.done, true, 'one that worked stays the newest thing on the page');
  });
  it('a refusal is told in Recued’s own words, and pressing again starts over', async () => {
    const at = await start({ owner: makeOwner() }), page = await at.open(), { work } = await at.press(page); assert.deepEqual([work.at, work.failed.why, work.failed.say], ['packs', 'unpublished', 'Shop App']);
    Object.assign(at.owner.market, MARKET); assert.equal((await at.press(page)).work.done, true); assert.equal((await page.ask('/install', { kit: 'nothing' })).why, 'already');
  });
});

it('every reason it can give has words on the page', () => {
  const read = (path) => readFileSync(new URL(`../app/${path}`, import.meta.url), 'utf8'), page = read('page/setup.js'), words = page.slice(page.indexOf('const WHY = {'), page.indexOf('const reason ='));
  const given = new Set(['setup', 'install', 'owner', 'recued', 'yours', 'named', 'remote', 'caddy', 'entrance', 'router'].flatMap((name) => [...read(`server/${name}.mjs`).matchAll(/(?:OwnerError|refused|failed)\((.*?)\)(?=[;, })]|$)|\{ why: ('\w+')/gm)].flatMap(([, inside = '', plain = '']) => [...`${inside}${plain}`.matchAll(/'([a-z_]+)'/g)].map(([, why]) => why))));
  // The look at who answers gives two more. Three bring words of their own along, and `page` answers what no page of the app asks.
  for (const why of ['stranger', 'unknown']) given.add(why);
  for (const own of ['other', 'said', 'layout', 'page']) given.delete(own); assert.ok(given.size > 60 && ['sent_on', 'port', 'leads_elsewhere', 'recued_port', 'too_often', 'no_certificate', 'port_denied', 'router_forever'].every((why) => given.has(why)), [...given].join()); assert.deepEqual([...given].filter((why) => !new RegExp(`\\b${why}: `).test(words)), []);
});

describe('a name for the customers’ page', () => {
  const through = async (page) => { for (;;) { const said = await page.ask('/name?by_itself'); if (!said.work?.running) return said; await new Promise((done) => { setTimeout(done, 5); }); } };
  it('⛔ there is none before the install; one press puts the page on the internet, and it stays there when the setup is closed', async () => {
    const { starter } = makeComputer(), at = await startWithName({ more: { starter: { ...starter, asks: (_recued, router) => [`router: ${router}`] } } }), page = await at.open(); for (const [path, body] of [['/name'], ['/name', { name: NAME }], ['/name/on', { name: NAME }], ['/name/off', {}]]) assert.equal((await page.ask(path, body)).why, 'not_yet', path);
    await at.press(page); const before = await page.ask(''); assert.deepEqual([before.named, before.customer_url, before.by_itself.asks], [{}, '', ['router: false']]); const { plan } = await page.ask('/name', { name: NAME }); assert.deepEqual([plan.by, plan.name, plan.warns], ['caddy', NAME, []]); assert.deepEqual([at.its.makers.asked, at.its.router.leads(), (await page.ask('')).named], [[], [], {}], 'asking does nothing');
    assert.deepEqual(await page.ask('/name/on', { name: NAME }), { ok: true }); const on = { by: 'caddy', name: NAME, url: `https://${NAME}` }, said = await through(page); assert.deepEqual([said.ok, said.on, said.work.done], [true, on, true]); const { named, customer_url, by_itself } = await page.ask(''); assert.deepEqual([named.on, named.work.at, customer_url, by_itself.asks], [on, 'look', on.url, ['router: true']]);
    assert.deepEqual([readConfig(at.file).customer_url, readConfig(at.file).named], [on.url, { by: 'caddy', name: NAME, led: US }]); assert.equal((await page.ask('/close', {})).ok, true); assert.ok(at.its.runs()); assert.equal(at.its.router.leads().length, 2);
    const again = await at.open(); assert.deepEqual(await again.ask('/name/off', {}), { ok: true }); const after = await again.ask(''); assert.deepEqual([after.named, after.customer_url, at.its.runs(), at.its.router.leads()], [{}, '', false, []]);
  });
  it('⛔ a page that is closed in the middle does not cut off what Recued is asked for a name of its own', async () => {
    const { names, front, way } = await makeNames(undefined, { way: { says: [{ outcome: 'idle' }, { outcome: 'idle' }, { outcome: 'mapped' }] } }), owner = makeOwner({ market: MARKET, recipes: FORMS, names, way }), at = await startWithName({ owner, around: { recued: { cert: front.cert } } }), { page } = await at.installed();
    assert.deepEqual((await page.ask('/name')).names, [PRO]); assert.equal((await page.ask('/name', { name: PRO })).plan.by, 'recued'); assert.deepEqual(await page.ask('/name/on', { name: PRO }), { ok: true }); assert.equal(readConfig(at.file).named, undefined); assert.deepEqual(await page.ask('/close', {}), { ok: true, gone: true }); assert.equal(readConfig(at.file).named?.name, PRO); assert.deepEqual(way.programs, [{ word: 'shop', port: at.its.door, enabled: true }]);
  });
});

describe('starting by itself', () => {
  const on = (computer, more = {}) => start({ more: { starter: computer.starter, ...more } }), LAST = ['app', 'by_itself'];
  it('⛔ the page says so before the press, and the press tries it once the app runs', async () => {
    const computer = makeComputer({ asks: ['background'] }), at = await on(computer), page = await at.open(); assert.deepEqual((await page.ask('')).by_itself, { on: false, came: false, asks: ['background'] }); assert.equal(computer.tried, 0);
    const { work, by_itself, said } = await at.press(page); assert.deepEqual([work.done, work.at, work.steps.slice(-2)], [true, 'by_itself', LAST]); assert.deepEqual(by_itself, { on: true, came: true, asks: ['background'] }); assert.equal(said, null, 'it has a window'); assert.equal(at.begun.length, 1);
  });
  it('⛔ a computer that does not do it undoes nothing of the install, and the page does not say that it works', async () => {
    for (const [how, is] of [[{ refuses: 'EACCES: permission denied' }, { on: false, came: false, asks: [] }], [{ comes: false }, { on: true, came: false, asks: [] }]]) {
      const at = await on(makeComputer(how)), { work, by_itself, device } = await at.press(await at.open()); assert.equal(work.done, true); assert.deepEqual(by_itself, is); assert.equal(device.name, 'Owner'); assert.deepEqual(at.names(), ALL_THREE); assert.equal(at.logged.some((line) => line.includes('EACCES')), 'refuses' in how);
    }
  });
  it('⛔ a failed install puts nothing on the computer’s list', async () => { const computer = makeComputer(), at = await on(computer), page = await at.open(); at.owner.failOn(6, { gone: true }); assert.equal((await at.press(page)).work.done, undefined); assert.equal(computer.tried, 0); });
  it('it is turned off and on again on the page, which hears the computer’s own words when that fails', async () => {
    const computer = makeComputer(), at = await on(computer, { by_itself: true, said: '/there/app.log' }), { page, said } = await at.installed(); assert.equal(said.said, '/there/app.log'); assert.deepEqual(await page.ask('/by-itself', { on: false }), { ok: true }); assert.equal((await page.ask('')).by_itself.on, false);
    computer.refuses = 'Unit is masked.'; assert.deepEqual(await page.ask('/by-itself', { on: true }), { ok: false, why: 'no_list', say: 'Unit is masked.', unfinished: [] }); computer.refuses = undefined; assert.equal((await page.ask('/by-itself', { on: true })).ok, true); assert.deepEqual((await page.ask('')).by_itself, { on: true, came: true, asks: [] });
  });
  it('a computer that keeps no such list is not spoken of', async () => {
    for (const more of [{}, { starter: { can: async () => false } }]) { const at = await start({ more }), { page, said } = await at.installed(); assert.ok(!('by_itself' in said)); assert.equal(said.work.at, 'app'); assert.ok(!said.work.steps.includes('by_itself')); assert.equal((await page.ask('/by-itself', { on: true })).why, 'other'); }
  });
});

describe('people and screens', () => {
  const on = async (page) => (await page.ask('')).device;
  it('one more gets a key for what their job may do; the same name twice is refused', async () => {
    const at = await start(), { page } = await at.installed(); assert.deepEqual(await page.ask('/person', { name: ' Ben ', job: 'mechanic' }), { ok: true }); const ben = at.owner.named('Ben'), device = await on(page);
    assert.deepEqual([...ben.may].map((entry) => entry.split('/')[1]).sort(), [...KIT.jobs[1].recipes].sort()); assert.equal(at.standIns.keyOf(standInOf(device)), keyOf(ben)); assert.equal(device.link, `http://192.168.1.5:8790/#in=${standInOf(device)}&as=phone&name=Ben`);
    assert.equal((await page.ask('/person', { name: 'ben', job: 'mechanic' })).why, 'taken'); assert.equal((await page.ask('/person', { name: '', job: 'mechanic' })).why, 'name'); assert.equal((await page.ask('/person', { name: 'Cara', job: 'boss' })).why, 'job');
    await page.ask('/person', { name: 'Hall', job: 'wall' }); assert.match((await on(page)).link, /&as=wall&name=Hall$/); assert.deepEqual((await page.ask('')).people.map(({ name, job }) => [name, job]), [['Owner', 'front-desk'], ['Ben', 'mechanic'], ['Hall', 'wall']]); assert.deepEqual(readConfig(at.file).people.map((one) => one.name), ['Owner', 'Ben', 'Hall']);
    const twice = await Promise.all([1, 2].map(() => page.ask('/person', { name: 'Dee', job: 'mechanic' }))); assert.deepEqual(twice.map((one) => one.why ?? 'made').sort(), ['made', 'taken'], 'pressed twice at once'); assert.equal(at.names().filter((name) => name === 'Dee').length, 1);
  });
  it('⛔ wherever Recued goes away while someone is added, they are not on the list, and nothing of them stays on', async () => {
    const at = await start(), { page } = await at.installed(), add = (name) => page.ask('/person', { name, job: 'mechanic' }), before = at.owner.calls.length; await add('Ann'); const all = at.owner.calls.length - before; let some = 0;
    for (let nth = 1; nth <= all; nth += 1) {
      at.owner.failOn(nth, { gone: true }); const no = await add('Ben'); assert.equal(no.why, 'silent'); const said = await page.ask(''); assert.deepEqual(no.unfinished, said.unfinished, 'the answer itself says what is left on'); const what = at.owner.calls.at(-1)[0]; assert.deepEqual(said.people.map((one) => one.name), ['Owner', 'Ann'], what); assert.equal(said.unfinished.length, at.names().length - 4, what); some += said.unfinished.length;
      at.owner.back(); assert.equal((await add('Ben')).ok, true, what); assert.deepEqual(at.names(), ['Ann', ...ALL_THREE.slice(0, 2), 'Ben', 'Owner'], what); assert.deepEqual((await page.ask('')).unfinished, [], what); const { people } = await page.ask(''); await page.ask('/off', { contract_id: people.at(-1).contract_id });
    }
    assert.ok(all > 5 && some > 3, `${all} calls, ${some} of them after the contract was made`);
  });
  it('⛔ a code opens nothing any more once it is taken off the screen, or after a quarter of an hour', async () => {
    const at = await start(), { page, said } = await at.installed(), first = standInOf(said.device); await page.ask('/person', { name: 'Ben', job: 'mechanic' }); const second = standInOf(await on(page)), good = () => [first, second].map((standIn) => at.standIns.keyOf(standIn) !== undefined);
    assert.deepEqual(good(), [true, true], 'the one before may still be on its way to somebody'); await page.ask('/hide', {}); assert.deepEqual([good(), await on(page)], [[true, false], null]); at.time += 14 * MINUTE; assert.deepEqual(good(), [true, false]); await page.ask(''); at.time += MINUTE; assert.deepEqual(good(), [false, false]);
    const { contract_id } = at.owner.named('Ben'); await page.ask('/code', { contract_id }); assert.equal((await on(page)).name, 'Ben'); at.time += 14 * MINUTE; assert.equal((await on(page)).name, 'Ben'); at.time += MINUTE; assert.equal(await on(page), null); await page.ask('/code', { contract_id }); await page.ask('/off', { contract_id }); assert.equal(await on(page), null);
  });
  it('⛔ nor once the page that showed it is closed, or another window has taken over', async () => {
    const at = await start(), { page, said } = await at.installed(), first = standInOf(said.device), good = (standIn) => at.standIns.keyOf(standIn) !== undefined; assert.ok(good(first)); await page.ask('/close', {}); assert.ok(!good(first));
    const next = await at.open(); await next.ask('/person', { name: 'Ben', job: 'mechanic' }); const second = standInOf(await on(next)); assert.ok(good(second)); await at.open(); assert.ok(!good(second));
  });
  it('a new code ends the old one; whoever is turned off is off, also when Recued had ended it already', async () => {
    const at = await start(), { page } = await at.installed(); await page.ask('/person', { name: 'Ben', job: 'mechanic' }); const { contract_id } = at.owner.named('Ben'), [old] = at.owner.named('Ben').keys.values();
    assert.equal((await page.ask('/code', { contract_id })).ok, true); const keys = [...at.owner.named('Ben').keys.values()]; assert.equal(keys.length, 1); assert.notEqual(keys[0], old); assert.equal(at.standIns.keyOf(standInOf(await on(page))), keys[0]);
    assert.equal((await page.ask('/off', { contract_id })).ok, true); assert.equal(at.owner.named('Ben'), undefined); assert.equal((await page.ask('/off', { contract_id })).why, 'person'); assert.deepEqual(readConfig(at.file).people.map((one) => one.name), ['Owner']);
    await page.ask('/person', { name: 'Cara', job: 'mechanic' }); const cara = at.owner.named('Cara'); at.owner.contracts.delete(cara.contract_id); assert.equal((await page.ask('/off', { contract_id: cara.contract_id })).ok, true); assert.deepEqual((await page.ask('')).people.map((one) => one.name), ['Owner']);
  });
  const MAIL = 'email-quotation', ALONG = 'email-message', has = (at, name) => { const { may } = at.owner.named(name), [first, other] = [MAIL, ALONG].map((recipe) => may.has(`recipe.recued-workshop/${recipe}`)); assert.equal(first, other, 'the two go together'); return [first, may.has('data.mail')]; }, mail = async (page) => { const { on: is, half } = (await page.ask('')).extras.find((one) => one.recipe === MAIL); return [is, half]; };
  it('what is turned on for a job is on for everyone who has it, and for whoever comes later, until it is turned off', async () => {
    const at = await start(), { page } = await at.installed(); await page.ask('/person', { name: 'Ben', job: 'mechanic' }); assert.deepEqual(await mail(page), [false, false]); assert.equal((await page.ask('/extra', { recipe: MAIL, on: true })).ok, true); await page.ask('/person', { name: 'Cara', job: 'front-desk' });
    assert.deepEqual([has(at, 'Owner'), has(at, 'Ben'), has(at, 'Cara')], [[true, true], [false, false], [true, true]]); assert.ok(at.owner.named('Owner').always.has(MAIL)); assert.deepEqual(await mail(page), [true, false]);
    await page.ask('/extra', { recipe: MAIL, on: false }); assert.deepEqual([has(at, 'Owner'), has(at, 'Cara')], [[false, false], [false, false]]); assert.deepEqual(await mail(page), [false, false]); assert.equal((await page.ask('/extra', { recipe: 'change-shop-layout', on: true })).why, 'other');
  });
  it('⛔ one that stops halfway is neither on nor off, and says so until it is pressed again', async () => {
    const at = await start(), { page } = await at.installed(); await page.ask('/person', { name: 'Cara', job: 'front-desk' }); const turn = (on_) => page.ask('/extra', { recipe: MAIL, on: on_ }), both = () => ['Owner', 'Cara'].map((name) => has(at, name)[0]);
    // The first person has it by then, and the second not yet.
    at.owner.after = (method, { contract_id }) => { if (method === 'collection.contract.approvalsAhead' && contract_id === at.owner.named('Owner').contract_id) at.owner.failOn(2, { gone: true }); };
    assert.equal((await turn(true)).why, 'silent'); at.owner.after = null; assert.deepEqual([both(), await mail(page), readConfig(at.file).halfway], [[true, false], [false, true], [MAIL]]);
    at.owner.back(); await page.ask('/person', { name: 'Dee', job: 'front-desk' }); assert.equal(has(at, 'Dee')[0], false, 'nobody new gets it meanwhile'); await turn(true); assert.deepEqual([both(), has(at, 'Dee')[0], await mail(page)], [[true, true], true, [true, false]]);
    at.owner.failOn(3, { gone: true }); assert.equal((await turn(false)).why, 'silent'); assert.deepEqual([both(), await mail(page)], [[false, true], [false, true]]); at.owner.back(); await turn(false); assert.deepEqual([both(), await mail(page), readConfig(at.file).halfway], [[false, false], [false, false], []]);
  });
});

describe('files that Recued fetches from this app, for an email', () => {
  const FILES = 'email-invoice', MAIL = 'email-quotation', CHECK = 'check-invoice-files', NEAR = 'http://127.0.0.1:8790', LAN = 'http://192.168.1.5:8790';
  /** A shop with the owner, a front desk and a mechanic. `through`: the addresses at which Recued gets to this app. */
  const shop = async ({ through = [NEAR], leads = {}, ...more } = {}) => {
    const owner = makeOwner({ market: MARKET, recipes: FORMS, leads }), at = await start({ owner, ...more }), tried = [];
    owner.onRun = (recipe) => { if (recipe !== CHECK) return undefined; const { base_url } = owner.leads['shop-app']; tried.push(base_url); return through.includes(base_url) ? undefined : { success: false, errors: [{ code: 'NETWORK_ERROR', message: "connection.api call to 'shop-app' failed: fetch failed" }] }; };
    const page = await at.open(); if (more.local === null) assert.equal((await page.ask('/recued', { code: 'GOOD', url: THERE })).ok, true); await at.press(page); for (const [name, job] of [['Cara', 'front-desk'], ['Ben', 'mechanic']]) await page.ask('/person', { name, job });
    const turn = (recipe, on) => page.ask('/extra', { recipe, on }), may = (name) => [`recipe.recued-workshop/${FILES}`, 'data.mail', 'data.file'].map((entry) => owner.named(name).may.has(entry)), extra = async () => (await page.ask('')).extras.find((one) => one.recipe === FILES);
    return { at, owner, page, turn, may, extra, tried };
  };
  it('the owner reads what it puts on their Recued, and that nothing of it could send email besides', async () => { const { extra } = await shop(), { packs, mails, on: is } = await extra(); assert.deepEqual([packs, mails, is], [['Auto Repair: invoices by email'], [], false]); });
  it('⛔ turned on, Recued has a connection to this app with what its door asks for, and the front desk has the three switches', async () => {
    const { at, owner, turn, may, extra, tried } = await shop(); assert.deepEqual(await turn(FILES, true), { ok: true }); assert.deepEqual(owner.leads, { 'shop-app': { base_url: NEAR, auth: { type: 'bearer', token: makeSecrets(at.settings.current.secret).forRecued } } });
    assert.deepEqual([tried, may('Owner'), may('Cara'), may('Ben'), (await extra()).on], [[NEAR], [true, true, true], [true, true, true], [false, false, false], true]); assert.ok(owner.named('Cara').always.has(FILES)); assert.equal(owner.packs['auto-repair-email'].access, 'write');
    // Pressed again, it is made anew: the app may have another secret by now.
    assert.equal((await turn(FILES, true)).ok, true); assert.deepEqual(tried, [NEAR, NEAR]);
  });
  it('⛔ a Recued in a container, or on another computer, comes by the address the phones have', async () => {
    const box = await shop({ through: [LAN] }); assert.equal((await box.turn(FILES, true)).ok, true); assert.deepEqual([box.tried, box.owner.leads['shop-app'].base_url], [[NEAR, LAN], LAN]);
    const far = await shop({ through: [LAN], local: null }); assert.equal((await far.turn(FILES, true)).ok, true); assert.deepEqual(far.tried, [LAN], 'its own 127.0.0.1 is another computer');
  });
  it('⛔ where Recued does not get through, nobody gets anything, no connection stays, and the owner reads which address it was', async () => {
    const { owner, turn, may, extra } = await shop({ through: [] }); assert.deepEqual(await turn(FILES, true), { ok: false, why: 'app_unreached', say: LAN, unfinished: [] }); const { on: is, half } = await extra(); assert.deepEqual([owner.leads, may('Cara'), is, half], [{}, [false, false, false], false, false]);
  });
  it('⛔ a connection of that name that leads elsewhere is not touched', async () => {
    const theirs = { 'shop-app': { base_url: 'https://another.example' } }, { owner, turn, may, tried } = await shop({ leads: structuredClone(theirs) }); assert.deepEqual(await turn(FILES, true), { ok: false, why: 'other_connection', say: 'https://another.example', unfinished: [] }); assert.deepEqual([owner.leads, may('Cara'), tried], [theirs, [false, false, false], []]);
  });
  it('⛔ turned off, the connection goes, and what another extra still needs stays: also the other way round', async () => {
    const { owner, turn, may, extra } = await shop(), mail = () => owner.named('Cara').may.has(`recipe.recued-workshop/${MAIL}`); for (const each of [FILES, MAIL]) assert.equal((await turn(each, true)).ok, true);
    assert.equal((await turn(FILES, false)).ok, true); assert.deepEqual([owner.leads, may('Cara'), mail(), (await extra()).on], [{}, [false, true, false], true, false]); await turn(FILES, true); await turn(MAIL, false); assert.deepEqual([may('Cara'), mail()], [[true, true, true], false]);
    await turn(FILES, false); assert.deepEqual(may('Cara'), [false, false, false]);
    // The owner had deleted it in Recued already.
    await turn(FILES, true); delete owner.leads['shop-app']; assert.equal((await turn(FILES, false)).ok, true); assert.equal((await extra()).on, false);
  });
});

describe('the service the shop keeps its books in', () => {
  const QB = 'make-invoice-quickbooks', CORE = 'accounting-quickbooks', OURS = 'auto-repair-quickbooks', EXTRA = KIT.extras.find((one) => one.recipe === QB), CORE_NAME = 'Accounting & Bookkeeping - QuickBooks Online';
  /** What the service has, as `list-quickbooks-choices` tells it. */
  const HAS = { company: 'Taller Rueda SL', currency: 'EUR', us: false, items: ['Labour', 'Parts'], codes: ['IVA 21%', 'IVA 10%'], line_codes: ['IVA 21%', 'IVA 10%'] }, tells = (data) => ({ success: true, errors: [], output: { render: [{ type: 'summary', data }] } }), refuses = (error) => ({ success: false, errors: [error] });
  /** A shop with the owner, a front desk and a mechanic. `of`: its connections for the pack. */
  const shop = async ({ of = {}, packs } = {}) => {
    const owner = makeOwner({ market: MARKET, recipes: FORMS, ...(packs ? { packs } : {}), connections: { [CORE]: { slot: 'quickbooks', ...of } } }), at = await start({ owner }), ran = []; owner.answer = () => tells(HAS);
    owner.onRun = (recipe, values) => { ran.push([recipe, values]); return recipe === 'list-quickbooks-choices' ? owner.answer() : undefined; };
    const { page } = await at.installed(); for (const [name, job] of [['Cara', 'front-desk'], ['Ben', 'mechanic']]) await page.ask('/person', { name, job }); ran.length = 0;
    const turn = (on) => page.ask('/extra', { recipe: QB, on }), may = () => ['Owner', 'Cara', 'Ben'].map((name) => owner.named(name).may.has(`recipe.recued-workshop/${QB}`)), extra = async () => (await page.ask('')).extras.find((one) => one.recipe === QB);
    return { at, owner, page, ran, turn, may, extra, i: (await page.ask('')).asks.findIndex((one) => one.extra === QB) };
  };
  it('⛔ the owner reads which packs come along, by their names, and which of them can send email', async () => {
    const { extra, owner } = await shop(), { packs, mails, on } = await extra(); assert.deepEqual([packs, mails, on], [['Auto Repair: invoices in QuickBooks', CORE_NAME, 'Email / Outbox Pack'], [CORE_NAME], false]);
    assert.deepEqual(Object.keys(owner.packs), ['shop-app', 'auto-repair'], 'none of them is there before'); assert.equal((await extra()).half, false);
  });
  it('⛔ nobody gets it before the service is connected; then the one connection there is goes on the pack’s list', async () => {
    const { at, owner, turn, may, extra, ran } = await shop(), before = readFileSync(at.file, 'utf8'); assert.deepEqual(await turn(true), { ok: false, why: 'not_connected', say: 'QuickBooks', pack: CORE_NAME, unfinished: [] }, 'and which pack to open there');
    assert.deepEqual(may(), [false, false, false]); assert.equal(readFileSync(at.file, 'utf8'), before); assert.deepEqual([(await extra()).on, (await extra()).half], [false, false]); assert.deepEqual(ran, []);
    // The packs are there by then, so that the owner can connect it in Recued.
    assert.deepEqual(Object.entries(owner.packs).slice(2).map(([slug, { access, publisher }]) => [slug, access, publisher]).sort(), [[CORE, 'write', 'recued-core'], [OURS, 'write', 'recued-workshop'], ['email-outbox-pack', 'read', 'recued-core']]);
    owner.connections[CORE].free = ['books']; assert.equal((await turn(true)).ok, true); assert.deepEqual(owner.connections[CORE].on, ['books']); assert.deepEqual(may(), [true, true, false], 'the front desk, and not the mechanic'); assert.equal((await extra()).on, true); assert.ok(owner.named('Cara').always.has(QB), 'and nothing asks the first time');
    assert.deepEqual(ran, [['list-quickbooks-choices', {}]], 'it was asked once whether it lets the shop in');
  });
  it('⛔ what Xero has to allow comes back as a question, and only the list that was shown is a yes to it', async () => {
    const XERO = 'make-invoice-xero', { name } = KIT.extras.find((one) => one.recipe === XERO).packs.brings.find(({ slug }) => slug === 'accounting-xero'), wants = ['accounting.invoices', 'accounting.contacts'];
    const owner = makeOwner({ market: { ...MARKET, 'accounting-xero': { ...MARKET['accounting-xero'], wants } }, recipes: FORMS }), at = await start({ owner }), { page } = await at.installed(), before = structuredClone(owner.packs);
    for (const agreed of [undefined, null, true, [], wants.join(' '), { 0: wants[0], 1: wants[1] }, wants.slice(1)]) assert.deepEqual(await page.ask('/extra', { recipe: XERO, on: true, agreed }), { ok: false, why: 'allow', say: 'Xero', pack: name, wants, unfinished: [] }, JSON.stringify(agreed));
    assert.deepEqual(owner.packs, before, 'nothing is installed before the yes');
    assert.equal((await page.ask('/extra', { recipe: XERO, on: true, agreed: wants })).why, 'not_connected', 'the packs are there then, so that the owner can connect it'); assert.ok(owner.packs['accounting-xero'] && owner.packs['auto-repair-xero']);
  });
  it('⛔ of several connections the owner chooses, and never this app', async () => {
    for (const of of [{ free: ['one', 'two'] }, { on: ['one', 'two'] }, { on: ['gone', 'one', 'two'], off: ['gone'], free: ['three'] }]) { const { owner, turn, may } = await shop({ of }), before = structuredClone(owner.connections); assert.deepEqual([(await turn(true)).why, may(), owner.connections], ['which_connection', [false, false, false], before], JSON.stringify(of)); }
    for (const of of [{ on: ['one'], free: ['two'] }, { on: ['one', 'two'], chosen: 'two' }, { on: ['gone', 'one'], off: ['gone'], free: ['two'] }]) { const { owner, turn } = await shop({ of }), before = structuredClone(owner.connections); assert.deepEqual([(await turn(true)).ok, owner.connections], [true, before], JSON.stringify(of)); }
  });
  it('⛔ a service that does not let the shop in any more is told apart from one that does not answer, and nobody gets anything', async () => {
    const from = JSON.parse(readFileSync(new URL('./fixtures/recued-answers.json', import.meta.url), 'utf8')), errorOf = (name) => { const { result, errors } = from[name].body.result.structuredContent; return (result?.errors ?? errors)[0]; };
    const { owner, turn, may } = await shop({ of: { on: ['books'] } });
    for (const [why, name] of [['account', 'service_ended'], ['account', 'service_locked'], ['no_answer', 'service_away'], ['no_answer', 'service_down'], ['no_answer', 'service_busy']]) { owner.answer = () => refuses(errorOf(name)); assert.deepEqual([await turn(true), may()], [{ ok: false, why, say: 'QuickBooks', pack: CORE_NAME, unfinished: [] }, [false, false, false]], name); }
    owner.answer = () => refuses(errorOf('service_refused')); const said = await turn(true); assert.equal(said.why, 'said'); assert.match(said.say, /^(?!.*quickbooks).*The account period has closed\.$/);
    owner.answer = () => refuses({ code: 'NOT_AUTHORIZED', message: "'recued-core.accounting-quickbooks.item.list' is not allowed for this run, so it did not run. (operation_not_granted)" }); assert.deepEqual(await turn(true), { ok: false, why: 'level', say: CORE_NAME, unfinished: [] }); assert.deepEqual(may(), [false, false, false]);
  });
  it('⛔ Recued’s own pack stays as the owner has it, unless it is too old or somebody else’s', async () => {
    const there = (more) => ({ [CORE]: { version: MARKET[CORE].version + 2, publisher: 'recued-core', access: 'read', ...more } }), of = { on: ['books'] };
    const kept = await shop({ of, packs: there() }), before = structuredClone(kept.owner.packs[CORE]); assert.equal((await kept.turn(true)).ok, true); assert.deepEqual(kept.owner.packs[CORE], before); assert.ok(!kept.owner.calls.some(([method, args]) => method === 'packs.installBySlug' && args.slug === CORE));
    for (const [why, more] of [['pack_older', { version: MARKET[CORE].version - 1 }], ['other_pack', { publisher: 'somebody' }]]) { const { turn, may, owner } = await shop({ of, packs: there(more) }); assert.deepEqual(await turn(true), { ok: false, why, say: CORE_NAME, unfinished: [] }); assert.deepEqual([may(), owner.packs[OURS]], [[false, false, false], undefined]); }
  });
  it('its form offers the names the service has, and is there without them too', async () => {
    const { owner, page, turn, ran, i } = await shop({ of: { on: ['books'] } }); await turn(true); const choices = ({ fields }) => fields.filter((one) => one.choices).map((one) => [one.name, one.choices.map(({ value }) => value)]);
    const said = await page.ask(`/ask?i=${i}`), { items, codes } = HAS; assert.deepEqual(choices(said), [['work_item', items], ['part_item', items], ['tax_code', codes], ['parts_tax_code', codes], ['no_tax_code', codes]]); assert.equal(said.unread, undefined); assert.deepEqual(said.fields.map(({ name, value }) => [name, value]), [['work_item', ''], ['part_item', ''], ['tax_code', ''], ['parts_tax_code', ''], ['no_tax_code', ''], ['days', 0]]);
    ran.length = 0; assert.equal((await page.ask('/ask', { i, values: { work_item: 'Labour', part_item: '', tax_code: 'IVA 21%', parts_tax_code: '', no_tax_code: '', days: 30 } })).ok, true); assert.deepEqual(ran, [['set-up-quickbooks-invoices', { work_item: 'Labour', tax_code: 'IVA 21%', days: 30, clear: ['part_item', 'parts_tax_code', 'no_tax_code'] }]]);
    // What is saved is the add-on's own, and not the industry's.
    owner.records[`${OURS}/books/shop`] = { work_item: 'Labour', days: 30 }; owner.records['auto-repair/books/shop'] = { work_item: 'Another' }; assert.deepEqual((await page.ask(`/ask?i=${i}`)).fields.map(({ value }) => value), ['Labour', '', '', '', '', 30]);
    owner.answer = () => refuses({ code: 'TOKEN_REFRESH_FAILED', message: 'OAuth2 refresh returned 400 ' }); const without = await page.ask(`/ask?i=${i}`); assert.deepEqual([choices(without), without.unread, without.fields.length], [[], { why: 'account', say: 'QuickBooks', pack: CORE_NAME }, 6]);
    owner.onRun = () => refuses({ code: 'NETWORK_ERROR', message: 'quickbooks-accounting server error: 500 ' }); assert.deepEqual(await page.ask('/ask', { i, values: { work_item: 'Labour' } }), { ok: false, why: 'no_answer', say: 'QuickBooks', pack: CORE_NAME, unfinished: [] });
  });
  it('⛔ asks nothing that the company has no answer to; what was saved of it before is there, so it can be emptied', async () => {
    const { owner, page, turn, i } = await shop({ of: { on: ['books'] } }), names = async () => (await page.ask(`/ask?i=${i}`)).fields.map(({ name }) => name); await turn(true);
    owner.answer = () => tells({ ...HAS, us: true, codes: null, line_codes: null }); assert.deepEqual(await names(), ['work_item', 'part_item', 'days']);
    owner.answer = () => tells({ ...HAS, us: true, codes: [], line_codes: null }); assert.deepEqual(await names(), ['work_item', 'part_item', 'tax_code', 'days'], 'it has none yet, and is asked for one');
    owner.answer = () => tells({ ...HAS, us: true, codes: null, line_codes: null }); for (const none of ['', null]) { owner.records[`${OURS}/books/shop`] = { work_item: 'Labour', tax_code: none, days: 0 }; assert.deepEqual(await names(), ['work_item', 'part_item', 'days']); }
    owner.records[`${OURS}/books/shop`] = { work_item: 'Labour', tax_code: 'California', days: 0 }; const { fields } = await page.ask(`/ask?i=${i}`); assert.deepEqual(fields.map(({ name, value, choices }) => [name, value, choices?.length]), [['work_item', 'Labour', 2], ['part_item', '', 2], ['tax_code', 'California', undefined], ['days', 0, undefined]]);
  });
  it('turned off, nobody has it any more, and what was installed and connected stays', async () => {
    const { owner, turn, may, extra } = await shop({ of: { on: ['books'] } }); await turn(true); const kept = structuredClone([owner.packs, owner.connections]), asked = owner.calls.length; assert.equal((await turn(false)).ok, true); assert.deepEqual([may(), (await extra()).on], [[false, false, false], false]);
    assert.deepEqual([owner.packs, owner.connections], kept); assert.ok(!owner.calls.slice(asked).some(([method]) => method.startsWith('packs.')), 'not even looked at'); assert.equal((await turn(true)).ok, true); assert.deepEqual(may(), [true, true, false]);
  });
  it('each extra that has something to be told is asked on its own place, and no other form is', async () => {
    const { page } = await shop(), { asks, extras } = await page.ask(''); assert.deepEqual(asks.filter(({ extra }) => extra !== undefined).map(({ extra }) => extra), ['make-invoice-quickbooks', 'make-invoice-xero']); assert.ok(extras.every(({ recipe }) => KIT.extras.some((one) => one.recipe === recipe)));
    assert.equal(EXTRA.packs.brings.find(({ slug }) => slug === KIT.pack.slug).version, KIT.pack.version);
  });
});

describe('making it yours', () => {
  /** An app that runs, as far as the setup sees it: the layout it shows is what was published in the made-up Recued. */
  const shopOf = (owner) => { const id = 'shop-app/layout/auto-repair', published = () => JSON.parse(owner.records[id]?.changes ?? '{}'); return { layouts: () => new Map([['auto-repair', { layout: mergeLayout(KIT.pack.layout, published()) }]]), recipesKnown: () => new Set(['see-washing']), readLayouts: async () => undefined, refresh: () => undefined, status: () => ({ recued: 'ok' }), recheck: () => { rechecked += 1; } }; };
  let rechecked = 0;
  const whole = async ({ phone, ...more } = {}) => {
    const owner = makeOwner({ phone, market: MARKET, recipes: new Map([...FORMS, ['see-washing', { publisher_id: 'recued-workshop', metadata: { name: 'See what waits for washing' } }]]) }), at = await start({ owner, shop: () => shopOf(owner), ...more });
    owner.onRun = (recipe, { action, changes, note, ...values }) => { at.ran = [recipe, action ?? values]; if (recipe !== 'change-shop-layout') return; const id = 'shop-app/layout/auto-repair', row = owner.records[id] ??= {}; if (action === 'Save a draft') Object.assign(row, { draft: changes, note }); if (action === 'Publish the draft') Object.assign(row, { before: row.changes, changes: row.draft, draft: null }); if (action === 'Throw the draft away') row.draft = null; if (action === 'Bring back the one before') Object.assign(row, { changes: row.before }); };
    return { at, owner, row: () => owner.records['shop-app/layout/auto-repair'], ...await at.installed() };
  };
  it('a form is the recipe’s own, with what is saved now, and takes a number only as a number', async () => {
    const { at, owner, page } = await whole(), values = async (path) => (await page.ask(path)).fields.map(({ name, value }) => [name, value]), said = await page.ask('/ask?i=0'); assert.equal(said.name, 'Your repair shop’s rates');
    // Until something is saved it shows the usual, and never the recipe's “leave as it is”: to the page a yes or no is a box to tick.
    assert.deepEqual(await values('/ask?i=0'), Object.entries(RATES).map(([name, value]) => [name, value ?? ''])); assert.deepEqual(said.fields.filter(({ options }) => options).map(({ name, options }) => [name, options]), [['prices', Object.values(PRICES)]]);
    // ⛔ To the recipe an empty field is one nobody spoke of, so what somebody emptied is named.
    assert.equal((await page.ask('/ask', { i: 0, values: { hourly_rate: 62.5, tax_percent: 21, parts_tax_percent: '', prices: PRICES.after, shop_name: ' Taller Rueda ', mailbox: ' ', other: 'x', clear: ['shop_name'] } })).ok, true); assert.deepEqual(at.ran, ['set-repair-shop-rates', { hourly_rate: 62.5, tax_percent: 21, prices: PRICES.after, shop_name: 'Taller Rueda', clear: ['parts_tax_percent', 'mailbox'] }]);
    // The page has read it by then. What "1,250" means depends on the shop's language, so here it would be a guess.
    at.ran = null; for (const typed of ['1,250', '62.5', 'twenty', null, true]) assert.deepEqual(await page.ask('/ask', { i: 0, values: { hourly_rate: typed } }), { ok: false, why: 'number', say: 'Hourly rate', unfinished: [] }); assert.equal(at.ran, null);
    owner.records['auto-repair/rates/shop'] = { hourly_rate: '62.5000', parts_tax_percent: 8.25, prices: PRICES.shown, shop_name: 'Garage 7.50' }; assert.deepEqual(Object.fromEntries(await values('/ask?i=0')), { ...RATES, hourly_rate: '62.5000', parts_tax_percent: 8.25, prices: PRICES.shown, shop_name: 'Garage 7.50' }); assert.equal((await page.ask('/ask?i=9')).why, 'other');
    owner.onRun = () => ({ success: false, errors: [{ message: 'Tax is a number.' }] }); assert.deepEqual(await page.ask('/ask', { i: 0, values: {} }), { ok: false, why: 'said', say: 'Tax is a number.', unfinished: [] });
  });
  it('⛔ several of a kind: which there are, one of them or an empty one, and one that can be undone', async () => {
    const { at, owner, page } = await whole(), at_ = (recipe) => KIT.asks.findIndex((ask) => ask.recipe === recipe), services = at_('save-booking-service'), days = at_('close-days'), rows = async (i) => (await page.ask(`/ask?i=${i}`)).rows; assert.deepEqual((await page.ask('')).asks.filter(({ extra }) => extra === undefined).map(({ several }) => several), [false, false, true, true, false, false]);
    assert.deepEqual(await rows(services), []); owner.records['auto-repair/service/oil'] = { name: 'Oil and filter', price: '89.0000', price_from: true, a_day: 4, until: '12:00', asks_first: true, off: false }; owner.records['auto-repair/service/tow'] = { name: 'Towing', off: true }; owner.records['auto-repair/day/2099-12-24'] = { day: '2099-12-24', closed: true, why: 'Holiday' }; owner.records['auto-repair/day/2099-12-23'] = { day: '2099-12-23', closed: false };
    assert.deepEqual(await rows(services), [{ id: 'oil', name: 'Oil and filter', says: 'From 89.00 · At most 4 a day · Until 12:00 · You confirm it first' }, { id: 'tow', name: 'Towing', says: 'Not offered any more' }]);
    // The form of one never asks for its id, and gives it to the recipe by itself.
    const one = await page.ask(`/ask?i=${services}&id=oil`), empty = await page.ask(`/ask?i=${services}&id=`); assert.deepEqual(one.fields.map(({ name, value }) => [name, value]), [['name', 'Oil and filter'], ['help', ''], ['price', '89.0000'], ['price_from', true], ['a_day', 4], ['until', '12:00'], ['asks_first', true], ['off', false]]); assert.deepEqual(empty.fields.map((each) => each.value), ['', '', '', false, '', '', false, false]);
    assert.equal((await page.ask('/ask', { i: services, id: 'oil', values: { name: 'Oil', price: '', price_from: false } })).ok, true); assert.deepEqual(at.ran, ['save-booking-service', { name: 'Oil', price_from: 'no', clear: ['price'], service: 'oil' }]); await page.ask('/ask', { i: services, id: '', values: { name: 'Tyres' } }); assert.deepEqual(at.ran, ['save-booking-service', { name: 'Tyres' }]);
    assert.equal((await page.ask(`/ask?i=${services}&id=gone`)).why, 'other'); assert.equal((await page.ask('/ask', { i: services, id: 'oil', undo: true })).why, 'other', 'a service is changed, not undone');
    const closed = await page.ask(`/ask?i=${days}`); assert.deepEqual([closed.rows, closed.undo], [[{ id: '2099-12-24', name: '2099-12-24', says: 'Holiday' }], 'Open again']); assert.equal((await page.ask('/ask', { i: days, id: '2099-12-24', undo: true })).ok, true); assert.deepEqual(at.ran, ['close-days', { from: '2099-12-24', open: true }]);
    // What the owner has to do next comes from what the run says.
    owner.onRun = () => ({ success: true, errors: [], output: { render: [{ type: 'summary', data: { fields: [{ label: 'Closed', value: 'x' }, { label: 'Cars still booked on them', value: 2 }] } }] } }); assert.equal((await page.ask('/ask', { i: days, id: '', values: { from: '2099-12-31', to: '', why: '' } })).says, 'Cars that stay booked on these days: 2. Call their drivers.');
  });
  it('⛔ what runs by itself each morning is off until the owner turns it on, and is a schedule in their Recued', async () => {
    const { owner, page } = await whole(), i = KIT.asks.findIndex((ask) => ask.daily), { schedules, dishes } = owner, made = () => owner.calls.filter(([method]) => method === 'schedules.create').length;
    const now = async () => (await page.ask(`/ask?i=${i}`)).fields.map(({ value }) => value), save = async (on, at) => { const { ok, why } = await page.ask('/ask', { i, values: { on, at } }); return ok || why; };
    const { name, fields } = await page.ask(`/ask?i=${i}`); assert.equal(name, 'Tell me each morning'); assert.deepEqual(fields.map((one) => [one.name, one.type, one.value]), [['on', 'boolean', false], ['at', 'string', '07:00']]); assert.ok(fields[1].options.includes('07:30'));
    assert.doesNotMatch(fields[0].help, /only/, 'a Recued that does not say how it reaches its owner');
    assert.equal(await save(false, '07:30'), true); for (const [on, at] of [[true, '25:00'], [true, ''], [true, '7:30'], ['yes', '07:30'], [undefined, '07:30']]) assert.equal(await save(on, at), 'other'); assert.equal(made(), 0, 'looking at it, or leaving it off, makes nothing');
    // Also after a night, or a week, on which the computer was off.
    assert.equal(await save(true, '07:30'), true); assert.deepEqual(schedules.map(({ recipe_id, publisher_id, mode, cron_expression, enabled, missed_policy }) => [recipe_id, publisher_id, mode, cron_expression, enabled, missed_policy]), [['tell-me-each-morning', 'recued-workshop', 'recurring', '30 7 * * *', true, 'catch_up']]); assert.deepEqual(await now(), [true, '07:30']);
    // The days the owner chose in Recued stay when only the time changes, and so does a time that is not among these.
    schedules[0].cron_expression = '30 7 * * 1-5'; assert.equal(await save(true, '07:30'), true); assert.equal(schedules[0].cron_expression, '30 7 * * 1-5'); assert.equal(await save(true, '08:00'), true); assert.equal(schedules[0].cron_expression, '0 8 * * 1-5');
    schedules[0].cron_expression = '10 7 * * *'; assert.deepEqual(await now(), [true, '07:10']); assert.ok((await page.ask(`/ask?i=${i}`)).fields[1].options.includes('07:10')); schedules[0].cron_expression = '*/30 * * * *'; assert.deepEqual(await now(), [true, '07:00']); schedules[0].cron_expression = '0 7 * * *';
    assert.equal(await save(false, '07:00'), true); assert.deepEqual([schedules.map(({ enabled }) => enabled), await now()], [[false], [false, '07:00']]); assert.equal(await save(true, '07:00'), true); assert.equal(made(), 1, 'it is the same one again');
    // Paused in Recued, nothing comes, whatever its schedule says.
    dishes[0].enabled = false; assert.deepEqual(await now(), [false, '07:00']); assert.equal(await save(true, '07:00'), true); assert.deepEqual([dishes[0].enabled, schedules[0].enabled, await now()], [true, true, [true, '07:00']]);
    // ⛔ With no channel to a phone it shows in the open app and nowhere else, so whoever turns it on reads that first.
    for (const [phone, said] of [[false, /you see it when you open the Recued app\. To get it on your phone/], [true, /^It comes wherever/]]) { const { page: theirs } = await whole({ phone }); assert.match((await theirs.ask(`/ask?i=${i}`)).fields[0].help, said); }
    // One more that the owner made there is off too when it is turned off here. One of somebody else's recipe is not ours.
    schedules.push({ ...schedules[0], schedule_id: 'theirs', cron_expression: '0 18 * * *' }, { ...schedules[0], schedule_id: 'another', publisher_id: 'somebody' }); assert.equal(await save(false, '07:00'), true); assert.deepEqual(schedules.map(({ enabled }) => enabled), [false, false, true]); assert.deepEqual(await now(), [false, '07:00']);
  });
  it('the page where anybody can book: its address and a code to print, once customers have an address', async () => {
    const { page } = await whole({ get: async () => { throw new Error('nobody there'); } }); assert.deepEqual((await page.ask('')).book, {}); assert.equal((await page.ask('/address', { door: 'customer', url: 'https://offers.example.com/', sure: true })).ok, true);
    const { book } = await page.ask(''); assert.equal(book.url, 'https://offers.example.com'); assert.match(book.svg, /^<svg/);
  });
  it('⛔ whoever has a screen open is asked about at once when their key changes, and when what their job may do changes', async () => {
    const { page } = await whole(), asked = async (path, body) => { rechecked = 0; const got = await page.ask(path, body); assert.equal(got.ok, true, path); return rechecked; };
    await page.ask('/person', { name: 'Ben', job: 'mechanic' }); const { people, extras } = await page.ask(''), { contract_id } = people.find((one) => one.name === 'Ben');
    assert.deepEqual([await asked('/code', { contract_id }), await asked('/extra', { recipe: extras[0].recipe, on: true }), await asked('/extra', { recipe: extras[0].recipe, on: false }), await asked('/off', { contract_id })], [1, 1, 1, 1]);
  });
  it('the name and colour go on top of what the shop changed before, and never over a draft that waits', async () => {
    const { page, row, owner } = await whole(); owner.records['shop-app/layout/auto-repair'] = { changes: JSON.stringify({ words: { thing: 'van' } }) }; assert.equal((await page.ask('/look', { name: 'Taller Rueda', accent: '#aa3300' })).ok, true);
    assert.deepEqual(JSON.parse(row().changes), { words: { thing: 'van' }, name: 'Taller Rueda', look: { accent: '#aa3300', logo: false } }); assert.deepEqual((await page.ask('')).look, { name: 'Taller Rueda', accent: '#aa3300', logo: false });
    assert.equal((await page.ask('/look', { name: 'X', accent: 'red; }' })).why, 'layout'); row().draft = '{"name":"Half done"}'; assert.equal((await page.ask('/look', { name: 'Other', accent: '#aa3300' })).why, 'draft_waits'); assert.equal(row().draft, '{"name":"Half done"}');
  });
  it('the logo is a file beside the settings: a picture, not too large, and one at a time', async () => {
    const { at, page } = await whole(), of = (type, bytes) => ({ data: `data:${type};base64,${Buffer.from(bytes).toString('base64')}` }), logos = () => readdirSync(at.folder).filter((name) => name.startsWith('logo'));
    assert.equal((await page.ask('/logo', of('image/svg+xml', '<svg/>'))).ok, true); assert.deepEqual(logos(), ['logo.svg']); assert.equal((await page.ask('/logo', of('image/png', 'png'))).ok, true); assert.deepEqual(logos(), ['logo.png']); assert.equal((await page.ask('')).look.logo, true);
    for (const wrong of [of('text/html', '<script>'), of('constructor', 'x'), of('__proto__', 'x'), { data: 'data:image/png;base64,' }, { data: '../x' }, {}, of('image/png', Buffer.alloc(420_000))]) assert.equal((await page.ask('/logo', wrong)).why, 'logo'); assert.deepEqual(logos(), ['logo.png']); assert.equal((await page.ask('/logo', { data: null })).ok, true); assert.deepEqual(logos(), []);
  });
  it('an AI’s answer becomes a draft only when it can be used, and says why not', async () => {
    const { page, row } = await whole(), said = await page.ask('/layout'); assert.ok(said.text.startsWith('# How a layout is written')); assert.ok(said.text.includes('"see-cars"')); assert.deepEqual([said.draft, said.changed, said.lacking], [false, false, []]);
    assert.equal((await page.ask('/layout', { changes: 'Sorry, I cannot.' })).why, 'not_json'); assert.equal((await page.ask('/layout', { changes: '{"name": }' })).why, 'not_json'); assert.ok((await page.ask('/layout', { changes: '{"name":7}' })).problems.length > 0); assert.equal(row(), undefined, 'nothing was kept');
    assert.deepEqual(await page.ask('/layout', { changes: 'Here you are:\n```json\n{"words":{"thing":"van"}}\n```\nEnjoy!', note: 'vans' }), { ok: true, problems: [] }); assert.deepEqual([row().draft, row().note], ['{"words":{"thing":"van"}}', 'vans']); assert.equal((await page.ask('/layout')).draft, true);
    await page.ask('/layout/do', { does: 'publish' }); assert.equal(row().changes, '{"words":{"thing":"van"}}'); await page.ask('/layout', { changes: '{"name":"Other"}' }); await page.ask('/layout/do', { does: 'drop' }); assert.equal(row().draft, null); assert.equal((await page.ask('/layout/do', { does: 'delete' })).why, 'other');
  });
  it('⛔ a layout turns nothing on by itself: the owner reads what the app’s own key lacks, and says so', async () => {
    const { at, page } = await whole(), screens = at.owner.named('Auto Repair: screens'), wash = 'recipe.recued-workshop/see-washing'; await page.ask('/layout', { changes: JSON.stringify({ screens: [{ id: 'wash', name: 'Washing', block: 'board', from: 'see-washing' }] }) });
    assert.deepEqual((await page.ask('/layout/do', { does: 'publish' })).lacking, [{ who: 'screens', name: 'See what waits for washing' }]); assert.ok(!screens.may.has(wash)); assert.equal((await page.ask('/layout')).lacking.length, 1);
    assert.equal((await page.ask('/layout/allow', {})).ok, true); assert.ok(screens.may.has(wash)); assert.ok(!at.owner.named('Auto Repair: customers’ page').may.has(wash)); assert.deepEqual((await page.ask('/layout')).lacking, []);
    assert.ok((await page.ask('/layout', { changes: JSON.stringify({ screens: [{ id: 'mail', name: 'Mail', block: 'board', from: 'read-all-my-mail' }] }) })).problems.length > 0, 'a recipe nobody here has');
  });
  it('an address on the internet is taken when it leads to the right door, or when the owner says so', async () => {
    let doors = {}; const get = async (url) => { const { host, pathname, searchParams } = new URL(url); if (host === 'offers.example' && pathname !== '/some/page/here') throw new Error('wrong path'); if (doors[host] === undefined) throw new Error('nobody'); return { json: async () => doors[host](searchParams.get('n')) }; };
    const { at, page } = await whole({ get }), { here } = makeSecrets(at.settings.current.secret), now = () => { const { staff_url, customer_url } = readConfig(at.file); return [staff_url, customer_url]; }, STAFF = 'http://192.168.1.5:8790';
    doors = { 'staff.example': (n) => ({ here: here('staff', n) }), 'offers.example': (n) => ({ here: here('customer', n) }), 'blog.example': () => ({ hello: true }) };
    for (const url of ['http://offers.example', 'offers.example', 'javascript:alert(1)', '']) assert.equal((await page.ask('/address', { door: 'staff', url })).why, 'not_https', url); assert.equal((await page.ask('/address', { door: 'customer', url: 'https://nobody.example' })).why, 'unreached');
    for (const url of ['https://staff.example', 'https://blog.example']) assert.equal((await page.ask('/address', { door: 'customer', url })).why, 'other_door', url); assert.deepEqual(now(), [STAFF, '']);
    assert.equal((await page.ask('/address', { door: 'customer', url: 'https://offers.example/some/page/?now#here' })).ok, true); assert.deepEqual(now(), [STAFF, 'https://offers.example/some/page']); assert.equal((await page.ask('/address', { door: 'staff', url: 'https://nobody.example/a/path', sure: true })).ok, true); assert.deepEqual(now(), ['https://nobody.example', 'https://offers.example/some/page']);
    assert.equal((await page.ask('/address', { door: 'customer', url: '' })).ok, true); assert.equal(now()[1], '');
  });
  it('⛔ an address from Tailscale is saved as soon as it is on, says whether it answers yet, and goes when it is turned off', { skip: process.platform === 'win32' }, async () => {
    let answers = true; const folder = mkdtempSync(join(tmpdir(), 'shop-setup-')), funnel = makeStandInTailscale(folder), at = await start({ folder, get: async (url) => { const { origin, searchParams } = new URL(url); if (!answers || origin !== funnel.url) throw new Error('nobody'); return { json: async () => ({ here: makeSecrets(at.settings.current.secret).here('customer', searchParams.get('n')) }) }; }, more: { tailscale: funnel.tailscale } }), { page } = await at.installed(), now = () => readConfig(at.file).customer_url, { port } = at.settings.current.customer_listen;
    assert.deepEqual(await page.ask('/tailscale'), { ok: true, url: null, port }); assert.deepEqual(await page.ask('/tailscale', { on: true }), { ok: true, url: funnel.url, answers: true }); assert.equal(now(), funnel.url); assert.deepEqual(funnel.told(), [`funnel --bg --yes --https=443 http://127.0.0.1:${port}`], 'the customers’ door, and no other');
    assert.equal((await page.ask('/tailscale')).url, funnel.url); assert.deepEqual(await page.ask('/tailscale', { on: false }), { ok: true }); assert.deepEqual([now(), (await page.ask('/tailscale')).url], ['', null]);
    answers = false; assert.deepEqual(await page.ask('/tailscale', { on: true }), { ok: true, url: funnel.url, answers: false }); assert.equal(now(), funnel.url, 'its name takes some minutes to be known');
    // An address of the shop's own stays when this one is turned off.
    await page.ask('/address', { door: 'customer', url: 'https://offers.example', sure: true }); await page.ask('/tailscale', { on: false }); assert.equal(now(), 'https://offers.example');
    funnel.set({ allowed: false }); assert.deepEqual(await page.ask('/tailscale', { on: true }), { ok: false, why: 'funnel_allow', say: funnel.link, unfinished: [] }); assert.equal(now(), 'https://offers.example', 'nothing was turned on, so nothing is saved'); funnel.set({ gone: true }); assert.equal((await page.ask('/tailscale')).why, 'no_tailscale');
    const without = await start(), { page: other } = await without.installed(); for (const body of [undefined, { on: true }, { on: false }]) assert.equal((await other.ask('/tailscale', body)).why, 'no_tailscale');
  });
  it('a computer that got another address says so, and the phones’ codes lead there once the owner agrees', async () => {
    const { at, page } = await whole(), now = () => { const { staff_url, staff_listen } = readConfig(at.file); return [staff_url, staff_listen]; }; assert.equal((await page.ask('')).moved, undefined); assert.equal((await page.ask('/moved', {})).ok, true); assert.equal(now()[0], 'http://192.168.1.5:8790');
    at.address = async () => null; assert.equal((await page.ask('')).moved, undefined, 'on no network now'); at.address = async () => '192.168.1.77'; assert.equal((await page.ask('')).moved, '192.168.1.77'); assert.equal((await page.ask('/moved', {})).ok, true);
    assert.deepEqual(now(), ['http://192.168.1.77:8790', { host: '0.0.0.0', port: 8790 }]); assert.equal((await page.ask('')).moved, undefined); assert.equal((await page.ask('')).device, null, 'the code on the screen led to the old address'); await page.ask('/person', { name: 'Ben', job: 'mechanic' }); assert.match((await page.ask('')).device.link, /^http:\/\/192\.168\.1\.77:8790\//); assert.equal(at.begun.length, 1, 'the door was open to the shop already');
    await page.ask('/address', { door: 'staff', url: 'https://staff.example', sure: true }); assert.equal((await page.ask('')).device, null); at.address = async () => '10.0.0.4'; assert.equal((await page.ask('')).moved, undefined, 'a name stays');
  });
  it('one that was on no network when it was installed opens to the shop once it is on one', async () => {
    const at = await start({ address: async () => null }), { page, said } = await at.installed(); assert.match(said.device.link, /^http:\/\/127\.0\.0\.1:8790\//); assert.deepEqual(at.settings.current.staff_listen, { host: '127.0.0.1', port: 8790 });
    at.address = async () => '192.168.1.5'; assert.deepEqual(await page.ask('/moved', {}), { ok: true, restarts: true }); assert.deepEqual((await page.ask('')).moving, { now: true }); await settled(page); assert.equal(at.begun.length, 2); assert.deepEqual([at.begun[1].staff_url, at.begun[1].staff_listen], ['http://192.168.1.5:8790', { host: '0.0.0.0', port: 8790 }]);
    const after = await page.ask(''); assert.deepEqual([after.moving, after.moved, after.device], [undefined, undefined, null]);
  });
  const settled = async (page) => { for (;;) { const { moving } = await page.ask(''); if (!moving?.now) return moving; await new Promise((done) => { setTimeout(done, 10); }); } };
  it('⛔ where the door cannot open at the new address, all stays as it was, and the page says why', async () => {
    let taken = false; const doors = [], at = await start({ address: async () => null, begin: async ({ staff_listen: { host } }) => { doors.push(host); if (taken && host === '0.0.0.0') throw Object.assign(new Error('listen EADDRINUSE'), { code: 'EADDRINUSE' }); } }), { page, said } = await at.installed(), before = readFileSync(at.file, 'utf8');
    taken = true; at.address = async () => '192.168.1.5'; assert.equal((await page.ask('/moved', {})).ok, true); assert.deepEqual(await settled(page), { why: 'port', say: '8790' }); assert.deepEqual(doors, ['127.0.0.1', '0.0.0.0', '127.0.0.1'], 'the app runs again as before'); assert.equal(readFileSync(at.file, 'utf8'), before);
    const after = await page.ask(''); assert.deepEqual([after.moved, after.staff_url], ['192.168.1.5', 'http://127.0.0.1:8790']); assert.equal(at.standIns.keyOf(standInOf(said.device)), keyOf(at.owner.named('Owner')), 'its code still leads there');
    taken = false; await page.ask('/moved', {}); assert.equal(await settled(page), undefined); assert.equal(readConfig(at.file).staff_url, 'http://192.168.1.5:8790');
  });
  it('⛔ where the way back fails too, it does not say that all is as it was, and the move is over all the same', async () => {
    let bad = null, free; const doors = [], at = await start({ address: async () => null, begin: async ({ staff_listen: { host } }) => { doors.push(host); if (bad !== null) await bad(host); } }), { page } = await at.installed(), before = readFileSync(at.file, 'utf8'), move = async () => { at.address = async () => '192.168.1.5'; await page.ask('/moved', {}); return settled(page); };
    bad = () => { throw Object.assign(new Error('listen EADDRINUSE'), { code: 'EADDRINUSE' }); }; assert.deepEqual(await move(), { why: 'port', say: '8790', stuck: true }); assert.deepEqual(doors, ['127.0.0.1', '0.0.0.0', '127.0.0.1']); assert.equal(readFileSync(at.file, 'utf8'), before, 'the settings are as they were');
    // Not even the settings can be put back.
    bad = (host) => { if (host === '0.0.0.0') { free = blocked(at, 'config.json'); throw new Error('no such luck'); } }; assert.deepEqual(await move(), { why: 'app', stuck: true }); free(); bad = null; assert.equal((await page.ask('/person', { name: 'Ben', job: 'mechanic' })).ok, true, 'and the page goes on');
  });
  it('⛔ says whether the app gets anything from Recued, and not only that it is installed', async () => {
    let now = null; const at = await start({ shop: () => now }), { page } = await at.installed(), goes = async () => (await page.ask('')).goes, as = (recued, ids = ['auto-repair']) => ({ status: () => ({ recued }), layouts: () => new Map(ids.map((id) => [id, { layout: KIT.pack.layout }])) }); assert.equal(await goes(), 'stopped');
    for (const [recued, ids, is] of [['ok', undefined, 'ok'], ['ok', [], 'no_layout'], ['ok', ['queue-desk'], 'no_layout'], ['silent', undefined, 'silent'], ['silent', [], 'silent'], ['paused', undefined, 'paused'], ['board_key_off', undefined, 'board_key_off']]) { now = as(recued, ids); assert.equal(await goes(), is, `${recued}, ${ids}`); }
  });
  it('⛔ the screens get a new key when theirs was revoked in Recued, and the old contract does not stay beside it', async () => {
    const { at, page } = await whole(), names = () => at.names().filter((name) => name.endsWith('screens')), old = at.owner.named('Auto Repair: screens'), { people, page_key, secret } = readConfig(at.file); old.keys.clear(); assert.equal((await page.ask('/screens', {})).ok, true);
    const made = at.owner.named('Auto Repair: screens'), kept = readConfig(at.file); assert.notEqual(made.contract_id, old.contract_id); assert.equal(old.off, true); assert.deepEqual(names(), ['Auto Repair: screens']); assert.deepEqual([kept.board_key, kept.contracts.screens, at.settings.current.board_key], [keyOf(made), made.contract_id, keyOf(made)]);
    assert.deepEqual([[...made.may].sort(), kept.people, kept.page_key, kept.secret], [[...old.may].sort(), people, page_key, secret]); assert.deepEqual((await page.ask('')).unfinished, []);
    const all = at.owner.calls.length; await page.ask('/screens', {}); const many = at.owner.calls.length - all; let some = 0;
    for (let nth = 1; nth <= many; nth += 1) {
      const was = readConfig(at.file).board_key; at.owner.failOn(nth, { gone: true }); const said = await page.ask('/screens', {}), { board_key, contracts } = readConfig(at.file); assert.equal(board_key !== was, said.ok, `call ${nth}`); assert.ok(at.owner.contracts.get(contracts.screens).off === false, 'the key in the settings is one that works'); some += said.unfinished?.length ?? 0;
      at.owner.back(); assert.equal((await page.ask('/tidy', {})).ok, true); assert.deepEqual(names(), ['Auto Repair: screens'], `call ${nth}`);
    }
    assert.ok(many > 5 && some > 3, `${many} calls, ${some} of them after something was made`);
  });
  it('the secret behind the customers’ links and the phones’ sign-ins stays, whatever is changed', async () => {
    const { at, page } = await whole(), { secret } = readConfig(at.file); await page.ask('/person', { name: 'Ben', job: 'mechanic' }); await page.ask('/address', { door: 'staff', url: 'https://x.example', sure: true }); assert.ok(secret.length >= 40); assert.equal(readConfig(at.file).secret, secret);
  });
});
