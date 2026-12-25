/** An address on the internet from the Tailscale on this computer. The one here is made up (test/helpers/tailscale.mjs), so nothing goes anywhere. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { findTailscale, makeTailscale } from '../app/server/tailscale.mjs';
import { makeStandInTailscale, served } from './helpers/tailscale.mjs';

const root = mkdtempSync(join(tmpdir(), 'shop-tailscale-')); after(() => rmSync(root, { recursive: true, force: true }));
let n = 0; const make = (is) => { const folder = join(root, String(n += 1)); mkdirSync(folder); return makeStandInTailscale(folder, is); };
const why = async (task) => { try { await task; } catch (error) { return error.message === error.why ? error.why : [error.why, error.message]; } return assert.fail('it did not refuse'); };
const PORT = 8791, OURS = `http://127.0.0.1:${PORT}`, THEIRS = 'http://127.0.0.1:3000';

describe('an address on the internet, from Tailscale', { skip: process.platform === 'win32' }, () => {
  it('⛔ puts the customers’ door on the internet, and only that, and takes it off again', async () => {
    const at = make(); assert.equal(await at.tailscale.look(PORT), undefined); assert.equal(await at.tailscale.on(PORT), at.url); assert.deepEqual(at.told(), [`funnel --bg --yes --https=443 ${OURS}`]); assert.deepEqual(at.now().serve, served(443, OURS));
    assert.equal(await at.tailscale.look(PORT), at.url); assert.equal(await at.tailscale.on(PORT), at.url); assert.equal(at.told().length, 1, 'it is on already'); assert.equal(await at.tailscale.look(8790), undefined, 'another door is not');
    await at.tailscale.off(PORT); assert.equal(at.told().at(-1), 'funnel --https=443 --set-path=/ off'); assert.equal(await at.tailscale.look(PORT), undefined); await at.tailscale.off(PORT); assert.equal(at.told().length, 2, 'it is off already');
  });
  it('⛔ what somebody serves already stays theirs, and off the internet: the app takes a port that nothing is on', async () => {
    const own = served(443, THEIRS, { funnel: false }), at = make({ serve: own }); assert.equal(await at.tailscale.on(PORT), `${at.url}:8443`); assert.deepEqual(at.now().serve.Web['shop.tail1a2b.ts.net:443'], own.Web['shop.tail1a2b.ts.net:443']); assert.deepEqual(at.now().serve.AllowFunnel, { 'shop.tail1a2b.ts.net:8443': true });
    await at.tailscale.off(PORT); assert.deepEqual(at.now().serve, { ...own, AllowFunnel: {} });
    // One that runs in a terminal has its port too, and one that passes on what is no page.
    const busy = make({ serve: { TCP: { 443: { TCPForward: '127.0.0.1:22' } }, Foreground: { one: served(8443, THEIRS) } } }); assert.equal(await busy.tailscale.on(PORT), `${busy.url}:10000`);
    const full = make({ serve: { TCP: { 443: { HTTPS: true }, 8443: { HTTPS: true }, 10000: { HTTPS: true } } } }); assert.equal(await why(full.tailscale.on(PORT)), 'tailscale_full'); assert.deepEqual(full.told(), []);
  });
  it('⛔ off, what else somebody has put on that port stays', async () => {
    const both = served(443, OURS), at = make({ serve: { ...both, Web: { 'shop.tail1a2b.ts.net:443': { Handlers: { '/': { Proxy: OURS }, '/notes': { Proxy: THEIRS } } } } } }); assert.equal(await at.tailscale.look(PORT), at.url); await at.tailscale.off(PORT); assert.deepEqual(at.now().serve.Web['shop.tail1a2b.ts.net:443'].Handlers, { '/notes': { Proxy: THEIRS } });
  });
  it('one that somebody turned on in a terminal counts, and one for the shop’s own devices alone does not', async () => {
    assert.equal(await make({ serve: served(8443, `http://localhost:${PORT}`) }).tailscale.look(PORT), 'https://shop.tail1a2b.ts.net:8443'); const inside = make({ serve: served(443, OURS, { funnel: false }) }); assert.equal(await inside.tailscale.look(PORT), undefined); assert.equal(await inside.tailscale.on(PORT), `${inside.url}:8443`);
    assert.equal(await make({ serve: served(443, OURS, { path: '/shop' }) }).tailscale.look(PORT), undefined, 'the app’s pages are at the top of their address'); assert.equal(await make({ serve: null }).tailscale.look(PORT), undefined);
  });
  it('⛔ when Funnel has to be allowed first, it is not on, though the command ends well or waits, and the page gets the link', async () => {
    for (const waits of [false, true]) {
      const at = make({ allowed: false, waits }), began = Date.now(); assert.deepEqual(await why(at.tailscale.on(PORT)), ['funnel_allow', at.link]); assert.ok(Date.now() - began < 10_000, 'nobody waits for the one that waits'); assert.equal(await at.tailscale.look(PORT), undefined);
      at.set({ allowed: true }); assert.equal(await at.tailscale.on(PORT), at.url);
    }
  });
  it('says what is in the way, and in Tailscale’s own words what it does not know', async () => {
    const gone = make({ gone: true }); for (const task of ['look', 'on', 'off']) assert.equal(await why(gone.tailscale[task](PORT)), 'no_tailscale'); for (const state of ['NeedsLogin', 'Stopped', 'NoState', 'Starting']) assert.equal(await why(make({ state }).tailscale.on(PORT)), 'tailscale_out');
    const [silent, said] = await why(make({ silent: true }).tailscale.look(PORT)); assert.equal(silent, 'tailscale_silent'); assert.match(said, /failed to connect to local tailscaled/);
    const at = make({ may: false }); assert.equal(await why(at.tailscale.on(PORT)), 'funnel_denied'); at.set({ serve: served(443, OURS) }); assert.equal(await why(at.tailscale.off(PORT)), 'funnel_denied'); assert.equal(await at.tailscale.look(PORT), at.url);
    const odd = makeTailscale({ at: () => '/there/tailscale', run: async (_program, args) => (args.includes('--bg') ? { ok: false, out: '', said: 'error: something new' } : { ok: true, out: args[0] === 'status' ? '{"BackendState":"Running","Self":{"DNSName":"a.b.ts.net."}}' : '{}', said: '' }) }); assert.deepEqual(await why(odd.on(PORT)), ['funnel', 'error: something new']);
  });
  it('⛔ finds it where each kind of computer has it, also with as little around as a program without a window gets', () => {
    const LITTLE = { PATH: ['/usr/bin', '/bin'].join(delimiter) }, APP = '/Applications/Tailscale.app/Contents/MacOS/Tailscale', at = (platform, there, env = LITTLE) => findTailscale(env, platform, (path) => [there].flat().includes(path));
    assert.equal(at('darwin', APP), APP); assert.equal(at('darwin', [APP, '/opt/homebrew/bin/tailscale']), '/opt/homebrew/bin/tailscale'); assert.equal(at('linux', '/snap/bin/tailscale'), '/snap/bin/tailscale'); assert.equal(at('linux', APP), undefined); for (const platform of ['darwin', 'linux', 'win32']) assert.equal(at(platform, []), undefined);
    const own = join('/own', 'tailscale'); assert.equal(at('linux', [own, '/usr/bin/tailscale'], { PATH: ['/own', '/usr/bin'].join(delimiter) }), own, 'what a terminal takes comes first'); const windows = join('C:\\Program Files', 'Tailscale', 'tailscale.exe'); assert.equal(at('win32', windows, { Path: 'C:\\Windows', ProgramFiles: 'C:\\Program Files' }), windows);
  });
  it('⛔ tells a Mac’s app that it is the command now, or it would open its window', async () => {
    const tool = join(root, 'tool');
    writeFileSync(tool, `#!/bin/sh\n[ "$TAILSCALE_BE_CLI" = 1 ] || exit 3\ncase "$1" in status) echo '{"BackendState":"Running","Self":{"DNSName":"x.y.ts.net."}}';; serve) echo '${JSON.stringify({ TCP: { 443: { HTTPS: true } }, Web: { 'x.y.ts.net:443': { Handlers: { '/': { Proxy: OURS } } } }, AllowFunnel: { 'x.y.ts.net:443': true } })}';; esac\n`, { mode: 0o755 });
    assert.equal(await makeTailscale({ env: {}, at: () => tool }).look(PORT), 'https://x.y.ts.net');
  });
});
