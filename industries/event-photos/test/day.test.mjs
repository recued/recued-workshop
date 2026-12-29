/** The whole trip through the customer proxy, the staff app, real contracts and a local mail sink. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import sharp from 'sharp';
import { readKits } from '../../../app/server/kits.mjs';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

const kit = (await readKits()).find((k) => k.id === 'event-photos');
const staff = { Lee: [...kit.jobs[0].recipes, 'email-event-photos'], Cam: kit.jobs[1].recipes, Board: kit.keys.screens, Page: kit.keys.customers };
const button = (page, name) => page.getByRole('button', { name, exact: true });
const picture = async (background) => ({ name: 'sample.jpg', mimeType: 'image/jpeg', buffer: await sharp({ create: { width: 740, height: 490, channels: 3, background } }).jpeg().toBuffer() });

it('accepts an opt-in on a phone, reviews a shot and emails just its personal gallery', { timeout: 240_000 }, async () => {
  const changes = JSON.stringify({ fields: { create: 'New session' }, screens: [
    { id: 'people', guidance: { labels: { name: 'Participant' }, required: ['email'], confirm: true } },
  ] });
  const runs = [['event-photo-mailbox', { mailbox: 'local' }],
    ['change-shop-layout', { layout: kit.layout, action: 'Save a draft', changes }],
    ['change-shop-layout', { layout: kit.layout, action: 'Publish the draft' }]];
  const shop = await startShop({ packs: ['shop-app', 'event-photos'], people: staff, mailbox: 'local', runs });
  const desk = makeDevice({ size: 'desk' }), phone = makeDevice({ engine: 'webkit' }), camera = makeDevice();
  try {
    const { floor } = shop;
    await floor.owner('contract.grant.write', { contract_id: floor.people.Lee.contract_id, entry_key: 'data.mail', granted: true });
    for (const who of Object.keys(staff)) await floor.allowAhead(who);
    const page = await signIn(desk, shop.staff, floor.people.Lee.key, { name: 'Lee' });
    await button(page, 'New session').click();
    await page.getByLabel('Event name').fill('Dinner by the lake');
    await button(page, 'Start').click();
    await button(page, 'Add person').click();
    await page.getByLabel('Participant').fill('Sam');
    const email = page.getByLabel('Email (required)');
    await button(page, 'Check in').click();
    assert.equal(await email.evaluate(el => el.validity.valueMissing), true);
    await email.fill('sam@example.org');
    await button(page, 'Check in').click();
    const consent = page.getByLabel('They agreed to this.');
    assert.equal(await consent.evaluate(el => el.validity.valueMissing), true);
    await consent.check();
    page.once('dialog', d => d.dismiss());
    await button(page, 'Check in').click();
    assert.equal(await email.inputValue(), 'sam@example.org');
    await page.keyboard.press('Escape');
    await button(page, 'Guest check-in').click();
    const invite = await page.locator('dialog a').getAttribute('href');
    await page.keyboard.press('Escape');
    const guest = await phone.open(invite);
    await guest.getByLabel('Name', { exact: true }).fill('Ari');
    await guest.getByLabel('Email', { exact: true }).fill('ari@example.org');
    await guest.setInputFiles('input[type=file]', await picture('#daaaa1'));
    await guest.waitForSelector('.album-reference');
    await guest.getByRole('checkbox').check();
    await fits(guest, 'Guest check-in');
    await button(guest, 'Check in').click();
    await guest.getByText('Checked in', { exact: true }).waitFor();
    const cam = await signIn(camera, shop.staff, floor.people.Cam.key, { name: 'Cam' });
    await button(cam, 'Take photo').waitFor();
    assert.equal(await cam.getByText('Delivery').count(), 0);
    await fits(cam, 'Who still needs a picture');
    const file = cam.waitForEvent('filechooser');
    await button(cam, 'Take photo').click();
    await (await file).setFiles(await picture('#468078'));
    await cam.getByText('1 suggested', { exact: true }).waitFor();
    await page.locator('a[data-screen="review"]').click();
    await page.locator('.album-tile').click();
    assert.ok(await page.getByRole('checkbox').isChecked());
    await page.getByLabel('Caption').fill('Together by the lake');
    await fits(page, 'Photo review');
    await button(page, 'Approve').click();
    await page.locator('.album-tile .chip.success').waitFor();
    await page.locator('a[data-screen="delivery"]').click();
    await button(page, 'Preview').click();
    await page.getByRole('checkbox').check();
    await button(page, 'Make private link').click();
    const url = await page.locator('dialog a').getAttribute('href');
    assert.notEqual(url, invite);
    await page.getByRole('checkbox').check();
    page.once('dialog', (confirm) => confirm.accept());
    await button(page, 'Send email').click();
    await page.locator('dialog').waitFor({ state: 'detached' });
    await page.getByText('Emailed · 1').waitFor();
    const sent = await floor.emails();
    assert.equal(sent.length, 1);
    assert.match(JSON.stringify(sent), /ari@example\.org/);
    await guest.goto(url);
    await guest.getByText('Together by the lake').waitFor();
    await fits(guest, 'Private gallery');
    const photo = await guest.locator('.album-gallery a').first().getAttribute('href');
    const original = new URL(photo, url);
    const full = await fetch(original);
    assert.equal(full.headers.get('content-type'), 'image/jpeg');
    assert.match(full.headers.get('cache-control'), /no-store/);
    assert.equal((await fetch(invite + '/p/' + original.pathname.split('/').at(-1))).status, 404);
    await button(page, 'Preview').click();
    await button(page, 'Edit details').click();
    page.once('dialog', (confirm) => confirm.accept());
    await button(page, 'Withdraw person').click();
    await page.locator('.album-empty').waitFor();
    assert.equal((await fetch(original)).status, 404);
    assert.deepEqual([desk.problems, phone.problems, camera.problems], [[], [], []]);
  } catch (error) {
    for (const device of [desk, phone, camera]) if (device.page) console.error(device.problems, (await device.page.textContent('body')).slice(-500));
    throw error;
  } finally {
    await Promise.all([desk.end(), phone.end(), camera.end()]);
    await shop.stop();
  }
});
