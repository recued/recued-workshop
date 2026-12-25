/** The shop's own invoice, on the screens people use, against a real Recued: a photo and a PDF, a number and a total, on a phone and at the front
 *  desk, and what the driver gets of it. What may be saved is tested with the pack (`own-invoice.test.ts`), and which file opens for whom with the
 *  app (`server.test.mjs`). Here: that the pages wait for the form and for the owner, that two people at it lose nothing, and that it all fits. */
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, it } from 'node:test';
import { fits, makeDevice, says, signIn, untilTrue } from '../../../test/helpers/browser.mjs';
import { makePerson, tap } from '../../../test/helpers/person.mjs';
import { REPAIR_SHOP, startShop } from '../../../test/helpers/shop.mjs';
import { customer, hands } from './hands.mjs';

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
let shop, anna, desk, phone, driver, devices, id;
const files = () => { const folder = join(shop.folder, 'pictures', 'auto-repair'); return existsSync(folder) ? readdirSync(folder).filter((name) => !name.includes('.small.')).map((name) => name.split('.').pop()).sort() : []; };
const choose = async (page, name) => { const chooser = page.waitForEvent('filechooser'); await page.click('.form >> text=Choose a file'); await (await chooser).setFiles({ name, mimeType: 'application/pdf', buffer: PDF }); await page.locator('.form .thumb', { hasText: name }).waitFor(); };
const thumbs = (page, count) => untilTrue(page, (count) => document.querySelectorAll('.form .thumb').length === count, count, 15_000);
const form = async (at, button) => { await at.open(id); await at.page.click(`.thing >> text=${button}`); await at.page.waitForSelector('.form:not([inert]) #field-invoice_total'); };
before(async () => {
  shop = await startShop({ ...REPAIR_SHOP, people: { ...REPAIR_SHOP.people, Anna: [...REPAIR_SHOP.people.Anna, 'save-own-invoice'] } }); anna = await makePerson(shop, 'Anna'); devices = { phone: makeDevice({ engine: 'webkit' }), desk: makeDevice({ size: 'desk' }), driver: makeDevice() };
  ({ id } = await anna.run('receive-car', { tap: tap(), plate: '4821 KDT', car: 'Seat Ibiza', customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222', wrong: 'Brakes squeal' })); await anna.run('save-line', { id, tap: tap(), kind: 'part', what: 'Front pads', price: 80, quantity: 1 });
  await anna.offer('quotation', 'send', { id, seen: (await anna.see(id)).revision, tap: tap(), pictures: [] }); const { lines, offers } = await anna.see(id);
  await anna.run('record-answer', { id, offer: offers[0].id, yes: true, chosen: [lines[0].id], total: '96.80', how: 'by phone' }); await anna.run('move-car', { id, seen: (await anna.see(id)).revision, stage: 'ready' });
  [phone, desk] = await Promise.all(['phone', 'desk'].map(async (name) => hands(await signIn(devices[name], shop.staff, shop.floor.people.Anna.key, { name: 'Anna' }), shop.staff))); for (const one of [phone, desk]) one.page.setDefaultTimeout(15_000);
});
after(async () => { for (const one of Object.values(devices ?? {})) await one.end(); await shop?.stop(); });

it('⛔ its pages go with the car once it is saved and the owner said yes, and not before', async () => {
  const { page } = phone; await form(phone, 'Add your invoice'); assert.equal(await page.inputValue('#field-invoice_total'), '96.80'); await fits(page, 'the form', '.form *');
  await choose(page, 'the-wrong-one.pdf'); await page.locator('.form .thumb').click(); await page.locator('dialog.sheet', { hasText: 'the-wrong-one.pdf' }).locator('text=Remove').click(); await thumbs(page, 0);
  await page.click('.form >> text=Take a picture'); await page.waitForFunction(() => document.querySelector('.camera video')?.videoWidth > 0); assert.equal(await page.locator('.camera >> text=Video').count(), 0); await page.click('.shutter'); await page.waitForFunction(() => /1/.test(document.querySelector('.camera-count').textContent)); await page.click('.camera >> text=Done');
  await choose(page, 'invoice 2041.pdf'); await thumbs(page, 2); await fits(page, 'the form with its pages', '.form *'); await phone.fill({ invoice_total: '97.50', invoice_number: '2041' }, '.form');
  // The phone goes away with it all, and has it again.
  await untilTrue(page, async (id) => (await shopApp.store.get('kept', `form|auto-repair|own-invoice|${id}`))?.typed.invoice_number === '2041', id, 5000); await page.reload(); await page.waitForSelector('.form:not([inert]) #field-invoice_total'); await thumbs(page, 2); assert.deepEqual([await page.inputValue('#field-invoice_total'), await page.inputValue('#field-invoice_number'), files()], ['97.50', '2041', []]);
  await shop.floor.always(false); await page.click('.form-end button'); await page.waitForSelector('.thing-top'); await says(page, 'The owner is asked'); assert.deepEqual(files(), []); assert.equal(await page.locator('text=Send the invoice').count(), 0);
  await shop.floor.always(true); await shop.floor.answer('run_always'); await page.waitForSelector('.thing >> text=Send the invoice', { timeout: 60_000 }); await phone.sent(); assert.deepEqual(files(), ['jpg', 'pdf']);
  const { url } = await anna.offer('car', 'link', { id }); driver = customer(await devices.driver.open(url)); const paper = driver.page.locator('.paper'); await paper.waitFor(); assert.match(await paper.textContent(), /^Invoice2041 · €97\.50/); await fits(driver.page, 'the driver’s page'); await untilTrue(driver.page, () => document.querySelector('.paper img')?.naturalWidth > 0);
  const link = paper.locator('a'); assert.deepEqual([await link.getAttribute('target'), await link.evaluate(async (one) => { const got = await fetch(one.href); return [got.status, got.headers.get('content-type')]; })], ['_blank', [200, 'application/pdf']]);
});

it('⛔ who was second at it sees what the first one saved, and keeps what they typed', async () => {
  const { page } = desk; await form(desk, 'Change the invoice'); await thumbs(page, 2); await fits(page, 'the form beside the board', '.form *'); await desk.fill({ invoice_number: '2042' }, '.form');
  await anna.run('save-own-invoice', { id, seen: (await anna.see(id)).revision, invoice_total: 99, invoice_number: '2041' }); await page.click('.form-end button'); await page.locator('dialog.sheet h2', { hasText: 'Anna was first' }).waitFor(); assert.match(await page.textContent('dialog.sheet .lead'), /invoice/i); await page.click('dialog.sheet .main'); await untilTrue(page, () => document.querySelector('#field-invoice_total')?.value === '99', undefined, 15_000); assert.equal(await page.inputValue('#field-invoice_number'), '2042');
  await page.waitForSelector('.form:not([inert])'); await page.click('.form-end button'); await page.waitForSelector('.thing-top'); const { values } = await anna.see(id); assert.deepEqual([values.invoice_number, Number(values.invoice_total)], ['2042', 99]);
});

it('⛔ goes to the driver with their link, and once it is taken off, it is gone from their page too', async () => {
  const { page } = desk; await desk.open(id); await page.click('.thing >> text=Send the invoice'); await untilTrue(page, () => /\S/.test(document.querySelector('#message-text')?.value ?? '')); const words = await page.inputValue('#message-text'); for (const part of ['Lola Ruiz', '€99.00', driver.page.url()]) assert.ok(words.includes(part), `“${part}” is not in: ${words}`);
  await page.click('.ways >> text=WhatsApp'); await page.waitForSelector('.noted'); assert.equal((await page.evaluate(() => globalThis.wentTo)).length, 1); await page.click('text=Open “Car”'); await page.waitForFunction((id) => location.hash.includes(`/car/${id}`), id);
  // Where the driver's page has no address, a message would lead nowhere.
  const address = shop.config.customer_url; shop.config.customer_url = ''; await phone.message(`invoice.${id}`); await phone.page.click('text=Send it again'); await phone.page.waitForSelector('text=I called'); assert.equal(await phone.page.locator('.ways >> text=/WhatsApp|Text message/').count(), 0); await fits(phone.page, 'a message that leads nowhere'); shop.config.customer_url = address;
  await desk.open(id); await page.click('.thing >> text=Take the invoice off'); await page.click('dialog.sheet .main'); await page.waitForSelector('.thing >> text=Add your invoice'); assert.deepEqual(files(), []); await driver.comesBack(); await driver.page.locator('.paper').waitFor({ state: 'detached' });
});

it('⛔ a page added later to one that had only a number makes it one to send, also for whoever added it', async () => {
  const { page } = phone, save = async () => { await page.click('.form-end button'); await page.waitForSelector('.thing-top'); }, sends = page.locator('.thing >> text=Send the invoice'); await form(phone, 'Add your invoice'); await phone.fill({ invoice_number: '2043' }, '.form'); await save(); await page.waitForSelector('.thing >> text=Change the invoice'); assert.equal(await sends.count(), 0);
  await form(phone, 'Change the invoice'); await choose(page, 'invoice 2043.pdf'); await save(); await sends.waitFor(); assert.deepEqual(files(), ['pdf']);
  for (const one of Object.values(devices)) assert.deepEqual(one.problems, []);
});
