import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { makeRecuedInstaller } from '../app/server/recued-installer.mjs';
import { MIN_SEQUENCE, stageRelease } from '../app/server/recued-release.mjs';
import { endAll, start } from './helpers/setup.mjs';

const root = (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'workshop-release-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
};
const version = '26.12.28', sha = (data) => createHash('sha256').update(data).digest('hex');
// A tiny independent release signed with a throwaway test key.
const release = ({ platform = 'windows-x64', path = 'index.html', sequence = MIN_SEQUENCE, change, corrupt } = {}) => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519'), id = Buffer.from('test-key');
  const signature = (bytes, note) => {
    const sig = sign(null, createHash('blake2b512').update(bytes).digest(), privateKey);
    const proof = sign(null, Buffer.concat([sig, Buffer.from(note)]), privateKey);
    return ['untrusted comment: test', Buffer.concat([Buffer.from('ED'), id, sig]).toString('base64'), 'trusted comment: ' + note, proof.toString('base64')].join('\n');
  };
  const artifacts = {}, bodies = new Map(), base = 'https://releases.recued.com';
  const add = (key, name, data) => {
    const url = base + '/artifacts/' + sequence + '/' + name;
    const note = 'recued ' + (key === 'webclient' ? 'webclient ' : 'binary ') + name + ' v' + version;
    artifacts[key] = { url, sha256: sha(data), sig: signature(data, note) };
    bodies.set(url, corrupt === key ? 'incomplete' : data);
  };
  add(platform, 'recued-' + platform + (platform.startsWith('windows') ? '.exe' : ''), 'server');
  add('lib-' + platform, 'better_sqlite3-' + platform + '.node', 'database');
  const files = [path, 'webclient-bundle-manifest.json', 'assets/main.js'].map((path) => ({ path, base64: Buffer.from(path).toString('base64'), sha256: sha(path) }));
  add('webclient', 'webclient-' + version + '.bundle.json', JSON.stringify({ schema: 1, files, version }));
  const manifest = { schema_version: 1, sequence, min_launcher_version: 2, expires_at: '2036-01-01T00:00:00Z', channels: { stable: { version, artifacts } } };
  change?.(manifest, artifacts);
  const url = base + '/stable/manifest.json', bytes = JSON.stringify(manifest);
  bodies.set(url, corrupt === 'manifest' ? bytes + ' ' : bytes);
  bodies.set(url + '.minisig', signature(bytes, 'recued release manifest seq ' + sequence));
  const requested = [];
  return { requested, stage: (folder, target, opts) => stageRelease(folder, target, {
    ...opts, now: () => Date.UTC(2026, 11, 29),
    publicKey: Buffer.concat([Buffer.from('Ed'), id, Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url')]).toString('base64'),
    get: async (url, init) => {
      requested.push(url);
      assert.equal(init.redirect, 'error');
      assert.ok(bodies.has(url));
      return new Response(bodies.get(url));
    },
  }) };
};

const setup = (home, extra = {}) => {
  const calls = [], env = { LOCALAPPDATA: home };
  const installer = makeRecuedInstaller({ home, platform: 'win32', arch: 'x64', uid: 1000, env, free: async () => true, ready: async () => true,
    find: () => null, stage: release().stage, run: async (exe, args) => {
      assert.equal(readFileSync(exe, 'utf8'), 'server');
      calls.push(args);
      return { stdout: version + '\r\n' };
    }, ...extra });
  return { installer, calls, bin: join(home, 'recued', 'bin') };
};
const done = async (installer) => {
  for (let i = 0; i < 500 && installer.status().running; i++) await wait(10);
  const result = installer.status();
  assert.equal(result.running, false);
  return result;
};

it('installs one signed Windows release together and starts only its own copy again', async (t) => {
  const home = root(t), { installer, calls, bin } = setup(home);
  assert.equal(installer.start(), true);
  assert.equal(installer.start(), false);
  assert.equal((await done(installer)).step, 'ready');
  assert.deepEqual(calls, [['--version'], ['self-test'], ['start', '--require-enrolled']]);
  assert.equal(readFileSync(join(bin, 'lib/better_sqlite3.node'), 'utf8'), 'database');
  assert.equal(readFileSync(join(bin, 'webclient/assets/main.js'), 'utf8'), 'assets/main.js');
  assert.equal(readFileSync(join(bin, '.release-sequence'), 'utf8'), MIN_SEQUENCE + '\n');
  const next = setup(home);
  assert.equal(await next.installer.ensureRunning(), true);
  assert.deepEqual(next.calls, [['start', '--require-enrolled']]);
  const other = join(home, 'another-recued.exe');
  writeFileSync(other, 'another installation');
  assert.equal(await setup(home, { find: () => other }).installer.ensureRunning(), false);
});

it('refuses stale or changed releases, a different host, mismatched signatures and unsafe bundle paths before execution', async (t) => {
  for (const options of [
    { sequence: MIN_SEQUENCE - 1 }, { corrupt: 'manifest' }, { corrupt: 'lib-windows-x64' },
    { change: (m) => { m.expires_at = '2026-12-28'; } },
    { change: (_, a) => { a.webclient.url = 'https://example.com/files'; } },
    { change: (_, a) => { a.webclient.sig = a['windows-x64'].sig; } },
    { path: '../outside' }, { path: 'C:\\temp\\outside' },
  ]) {
    const home = root(t), { stage, requested } = release(options), { installer, calls } = setup(home, { stage });
    assert.ok(installer.start());
    assert.equal((await done(installer)).issue, 'integrity');
    assert.ok(requested.every((url) => url.startsWith('https://releases.recued.com/')));
    assert.deepEqual(calls, []);
    assert.deepEqual(readdirSync(join(home, 'recued')), []);
  }
});

it('leaves an existing command, database, occupied port or competing installation untouched', async (t) => {
  const home = root(t), { stage, requested } = release();
  assert.equal(setup(home, { find: () => '/custom/recued' }).installer.start(), false);
  const busy = setup(home, { stage, free: async () => false }).installer;
  busy.start();
  assert.equal((await done(busy)).issue, 'port');
  assert.deepEqual(requested, []);
  const { installer, bin } = setup(home, { stage: async (...args) => {
    const v = await stage(...args);
    mkdirSync(bin);
    writeFileSync(join(bin, 'recued.exe'), 'existing');
    return v;
  } });
  installer.start();
  assert.equal((await done(installer)).issue, 'existing');
  assert.equal(readFileSync(join(bin, 'recued.exe'), 'utf8'), 'existing');
  assert.equal(await installer.ensureRunning(), false);
  const other = root(t);
  mkdirSync(join(other, 'recued'));
  writeFileSync(join(other, 'recued/recued-server.db'), 'mine');
  assert.equal(setup(other).installer.start(), false);
});

it('recognizes existing Linux settings and keeps a custom database or port out of automatic setup', (t) => {
  const home = root(t), location = join(home, 'settings'), file = join(location, 'recued', 'config.toml');
  const onLinux = (env) => setup(home, { platform: 'linux', env }).installer;
  assert.ok(onLinux({}).status().available);
  assert.equal(onLinux({ DB_PATH: 'custom.db' }).start(), false);
  assert.equal(onLinux({ RECUED_BOOTSTRAP_BIND_PORT: '12345' }).start(), false);
  mkdirSync(join(location, 'recued'), { recursive: true });
  writeFileSync(file, 'existing');
  const old = onLinux({ XDG_CONFIG_HOME: location });
  assert.ok(old.status().existing);
  assert.equal(old.start(), false);
  assert.equal(readFileSync(file, 'utf8'), 'existing');
});

it('⛔ waits until Windows lets go of the program that it has just tested, and says so when it never does', async (t) => {
  const held = (times, more) => {
    let tries = 0;
    const move = async (from, to) => { tries += 1; if (tries <= times) throw Object.assign(new Error('held'), { code: 'EPERM' }); renameSync(from, to); };
    return { ...setup(root(t), { move, ...more }), tries: () => tries };
  };
  const soon = held(3);
  soon.installer.start();
  assert.equal((await done(soon.installer)).step, 'ready');
  assert.equal(soon.tries(), 4);
  assert.ok(existsSync(join(soon.bin, 'recued.exe')));
  // Somebody else's installation that is finished in the meantime stays.
  const other = held(1);
  other.installer.start();
  while (other.tries() === 0) await wait(1);
  mkdirSync(other.bin);
  writeFileSync(join(other.bin, 'recued.exe'), 'theirs');
  assert.equal((await done(other.installer)).issue, 'existing');
  assert.equal(readFileSync(join(other.bin, 'recued.exe'), 'utf8'), 'theirs');
  assert.deepEqual(readdirSync(join(other.bin, '..')), ['bin']);
  // Nobody but Windows does that, so elsewhere there is nothing to wait for.
  const mac = held(1, { platform: 'darwin', arch: 'arm64', stage: release({ platform: 'macos-arm64' }).stage, run: async () => ({ stdout: version }) });
  mac.installer.start();
  assert.equal((await done(mac.installer)).issue, 'place');
  assert.equal(mac.tries(), 1);
});

it('cleans up a failed native test and retries startup without reinstalling a verified Mac copy', async (t) => {
  const home = root(t), { stage, requested } = release({ platform: 'macos-arm64' });
  let fail = 'self-test';
  const { installer } = setup(home, { platform: 'darwin', arch: 'arm64', stage, run: async (path, args) => {
    if (args[0] === fail) throw new Error('private output');
    return { stdout: version };
  } });
  installer.start();
  assert.equal((await done(installer)).issue, 'test');
  assert.deepEqual(readdirSync(join(home, '.local/lib')), []);
  fail = 'start';
  installer.start();
  assert.equal((await done(installer)).issue, 'start');
  assert.equal(existsSync(join(home, '.local/lib/recued/recued')), true);
  assert.ok(!JSON.stringify(installer.status()).includes('private output'));
  const before = requested.length;
  fail = null;
  installer.start();
  assert.equal((await done(installer)).step, 'ready');
  assert.equal(requested.length, before);
});

afterEach(endAll);
it('previews the live port and version separately from a newer binary without a code or an install', async t => {
  const home = root(t), command = join(home, 'recued.exe'), data = join(home, 'recued');
  mkdirSync(data);
  const db = join(data, 'recued-server.db'), lock = join(data, 'recued-server.lock');
  writeFileSync(db, 'untouched');
  const address = 'http://127.0.0.1:25555', calls = [], probes = [];
  let report = '27.1.1\r\n', healthy = true;
  const { installer } = setup(home, { find: () => command,
    run: async (path, args) => { calls.push([path, args]); return { stdout: report }; },
    ready: async url => { probes.push(url); return healthy; } });
  const at = await start({ local: command, more: { installer } }), page = await at.open();
  const path = '/recued-local?by_itself';
  assert.equal((await at.page().ask(path)).why, 'closed');
  assert.equal((await page.ask(path, undefined, { 'x-forwarded-for': '127.0.0.1' })).why, 'here');
  assert.deepEqual(calls, []);
  const save = extra => writeFileSync(lock, JSON.stringify({ pid: process.pid, version, boot_at: 123, bind_port: 25555, ...extra }));
  save();
  const got = await page.ask(path);
  assert.deepEqual(got.local, { state: 'running', address, installed: '27.1.1', version });
  assert.deepEqual(probes, [address]);
  assert.equal(got.installer.available, false);
  assert.ok(!JSON.stringify(got).includes(home));
  healthy = false;
  assert.equal((await page.ask(path)).local.state, 'unreachable');
  report = '27.1.1\nprivate output';
  save({ pid: -1, version: 'private output' });
  assert.deepEqual((await page.ask(path)).local, { state: 'inactive', address: 'http://127.0.0.1:7717' });
  rmSync(lock);
  healthy = true; // An unrelated service on the usual port is insufficient.
  assert.equal((await page.ask(path)).local.state, 'unknown');
  assert.ok(calls.every(([file, args]) => file === command && args.length === 1 && args[0] === '--version'));
  assert.equal(at.asked, 0);
  assert.equal((await page.ask('/check-recued', { expected: address })).why, 'recued_address');
  assert.deepEqual(at.paired, []);
  assert.equal(readFileSync(db, 'utf8'), 'untouched');
  assert.deepEqual(at.logged, []);
});

it('requires the local setup pass and consent, serializes with app setup and cancels without pairing or leaving files', async (t) => {
  const home = root(t), started = Promise.withResolvers();
  const { installer } = setup(home, { stage: async (dir, target, { signal }) => {
    writeFileSync(join(dir, 'partial'), 'partial');
    started.resolve();
    await wait(10_000, null, { signal });
  } });
  const at = await start({ local: null, more: { installer } }), page = await at.open();
  const path = '/recued-install', confirm = { confirmed: true };
  assert.equal((await at.page().ask(path, confirm)).why, 'closed');
  assert.equal((await page.ask(path, {})).why, 'here');
  assert.equal((await page.ask(path, confirm, { 'x-forwarded-for': '127.0.0.1' })).why, 'here');
  assert.equal((await page.ask(path, confirm)).ok, true);
  await started.promise;
  assert.equal((await page.ask(path, confirm)).why, 'busy');
  assert.equal((await page.ask('/check-recued', {})).why, 'busy');
  assert.equal((await page.ask('/maintenance', { action: 'restore' })).why, 'busy');
  assert.equal((await page.ask(path + '/cancel', {})).ok, true);
  assert.equal((await done(installer)).step, 'cancelled');
  assert.deepEqual(readdirSync(join(home, 'recued')), []);
  assert.equal(at.asked, 0);
  assert.deepEqual(at.paired, []);
});
