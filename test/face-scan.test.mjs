import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { makeCameraFolder } from '../app/server/camera-folder.mjs';
import { makeFaceScans, readLocations, readMatches } from '../app/server/face-scan.mjs';

const plan = { people: ['guest-001', 'guest-002', 'guest-003'], photos: ['photo-001', 'photo-002'] };

it('keeps group matches once and discards ambiguous or missing reference faces from Python output', () => {
  const reader = readMatches(plan);
  for (const line of [
    'WARNING: More than one face found in known/guest-002.jpg. Only considering the first face.',
    'WARNING: No faces found in known/guest-003.jpg. Ignoring file.',
    'photos\\photo-001.jpg,guest-001,0.3', 'photos/photo-001.jpg,guest-002,0.15', 'photos/photo-001.jpg,guest-001,0.25',
    'photos/photo-001.jpg,unknown_person,None', 'photos/photo-002.jpg,no_persons_found,None',
  ]) reader.line(line);
  assert.deepEqual(reader.finish(), { matches: { 'photo-001': ['guest-001'], 'photo-002': [] }, excluded: ['guest-002', 'guest-003'], blank: ['photo-002'], unknown: ['photo-001'] });
});

it('keeps each face position with its candidate and refuses incomplete or inconsistent results', () => {
  const region = { box: [0.1, 0.3, 0.2, 0.4], people: ['guest-001'], check: false };
  const group = [region, { ...region, box: [0.5, 0.3, 0.2, 0.4], people: [], check: true }];
  const scan = (faces) => {
    const reader = readLocations(plan);
    reader.line(JSON.stringify({ excluded: 'guest-003' }));
    reader.line(JSON.stringify({ id: 'photo-001', faces }));
    reader.line(JSON.stringify({ id: 'photo-002', faces: [] }));
    return reader.finish();
  };
  assert.deepEqual(scan(group), { matches: { 'photo-001': ['guest-001'], 'photo-002': [] },
    regions: { 'photo-001': group, 'photo-002': [] }, blank: ['photo-002'], unknown: ['photo-001'], excluded: ['guest-003'] });
  for (const invalid of [undefined, [{ ...region, box: [0.9, 0.2, 0.4, 0.3] }], [{ ...region, people: ['guest-003'] }], [{ ...region, people: ['outside'] }]]) {
    assert.throws(() => scan(invalid), /No suggestions were replaced/);
  }
});

it('a truncated scan or an unexpected reference cannot replace an earlier batch', () => {
  for (const other of ['', 'photos/photo-002.jpg,guest-999,0.2', 'photos/photo-002.jpg,guest-001,0.48', 'not a row']) {
    const reader = readMatches(plan);
    reader.line('photos/photo-001.jpg,guest-001,0.2');
    reader.line(other);
    assert.throws(() => reader.finish(), /No suggestions were replaced/);
  }
});

it('binds an attached folder selection to this person and event, detects a changed card and cleans up even without Python', async () => {
  const root = await mkdtemp(join(tmpdir(), 'workshop-camera-'));
  const mount = join(root, 'source'), pictures = join(root, 'pictures');
  const scans = makeFaceScans({ root: pictures, command: join(root, 'absent') });
  try {
    await mkdir(mount);
    for (const folder of ['known', 'shots']) await mkdir(join(pictures, folder), { recursive: true });
    await writeFile(join(pictures, 'known', 'guest-001.jpg'), 'ref');
    await writeFile(join(pictures, 'shots', 'photo-001.jpg'), 'working');
    const file = join(mount, 'Group, 01.jpg');
    await writeFile(file, 'original');
    const camera = makeCameraFolder(pictures, mount);
    const opened = await camera.list('shots', 'lee');
    assert.throws(() => camera.snapshot(opened.camera, 'other', 'lee'));
    assert.throws(() => camera.snapshot(opened.camera, 'shots', 'other'));
    const batch = camera.snapshot(opened.camera, 'shots', 'lee');
    const picked = await camera.read(batch, '0');
    picked.add('photo-001');
    await writeFile(file, 'a changed original');
    await assert.rejects(camera.read(batch, '0'));
    let saves = 0;
    for (const originals of [batch.originals, undefined]) {
      const job = { dir: 'shots', known: 'known', owner: 'lee', originals, plan: { people: ['guest-001'], photos: ['photo-001'] }, save: () => { saves++; } };
      assert.equal(scans.start(job).stage, 'scanning');
      assert.equal(scans.start(job).ok, false);
      for (let n = 0; n < 200 && scans.status('shots', 'lee').stage === 'scanning'; n++) await pause(10);
      const status = scans.status('shots', 'lee');
      assert.equal(status.stage, 'failed');
      assert.match(status.say, originals ? /No suggestions were replaced/ : /setup:faces/);
      assert.deepEqual(await readdir(join(pictures, '.arriving')), []);
    }
    assert.equal(saves, 0);
  } finally { await scans.stop(); await rm(root, { recursive: true, force: true }); }
});
