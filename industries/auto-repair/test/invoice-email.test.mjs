/** The shop's own invoice as a file in an email: a real Recued fetches it from the app, and its mailbox is made up, so nothing leaves this computer.
 *  Which file the app gives, and to whom, is tested with the app (`server.test.mjs`), and how the owner turns it on with the setup (`setup.test.mjs`).
 *  Here: what arrives, that it goes once, and that no email goes where one page cannot. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, it } from 'node:test';
import { prepare } from '../../../app/server/install.mjs';
import { makeSecrets } from '../../../app/server/secrets.mjs';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { makePerson, tap } from '../../../test/helpers/person.mjs';
import { REPAIR_SHOP, startShop } from '../../../test/helpers/shop.mjs';
import { hands } from './hands.mjs';

const plan = { ...REPAIR_SHOP, mailbox: 'taller', packs: [...REPAIR_SHOP.packs, 'auto-repair-email'], runs: [['set-repair-shop-rates', { ...REPAIR_SHOP.runs[0][1], mailbox: 'taller' }]],
  people: { ...REPAIR_SHOP.people, Anna: [...REPAIR_SHOP.people.Anna, 'save-own-invoice', 'email-message', 'email-invoice'] } };
const LOLA = 'lola@elsewhere.example', pdfOf = (size, mark = 'A') => Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(size, mark), Buffer.from('\n%%EOF')]);
let shop, anna, phone, desk, devices, id;
const turn = (entry_key, granted) => shop.floor.owner('contract.grant.write', { contract_id: shop.floor.people.Anna.contract_id, entry_key, granted });
/** Recued finds the app here, as the setup tells it. */
const connect = (base_url = `http://127.0.0.1:${shop.app.ports.staff}`, token = makeSecrets(shop.config.secret).forRecued) => shop.floor.owner('collection.connection.enroll', { name: 'shop-app', kind: 'api', display_name: 'The shop app', config: { base_url }, auth: { type: 'bearer', token }, if_name_taken: 'replace' });
const folder = () => join(shop.folder, 'pictures', 'auto-repair'), kept = (picture) => join(folder(), readdirSync(folder()).find((name) => name.startsWith(`${picture}.`) && !name.includes('.small.')));
const withInvoice = async (plate, number) => { const car = await anna.run('receive-car', { tap: tap(), plate, car: 'Seat Ibiza', customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222', customer_email: LOLA, wrong: 'Brakes squeal' }); await anna.run('save-own-invoice', { id: car.id, seen: car.revision, invoice_total: 96.8, invoice_number: number }); return car.id; };
const mail = (car, more = {}) => anna.run('email-invoice', { id: `invoice.${car}`, to: LOLA, subject: 'Your invoice', body: 'Here it is.', ...more }, { fine: true });
/** The files in an email. One without any is only its words. */
const filesIn = ({ raw }) => raw.split(`--${/boundary="([^"]+)"/.exec(raw)?.[1]}`).filter((part) => /^Content-Disposition: attachment/im.test(part)).map((part) => { const at = part.search(/\r?\n\r?\n/); return { name: /filename="?([^"\r\n]+)"?/.exec(part)[1], bytes: Buffer.from(part.slice(at).replace(/\s/g, ''), 'base64') }; });
before(async () => {
  shop = await startShop(plan); await prepare({ call: shop.floor.owner }, null, { fetches: 'check-invoice-files' }, { token: makeSecrets(shop.config.secret).forRecued, at: [`http://127.0.0.1:${shop.app.ports.staff}`] });
  for (const each of ['data.mail', 'data.file']) await turn(each, true); for (const name of ['Anna', 'Board']) await shop.floor.allowAhead(name);
  anna = await makePerson(shop, 'Anna'); devices = { phone: makeDevice({ engine: 'webkit' }), desk: makeDevice({ size: 'desk' }) }; id = await withInvoice('4821 KDT', '2026/041');
  [phone, desk] = await Promise.all(['phone', 'desk'].map(async (name) => hands(await signIn(devices[name], shop.staff, shop.floor.people.Anna.key, { name: 'Anna' }), shop.staff))); for (const one of [phone, desk]) one.page.setDefaultTimeout(15_000);
});
after(async () => { for (const one of Object.values(devices ?? {})) await one.end(); await shop?.stop(); });

it('⛔ the driver gets the files themselves, under the shop’s own name for them, once however often it is sent, and the car says so', async () => {
  const { page } = phone, pages = [await anna.file(id, 'invoice', pdfOf(200_000)), await anna.picture(id, 'invoice', 'Page two'), await anna.picture(id, 'invoice', 'Page three')]; await anna.picture(id, 'reception', 'The car');
  await phone.message(`invoice.${id}`); const words = await page.inputValue('#message-text'), sheet = async () => { await page.click('.ways >> text=Email'); await page.waitForSelector('dialog.sheet #email-to'); }; await sheet(); await fits(page, 'the sheet for an email with files', 'dialog.sheet *');
  const along = page.getByLabel('Attach the files (3)'); assert.deepEqual([await along.isChecked(), await page.inputValue('#email-to')], [true, LOLA]); await page.click('dialog.sheet .main'); await page.waitForSelector('.noted');
  const [email, ...more] = await shop.floor.emails(), files = filesIn(email); assert.deepEqual([email.to, more, files.map(({ name }) => name)], [[LOLA], [], ['Invoice 2026-041.pdf', 'Invoice 2026-041.jpg', 'Invoice 2026-041 (2).jpg']]); for (const [n, picture] of pages.entries()) assert.ok(files[n].bytes.equals(readFileSync(kept(picture))), files[n].name);
  assert.ok(email.raw.includes(words.split('\n')[0])); assert.match((await anna.see(id)).story[0].what, /^Emailed the invoice/);
  const again = await mail(id, { body: words, subject: email.subject }); assert.deepEqual([again.answer.done, again.answer.already, (await shop.floor.emails()).length], [true, true, 1]);
  // Whoever sends it can leave them out. Then the link in its words brings the driver to them.
  await page.click('text=Send it again'); await sheet(); await along.uncheck(); await page.fill('#email-to', 'office@elsewhere.example'); await page.click('dialog.sheet .main'); await page.locator('dialog.sheet').waitFor({ state: 'detached' }); const { url } = await anna.offer('car', 'link', { id }), [, plain] = await shop.floor.emails();
  assert.deepEqual([plain.to, filesIn(plain)], [['office@elsewhere.example'], []]); assert.ok(plain.raw.replace(/=\r?\n/g, '').includes(url.split('/').at(-1)));
});

it('⛔ where the driver’s page has no address, an email with the files is the way there is', async () => {
  const { page } = desk, address = shop.config.customer_url, before = (await shop.floor.emails()).length; shop.config.customer_url = '';
  try {
    await desk.message(`invoice.${id}`); await page.click('text=Send it again'); await page.waitForSelector('text=I called'); assert.equal(await page.locator('.ways >> text=/WhatsApp|Text message/').count(), 0); await fits(page, 'a message whose files go by email');
    await page.click('.ways >> text=Email'); await page.waitForSelector('dialog.sheet >> text=Files that go with it: 3'); assert.equal(await page.locator('dialog.sheet input[type="checkbox"]').count(), 0); await fits(page, 'its sheet', 'dialog.sheet *');
    await page.fill('#email-to', 'third@elsewhere.example'); await page.click('dialog.sheet .main'); await page.locator('dialog.sheet').waitFor({ state: 'detached' }); const email = (await shop.floor.emails())[before]; assert.deepEqual([email.to, filesIn(email).length], [['third@elsewhere.example'], 3]); assert.doesNotMatch(email.raw, /https?:\/\//);
  } finally { shop.config.customer_url = address; }
});

it('⛔ where one page cannot go, none does, and the person reads why', async () => {
  const before = (await shop.floor.emails()).length, says = async (car, words, more) => { const got = await mail(car, more); assert.deepEqual([got.ok, got.why], [false, 'said'], JSON.stringify(got)); assert.match(got.say, words); }, refused = async (why) => { const { ok, why: is } = await mail(id, { to: 'fourth@elsewhere.example' }); assert.deepEqual([ok, is], [false, why]); };
  const large = await withInvoice('1000 AAA', ''); await says(large, /no file of this invoice/); await anna.file(large, 'invoice', pdfOf(7_100_000)); await says(large, /larger together than the 7 MB/);
  const many = await withInvoice('1000 AAB', '7'); for (const mark of 'ABCDEFG') await anna.file(many, 'invoice', pdfOf(1000, mark)); await says(many, /6 pages at most/);
  const two = await withInvoice('1000 AAC', '8'), [first, second] = [kept(await anna.file(two, 'invoice', pdfOf(1000, 'A'))), kept(await anna.file(two, 'invoice', pdfOf(1000, 'B')))], was = readFileSync(second); rmSync(second); await says(two, /not on the shop’s computer any more/);
  writeFileSync(second, was); writeFileSync(first, pdfOf(1000, 'C')); await says(two, /gave another file than the one that was added/);
  // What the owner has to do something about.
  await connect(undefined, 'another-token'); await says(id, /turn off what sends files by email, then turn it on again/, { to: 'fourth@elsewhere.example' }); await connect('http://127.0.0.1:1'); await refused('unreached'); await connect();
  for (const each of ['data.file', 'data.mail', 'recipe.recued-workshop/email-invoice']) { await turn(each, false); await refused('off'); await turn(each, true); }
  assert.equal((await shop.floor.emails()).length, before); assert.equal((await mail(id, { to: 'fourth@elsewhere.example' })).answer.done, true, 'and with all of it there, it goes');
  for (const one of Object.values(devices)) assert.deepEqual(one.problems, []);
});
