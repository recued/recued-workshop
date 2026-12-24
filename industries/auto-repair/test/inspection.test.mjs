/** A mechanic fills in 20 points on a phone, with 15 photos and a one-minute video, and loses nothing when
 *  the network drops halfway or the phone closes the page. In Chrome's engine and in Safari's, against a real Recued. */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { PACK } from '../../../test/helpers/app.mjs';
import { makeDevice, makeNetwork, signIn, untilTrue } from '../../../test/helpers/browser.mjs';
import { makePerson, tap } from '../../../test/helpers/person.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

let shop, network, anna, files;
before(async () => {
  shop = await startShop(); network = await makeNetwork(shop.app.ports.staff); anna = await makePerson(shop, 'Anna');
  // As a phone's own camera makes them: 12 megapixels, several megabytes, and with the place in them.
  const folder = mkdtempSync(join(tmpdir(), 'shop-phone-photos-')); files = [];
  for (const n of [1, 2, 3]) { const path = join(folder, `IMG_${n}.jpg`); await sharp({ create: { width: 4000, height: 3000, channels: 3, noise: { type: 'gaussian', mean: 100 + 30 * n, sigma: 12 } } }).jpeg({ quality: 88 }).withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '37/1 23/1 0/1' } }).toFile(path); files.push(path); }
});
after(async () => { network?.stop(); await shop?.stop(); if (files) rmSync(join(files[0], '..'), { recursive: true, force: true }); });

const POINTS = PACK.checklists.inspection.flatMap((group) => group.points).slice(0, 20);
/** What the mechanic finds: every third point needs something, with a reading and a note. */
const FINDS = new Map(POINTS.map((point, i) => [point, i % 3 === 0 ? { mark: i % 2 === 0 ? 'now' : 'soon', reading: `${i + 1} mm`, note: `Worn, point ${i + 1}` } : { mark: 'ok', reading: '', note: '' }]));
const NAMES = { ok: 'OK', soon: 'Soon', now: 'Now' };

for (const engine of ['chromium', 'webkit']) describe(`on a phone, in ${engine}`, () => {
  let phone, page, id;
  after(() => phone?.end());
  const pointOf = (point) => page.locator(`.point[data-point="${point}"]`);
  const mark = async (point) => { const { mark: value, reading, note } = FINDS.get(point), el = pointOf(point); await el.locator('.mark', { hasText: NAMES[value] }).click(); if (reading) { await el.locator('input').fill(reading); await el.locator('textarea').fill(note); } };
  const camera = async (point, use) => { await pointOf(point).locator('[aria-label$="Take a picture"]').click(); await page.waitForFunction(() => document.querySelector('.camera video')?.videoWidth > 0); await use(); await page.click('.camera >> text=Done'); await page.waitForSelector('.camera', { state: 'detached' }); };
  const kept = (count) => page.waitForFunction((n) => document.querySelector('.camera-count')?.textContent.startsWith(`${n} `), count);
  const photos = (point, count, from = 0) => camera(point, async () => { for (let n = 1; n <= count; n += 1) { await page.click('.shutter'); await kept(from + n); } });
  const waiting = () => page.evaluate(async () => [(await shopApp.store.all('checks')).length, (await shopApp.store.all('pictures')).length]);
  const allSent = async (ms = 120_000) => { const end = Date.now() + ms; for (;;) { const [checks, pictures] = await waiting(); if (checks + pictures === 0) return; if (Date.now() > end) throw new Error(`still waiting: ${checks} points, ${pictures} pictures: ${JSON.stringify(await page.evaluate(async () => [...await shopApp.store.all('checks'), ...await shopApp.store.all('pictures')].map(({ still, ...one }) => one)))}`); await page.waitForTimeout(250); } };

  it('⛔ loses nothing: not a point, not a photo', async () => {
    id = (await anna.run('receive-car', { tap: tap(), plate: `${engine === 'webkit' ? '2222 WEB' : '1111 CHR'}`, car: 'Seat Ibiza, white', customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222', wrong: 'Squeals when braking.' })).id;
    phone = makeDevice({ engine }); page = await signIn(phone, network.url, shop.floor.people.Ben.key, { name: 'Ben' });
    // Opened as a person does it: from the board, by the car's card.
    await page.click(`.card >> text=${engine === 'webkit' ? '2222 WEB' : '1111 CHR'}`); await page.click('.actions >> text=Inspect'); await page.waitForSelector('.checklist:not([inert])');
    for (const point of POINTS.slice(0, 10)) await mark(point);
    await photos(POINTS[0], 5); await photos(POINTS[3], 3);

    network.cut();
    for (const point of POINTS.slice(10, 15)) await mark(point);
    await photos(POINTS[6], 4);
    // Three more from the phone's own pictures.
    await camera(POINTS[12], async () => { const [, before] = await waiting(), [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.camera [aria-label="Choose from this device"]')]); await chooser.setFiles(files); await untilTrue(page, async (all) => (await shopApp.store.all('pictures')).length === all, before + files.length); });
    const [, left] = await waiting(); assert.ok(left >= 7, `${left} pictures wait on the phone`);
    // As if it had read this car the day before, and closed.
    await page.evaluate(async () => { const kept = await shopApp.store.get('kept', 'thing'); await shopApp.store.put('kept', { ...kept, at: kept.at - 86_400_000 }, 'thing'); });
    await phone.kill();

    // Opened again without a network, it is at the same car and the same point, with what was waiting.
    page = await phone.open(network.url); await page.waitForSelector('.checklist:not([inert])');
    const at = new URLSearchParams((await page.evaluate(() => location.hash)).split('?')[1]).get('point'); assert.equal(at, POINTS[12]);
    await page.waitForFunction((point) => { const box = document.querySelector(`.point[data-point="${point}"]`).getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight; }, POINTS[12]);
    assert.equal(await pointOf(POINTS[12]).locator('textarea').inputValue(), FINDS.get(POINTS[12]).note);
    await page.waitForFunction(() => /No connection.*What you see is from yesterday/.test(document.querySelector('.banner.warning')?.textContent));
    for (const point of POINTS.slice(15)) await mark(point);
    network.back(); await allSent(); await page.waitForSelector('.banner', { state: 'detached' });

    const car = await anna.see(id), marks = new Map(car.marks.map((one) => [one.point, one]));
    assert.deepEqual(POINTS.map((point) => { const { mark: value, reading, note, by } = marks.get(point) ?? {}; return [point, value, reading || '', note || '', by]; }), POINTS.map((point) => { const { mark: value, reading, note } = FINDS.get(point); return [point, value, reading, note, 'Ben']; }));
    const of = (point) => car.pictures.filter((one) => one.of === `inspection/${point}`).length;
    assert.deepEqual([of(POINTS[0]), of(POINTS[3]), of(POINTS[6]), of(POINTS[12]), car.pictures.length], [5, 3, 4, 3, 15]);
    assert.equal(await page.locator('.conflict').count(), 0, 'nobody else was there');
    // Every file is on the shop's computer, small enough, upright, and says nothing about where it was taken.
    for (const one of car.pictures) { const about = await sharp(join(shop.config.pictures, one.file)).metadata(); assert.ok(about.width <= 2000 && about.height <= 2000); assert.equal(about.exif, undefined); assert.ok(existsSync(join(shop.config.pictures, one.file.replace('.jpg', '.small.jpg')))); }
  });

  /** Plays a video where people see it, and says how long it is and how far it got. */
  const plays = async (picture) => {
    await page.goto(`${network.url}/#/auto-repair/car/${id}`); await page.reload(); await page.waitForSelector('.thing-title');
    return page.evaluate(async (src) => { const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.src = src; document.body.append(video); await video.play(); const end = Date.now() + 15_000; while (video.currentTime < 1.5 && Date.now() < end) await new Promise((done) => setTimeout(done, 100)); const got = { at: video.currentTime, long: video.duration, wide: video.videoWidth }; video.remove(); return got; }, `/p/auto-repair/${picture}`);
  };
  const inspect = async () => { await page.goto(`${network.url}/#/auto-repair/inspect/${id}`); await page.reload(); await page.waitForSelector('.checklist:not([inert])'); };
  const videos = async () => (await anna.see(id)).pictures.filter((one) => one.kind === 'video');

  it('⛔ a video of one minute arrives whole, with the network gone for a third of it', async () => {
    await inspect();
    await camera(POINTS[1], async () => {
      await page.click('.camera >> text=Video'); await page.waitForTimeout(1500); await page.click('.shutter'); await page.waitForSelector('.camera[data-recording]');
      await page.waitForTimeout(20_000); network.cut(); await page.waitForTimeout(20_000); network.back(); await page.waitForTimeout(20_500);
      await page.click('.shutter'); await page.waitForSelector('.camera:not([data-recording])'); await kept(1);
    });
    await allSent();
    const [film] = await videos(); assert.ok(film.seconds >= 60 && film.seconds <= 64, `${film.seconds} s`);
    const { at, long, wide } = await plays(film.id); assert.ok(at > 1, 'it plays'); assert.ok(wide > 0); assert.ok(!Number.isFinite(long) || long > 57, `${long} s long`);
  });

  it('⛔ the phone closes the page while it films: the video plays up to there', async () => {
    await inspect(); await pointOf(POINTS[2]).locator('[aria-label$="Take a picture"]').click(); await page.waitForFunction(() => document.querySelector('.camera video')?.videoWidth > 0);
    await page.click('.camera >> text=Video'); await page.waitForTimeout(1500); await page.click('.shutter'); await page.waitForSelector('.camera[data-recording]'); await page.waitForTimeout(9000);
    await phone.kill(); page = await phone.open(network.url); await page.waitForSelector('.checklist:not([inert])'); await allSent();
    const film = (await videos()).find((one) => one.of === `inspection/${POINTS[2]}`); assert.ok(film, 'it was kept');
    const { at } = await plays(film.id); assert.ok(at > 1, `it plays: ${at}`);
    const long = await page.evaluate(async (src) => { const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.src = src; document.body.append(video); video.playbackRate = 2; await video.play(); let last = -1; while (!video.ended && video.currentTime > last) { last = video.currentTime; await new Promise((done) => setTimeout(done, 1500)); } return video.currentTime; }, `/p/auto-repair/${film.id}`);
    assert.ok(long >= 5, `${long} s of 9 were kept`);
  });

  it('nothing went wrong in the page', () => assert.deepEqual(phone.problems, []));
});
