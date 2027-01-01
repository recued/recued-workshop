/** The setup of an app with a made-up Recued behind it, and windows that ask it what the page asks. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULTS, readConfig, writeConfig } from '../../app/server/config.mjs';
import { readKits } from '../../app/server/kits.mjs';
import { startSetup } from '../../app/server/main.mjs';
import { OwnerError } from '../../app/server/owner.mjs';
import { leavePass } from '../../app/server/pass.mjs';
import { makeSetup } from '../../app/server/setup.mjs';
import { makeStandIns } from '../../app/server/stand-ins.mjs';
import { endNames, startNamed } from './named.mjs';
import { makeOwner } from './owner.mjs';
import { recipe } from './packs.mjs';

export const kits = await readKits(), KIT = kits.find((kit) => kit.id === 'auto-repair'), MINUTE = 60_000, HERE = 'http://127.0.0.1:7717', THERE = 'http://192.168.1.9:7717';
/** The packs an extra brings: ours, and Recued's own for the service, which brings one more of Recued's. */
const OF_EXTRAS = Object.fromEntries(KIT.extras.flatMap(({ packs }) => (packs === undefined ? [] : [[packs.pack.slug, { version: packs.pack.version, brings: packs.brings.map(({ slug }) => slug) }],
  ...packs.brings.filter(({ slug }) => slug !== KIT.pack.slug && slug !== 'shop-app').map(({ slug, oldest, version = oldest, publisher, along }) => [slug, { version, publisher, brings: along ? ['email-outbox-pack'] : [] }])])));
export const MARKET = { 'shop-app': { version: 1 }, 'auto-repair': { version: KIT.pack.version, brings: ['shop-app'] }, 'queue-desk': { version: 1, publisher: 'recued-core' }, 'queue-desk-staff': { version: kits.find((kit) => kit.id === 'queue-desk').pack.version, brings: ['queue-desk', 'shop-app'] },
  'email-outbox-pack': { version: 3, publisher: 'recued-core' }, ...OF_EXTRAS };
/** The recipes the setup has forms for, as the pack brings them. */
export const FORMS = new Map(KIT.asks.map((ask) => [ask.recipe, { publisher_id: KIT.publisher, ...recipe(ask.recipe) }]));
export const NEW = { kit: 'auto-repair' }, ALL_THREE = ['Auto Repair: customers’ page', 'Auto Repair: screens', 'Owner'];
const running = [];
/** After each test: the ones that still run. */
export const endAll = async () => { await endNames(); for (const one of running.splice(0)) await one.end(); };
export const until = async (is) => { for (let i = 0; !is(); i += 1) { if (i > 2000) throw new Error('it never came'); await new Promise((done) => { setTimeout(done, 1); }); } };
export const passOf = ({ link }) => link.split('#pass=')[1], keyOf = (one) => [...one.keys.values()][0], standInOf = ({ link }) => new URLSearchParams(new URL(link).hash.slice(1)).get('in');

/** A computer that can start the app by itself, as the setup sees it. `comes`: whether it does when it is tried. `refuses`: what it says instead. */
export const makeComputer = ({ comes = true, refuses, asks = [] } = {}) => { const at = { on: false, came: false, comes, refuses, tried: 0 }; return Object.assign(at, { starter: { can: async () => true, isOn: () => at.on, has: () => at.came, asks: () => asks,
  on: async () => { at.tried += 1; if (at.refuses) throw new Error(at.refuses); at.on = true; at.came = at.comes; return at.came; }, off: async () => { at.on = false; at.came = false; } } }); };
/** The setup of an app, and pages that ask it. `config`: what it was set up with before. `folder`: the settings of one that ran before. `begin`
 *  takes the place of starting the app. `more`: what else the setup is made with, or what makes that from the app's own settings. */
export const start = async ({ config, folder = mkdtempSync(join(tmpdir(), 'shop-setup-')), owner = makeOwner({ market: MARKET, recipes: FORMS }), local = '/there/recued', url = HERE, begin, shop, get, address = async () => '192.168.1.5', more = {} } = {}) => {
  const file = join(folder, 'config.json'); if (config) writeConfig({ ...DEFAULTS, ...config }, file);
  const at = { folder, file, owner, settings: { current: readConfig(file) }, paired: [], asked: 0, begun: [], logged: [], time: Date.now(), address, slow: null, breaks: false }, standIns = makeStandIns({ now: () => at.time });
  const setup = makeSetup({ kits, file, settings: at.settings, format: '# How a layout is written', ports: { staff: 8790, customer: 8791 }, pictures: join(folder, 'pictures'), local, standIns, address: (...all) => at.address(...all), now: () => at.time, log: (line) => at.logged.push(line), ...(shop ? { shop } : {}), ...(get ? { get } : {}), ...(typeof more === 'function' ? await more(at) : more),
    begin: async (next) => { at.begun.push(next); await begin?.(next); at.settings.current = next; },
    askCode: async () => { at.asked += 1; return { code: 'FROM-THE-COMMAND', url }; },
    pair: async (one) => { at.paired.push(one); await at.slow?.(); if (one.code === 'wrong') throw new OwnerError('code_wrong', 'invalid_code'); if (at.breaks) throw Object.assign(new OwnerError('silent'), { device: owner.half() }); return owner.line(); } });
  const server = await startSetup({ setup, port: 0, log: (line) => at.logged.push(line) }), base = `http://127.0.0.1:${server.port}`;
  /** One window: it keeps what it was given when it opened. */
  at.page = () => { const one = { token: '', ask: async (path, body, along = {}) => {
    const headers = { ...(body === undefined ? {} : { 'content-type': 'application/json', origin: base }), ...(one.token ? { 'x-setup': one.token } : {}), ...along }; for (const name of Object.keys(headers)) if (headers[name] === undefined) delete headers[name];
    const reply = await fetch(`${base}/api/setup${path}`, { method: body === undefined ? 'GET' : 'POST', headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), said = await reply.json();
    one.cookie = reply.headers.get('set-cookie'); if (said.token) one.token = said.token; return said;
  } }; return one; };
  at.link = () => leavePass(folder, server.port).link;
  at.pass = () => { const pass = leavePass(folder, server.port), when = new Date(at.time); utimesSync(pass.file, when, when); return passOf(pass); };
  at.open = async () => { const page = at.page(); assert.equal((await page.ask('/open', { pass: at.pass() })).ok, true); return page; };
  at.done = async (page) => { for (;;) { const said = await page.ask(''); assert.equal(said.ok, true); if (!said.work?.running) return said; await new Promise((done) => { setTimeout(done, 2); }); } };
  at.press = async (page) => { assert.deepEqual(await page.ask('/install', NEW), { ok: true }); return at.done(page); };
  at.installed = async () => { const page = await at.open(), said = await at.press(page); assert.equal(said.work.done, true, JSON.stringify(said.work)); return { page, said }; };
  Object.assign(at, { port: server.port, setup, standIns, names: () => owner.alive().map((one) => one.name).sort(), stop: () => setup.stop(), end: async () => { await setup.stop(); await server.stop(); rmSync(folder, { recursive: true, force: true }); } });
  running.push(at); return at;
};
/** The same, with all around it that a name on the internet needs: `its` is what `startNamed` gives, and `around` what that takes. */
export const startWithName = async ({ around, more, ...given } = {}) => { let its; const at = await start({ ...given, more: async (one) => { its = await startNamed({ within: one, ...around }); return { named: its.named, ports: { staff: 8790, customer: its.door }, ...more }; } }); return Object.assign(at, { its }); };
/** One of the app's files cannot be written, as on a full disk, until it is `free` again. */
export const blocked = (at, name) => { const path = join(at.folder, `${name}.${process.pid}.new`); mkdirSync(path); return () => rmSync(path, { recursive: true }); };
/** Pairing takes until it is let `go`. */
export const slowly = (at) => { let go; at.slow = () => new Promise((done) => { go = done; }); return () => { at.slow = null; go(); }; };
