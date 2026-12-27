import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { examples, identify, makeMatchStore } from '../app/server/album-matches.mjs';
import { approvedFiles } from '../app/server/album-export.mjs';
import { makeCameraFolder } from '../app/server/camera-folder.mjs';
import { collection } from '../app/page/blocks/collection.js';

const guest = 'guest-001', photo = 'photo-001';
const sample = () => ({
  matches: { [photo]: [], 'photo-002': [], 'photo-003': [] },
  regions: Object.fromEntries([photo, 'photo-002', 'photo-003'].map((id) =>
    [id, [{ group: 0, box: [0, 0, 0.2, 0.2], check: true, people: [] }]])),
});
const desk = { people: [{ id: guest, reference: false }], seen: 7,
  pictures: [photo, 'photo-002', 'photo-003'].map((id, index) => ({ id, state: index === 2 ? 'held' : 'new' })) };
const input = { photo, id: guest, index: 0, seen: 7, consent: true };
it('names only a confirmed face in the current scan, leaving held photos and rejected suggestions alone', () => {
  for (const invalid of [{ consent: false }, { id: 'somebody-else' }, { photo: 'photo-003' }, { index: 1 }, { seen: 6 }]) {
    assert.throws(() => identify(sample(), desk, { ...input, ...invalid }));
  }
  const scan = identify(sample(), desk, input);
  assert.deepEqual(scan.matches, { [photo]: [guest], 'photo-002': [guest], 'photo-003': [] });
  assert.deepEqual(examples(scan, { ...desk, people: [] }), {});
  const view = collection({ ...desk, scan: JSON.stringify(scan), pictures: [desk.pictures[0], { ...desk.pictures[1], dismissed: '|guest-001|' }] });
  assert.equal(view.people[0].pending.length, 1);
  assert.equal(view.people[0].approved.length, 0);
  assert.equal(view.people[0].anchor.photo, photo);
  assert.deepEqual(identify(scan, desk, { id: guest, seen: 7, forget: true }).matches, sample().matches);
});

it('rechecks exact photo revisions and active group eligibility for the verified guest', () => {
  const shot = { id: photo, seen: 3, recipients: '|guest-001|guest-002|', state: 'approved', blocked: false };
  const view = { people: [{ id: guest, seen: 4 }], pictures: [shot] };
  const preview = { id: guest, seen: 4, selection: 'photo-001-r3', verified: true };
  assert.deepEqual(approvedFiles(view, preview).shots, [shot]);
  for (const change of [{ blocked: true }, { state: 'held' }, { seen: 5 }, { recipients: '|guest-0011|' }]) {
    assert.throws(() => approvedFiles({ ...view, pictures: [{ ...shot, ...change }] }, preview));
  }
  for (const change of [{ verified: false }, { id: 'guest-002' }, { seen: 3 }, { selection: 'photo-001-r3,photo-002-r1' }]) {
    assert.throws(() => approvedFiles(view, { ...preview, ...change }));
  }
});

it('watches stable files only, retries changed exports and never follows a different event or a stopped watch', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'watch photos '));
  t.after(() => rm(folder, { recursive: true, force: true }));
  let now = 0;
  const path = join(folder, 'camera');
  await mkdir(path);
  const camera = makeCameraFolder(join(folder, 'pictures'), path, () => now);
  await writeFile(join(path, 'shot.jpg'), 'first half');
  const { watch } = await camera.list('one', 'sam', 'start');
  const next = () => camera.list('one', 'sam', watch);
  now += 3000;
  await writeFile(join(path, 'shot.jpg'), 'whole');
  assert.equal((await next()).count, 0);
  now += 3000;
  const ready = await next();
  assert.equal(ready.count, 1);
  assert.equal((await camera.read(camera.snapshot(ready.camera, 'one', 'sam'), '0')).bytes.toString(), 'whole');
  now += 3000;
  assert.equal((await next()).count, 0);
  await assert.rejects(camera.list('two', 'sam', watch));
  await assert.rejects(camera.list('one', 'lee', watch));
  camera.stop(watch, 'one', 'sam');
  await assert.rejects(next());
});

it('withdrawal removes the saved example and also redacts a scan already in flight', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'withdraw '));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const store = makeMatchStore({ folder }), ids = ['photos', 'event-001'];
  const ongoing = identify(sample(), desk, input);
  const before = store.store(...ids, ongoing);
  await store.withdraw(...ids, guest);
  const late = store.store(...ids, ongoing);
  const again = makeMatchStore({ folder });
  for (const marker of [before, late]) {
    const data = await again.read(...ids, marker);
    assert.equal(JSON.stringify(data).includes(guest), false);
    assert.deepEqual(data.matches[photo], []);
    assert.equal(data.regions[photo][0].group, undefined);
  }
});

it('remembers cleanup across restarts, including cancellation, and leaves originals and other events alone', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'match schedule '));
  t.after(() => rm(folder, { recursive: true, force: true }));
  let now = 0;
  const root = join(folder, 'pictures'), layout = 'photos', album = 'event-001';
  const open = () => makeMatchStore({ folder, root, now: () => now });
  const before = open(), marker = before.store(layout, album, sample());
  assert.equal(await before.read(layout, 'event-002', marker), null);
  for (const dir of ['people', 'people-previews', 'photos-full']) {
    await mkdir(join(root, layout, album, dir), { recursive: true });
    await writeFile(join(root, layout, album, dir, guest + (dir === 'people-previews' ? '.small.jpg' : '.jpg')), 'image');
  }
  const other = before.store(layout, 'event-002', sample());
  before.schedule(layout, album, 1);
  before.schedule(layout, album, null);
  const later = open();
  assert.equal(later.status(layout, album), undefined);
  later.schedule(layout, album, 1);
  now += 86_400_000;
  const after = open();
  assert.equal(await after.read(layout, album, marker), null);
  assert.throws(() => after.store(layout, album, sample()));
  await after.tidy();
  assert.ok(open().status(layout, album).done);
  for (const dir of ['people', 'people-previews']) assert.deepEqual(await readdir(join(root, layout, album, dir)), []);
  assert.equal(await readFile(join(root, layout, album, 'photos-full', guest + '.jpg'), 'utf8'), 'image');
  assert.deepEqual(await after.read(layout, 'event-002', other), sample());
});
