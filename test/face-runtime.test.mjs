import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { fetchPackage, makeFaceRuntime } from '../app/server/face-runtime.mjs';
import { makeFaceScans } from '../app/server/face-scan.mjs';
import { makeSecrets } from '../app/server/secrets.mjs';
import { endAll, start, until } from './helpers/setup.mjs';
import { RECUED } from './helpers/recued.mjs';

afterEach(endAll);

const offline = process.env.WORKSHOP_TEST_FACE_PACKAGES;
it('a prebuilt install enables selfie checks and matches a camera photo without restarting Workshop', { skip: !offline, timeout: 120_000 }, async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'event computer '));
  const options = { folder, offline, command: join(folder, 'absent'), get: async () => { throw new Error('missing package'); } };
  const runtime = makeFaceRuntime(options), scans = makeFaceScans({ root: folder, runtime });
  const photo = join(RECUED, 'backend/server/src/__tests__/fixtures/photo-attribution-live');
  const plan = { people: ['guest-001'], photos: ['photo-001'] };
  let saved;
  try {
    assert.equal(scans.check, undefined);
    assert.equal(runtime.start(true).stage, 'download');
    while (runtime.status().stage) await wait(100, undefined, { signal: t.signal });
    assert.equal(runtime.status().result, 'ready', runtime.status().error);
    assert.equal(makeFaceRuntime(options).python(), runtime.python());
    mkdirSync(join(folder, 'known'));
    mkdirSync(join(folder, 'shots'));
    const guest = join(photo, 'roster/002 - Tom.jpg');
    copyFileSync(guest, join(folder, 'known/guest-001.jpg'));
    copyFileSync(join(photo, 'event/group.jpg'), join(folder, 'shots/photo-001.jpg'));
    assert.equal(await scans.check('link', readFileSync(guest)), 'ready');
    scans.start({ dir: 'shots', known: 'known', owner: 'desk', plan,
      save: async (result) => { saved = result; return { ok: true, answer: { done: true } }; } });
    const job = () => scans.status('shots', 'desk');
    while (['scanning', 'saving'].includes(job().stage)) await wait(100, undefined, { signal: t.signal });
    assert.equal(job().stage, 'complete', job().say);
    assert.deepEqual(saved.matches['photo-001'], ['guest-001']);
    assert.ok(saved.regions['photo-001'].some((face) => face.people.includes('guest-001')));
  } finally { await scans.stop(); await runtime.stop(); rmSync(folder, { recursive: true, force: true }); }
});

const python = ['python3', 'python'].find((name) => spawnSync(name, ['-c', 'import runpy']).status === 0);
it('⛔ what a package keeps apart gets to its place, too: without that library the scanner does not start on Windows', { skip: !python }, (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'scanner ')), site = join(folder, 'lib/site-packages');
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  // The installer only takes a Python of the app's own. This one says that it is that.
  execFileSync(python, ['-I', '-S', '-c', `
import runpy, sys, sysconfig, zipfile
folder, script = sys.argv[1:]
with zipfile.ZipFile(folder + '/thing.whl', 'w') as wheel:
    for name in ('thing/__init__.py', 'thing-1.0.data/platlib/needed.dll', 'thing-1.0.data/purelib/thing/more.py'):
        wheel.writestr(name, name)
sys.executable = folder + ('/python.exe' if sys.platform == 'win32' else '/bin/python3')
sysconfig.get_path = lambda kind: folder + '/lib/site-packages'
sys.argv = [script, folder + '/thing.whl']
runpy.run_path(script)
`, folder, join(import.meta.dirname, '../app/server/install-models.py')]);
  assert.deepEqual(readdirSync(site, { recursive: true }).map((path) => path.replaceAll('\\', '/')).sort(), ['needed.dll', 'thing', 'thing-1.0.data', 'thing/__init__.py', 'thing/more.py']);
});

it('a truncated or replaced download cannot activate or displace the current scanner', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'scanner '));
  let calls = 0;
  const runtime = makeFaceRuntime({ folder, offline: folder, target: 'linux-x64', get: async () => { calls++; return new Response('cut short'); } });
  try {
    const before = runtime.python();
    const trusted = { url: 'https://example.org/package', size: 4, sha256: createHash('sha256').update('good').digest('hex') };
    await assert.rejects(fetchPackage(trusted, join(folder, 'bad'), { get: async () => new Response('nope') }), /integrity/);
    runtime.start(true);
    runtime.start(true);
    await until(() => !runtime.status().stage);
    assert.equal(calls, 1);
    assert.equal(runtime.status().error, 'integrity');
    assert.deepEqual(readdirSync(join(folder, 'local-faces')), []);
    assert.equal(runtime.python(), before);
  } finally { await runtime.stop(); rmSync(folder, { recursive: true, force: true }); }
});

it('the event checklist checks the right page at each address and skips unused addresses', async () => {
  const calls = [];
  let swapped = true;
  const at = await start({
    config: { industry: 'event-photos', people: [], staff_url: 'https://staff.example', customer_url: 'https://guest.example/event/' },
    get: async (url) => {
      const { hostname, pathname, searchParams } = new URL(url);
      calls.push(hostname + pathname);
      const door = (hostname === 'staff.example') !== swapped ? 'staff' : 'customer';
      return { json: async () => ({ here: makeSecrets(at.settings.current.secret).here(door, searchParams.get('n')) }) };
    },
  });
  const page = await at.open();
  await page.ask('/guide', { capture: 'phone', signup: 'selfie', delivery: 'later' });
  const wrong = await page.ask('/readiness', {});
  assert.deepEqual([wrong.staff, wrong.guest], ['other', 'other']);
  assert.deepEqual(calls.sort(), ['guest.example/event/here', 'staff.example/here']);
  swapped = false;
  const correct = await page.ask('/readiness', {});
  assert.deepEqual([correct.staff, correct.guest], ['yes', 'yes']);
  calls.length = 0;
  await page.ask('/guide', { capture: 'camera', signup: 'staff', delivery: 'later' });
  await page.ask('/readiness', {});
  assert.deepEqual(calls, []);
});

it('only setup on this computer can attach a folder or install software, and the picker controls the path', async () => {
  const at = await start({ config: { industry: 'event-photos', people: [] }, more: ({ folder }) => ({
    pickFolder: async () => join(folder, 'exports'), attached: '',
  }) });
  const folder = join(at.folder, 'exports');
  mkdirSync(folder);
  const remote = at.page();
  assert.ok((await remote.ask('/open', { code: 'GOOD' })).ok);
  assert.equal((await remote.ask('/faces', { action: 'install' })).why, 'here');
  assert.equal((await remote.ask('/camera', { action: 'pick' })).why, 'here');
  const page = await at.open();
  const scans = makeFaceScans({ root: join(at.folder, 'pictures'), cameraFolder: () => at.settings.current.camera_folder });
  try {
    assert.equal((await page.ask('/guide', { capture: 'bad', delivery: 'link', signup: 'staff' })).ok, false);
    const plan = { capture: 'camera', delivery: 'later', signup: 'staff' };
    assert.ok((await page.ask('/guide', { ...plan, path: '/ignored' })).ok);
    assert.deepEqual(JSON.parse(readFileSync(at.file)).photo_setup, plan);
    assert.ok((await page.ask('/camera', { action: 'pick', path: at.folder })).ok);
    assert.equal(at.settings.current.camera_folder, realpathSync(folder));
    assert.equal((await page.ask('/readiness', {})).camera, true);
    assert.equal((await scans.camera.list('event', 'owner')).count, 0);
    rmSync(folder, { recursive: true });
    assert.equal((await page.ask('/readiness', {})).camera, false);
    assert.ok((await page.ask('/camera', { action: 'remove' })).ok);
    assert.equal(scans.camera, null);
  } finally { await scans.stop(); }
});
