/** The shop's phones as they are right after the install: on its own network, at an address that is not https. A browser gives such a
 *  page no camera, no clipboard and nothing that opens without the network, so the app has another way for each. On `localhost` a
 *  browser gives a page all of them, so here the app has a name. */
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { hands } from '../../industries/auto-repair/test/hands.mjs';
import { makeDevice, signIn } from '../helpers/browser.mjs';
import { startShop } from '../helpers/shop.mjs';

let shop, road, base, picture;
/** The way from the phones to the shop's computer, which knows it by its name. */
const makeRoad = async () => {
  const server = createServer((req, res) => {
    const { pathname, search, port } = new URL(req.url), on = request({ host: '127.0.0.1', port, path: pathname + search, method: req.method, headers: req.headers }, (reply) => { res.writeHead(reply.statusCode, reply.headers); reply.pipe(res); });
    on.on('error', () => res.destroy()); res.on('close', () => on.destroy()); req.pipe(on);
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  return { url: `http://127.0.0.1:${server.address().port}`, stop: () => { server.closeAllConnections(); server.close(); } };
};
before(async () => {
  shop = await startShop(); road = await makeRoad(); base = `http://garage.test:${shop.app.ports.staff}`; shop.config.staff_url = base;
  picture = { name: 'pads.jpg', mimeType: 'image/jpeg', buffer: await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#7a4a2a' } }).jpeg().toBuffer() };
});
after(async () => { road?.stop(); await shop?.stop(); });

for (const [engine, plate] of [['chromium', '1111 HTP'], ['webkit', '2222 HTP']]) describe(engine, () => {
  let phone, page, at, id;
  before(async () => { phone = makeDevice({ engine, more: { proxy: { server: road.url } } }); page = await signIn(phone, base, shop.floor.people.Anna.key, { name: 'Anna' }); at = hands(page, base); });
  after(async () => { await phone?.end(); });
  it('is what a phone on the shop’s own network has', async () => assert.deepEqual(await page.evaluate(() => [location.protocol, isSecureContext, navigator.mediaDevices === undefined, navigator.clipboard === undefined]), ['http:', false, true, true]));
  it('⛔ a car is received, and its pictures come from the phone’s own camera', async () => {
    id = await at.receive({ plate, car: 'Seat Ibiza', customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222', wrong: 'Squeals.' }); await at.inspect(id, { 'Front pads': ['Now', '2 mm', 'Worn down'] });
    const chosen = page.waitForEvent('filechooser'); await page.locator('.point[data-point="Front pads"] [aria-label$="Take a picture"]').click(); const chooser = await chosen; assert.equal(await chooser.element().getAttribute('capture'), 'environment'); await chooser.setFiles(picture); await at.sent();
    await at.open(id); await page.waitForFunction(() => [...document.querySelectorAll('.thing img')].some((one) => one.naturalWidth > 0));
  });
  it('⛔ the customer’s link can be copied', async () => {
    await at.line(id, 'Work', { what: 'Fit front pads', hours: '1' }); const link = await at.send(id); await page.locator('.with-customer button', { hasText: 'link' }).first().click(); await page.waitForSelector('.share .link'); await page.click('.share >> text="Copy"'); await page.locator('.note.success', { hasText: 'Copied' }).waitFor();
    // Pasted where a person would: this page may not read what was copied.
    await page.click('dialog.sheet [aria-label="Close"]'); await page.goto(`${base}/#/auto-repair/receive`); await page.click('.form-pane #field-wrong'); await page.keyboard.press('ControlOrMeta+V'); const pasted = new URL(await page.inputValue('.form-pane #field-wrong')); assert.deepEqual([pasted.origin, pasted.pathname.slice(0, 3)], [new URL(link).origin, '/q/']);
  });
  it('⛔ closed and opened again, it is still signed in, and nothing went wrong in the page', async () => { await phone.close(); page = await phone.open(base); await page.waitForSelector('.pane'); await hands(page, base).board(); await page.locator('.card', { hasText: plate }).waitFor(); assert.deepEqual(phone.problems, []); });
});
