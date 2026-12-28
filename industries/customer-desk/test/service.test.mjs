import assert from 'node:assert/strict';
import { it } from 'node:test';
import sharp from 'sharp';
import { readKits } from '../../../app/server/kits.mjs';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

const kit = (await readKits()).find((k) => k.id === 'customer-desk');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const label = (page, name) => page.getByLabel(name, { exact: true });
const dialog = (page) => page.locator('dialog[open]').last();
const text = (page, name) => page.getByText(name, { exact: typeof name === 'string' });

it('serves one visit through Reception, sends work back from an offline phone and withdraws the customer report', { timeout: 200_000 }, async () => {
  const people = { Office: kit.jobs[0].recipes, Field: kit.jobs[2].recipes, Board: kit.keys.screens, Page: kit.keys.customers };
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people });
  // Full Chromium supports scheduling background deliveries. The headless shell disables them.
  const options = { channel: 'chromium' };
  const desk = makeDevice({ size: 'desk' }), phone = makeDevice({ more: options }), guest = makeDevice({ engine: 'webkit' });
  try {
    const { floor } = shop;
    for (const name of Object.keys(people)) await floor.allowAhead(name);
    shop.config.people = ['Office', 'Field'].map((name, i) => ({ name, job: i ? 'field' : 'manager', contract_id: floor.people[name].contract_id }));
    shop.config.startPlan = { preset: 'service' };
    const page = await signIn(desk, shop.staff, floor.people.Office.key, { name: 'Office' });
    let worker = await signIn(phone, shop.staff, floor.people.Field.key, { name: 'Field' });
    await click(page, 'Add contact');
    await label(page, 'Display name').fill('Private client');
    await label(page, 'Mobile').fill('555 0141');
    await click(page, 'Save contact');
    await click(page, 'Add job');
    await label(page, 'Summary').fill('Staff-only title');
    await label(page, 'Notes').fill('Internal instructions');
    await label(page, 'Scheduled for').fill('2030-01-31T09:00');
    await label(page, 'Stage').selectOption('Scheduled');
    await label(page, 'Assigned to').selectOption({ label: 'Field' });
    await label(page, 'Amount').fill('124.50');
    await click(page, 'Save job');
    await click(page, 'Customer link');
    await label(dialog(page), 'Customer description').fill('Service the heater');
    await dialog(page).getByLabel(/Include 124/).check();
    await label(dialog(page), 'Currency code').fill('CAD');
    await click(dialog(page), 'Create link');
    const url = await label(dialog(page), 'Customer link').inputValue();
    await click(dialog(page), 'Close');
    const customer = await guest.open(url);
    await text(customer, 'Service the heater').waitFor();
    const opened = await (await customer.request.get(url + '/open')).json();
    assert.doesNotMatch(JSON.stringify(opened), /Private client|Staff-only|555 0141|Internal instructions/);
    await fits(customer, 'one private job');
    await click(customer, 'Confirm visit');
    await label(customer, 'Your name').fill('Jo');
    await click(customer, 'Send to office');
    await text(page, /Visit confirmed ·/).waitFor();
    await click(page, 'Mark reviewed');
    await click(customer, 'Request another time');
    await label(customer, 'Your name').fill('Jo');
    await label(customer, 'Preferred date and time').fill('A week later at noon');
    await click(customer, 'Send to office');
    await text(page, /A week later at noon/).waitFor();
    const pending = await (await customer.request.get(url + '/open')).json();
    assert.equal(pending.visit.at, opened.visit.at, 'a request leaves the agreed time in place');
    await click(page, 'Mark reviewed');
    await click(customer, 'Approve work');
    await label(customer, 'Your name').fill('Jo');
    await click(customer, 'Approve CAD 124.50');
    await text(customer, /received your reply/).waitFor();
    await text(page, /Work approved · Service the heater · CAD 124.50 · Jo/).waitFor();
    await click(page, 'Mark reviewed');
    await page.getByRole('button', { name: 'Mark reviewed' }).waitFor({ state: 'hidden' });
    const image = { name: 'problem.jpg', mimeType: 'image/jpeg',
      buffer: await sharp({ create: { width: 120, height: 80, channels: 3, background: '#886652' } }).jpeg().toBuffer() };
    await click(customer, 'Send a photo');
    await label(customer, 'Your name').fill('Jo');
    await label(customer, 'Picture up to 5 MB').setInputFiles(image);
    await click(customer, 'Send to office');
    await text(customer, /received your reply/).waitFor();
    await page.getByRole('link', { name: /Customer photo/ }).waitFor();

    await click(worker, 'More');
    await click(dialog(worker), 'Offline work');
    await click(dialog(worker), 'Keep my jobs offline');
    await text(worker, /Offline work · Synced with office/).waitFor();
    await click(worker, 'My jobs');
    await text(worker, 'Staff-only title').click();
    await text(worker, 'Private client').waitFor();
    await worker.evaluate(async () => navigator.serviceWorker.ready.then(() => true));
    await phone.context.setOffline(true);
    await click(worker, 'Start job');
    await text(worker, /1 waiting to sync/).waitFor();
    await click(worker, 'Add work note');
    await label(worker, 'Work note').fill('Internal offline note');
    await text(dialog(worker), 'Saved on phone · Draft').waitFor();
    await click(dialog(worker), 'Close');
    await click(worker, 'My jobs');
    await click(worker, 'More');
    await click(dialog(worker), 'Offline work');
    await click(dialog(worker), 'Staff-only title');
    await text(dialog(worker), 'Draft restored from this phone.').waitFor();
    await worker.reload();
    assert.equal(await label(worker, 'Work note').inputValue(), 'Internal offline note');
    await click(worker, 'Save note');
    await text(worker, /2 waiting to sync/).waitFor();
    await worker.reload();
    await text(worker, 'Internal offline note').waitFor();
    await click(worker, 'Attach a file');
    await label(worker, 'Photo or PDF').setInputFiles({ ...image, name: 'onsite.jpg' });
    await click(worker, 'Attach file');
    await text(worker, /3 waiting to sync/).waitFor();
    await click(worker, 'Complete job');
    await label(worker, 'Work completed').fill('Cleaned the heat exchanger');
    await label(worker, 'Customer name').fill('Jo');
    await worker.getByLabel(/I accept the completed work/).check();
    const canvas = worker.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    await worker.mouse.move(box.x + 12, box.y + 15);
    await worker.mouse.down();
    await worker.mouse.move(box.x + 52, box.y + 38, { steps: 6 });
    await worker.mouse.up();
    await text(dialog(worker), 'Saved on phone · Draft').waitFor();
    await fits(worker, 'phone signing');
    // Terminate the browser without allowing the page to flush a draft on exit.
    options.offline = true;
    await phone.kill();
    worker = await phone.open(shop.staff);
    assert.equal(await label(worker, 'Work completed').inputValue(), 'Cleaned the heat exchanger');
    assert.equal(await label(worker, 'Customer name').inputValue(), 'Jo');
    assert.equal(await worker.getByLabel(/I accept the completed work/).isChecked(), false);
    await worker.getByLabel(/I accept the completed work/).check();
    await click(worker, 'Save and complete');
    await text(worker, /4 waiting to sync/).waitFor();
    assert.equal(await text(page, 'Cleaned the heat exchanger').count(), 0);
    // Leave no Workshop page running when coverage returns.
    await worker.waitForFunction(async () => (await (await navigator.serviceWorker.ready).sync.getTags()).includes('workshop-send'));
    const blank = await phone.context.newPage();
    const browser = await phone.context.newCDPSession(blank);
    const ready = Promise.withResolvers();
    browser.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      for (const reg of registrations) if (reg.scopeURL === shop.staff + '/') ready.resolve(reg.registrationId);
    });
    await browser.send('ServiceWorker.enable');
    const registrationId = await Promise.race([ready.promise, new Promise((_, fail) =>
      setTimeout(() => fail(new Error('No staff worker registration')), 8000).unref())]);
    await worker.close();
    await phone.context.setOffline(false);
    // Drive Chromium's sync event now instead of waiting for its discretionary retry interval.
    await browser.send('ServiceWorker.dispatchSyncEvent', {
      origin: shop.staff, registrationId, tag: 'workshop-send', lastChance: false,
    });
    await text(page, 'Cleaned the heat exchanger').waitFor();
    worker = await phone.context.newPage();
    phone.page = worker;
    await worker.goto(shop.staff);
    await text(worker, /Offline work · Synced with office/).waitFor();
    assert.equal(await text(page, 'Internal offline note').count(), 1);
    await page.getByRole('link', { name: /onsite.jpg/ }).waitFor();

    // The print copy must exclude the surrounding staff app, even when launched from the office.
    await page.emulateMedia({ media: 'print' });
    await page.evaluate(() => { window.print = () => { window.printedReport = document.body.innerText; }; });
    await click(page, 'Print or save PDF');
    const print = await page.evaluate(() => window.printedReport);
    assert.match(print, /Cleaned the heat exchanger/);
    assert.doesNotMatch(print, /Internal|555 0141|Private client|onsite.jpg|Staff-only/);
    await page.emulateMedia({ media: 'screen' });
    await click(customer, 'Refresh visit');
    await text(customer, 'Cleaned the heat exchanger').waitFor();
    await text(customer, /Accepted by Jo/).waitFor();
    await fits(customer, 'signed report');
    const completed = await (await customer.request.get(url + '/open')).json();
    assert.ok(completed.visit.report.ink[0].length >= 4);
    assert.doesNotMatch(JSON.stringify(completed), /Internal|onsite.jpg|Private client/);
    await click(customer, 'Request another visit');
    await label(customer, 'Your name').fill('Jo');
    await label(customer, 'Details').fill('Next winter please');
    await click(customer, 'Send to office');
    await text(page, /Next winter please/).waitFor();
    await click(page, 'Customer link');
    page.once('dialog', (d) => d.accept());
    await click(dialog(page), 'Turn off link');
    await page.locator('dialog').waitFor({ state: 'detached' });
    assert.equal((await (await customer.request.get(url + '/open')).json()).ok, false);
    assert.deepEqual([...phone.problems, ...guest.problems, ...desk.problems], []);
  } catch (error) {
    for (const device of [desk, phone, guest]) if (device.page && !device.page.isClosed())
      console.error(device.problems, (await device.page.textContent('body')).slice(-800));
    throw error;
  } finally {
    await phone.context?.setOffline(false);
    await Promise.all([desk.end(), phone.end(), guest.end()]);
    await shop.stop();
  }
});
