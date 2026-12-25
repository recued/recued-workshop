/** Photos and videos on the shop's computer: they arrive in pieces and in any order, keep nothing about where they were taken,
 *  and are deleted when their time is over and not before. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import sharp from 'sharp';
import { makeOld } from '../app/server/old.mjs';
import { LARGEST_PDF } from '../app/page/screens.js';
import { WORDS } from '../app/page/words.js';
import { forgetPlace, isId, makePictures, sendFile } from '../app/server/pictures.mjs';
import { isClosed } from './helpers/strangers.mjs';

const ID = 'picture-0001', DAY = 86_400_000;
let folder, pictures;
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'shop-pictures-')); pictures = makePictures({ folder }); });
afterEach(() => rmSync(folder, { recursive: true, force: true }));
const photo = (width, height, more = (one) => one) => more(sharp({ create: { width, height, channels: 3, background: '#c33' } }).jpeg()).toBuffer();
const send = async (id, bytes, size = 1000) => { const parts = Math.ceil(bytes.length / size); for (let n = parts - 1; n >= 0; n -= 1) await pictures.part(id, n, bytes.subarray(n * size, (n + 1) * size)); return parts; };
const box = (name, ...inside) => { const body = Buffer.concat(inside.map((one) => (Buffer.isBuffer(one) ? one : Buffer.from(one)))), head = Buffer.alloc(8); head.writeUInt32BE(body.length + 8); head.write(name, 4, 'latin1'); return Buffer.concat([head, body]); };
/** A box whose length does not fit the usual four bytes. */
const longBox = (name, body) => { const head = Buffer.alloc(16); head.writeUInt32BE(1); head.write(name, 4, 'latin1'); head.writeBigUInt64BE(BigInt(body.length + 16), 8); return Buffer.concat([head, body]); };

describe('a photo', () => {
  it('⛔ keeps nothing about where it was taken or by what, and is made smaller and upright', async () => {
    const taken = await photo(3000, 1500, (one) => one.withMetadata({ orientation: 6 }).withExif({ IFD0: { Make: 'PhoneMaker', Copyright: 'someone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '37/1 23/1 0/1' } }));
    assert.ok(taken.includes('PhoneMaker'), 'the photo to start with does say it');
    const kept = await pictures.keep('shop', ID, await send(ID, taken));
    assert.equal(kept.ok, true); assert.equal(kept.fresh, true); assert.equal(kept.kind, 'photo'); assert.equal(kept.name, `shop/${ID}.jpg`); assert.match(kept.fingerprint, /^[0-9a-f]{64}$/);
    const { path, bytes } = await pictures.find('shop', ID), file = readFileSync(path), about = await sharp(path).metadata();
    assert.equal(bytes, kept.bytes); assert.ok(!file.includes('PhoneMaker')); assert.equal(about.exif, undefined); assert.deepEqual([about.width, about.height], [1000, 2000]);
    const small = await sharp((await pictures.small('shop', ID)).path).metadata(); assert.deepEqual([small.width, small.height], [240, 480]);
  });
  it('⛔ with a piece missing is not kept, and the phone is told which', async () => {
    const parts = await send(ID, await photo(1500, 1500)); assert.ok(parts > 3); rmSync(join(folder, '.arriving', ID, '1')); rmSync(join(folder, '.arriving', ID, '3'));
    assert.deepEqual(await pictures.keep('shop', ID, parts), { ok: false, missing: [1, 3] }); assert.equal(await pictures.find('shop', ID), null);
  });
  it('⛔ lies where no other account on the computer can look, from its first piece on', async () => {
    const parts = await send(ID, await photo(300, 300)), closed = (...path) => isClosed(join(folder, ...path)); assert.deepEqual([closed('.arriving'), closed('.arriving', ID)], [true, true]); await pictures.keep('shop', ID, parts); assert.ok(closed('shop'));
  });
  it('sent twice is one file, and only the first call may take it away again', async () => {
    const parts = await send(ID, await photo(300, 300)), first = await pictures.keep('shop', ID, parts), again = await pictures.keep('shop', ID, parts);
    assert.equal(again.fingerprint, first.fingerprint); assert.equal(again.fresh, undefined); assert.deepEqual(readdirSync(join(folder, 'shop')).sort(), [`${ID}.jpg`, `${ID}.small.jpg`]);
  });
  it('in a format browsers cannot show, or that is no picture at all, is refused with a reason', async () => {
    const heic = Buffer.concat([box('ftyp', 'heic', Buffer.alloc(4)), Buffer.alloc(200)]);
    for (const [bytes, reason] of [[heic, 'picture_format'], [Buffer.from('<script>alert(1)</script> and more'), 'picture_unknown'], [Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500)]), 'picture_unknown']]) {
      assert.deepEqual(await pictures.keep('shop', ID, await send(ID, bytes)), { ok: false, reason }); assert.ok(!existsSync(join(folder, '.arriving', ID)));
    }
  });
});

describe('a video', () => {
  const place = 'com.apple.quicktime.location.ISO6709+37.3830-005.9730/';
  const film = (moov) => Buffer.concat([box('ftyp', 'isom', Buffer.alloc(4)), box('mdat', Buffer.alloc(3000, 7)), moov]);
  const inner = () => [box('mvhd', Buffer.alloc(20)), box('trak', box('tkhd', Buffer.alloc(20)), box('meta', place)), box('udta', box('©xyz', '+37.3830-005.9730/')), box('meta', place)];
  for (const [what, make] of [['', () => box('moov', ...inner())], [' in a box with a long length', () => longBox('moov', Buffer.concat(inner()))]]) it(`⛔ no longer says where it was taken${what}, and nothing else in it moved`, async () => {
    const path = join(folder, 'film.mp4'), before = film(make()); writeFileSync(path, before); await forgetPlace(path);
    const after = readFileSync(path); assert.equal(after.length, before.length);
    const names = (bytes) => ['udta', 'meta', 'free'].map((name) => bytes.toString('latin1').split(name).length - 1);
    assert.deepEqual(names(before), [1, 2, 0]); assert.deepEqual(names(after), [0, 0, 3]);
    const changed = [...after.keys()].filter((i) => after[i] !== before[i]).length; assert.ok(changed <= 12, `${changed} bytes changed`);
  });
  it('broken in the middle is left alone, not read past its end', async () => { const path = join(folder, 'film.mp4'), bad = film(box('moov', inner()[0], Buffer.from([0x7f, 0xff, 0xff, 0xff]), 'udta')); writeFileSync(path, bad); await forgetPlace(path); assert.ok(readFileSync(path).equals(bad)); });
  it('is kept as it came, with the still the phone made as its preview', async () => {
    const parts = await send(ID, film(box('moov', ...inner()))); await pictures.part(ID, 'still', await photo(640, 480));
    const kept = await pictures.keep('shop', ID, parts); assert.equal(kept.kind, 'video'); assert.equal(kept.name, `shop/${ID}.mp4`); assert.equal((await sharp((await pictures.small('shop', ID)).path).metadata()).width, 480);
  });
  it('⛔ whose recording was cut off is as many pieces as came; of nothing at all, nothing is kept', async () => {
    const bytes = film(box('moov', ...inner())), parts = await send(ID, bytes); assert.ok(parts > 2);
    assert.equal((await pictures.keep('shop', ID, null)).ok, true); assert.equal((await pictures.find('shop', ID)).bytes, bytes.length);
    await pictures.part('picture-0002', 'still', await photo(64, 48)); assert.deepEqual(await pictures.keep('shop', 'picture-0002', null), { ok: false, reason: 'picture_empty' });
  });
  it('is sent in the parts a phone asks for', async () => {
    const path = join(folder, 'film.webm'); writeFileSync(path, Buffer.from(Array.from({ length: 100 }, (_, i) => i)));
    const server = createServer((req, res) => void sendFile(req, res, { path, type: 'video/webm', bytes: 100 })); await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const get = async (range) => { const reply = await fetch(`http://127.0.0.1:${server.address().port}/`, { headers: range ? { range } : {} }); return [reply.status, reply.headers.get('content-range'), [...new Uint8Array(await reply.arrayBuffer())].slice(0, 2)]; };
    assert.deepEqual(await get(), [200, null, [0, 1]]); assert.deepEqual(await get('bytes=0-1'), [206, 'bytes 0-1/100', [0, 1]]); assert.deepEqual(await get('bytes=90-'), [206, 'bytes 90-99/100', [90, 91]]);
    assert.deepEqual(await get('bytes=-5'), [206, 'bytes 95-99/100', [95, 96]]); assert.deepEqual(await get('bytes=50-900'), [206, 'bytes 50-99/100', [50, 51]]); assert.deepEqual((await get('bytes=100-'))[0], 416);
    await new Promise((done) => server.close(done));
  });
});

describe('a PDF', () => {
  const pdf = (before = '') => Buffer.concat([Buffer.from(`${before}%PDF-1.7\n`), Buffer.alloc(3000, 65), Buffer.from('\n%%EOF')]), paper = { paper: true };
  it('is kept as it came where a paper may be one, and is one file however often it is sent', async () => {
    for (const [id, bytes] of [['picture-0002', pdf()], ['picture-0003', pdf('something a program wrote first\n')]]) {
      const parts = await send(id, bytes), first = await pictures.keep('shop', id, parts, paper), again = await pictures.keep('shop', id, parts, paper), found = await pictures.find('shop', id);
      assert.deepEqual([first.ok, first.fresh, first.kind, first.name, again.kind, again.fresh, again.fingerprint === first.fingerprint], [true, true, 'pdf', `shop/${id}.pdf`, 'pdf', undefined, true]); assert.equal(found.type, 'application/pdf'); assert.ok(readFileSync(found.path).equals(bytes)); assert.equal(await pictures.small('shop', id), null);
    }
    await pictures.remove('shop', 'picture-0002'); assert.deepEqual(readdirSync(join(folder, 'shop')), ['picture-0003.pdf']);
  });
  it('⛔ is nothing anywhere else, and one that is too large is refused with a reason that says how large it can be', async () => {
    assert.deepEqual(await pictures.keep('shop', ID, await send(ID, pdf())), { ok: false, reason: 'picture_unknown' }); assert.ok(!existsSync(join(folder, '.arriving', ID)));
    const parts = await send(ID, Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(LARGEST_PDF)]), 5_000_000); assert.deepEqual(await pictures.keep('shop', ID, parts, paper), { ok: false, reason: 'picture_pdf_large' }); assert.ok(!existsSync(join(folder, '.arriving', ID)));
    assert.ok(WORDS.picture_pdf_large.includes(`${LARGEST_PDF / 1e6} MB`));
  });
  it('a photo of a page is a photo there too', async () => { assert.equal((await pictures.keep('shop', ID, await send(ID, await photo(300, 400)), paper)).kind, 'photo'); });
});

it('⛔ an id that means something in a path is no id', () => { for (const id of ['../../etc/passwd', 'a/b-12345678', '..-1234567', 'short', 'UPPER-0001', 'a'.repeat(65), '', null, 7, 'pic\u0000ture-1']) assert.equal(isId(id), false, String(id)); assert.equal(isId(ID), true); });
it('pieces nobody finished sending go after two weeks', async () => {
  await pictures.part('picture-old1', 0, Buffer.from('x')); await pictures.part('picture-new1', 0, Buffer.from('x')); const then = new Date(Date.now() - 15 * DAY); utimesSync(join(folder, '.arriving', 'picture-old1'), then, then);
  await pictures.tidy(); assert.deepEqual(readdirSync(join(folder, '.arriving')), ['picture-new1']);
});

describe('how long they are kept', () => {
  let time, rows, reads, gone, settings;
  const files = () => ({ list: join(folder, 'pictures.txt'), left: join(folder, 'left.json') });
  const start = () => makeOld({ ...files(), now: () => time, pictures: { remove: async (layout, id) => { gone.push(`${layout}/${id}`); } },
    shop: { layouts: () => new Map([['shop', { layout: { screens: [{ id: 'all', block: 'board', from: 'see-all' }], pictures: settings } }]]), readBoard: async () => { reads += 1; }, board: () => (rows === null ? null : { at: rows.old ? time - 3_600_000 : time, data: { rows: rows.map((id) => ({ id })) } }) } });
  beforeEach(() => { time = Date.parse('2026-12-01T00:00:00Z'); rows = ['t-1', 't-2']; reads = 0; gone = []; settings = {}; });
  const filled = () => { const old = start(); old.add('shop', 'video-0001', 't-1', 'video'); old.add('shop', 'photo-0001', 't-1', 'photo'); old.add('shop', 'video-0002', 't-2', 'video'); return old; };
  it('⛔ a video 90 days after its thing left the board, counted across a new start; a photo for good', async () => {
    await filled().tidy(); rows = ['t-2']; time += DAY; await start().tidy(); time += 89 * DAY; await start().tidy(); assert.deepEqual(gone, []);
    time += 2 * DAY; const old = start(); await old.tidy(); assert.deepEqual(gone, ['shop/video-0001']); time += 900 * DAY; await start().tidy(); assert.deepEqual(gone, ['shop/video-0001']);
  });
  it('a thing that came back starts its days anew', async () => { const old = filled(); rows = ['t-2']; await old.tidy(); time += 80 * DAY; rows = ['t-1', 't-2']; await old.tidy(); rows = ['t-2']; time += 20 * DAY; await old.tidy(); time += 80 * DAY; await old.tidy(); assert.deepEqual(gone, []); });
  it('⛔ a board that could not be read, or was read long ago, deletes nothing', async () => { const old = filled(); rows = ['t-2']; await old.tidy(); time += 200 * DAY; for (const none of [null, Object.assign([], { old: true })]) { rows = none; await old.tidy(); } assert.deepEqual(gone, []); });
  it('as long as the shop says, photos too', async () => { settings = { keep_video_days: 0, keep_photo_days: 10 }; const old = filled(); rows = []; await old.tidy(); time += 11 * DAY; await old.tidy(); assert.deepEqual(gone, ['shop/photo-0001']); });
  it('⛔ a paper for good, whatever the shop says of photos', async () => { settings = { keep_photo_days: 10 }; const old = filled(); old.add('shop', 'page-0001', 't-1', 'paper'); rows = []; await old.tidy(); time += 900 * DAY; await start().tidy(); assert.deepEqual(gone.sort(), ['shop/photo-0001', 'shop/video-0001', 'shop/video-0002']); });
  it('nothing is read when all is kept for good', async () => { settings = { keep_video_days: 0 }; await filled().tidy(); assert.equal(reads, 0); });
});
