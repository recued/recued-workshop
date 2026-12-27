/** Real local Python, two browsers, temporary Records. The wider sample has a
 *  false detection on a suit patch and must stay out of the portrait selection. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { it } from 'node:test';
import sharp from 'sharp';
import { makeFaceScans } from '../../../app/server/face-scan.mjs';
import { readKits } from '../../../app/server/kits.mjs';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { makePerson } from '../../../test/helpers/person.mjs';
import { RECUED } from '../../../test/helpers/recued.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

const kit = (await readKits()).find((k) => k.id === 'event-photos');
const people = { Desk: [...kit.jobs[0].recipes, 'scan-event-photos', 'save-event-scan'], Board: kit.keys.screens, Page: kit.keys.customers };
const fixture = join(RECUED, 'backend/server/src/__tests__/fixtures/photo-attribution-live');
const enabled = Boolean(makeFaceScans().check);

it('checks the submitted selfie after consent and keeps groups out of portrait approvals', { skip: !enabled, timeout: 240_000 }, async () => {
  const device = makeDevice({ size: 'desk' }), phone = makeDevice({ engine: 'webkit' });
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people });
  shop.config.extras = ['scan-event-photos'];
  try {
    const { floor } = shop;
    for (const who of Object.keys(people)) await floor.allowAhead(who);
    const desk = await makePerson(shop, 'Desk', kit.layout), album = 'sample-night';
    await desk.run('start-photo-event', { title: 'Sample Night', tap: album });
    const api = `/api/album?layout=${kit.layout}&album=${album}&action=`;
    const { url } = await desk.post(api + 'invite', {});
    const coverage = () => desk.run('see-event-coverage', { album });
    const group = join(fixture, 'event/group.jpg'), portrait = join(fixture, 'roster/002 - Tom.jpg');
    const blank = await sharp({ create: { width: 450, height: 550, channels: 3, background: '#fefefe' } }).jpeg().toBuffer();
    const guest = await phone.open(url), checks = [];
    guest.on('request', (req) => { if (req.url() === url + '/check') checks.push(req.postDataJSON()); });
    const send = guest.getByRole('button', { name: 'Check in', exact: true });
    await guest.getByLabel('Name', { exact: true }).fill('Ari');
    await guest.getByLabel('Email', { exact: true }).fill('ari@example.org');
    await guest.setInputFiles('input[type=file]', group);
    await guest.locator('.album-reference').waitFor();
    assert.equal(checks.length, 0);
    await guest.getByRole('checkbox').check();
    await guest.getByText(/More than one face detected/).waitFor({ timeout: 45_000 });
    assert.equal(await send.isDisabled(), true);
    assert.deepEqual(Object.keys(checks[0]).sort(), ['consent', 'photo', 'tap']);
    await fits(guest, 'Selfie feedback');
    const camera = guest.waitForEvent('filechooser');
    await guest.getByRole('button', { name: 'Retake selfie' }).click();
    await (await camera).setFiles(portrait);
    await guest.getByText(/One clear face detected/).waitFor();
    await guest.getByRole('checkbox').uncheck();
    assert.equal(await send.isDisabled(), true);
    await guest.getByRole('checkbox').check();
    await guest.getByText(/One clear face detected/).waitFor();
    assert.equal(await send.isEnabled(), true);
    const swapped = await fetch(url + '/submit', { method: 'POST',
      headers: { origin: shop.customer, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
      body: JSON.stringify({ ...checks.at(-1), name: 'Ari', email: 'ari@example.org', photo: blank.toString('base64') }) });
    assert.deepEqual(await swapped.json(), { ok: false, quality: 'none' });
    assert.equal((await coverage()).people.length, 0);
    await send.click();
    await guest.getByText('Checked in', { exact: true }).waitFor();
    const ari = (await coverage()).people[0].id;
    const sam = 'second-guest';
    await desk.run('check-in-person', { album, tap: sam, name: 'Sam', email: '', consent: true });
    const face = await readFile(portrait);
    const exports = await Promise.all([91, 94, 97].map((quality) => sharp(face).jpeg({ quality }).toBuffer()));
    for (const bytes of [face, ...exports, await readFile(group)]) {
      assert.equal((await desk.post(api + 'add', bytes)).ok, true);
    }
    assert.equal((await desk.post(api + 'add&suggestion=' + sam, blank)).ok, true);
    const on = await signIn(device, shop.staff, floor.people.Desk.key, { name: 'Desk' });
    const button = (name) => on.getByRole('button', { name, exact: true });
    await button('Scan for faces').click();
    await on.locator('.album-done').waitFor({ timeout: 90_000 });
    await button('Review matches').click();
    await button('By guest').click();
    const picker = on.getByRole('combobox', { name: 'Choose guest' });
    await picker.selectOption(ari);
    await on.getByText('Group photos', { exact: false }).first().waitFor();
    const choices = on.getByRole('checkbox');
    assert.equal(await choices.count(), 4);
    assert.equal(await choices.first().isChecked(), false);
    assert.equal(await button('Approve selected (0)').isDisabled(), true);
    assert.equal(await on.locator('.guest-box.focus').count(), 5);
    await fits(on, 'Review by guest');
    await on.locator('.guest-actions').getByRole('button', { name: 'Review', exact: true }).click();
    assert.equal(await on.locator('dialog .guest-box.focus').count(), 1);
    assert.equal(await on.locator('dialog :checked').count(), 0);
    await on.keyboard.press('Escape');
    // Another reviewer holds the second of four portraits after they were selected.
    // The first approval stands, the hold must survive, and the last two need fresh selection.
    for (const choice of await choices.all()) await choice.check();
    const second = (await coverage()).pictures[1];
    await desk.run('review-event-photo', { album, id: second.id, seen: second.seen, tap: 'other-hold', recipients: [], approve: false });
    await button('Approve selected (4)').click();
    await on.getByText(/Confirmed 1 of 4 photos for Ari/).waitFor();
    assert.deepEqual((await coverage()).pictures.slice(0, 4).map((p) => p.state), ['approved', 'held', 'new', 'new']);
    assert.equal(await button('Approve selected (0)').isDisabled(), true);
    await choices.first().check();
    await choices.last().check();
    await button('Approve selected (2)').click();
    await on.getByText('Approved 2 photos for Ari.').waitFor();
    const results = (await coverage()).pictures;
    assert.deepEqual(results.filter((p) => p.state === 'approved').map((p) => p.recipients), Array(3).fill(`|${ari}|`));
    assert.equal(results.filter((p) => p.state === 'new').length, 2);
    on.once('dialog', (dialog) => dialog.accept());
    await button('Wrong person').click();
    await on.getByRole('heading', { name: 'Sam', exact: true }).waitFor();
    assert.equal(await choices.count(), 0);
    await button('Request retake').click();
    await on.getByLabel('Why another shot?').fill('Blink');
    await on.locator('dialog').getByRole('button', { name: 'Request retake' }).click();
    await on.locator('dialog').waitFor({ state: 'detached' });
    const saved = await coverage();
    assert.equal(saved.people.find((p) => p.id === sam).notice, 'Blink');
    assert.ok(saved.pictures.some((p) => p.dismissed === `|${ari}|` && p.state === 'new'));
    await button('Check unmatched photos (1)').click();
    assert.equal(await on.locator('.album-tile').count(), 1);
    assert.deepEqual([device.problems, phone.problems], [[], []]);
  } catch (error) {
    for (const one of [device, phone]) if (one.page) console.error(one.problems, (await one.page.locator('body').innerText()).slice(-700).replace(/https?:\/\/\S+/g, '[link]'));
    throw error;
  } finally {
    await Promise.all([device.end(), phone.end()]);
    await shop.stop();
  }
});
