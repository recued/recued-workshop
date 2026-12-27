import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { it } from 'node:test';
import sharp from 'sharp';
import { makeLibrary } from '../app/server/album-library.mjs';
import { makePictures } from '../app/server/pictures.mjs';
import { hashOf, makeSecrets } from '../app/server/secrets.mjs';

const name = 'albums', album = 'autumn-night', people = join(name, album, 'people');
const screen = { scans: 'scan', profile: 'get', addsProfile: 'save', replacesProfile: 'replace', enrols: 'join' };
const dir = join(name, '_profiles');
const local = async (t, run) => {
  const folder = await mkdtemp(join(tmpdir(), 'profile-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const pictures = makePictures({ folder });
  let follow;
  const use = makeLibrary({ pictures, run: (_who, recipe, args) => run(recipe, args), secrets: makeSecrets('fixture'), scans: { check: async () => 'ready' },
    reply: (_, value) => value, after: (...args) => { follow = args.at(-1); } });
  const request = (action, values) => {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ consent: true, ...values }))]), { method: 'POST', headers: { 'content-type': 'application/json' } });
    return use({ req, name, album, people, screen, person: { id: 'desk' }, action: 'library-' + action });
  };
  return { folder, request, pictures, settle: (answer) => follow(answer, 'desk') };
};
const jpeg = async (color) => sharp({ create: { width: 42, height: 42, channels: 3, background: color } }).jpeg().toBuffer();

it('keeps the old image through a delayed replacement, discards a rejected copy and removes only the old files on success', async (t) => {
  const id = 'person-001', original = 'portrait-original';
  let proposed;
  const { pictures, request, settle, folder } = await local(t, async (recipe, args) => {
    if (recipe === 'get') return { ok: true, answer: { seen: 3, active: true, photo: original } };
    assert.equal(recipe, 'replace');
    proposed = args.photo;
    return { asked: true, ref: 'pending' };
  });
  await pictures.albumPhoto(dir, original, await jpeg('red'));
  const body = { id, name: 'Sam', code: '001', seen: 3, photo: (await jpeg('blue')).toString('base64') };
  const { digest } = await request('check', body);
  await assert.rejects(request('replace', { ...body, digest: 'wrong' }), (e) => /changed/.test(e.body.say));
  await request('replace', { ...body, digest });
  assert.ok(await pictures.find(dir, original));
  await assert.rejects(request('replace', { ...body, digest }), (e) => /waiting/.test(e.body.say));
  await settle({ ok: false, why: 'no' });
  assert.deepEqual(await readdir(join(folder, dir)), [original + '.jpg']);
  await request('replace', { ...body, digest });
  await settle({ ok: true, answer: { done: true } });
  assert.deepEqual(await readdir(join(folder, dir)), [proposed + '.jpg']);
  assert.deepEqual(await readdir(join(folder, dir + '-previews')), [proposed + '.small.jpg']);
});

it('copies only the recorded bytes and cleans up a reference if check-in closes before Recued accepts it', async (t) => {
  const profile = { id: 'person-001', seen: 0 }, photo = 'portrait-001';
  let open = false, digest, written = 0;
  const { pictures, request, folder } = await local(t, async (recipe) => {
    if (recipe === 'get') return { ok: true, answer: { active: true, open, digest, photo, seen: 0 } };
    written++;
    return { ok: false, why: 'said' };
  });
  await pictures.albumPhoto(dir, photo, await jpeg('red'));
  const source = (await pictures.find(dir, photo)).path, bytes = await readFile(source);
  digest = hashOf(bytes);
  await assert.rejects(request('enrol', profile), (e) => /closed/.test(e.body.say));
  open = true;
  await writeFile(source, await jpeg('white'));
  await assert.rejects(request('enrol', profile), (e) => /missing or changed/.test(e.body.say));
  assert.equal(written, 0);
  await writeFile(source, bytes);
  assert.equal((await request('enrol', profile)).ok, false);
  assert.equal(written, 1);
  assert.deepEqual(await readdir(join(folder, people)), []);
  assert.deepEqual(await readdir(join(folder, people + '-previews')), []);
  assert.deepEqual(await readFile(source), bytes);
});
