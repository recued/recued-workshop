/** A real directory picker, a camera export with nested files, and a full-size guest download.
 *  Set WORKSHOP_FACE_RECOGNITION for the real matcher. Its second detection is a suit patch,
 *  a useful false positive that must never select a recipient by itself. */
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import sharp from 'sharp';
import { readKits } from '../../../app/server/kits.mjs';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { makePerson } from '../../../test/helpers/person.mjs';
import { RECUED } from '../../../test/helpers/recued.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

const kit = (await readKits()).find((k) => k.id === 'event-photos');
const people = { Desk: [...kit.jobs[0].recipes, 'scan-event-photos', 'save-event-scan'], Review: kit.jobs[2].recipes, Board: kit.keys.screens, Page: kit.keys.customers };
const fixture = join(RECUED, 'backend/server/src/__tests__/fixtures/photo-attribution-live');
const live = Boolean(process.env.WORKSHOP_FACE_RECOGNITION);

it('imports a camera folder once, keeps review manual and delivers full resolution without EXIF' + (live ? ' with real Python matches' : ''), { timeout: 240_000 }, async () => {
  const device = makeDevice({ size: 'desk' }), folder = await mkdtemp(join(tmpdir(), 'Camera roll '));
  const previous = process.env.WORKSHOP_CAMERA_FOLDER;
  process.env.WORKSHOP_CAMERA_FOLDER = folder;
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people });
  if (previous === undefined) delete process.env.WORKSHOP_CAMERA_FOLDER;
  else process.env.WORKSHOP_CAMERA_FOLDER = previous;
  try {
    const { floor } = shop;
    for (const who of Object.keys(people)) await floor.allowAhead(who);
    const organiser = await makePerson(shop, 'Desk', kit.layout), album = 'sample-night';
    await organiser.run('start-photo-event', { title: 'Annual Awards Night', tap: album });
    const refused = await (await makePerson(shop, 'Review', kit.layout)).post(`/api/album?layout=${kit.layout}&album=${album}&action=scan`, {});
    assert.equal(refused.why, 'off');
    const invite = await organiser.post(`/api/album?layout=${kit.layout}&album=${album}&action=invite`, {});
    for (const [n, name] of ['Maggie', 'Tom'].entries()) {
      const ref = await readFile(join(fixture, 'roster', `00${n + 1} - ${name}.jpg`));
      const response = await fetch(invite.url + '/submit', { method: 'POST', headers: { origin: shop.customer, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
        body: JSON.stringify({ tap: `reference-${n}`, consent: true, photo: ref.toString('base64'), name, email: `guest${n}@example.org` }) });
      assert.deepEqual(await response.json(), { ok: true });
    }
    await mkdir(join(folder, 'Exports'));
    await sharp({ create: { width: 3250, height: 2100, channels: 3, background: '#43828a' } })
      .withExif({ IFD0: { Artist: 'Private' } }).jpeg().toFile(join(folder, 'Exports', 'DSC_1102.JPG'));
    await writeFile(join(folder, 'DSC_1102.NEF'), 'not an export');
    await writeFile(join(folder, 'damaged.jpg'), 'not a photo');
    const on = await signIn(device, shop.staff, floor.people.Desk.key, { name: 'Desk' });
    const button = (name) => on.getByRole('button', { name, exact: true });
    const importFolder = async () => {
      const choose = on.waitForEvent('filechooser');
      await button('Import folder').click();
      await (await choose).setFiles(folder);
      await on.getByText('Import 2 photos into Annual Awards Night?').waitFor();
      await button('Import photos').click();
      await on.locator('dialog').waitFor({ state: 'detached' });
    };
    await importFolder();
    await on.locator('.album-batch').getByText(/1 added for review.*1 unreadable.*1 unsupported/).waitFor();
    await importFolder();
    await on.locator('.album-batch').getByText(/1 already imported/).waitFor();
    await rm(join(folder, 'damaged.jpg'));
    await copyFile(join(fixture, 'event/group.jpg'), join(folder, 'Group shot.jpg'));
    await button('Attached folder').click();
    await on.getByText('Import 2 photos into Annual Awards Night?').waitFor();
    await button('Import photos').click();
    await on.locator('.album-batch').getByText(/1 added for review.*1 already imported/).waitFor();
    if (live) {
      await button('Scan for faces').click();
      await on.locator('.album-done, .album-error, .note.danger').first().waitFor({ timeout: 90_000 });
      assert.match(await on.locator('body').innerText(), /Last scan · 1 of 2 photos matched/);
      await button('Attached folder').click();
      await button('Import and scan').click();
      await on.locator('.album-scanning').waitFor();
      await on.locator('.album-done, .album-error, .note.danger').first().waitFor({ timeout: 90_000 });
      assert.match(await on.locator('body').innerText(), /Last scan · 1 of 2 photos matched/);
      await on.reload();
      await on.locator('.album-done').waitFor();
    }
    await fits(on, 'Camera folder actions');
    await button('Review matches').click();
    await on.locator('.album-tile').first().waitFor();
    assert.equal(await on.locator('.album-tile').count(), 2);
    if (live) {
      const group = on.locator('.album-tile').filter({ hasText: 'Maggie' });
      assert.match(await group.innerText(), /Tom/);
      await group.click();
      assert.equal(await on.getByText('Suggested', { exact: true }).count(), 2);
      assert.equal(await on.getByRole('checkbox', { checked: true }).count(), 0);
      await button('Approve').click();
      await on.getByText('Select the people who may receive this picture.').waitFor();
      await fits(on, 'Unconfirmed suggestions');
      await on.keyboard.press('Escape');
      await on.getByText('No face detected', { exact: true }).click();
    } else {
      await on.locator('.album-tile img').evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
      const target = await on.locator('.album-tile img').evaluateAll((images) => images.findIndex((img) => img.naturalWidth > img.naturalHeight));
      assert.ok(target >= 0);
      await on.locator('.album-tile').nth(target).click();
    }
    await on.getByRole('checkbox', { name: 'Maggie' }).check();
    await button('Approve').click();
    await on.locator('.album-tile .chip.success').waitFor();
    await on.locator('a[data-screen="delivery"]').click();
    await on.locator('.album-item').filter({ hasText: 'Maggie' }).getByText('Preview').click();
    assert.equal(await on.locator('dialog .album-tile').count(), 1);
    await on.getByRole('checkbox').check();
    await button('Make private link').click();
    const url = await on.locator('dialog a').getAttribute('href');
    const gallery = await (await fetch(url + '/open')).json();
    assert.equal(gallery.pictures.length, 1);
    const jpeg = await (await fetch(`${url}/p/${gallery.pictures[0].id}`)).arrayBuffer();
    const result = await sharp(Buffer.from(jpeg)).metadata();
    assert.deepEqual([result.width, result.height, result.exif], [3250, 2100, undefined]);
    assert.deepEqual(device.problems, []);
  } catch (error) {
    if (device.page) console.error(device.problems, (await device.page.locator('body').innerText()).slice(0, 700).replace(/https?:\/\/\S+/g, '[link]'));
    throw error;
  } finally {
    await device.end();
    await shop.stop();
    await rm(folder, { recursive: true, force: true });
  }
});
