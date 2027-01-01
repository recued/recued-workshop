/** The app as a shop's owner gets it: one press puts everything on a Recued that has only what everyone's has, and the rest is changed
 *  later, on the same page. The Recued is a throwaway one, its marketplace is this folder, and the program runs as on a shop's computer. */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, it } from 'node:test';
import { commands } from '../../app/server/config.mjs';
import { readKits } from '../../app/server/kits.mjs';
import { hands } from '../../industries/auto-repair/test/hands.mjs';
import { QUICKBOOKS, connectionTo } from '../../industries/auto-repair/test/made-up-books.ts';
import { codeOn, fits as fitsIn, makeDevice, makeNetwork, reviewInstall, says, untilTrue } from '../helpers/browser.mjs';
import { reception } from '../helpers/reception.mjs';
import { startFloor } from '../helpers/shop.mjs';
import { isClosed } from '../helpers/strangers.mjs';

const APP = resolve(import.meta.dirname, '../..'), [REPAIR, QUEUE] = ['auto-repair', 'queue-desk'].map((id) => (kits) => kits.find((kit) => kit.id === id));
const isFree = (port) => new Promise((done) => { const server = createServer(); server.once('error', () => done(false)); server.listen(port, '127.0.0.1', () => server.close(() => done(true))); });
/** The app has a door for the shop and one for customers, side by side. */
const freePair = async () => { for (;;) { const port = 20_000 + 2 * Math.floor(Math.random() * 15_000); if (await isFree(port) && await isFree(port + 1)) return port; } };

/** The program on a computer of its own: another home, nothing installed but Recued, and no browser that opens by itself. */
const makeComputer = async (folder, name, bin) => {
  const home = join(folder, name), file = join(home, 'settings', 'config.json'), port = await freePair(), running = new Set(); mkdirSync(home);
  let all = '';
  const start = (...args) => {
    const child = spawn(process.execPath, ['app/server/main.mjs', ...args], { cwd: APP, env: { HOME: home, DB_PATH: join(bin, '..', 'shop.db'), PATH: `${bin}:/usr/bin:/bin`, WORKSHOP_CONFIG: file, WORKSHOP_ADDRESS: '127.0.0.1', WORKSHOP_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
    let said = ''; running.add(child); const over = new Promise((done) => { child.once('exit', (code) => { running.delete(child); done(code); }); });
    for (const one of [child.stdout, child.stderr]) { one.setEncoding('utf8'); one.on('data', (text) => { said += text; all += text; }); }
    const until = async (pattern) => { const end = Date.now() + 30_000; for (;;) { const found = pattern.exec(said); if (found) return found[0]; if (Date.now() > end || child.exitCode !== null) throw new Error(`it never said ${pattern}, but: ${said}`); await new Promise((done) => { setTimeout(done, 30); }); } };
    return { link: () => until(/http:\S+#pass=\S+/), until, over, end: () => { child.kill('SIGTERM'); return over; } };
  };
  return { file, base: `http://127.0.0.1:${port}`, customers: `http://127.0.0.1:${port + 1}`, start, said: () => all, kept: () => JSON.parse(readFileSync(file, 'utf8')), stop: () => { for (const child of running) child.kill('SIGKILL'); } };
};

let folder, floor, shop, desk, page, program, anna, phone, ben, car, kits, contractsBefore;
before(async () => {
  folder = mkdtempSync(join(tmpdir(), 'shop-install-')); kits = await readKits(); floor = await startFloor({ market: true, always: false, books: 'quickbooks', mailbox: 'taller' });
  shop = await makeComputer(folder, 'garage', floor.bin); desk = makeDevice({ size: 'desk' }); program = shop.start(); page = await desk.open(await program.link());
});
after(async () => { for (const one of [desk, phone, ben]) await one?.end(); shop?.stop(); await floor?.stop(); if (folder) rmSync(folder, { recursive: true, force: true }); });

const contracts = async () => (await floor.owner('collection.contract.listContracts', {})).contracts.filter((one) => one.lifecycle_state === 'active');
const setups = async () => (await floor.owner('pair.list')).devices.filter((one) => one.display_name === 'Workshop setup' && one.revoked_at === null);
/** Opens one of the page's folds, unless it is open. */
const fold = async (title, on = page) => { const one = on.locator('.fold', { hasText: title }); if (!(await one.evaluate((el) => el.open))) await one.locator('summary').click(); await one.locator('.button, .field').first().waitFor(); return one; };
const importOne = async (on, label, csv) => {
  await on.getByRole('button', { name: label, exact: true }).click();
  const dialog = on.locator('dialog.sheet');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'sample.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await dialog.locator('input[type=checkbox]:enabled').first().check();
  await dialog.getByRole('button', { name: 'Save selected' }).click();
  await says(on, '1 saved.', 'dialog [role=status]', 10_000);
  await says(on, '1 of 1 selected rows verified.', 'dialog [role=status]', 10_000);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await on.locator('dialog').waitFor({ state: 'detached' });
};
const undoOne = async (on, name) => {
  await on.getByRole('button', { name: 'Import history', exact: true }).click();
  await on.getByRole('button', { name: 'Check saved rows' }).first().click();
  await on.getByText('Verified', { exact: true }).first().waitFor();
  on.once('dialog', (d) => d.accept());
  await on.getByRole('button', { name: 'Undo ' + name, exact: true }).first().click();
  await says(on, 'Undone', 'dialog', 10_000);
  await on.locator('dialog header button').click();
  await on.locator('dialog').waitFor({ state: 'detached' });
};
const codeNow = (on = page) => codeOn(on);
const dashboard = async (on, lists, verify) => {
  await on.getByRole('button', { name: 'Owner dashboard' }).click();
  const box = on.getByRole('dialog', { name: 'Owner dashboard' });
  await box.getByRole('button', { name: 'Refresh' }).waitFor();
  const connect = box.getByRole('button', { name: 'Connect to Recued' });
  if (await connect.count()) await connect.click();
  await box.getByText(lists + ' of ' + lists, { exact: true }).waitFor({ timeout: 12_000 });
  await verify(box);
  await box.getByRole('button', { name: 'Close' }).click();
  await box.waitFor({ state: 'detached' });
};
/** A person's screens say who is signed in, or ask for a name when nobody has given one. */
const scan = async (device, link) => { const on = await device.open(link); await on.waitForSelector('#your-name, .pane'); return on; };
const fits = (what, on = page) => fitsIn(on, what);

it('⛔ a Recued that nobody has opened yet is told what to do first, and nothing is left there', async () => {
  await page.waitForSelector('.kits'); await fits('the choice'); assert.deepEqual(await page.locator('.pick-kit strong').allTextContents(), kits.map(kit => kit.name));
  assert.deepEqual(await page.evaluate(() => [location.origin, location.hash, document.cookie]), [shop.base, '', ''], 'the pass has left the address, and there is no cookie');
  await page.click('text=Set up Auto Repair');
  await says(page, floor.recued, '.local-recued');
  await says(page, 'Running version', '.local-recued');
  await fits('a running local Recued');
  await page.click('text=Use existing Recued'); await says(page, 'Keep the 24 words', '.plan'); await fits('the first pairing code'); assert.ok(!existsSync(shop.file), 'no settings');
  const code = await page.textContent('.pair-code');
  assert.ok(code && !await page.evaluate((value) => JSON.stringify([sessionStorage, localStorage, location.href]).includes(value), code));
  const status = await page.evaluate(async () => (await fetch('/api/setup', { headers: { 'x-setup': sessionStorage.getItem('setup') } })).json());
  assert.equal(status.recued.connected, false);
  assert.ok(!JSON.stringify(status).includes(code) && !shop.said().includes(code));
  assert.equal(await page.getByRole('link', { name: 'Open Recued' }).getAttribute('href'), 'https://app.recued.com/pair');
  // Its owner does that now. Before, nobody could have looked.
  await floor.open(); contractsBefore = (await contracts()).map((one) => one.contract_id); assert.deepEqual(await setups(), []); assert.deepEqual((await contracts()).filter((one) => /Auto Repair|^Owner$/.test(one.display_name)), []);
});

it('⛔ one press installs it, with keys that can run what the page said and nothing else', async () => {
  await page.click('text=I’ve finished pairing'); await reviewInstall(page, { connected: true }); await page.click('.go .main'); await says(page, 'Auto Repair is ready', 'h1', 90_000); await fits('the page right after'); const kept = shop.kept(), kit = REPAIR(kits);
  assert.deepEqual((await contracts()).filter((one) => !contractsBefore.includes(one.contract_id)).map((one) => one.display_name).sort(), ['Auto Repair: customers’ page', 'Auto Repair: screens', 'Owner']);
  for (const [contract_id, recipes] of [[kept.contracts.screens, kit.keys.screens], [kept.contracts.customers, kit.keys.customers], [kept.people[0].contract_id, kit.jobs[0].recipes]]) {
    const { grants } = await floor.owner('contract.grant.read', { contract_id }); assert.deepEqual(grants.filter((one) => one.granted).map((one) => one.entry_key).sort(), recipes.map((id) => `recipe.recued-workshop/${id}`).sort());
    assert.deepEqual((await floor.owner('collection.contract.approvalsAhead', { contract_id })).recipes, [], 'nothing asks the first time');
  }
  assert.ok(isClosed(shop.file), 'only its owner can read the settings'); assert.deepEqual(Object.keys(kept).filter((name) => /bearer|owner|pair|instance/i.test(name)), [], 'the setup keeps no way back into Recued');
  const link = await codeNow(); for (const secret of [kept.board_key, kept.page_key, kept.secret, new URLSearchParams(new URL(link).hash.slice(1)).get('in')]) assert.ok(secret.length > 20 && !shop.said().includes(secret), 'no key is ever printed');
  assert.equal((await fetch(`${shop.customers}/setup`)).status, 404, 'customers have no such page');
});

it('⛔ the owner’s phone is in by its code, and receives a car while nothing waits for them in Recued', async () => {
  phone = makeDevice(); const own = await scan(phone, await codeNow()); await own.fill('#your-name', 'Anna'); await own.click('text=Start'); await own.waitForSelector('.pane'); anna = hands(own, shop.base);
  await own.locator('.board-metrics').waitFor();
  await own.locator('.tabs a', { hasText: 'Receive a car' }).click();
  await own.getByRole('button', { name: 'Import customers & vehicles' }).click();
  await own.locator('dialog input[type=file]').setInputFiles({ name: 'customers.csv', mimeType: 'text/csv',
    buffer: Buffer.from('Customer,Phone,Plate,Car\nLola Ruiz,+34 600 111 222,1234 ONE,Seat Ibiza') });
  await own.getByRole('button', { name: 'Keep list on this device' }).click();
  await own.getByText('1 saved and verified on this device.').waitFor();
  await own.getByRole('button', { name: 'Forget saved list' }).waitFor();
  await own.locator('dialog input[type=file]').setInputFiles({ name: 'new.csv', mimeType: 'text/csv',
    buffer: Buffer.from('Customer,Phone,Plate,Car,Private notes\nAnother customer,012345,OTHER,Van,hidden') });
  await own.getByText('These columns will be skipped · Private notes').waitFor();
  await own.getByText(/1 would be removed from this device/).waitFor();
  own.once('dialog', (dialog) => dialog.accept());
  await own.getByRole('button', { name: 'Replace saved list on this device' }).click();
  own.once('dialog', (dialog) => dialog.accept());
  await own.getByRole('button', { name: 'Undo last import' }).click();
  await own.locator('dialog .sheet-rows button', { hasText: 'Lola Ruiz' }).click();
  await own.locator('dialog').waitFor({ state: 'detached' });
  assert.equal(await own.inputValue('#field-customer_name'), 'Lola Ruiz');
  assert.equal(await own.inputValue('#field-plate'), '1234 ONE');
  car = await anna.receive({ plate: '1234 ONE', car: 'Seat Ibiza', customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222', wrong: 'Squeals.' }); assert.deepEqual(await floor.asks(), []);
});

it('the rates are typed as people type them, and then work has a price', async () => {
  // The same marks mean something else in another place, and a wrong price would go out to a customer.
  const save = '.fold[open] >> text=Save', rate = async () => { await page.reload(); await fold('Your repair shop’s rates'); return page.inputValue('#ask-0-hourly_rate'); };
  await page.fill('#ask-0-hourly_rate', 'sixty'); await page.click(save); await says(page, 'Hourly rate is not a number.', '.note.danger'); assert.equal(await page.evaluate(() => document.activeElement.id), 'ask-0-hourly_rate');
  await page.fill('#ask-0-hourly_rate', '1,250'); await page.click(save); await says(page, 'Saved'); assert.equal(await rate(), '1250');
  await page.fill('#ask-0-hourly_rate', '62,50'); await page.fill('#ask-0-tax_percent', '21'); await page.selectOption('#ask-0-prices', 'are before tax, and drivers see them with it'); await page.fill('#ask-0-shop_name', 'Taller Rueda'); await page.fill('#ask-0-shop_phone', '+34 600 000 000'); await page.click(save); await says(page, 'Saved');
  assert.deepEqual([await rate(), await page.inputValue('#ask-0-tax_percent')], ['62.50', '21']); await fits('the rates');
  await anna.line(car, 'Work', { what: 'Fit front pads', hours: '2' }); assert.match(await anna.page.textContent('.work'), /2 h × €62\.50€151\.25/); assert.deepEqual(await floor.asks(), []);
});

it('checks the preloaded booking settings and saves only the selected service through the existing recipe', async () => {
  await page.getByRole('button', { name: 'Check my setup' }).click();
  await says(page, '3 of 3 settings ready', '#business-setup', 10_000);
  await importOne(page, 'Import service prices', 'Service,Price\nPad inspection,45.50\nUnselected,60');
  const { records } = await floor.owner('records.search', { owner: { publisher: 'recued-workshop', pack_slug: 'auto-repair' }, entity: 'service', limit: 100 });
  assert.equal(Number(records.find((one) => one.name === 'Pad inspection')?.price), 45.5);
  assert.ok(!records.some((one) => one.name === 'Unselected'));
  await importOne(page, 'Import service prices', 'Service,Price\nPad inspection,55');
  await undoOne(page, 'Pad inspection');
  const restored = await floor.owner('records.search', { owner: { publisher: 'recued-workshop', pack_slug: 'auto-repair' }, entity: 'service', limit: 100 });
  assert.equal(Number(restored.records.find((one) => one.name === 'Pad inspection')?.price), 45.5);
});

it('⛔ somebody added by name is in without typing it, sees their own job, and is out the moment they are turned off', async () => {
  await fold('People and screens'); await page.fill('#person-name', 'Ben'); await fits('the people'); await page.click('text=Make their code'); await says(page, 'Ben’s phone', '.device'); await fits('a code');
  ben = makeDevice({ engine: 'webkit' }); const his = await scan(ben, await codeNow()); assert.equal(await his.locator('#your-name').count(), 0); await his.locator('.card', { hasText: '1234 ONE' }).waitFor();
  assert.equal(await his.locator('text=Receive a car').count(), 0); assert.equal(await anna.page.locator('.tabs a', { hasText: 'Receive a car' }).count(), 1); assert.deepEqual((await floor.owner('records.get', { owner: { publisher: 'recued-workshop', pack_slug: 'shop-app' }, entity: 'person', id: shop.kept().people[1].contract_id })).record.name, 'Ben');
  await fold('People and screens'); await page.locator('.people li', { hasText: 'Ben' }).locator('text=Turn off').click(); await page.waitForSelector('dialog.sheet'); await fits('the question'); await page.click('dialog.sheet .main');
  await says(his, 'This device is signed out', '.alone h1', 5000); assert.equal(await his.locator('.card').count(), 0); assert.deepEqual(shop.kept().people.map((one) => one.name), ['Owner']); assert.equal((await contracts()).filter((one) => one.display_name === 'Ben').length, 0);
});

it('⛔ the owner is told each morning once they turn it on, at the time they choose, also when they had paused it in Recued', async () => {
  const recipe_id = 'tell-me-each-morning', NAME = 'Tell me each morning', own = page.locator('.fold', { hasText: NAME }), at = (what) => own.locator(`[id$="-${what}"]`), there = async () => (await floor.owner('schedules.list', { recipe_id })).schedules.map((one) => [one.cron_expression, one.enabled, one.missed_policy]);
  const form = async () => { await page.reload(); await fold(NAME); return [await at('on').isChecked(), await at('at').inputValue()]; }, save = async () => { await own.locator('.button.main').click(); await says(page, 'Saved'); };
  assert.deepEqual(await form(), [false, '07:00']); await fits(NAME); assert.deepEqual(await there(), []); await at('on').check(); await at('at').selectOption('07:30'); await save(); assert.deepEqual(await there(), [['30 7 * * *', true, 'catch_up']]); assert.deepEqual(await form(), [true, '07:30']);
  // Recued runs nothing of a recipe that is paused there.
  const { dishes: [dish] } = await floor.owner('dishes.list', { recipe_id }); await floor.owner('dishes.update', { dish_id: dish.dish_id, enabled: false }); assert.deepEqual(await form(), [false, '07:30']); await at('on').check(); await save();
  assert.equal((await floor.owner('dishes.list', { recipe_id })).dishes[0].enabled, true); assert.deepEqual(await there(), [['30 7 * * *', true, 'catch_up']]); await form(); await at('on').uncheck(); await save(); assert.deepEqual(await there(), [['30 7 * * *', false, 'catch_up']]); assert.deepEqual(await floor.asks(), []);
});

it('customers have a page once it has an address, and until then the phone says so', async () => {
  await anna.quotation(car); await anna.page.click('.work .actions .main'); await anna.page.click('dialog.sheet .main'); await says(anna.page, 'has no address on the internet yet', 'dialog.sheet'); await anna.page.click('dialog.sheet .main'); await anna.page.waitForSelector('dialog.sheet', { state: 'detached' });
  const form = await fold('A page for your customers'); await fits('the address'); await page.fill('#address-customer', 'http://offers.invalid'); await form.locator('text=Save').click(); await says(page, 'https://', '.note.danger');
  await page.fill('#address-customer', 'https://offers.invalid'); await form.locator('text=Save').click(); await page.click('text=Keep it all the same'); await says(page, 'At https://offers.invalid', '.fold');
  await anna.quotation(car); await anna.page.locator('.with-customer button', { hasText: 'link' }).first().click(); await anna.page.waitForSelector('.share .link'); const link = new URL(await anna.page.textContent('.share .link')); assert.equal(link.origin, 'https://offers.invalid');
  const front = await reception(Number(new URL(shop.customers).port)), theirs = makeDevice(); try { const sees = await theirs.open(front.url + link.pathname); await sees.waitForSelector('.offer-lines'); assert.match(await sees.textContent('body'), /Taller Rueda[\s\S]*Fit front pads/); assert.deepEqual(theirs.problems, []); } finally { await theirs.end(); await front.stop(); }
  await anna.page.click('dialog.sheet [aria-label="Close"]');
});

it('⛔ invoices in QuickBooks: the owner reads what is still missing, then says once what is what there, and one tap at the front desk makes one', async () => {
  const NAME = 'Invoices in QuickBooks', own = page.locator('.fold', { hasText: NAME }), turn = async (words, where = '.note.danger') => { await own.locator('text="Turn it on"').click(); await says(page, words, where, 90_000); }, has = async () => (await floor.owner('contract.grant.read', { contract_id: shop.kept().people[0].contract_id })).grants.some((one) => one.granted && one.entry_key.endsWith('/make-invoice-quickbooks'));
  await anna.record(car); await anna.action(car, 'Move to “Ready to collect”'); assert.equal(await anna.page.locator('.thing button', { hasText: NAME.replace('Invoices', 'Invoice') }).count(), 0, 'nobody has it yet');
  await fold(NAME); await fits(NAME); assert.match(await own.textContent(), /“Auto Repair: invoices in QuickBooks”, “Accounting & Bookkeeping - QuickBooks Online”, “Email \/ Outbox Pack”/);
  await turn('QuickBooks is not connected in your Recued yet. Open the pack “Accounting & Bookkeeping - QuickBooks Online” there'); assert.equal(await has(), false); assert.ok((await floor.owner('packs.list', {})).installed_versions.some((one) => one.slug === 'accounting-quickbooks'), 'its pack is there, so that the owner can connect it');
  // They do that in Recued, and give it a name of their own.
  await floor.owner('collection.connection.enroll', connectionTo('quickbooks', QUICKBOOKS, 'taller-books')); await floor.books({ ended: true }); await turn('does not let your Recued in any more'); assert.equal(await has(), false); await floor.books({ ended: false }); await turn('Turned on', '.note'); assert.equal(await has(), true);
  // What it has to be told is asked right there, with the names QuickBooks has.
  const field = (name) => own.locator(`[id$="-${name}"]`); await field('work_item').selectOption('Labour'); await field('tax_code').selectOption('IVA 21%');
  // One that is not on the list, which a long one is cut off before, is typed.
  await field('part_item').selectOption({ label: 'Another one…' }); await own.getByLabel('Product or service for parts: another one').fill('Parts'); await fits('its form'); await own.locator('text="Save"').click(); await says(page, 'Saved');
  await anna.action(car, 'Invoice in QuickBooks', {}); await says(anna.page, 'QuickBooks 1043', 'main'); await untilTrue(anna.page, () => ![...document.querySelectorAll('.thing button')].some((one) => one.textContent.includes('Invoice in'))); await fitsIn(anna.page, 'a car with its invoice', '.thing *'); assert.match(await anna.page.textContent('.top h1'), /^1234 ONE/, 'the name on top stays while the buttons change');
  const { invoices, customers } = await floor.books(); assert.deepEqual([invoices.length, invoices[0].TotalAmt, customers.map((one) => one.DisplayName)], [1, 151.25, ['Lola Ruiz']]); assert.deepEqual(await floor.asks(), [], 'nothing asks the first time');
});

it('⛔ an invoice of the shop’s own goes out as a file in an email, once the owner turned that on: Recued then has a way to this app, and none when it is off', async () => {
  const NAME = 'Send your own invoices as files by email', own = page.locator('.fold', { hasText: NAME }), ways = async () => (await floor.owner('collection.connection.list', { kind: 'api' })).connections.filter(({ name }) => name === 'shop-app').map(({ base_url }) => base_url);
  const switches = async () => (await floor.owner('contract.grant.read', { contract_id: shop.kept().people[0].contract_id })).grants.filter((one) => one.granted && /^data\.|email-invoice$/.test(one.entry_key)).map((one) => one.entry_key).sort();
  await fold('Your repair shop’s rates'); await page.fill('#ask-0-mailbox', 'taller'); await page.click('.fold[open] >> text=Save'); await says(page, 'Saved'); await fold(NAME); await fits(NAME); assert.match(await own.textContent(), /“Auto Repair: invoices by email” on your Recued/);
  assert.deepEqual([await ways(), await switches()], [[], []]); await own.locator('text="Turn it on"').click(); await says(page, 'Turned on', '.note', 90_000); assert.deepEqual([await ways(), await switches()], [[shop.base], ['data.file', 'data.mail', 'recipe.recued-workshop/email-invoice']]);
  const { page: at } = anna, two = await anna.receive({ plate: '5678 TWO', car: 'VW Golf', customer_name: 'Pau Vidal', customer_phone: '+34 600 333 444', wrong: 'Service' }), PDF = Buffer.from('%PDF-1.4\n%%EOF'); await anna.action(two, 'Move to another stage', { stage: 'ready' });
  await at.click('.thing >> text=Add your invoice'); await at.waitForSelector('.form:not([inert]) #field-invoice_total'); const chooser = at.waitForEvent('filechooser'); await at.click('.form >> text=Choose a file'); await (await chooser).setFiles({ name: 'from my program.pdf', mimeType: 'application/pdf', buffer: PDF }); await at.locator('.form .thumb').waitFor();
  await anna.fill({ invoice_total: '60', invoice_number: '2041' }, '.form'); await at.click('.form-end button'); await at.click('.thing >> text=Send the invoice', { timeout: 60_000 }); await at.click('.ways >> text=Email'); await at.fill('#email-to', 'pau@elsewhere.example'); await at.waitForSelector('dialog.sheet >> text=Files that go with it: 1'); await at.click('dialog.sheet .main'); await at.waitForSelector('.noted');
  const [email, ...more] = await floor.emails(); assert.deepEqual([email.to, more], [['pau@elsewhere.example'], []]); assert.match(email.raw, /filename="?Invoice 2041\.pdf/); assert.ok(email.raw.replace(/\s/g, '').includes(PDF.toString('base64'))); assert.deepEqual(await floor.asks(), [], 'nothing asks the first time');
  await fold(NAME); await fits(NAME); await own.locator('text="Turn it off"').click(); await says(page, 'Turned off', '.note', 30_000); assert.deepEqual([await ways(), await switches()], [[], []]);
});

it('⛔ the name, the colour, the logo and the words are the shop’s own, on the phones too, and a layout that cannot be used changes nothing', async () => {
  const look = await fold('Name, colour and logo'); await page.fill('#look-name', 'Taller Rueda'); await page.fill('#look-accent', '#1c7c54'); await page.setInputFiles('#look-logo', { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><rect width="80" height="40" fill="#1c7c54"/></svg>') }); await fits('the look');
  await look.locator('text=Save').click(); await says(page, 'Taller Rueda, with Auto Repair', '.lead'); await anna.board(); await untilTrue(anna.page, () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() === '#1c7c54' && document.querySelector('img[src^="/logo"]')?.naturalWidth > 0, undefined, 20_000);
  const words = await fold('Words, stages and lists'); await page.fill('#layout-answer', '{"words":{"thing":7}}'); await words.locator('text=Keep it as a draft').click(); await page.waitForSelector('.problems li'); await fits('what is wrong with a layout');
  await page.fill('#layout-answer', 'Here it is:\n```json\n{"name":"Taller Rueda","look":{"accent":"#1c7c54","logo":true},"stages":[{"id":"received","name":"In the yard"}]}\n```'); await words.locator('text=Keep it as a draft').click(); await says(page, 'A draft waits', '.banner'); await anna.page.reload(); await anna.board(); assert.doesNotMatch(await anna.page.textContent('body'), /In the yard/, 'nobody at work sees a draft');
  await words.locator('text="Publish it"').click(); await says(page, 'Published'); await says(anna.page, 'In the yard', 'main');
});

it('⛔ the key of the screens, revoked in Recued, is made anew on the page, and the board goes on', async () => {
  const screens = async () => (await contracts()).filter((one) => one.display_name === 'Auto Repair: screens'), [old] = await screens(); await floor.owner('collection.contract.revokeContract', { contract_id: old.contract_id, reason: 'A test' });
  await untilTrue(page, async () => (await (await fetch('/api/setup?by_itself', { headers: { 'x-setup': sessionStorage.getItem('setup') } })).json()).goes === 'board_key_off'); await page.reload(); await says(page, 'was revoked in Recued', '.banner'); await fits('a revoked key');
  await page.click('text=Make a new key for the screens'); await page.locator('main .banner').waitFor({ state: 'detached' }); const now = await screens(); assert.equal(now.length, 1); assert.notEqual(now[0].contract_id, old.contract_id); assert.equal(shop.kept().contracts.screens, now[0].contract_id); assert.deepEqual(await floor.asks(), []);
  await floor.owner('contract.grant.read', { contract_id: now[0].contract_id }).then(({ grants }) => assert.deepEqual(grants.filter((one) => one.granted).map((one) => one.entry_key.split('/').at(-1)).sort(), [...REPAIR(kits).keys.screens].sort()));
});

it('⛔ closed, the setup is gone from the owner’s devices, and “npm run setup” opens the page of the app that runs', async () => {
  assert.equal((await setups()).length, 1); await page.locator('button', { hasText: 'Close the setup' }).click(); await says(page, 'no longer among the devices', '.lead'); assert.deepEqual(await setups(), []); await page.reload(); await says(page, commands.setup, 'main');
  // A browser is handed the file and never the link. Safari's engine and Chrome's both go on from it.
  const again = async () => { const one = shop.start('--setup'), link = await one.link(); assert.equal(await one.over, 0); return link; }, door = pathToFileURL(join(shop.file, '..', 'setup.html')).href;
  await again(); const safari = makeDevice({ engine: 'webkit', size: 'desk' }); try { const own = await safari.open(door); await says(own, 'People and screens', '.fold'); assert.equal(await own.evaluate(() => location.href), `${shop.base}/setup`); assert.deepEqual(safari.problems, []); } finally { await safari.end(); }
  const link = await again(); await page.goto(door); await says(page, 'People and screens', '.fold');
  const second = makeDevice({ size: 'desk' }); try { const other = await second.open(link); await other.reload(); await says(other, commands.setup, 'main'); assert.equal(await other.locator('.fold', { hasText: 'People and screens' }).count(), 0, 'a link works once'); } finally { await second.end(); }
});

it('⛔ after the computer was off, the phones are still signed in, and the people are still there', async () => {
  assert.equal(await program.end(), 0); program = shop.start(); await program.until(/For the shop: \S+/); await anna.page.goto('about:blank'); await anna.page.goto(shop.base); await anna.page.locator('.card', { hasText: '1234 ONE' }).waitFor(); assert.equal(await anna.page.locator('#your-name').count(), 0);
  assert.deepEqual([desk.problems, phone.problems, ben.problems], [[], [], []]);
});

it('⛔ cut off from Recued right after a key was made there, it says that something is still on, and the next press turns that off', async () => {
  // A first-run failure can leave Recued unpaired. Read the baseline
  // before opening a local listener so that rejection cannot strand it.
  const before = new Set((await contracts()).map(each => each.contract_id));
  const named = async () => (await contracts()).filter(({ contract_id }) => !before.has(contract_id)).map(each => each.display_name).sort();
  const far = await makeComputer(folder, 'far', floor.bin);
  const line = await makeNetwork(Number(new URL(floor.recued).port), { host: '::1', name: '[::1]' }), one = makeDevice({ size: 'desk' });
  const code = () => /Pairing code:\s*(\S+)/.exec(execFileSync(join(floor.bin, 'recued'), ['pair', '--no-url-prefill'], { encoding: 'utf8' }))[1];
  /** What a browser sends over its line is covered with four bytes that go along with it. The name of a call is in the first thing sent of it. */
  const calls = (name) => (bytes) => { for (let at = 0; at + 8 < bytes.length; at += 1) { if (bytes[at] !== 0x81) continue; const size = bytes[at + 1] & 0x7f, from = at + 2 + (size === 126 ? 2 : size === 127 ? 8 : 0), mask = bytes.subarray(from, from + 4); if (Buffer.from(bytes.subarray(from + 4).map((byte, i) => byte ^ mask[i % 4])).toString('latin1').includes(`"${name}"`)) return true; } return false; };
  try {
    const program = far.start(), on = await one.open(await program.link()); await on.click('text=Set up Auto Repair'); await on.locator('.fold', { hasText: 'on another computer' }).locator('summary').click(); await on.fill('#recued-url', line.url); await on.fill('#recued-code', code()); await on.click('text="Connect"'); await reviewInstall(on, { connected: true }); await says(on, 'Connected to your Recued', '.plan');
    line.cutAfter(calls('chat.inbound_token.issue')); await on.click('.go .main'); await says(on, 'Recued did not answer', '.banner', 60_000); await says(on, 'Something was left on in Recued', 'h2'); await fits('what was left on', on); assert.equal(await on.locator('text=Nothing is half done').count(), 0);
    assert.deepEqual(await named(), ['Auto Repair: screens']); const stray = (await contracts()).find((each) => !before.has(each.contract_id)); const { tokens } = await floor.owner('chat.inbound_token.list'); assert.equal(tokens.filter((each) => each.revoked_at === null && each.contract_id === stray.contract_id).length, 1, 'with a key nobody was told of'); assert.ok(!existsSync(far.file));
    // This computer has a Recued of its own as well. It is not the one that was typed, so it is not asked.
    line.back(); await on.click('text=Go back'); await says(on, 'Reconnect to your Recued', 'h2'); await fits('the question for a code', on); await on.fill('#recued-url', line.url); await on.fill('#recued-code', code()); await on.click('text="Connect"'); await reviewInstall(on, { connected: true }); await on.click('.go .main'); await says(on, 'Auto Repair is ready', 'h1', 90_000);
    assert.deepEqual(await named(), ['Auto Repair: customers’ page', 'Auto Repair: screens', 'Owner']); assert.equal(await on.locator('text=Something was left on').count(), 0); assert.equal(far.kept().recued, line.url);
    // Closed while nothing reaches Recued, it stays on the owner's list, and says so. The next line takes it off.
    const [was, ...more] = await setups(); assert.deepEqual(more, []); line.cut(); await on.locator('button', { hasText: 'Close the setup' }).click(); await says(on, 'did not confirm', '.banner', 60_000); assert.deepEqual((await setups()).map((each) => each.instance_id), [was.instance_id]);
    line.back(); const again = far.start('--setup'); await on.goto(await again.link()); assert.equal(await again.over, 0); await on.locator('.fold', { hasText: 'Your repair shop’s rates' }).locator('summary').click(); await on.fill('dialog #recued-code', code()); await on.click('dialog >> text="Connect"'); await says(on, 'Hourly rate', '.fold');
    const now = await setups(); assert.equal(now.length, 1); assert.notEqual(now[0].instance_id, was.instance_id); await on.locator('button', { hasText: 'Close the setup' }).click(); await says(on, 'no longer among the devices', '.lead'); assert.deepEqual(await setups(), []); assert.deepEqual(one.problems, []); assert.equal(await program.end(), 0);
  } finally { far.stop(); await one.end(); line.stop(); }
});

it('another industry goes on the same Recued, with its first line and counter, and takes nothing from this one', async () => {
  const office = await makeComputer(folder, 'office', floor.bin), two = makeDevice({ size: 'desk' }), hers = makeDevice();
  try {
    const at = office.start(), on = await two.open(await at.link()); await on.click('.pick-kit >> text=Queue Desk'); await reviewInstall(on, { preset: 'Multiple counters' }); assert.match(await on.textContent('.does'), /3 packs[\s\S]*Queue Desk · /); await on.click('.go .main'); await says(on, 'Queue Desk is ready', 'h1', 90_000);
    assert.ok(await on.getByLabel('Multiple counters', { exact: true }).isChecked());
    await on.getByRole('button', { name: 'Check my setup' }).click();
    await says(on, '2 of 4 settings ready', '#business-setup', 10_000);
    await importOne(on, 'Import counters', 'Name\nCounter 2');
    await on.getByRole('button', { name: 'Check my setup' }).click();
    await says(on, '3 of 4 settings ready', '#business-setup', 10_000);
    await importOne(on, 'Import counters', 'Name\nCounter 3');
    await undoOne(on, 'Counter 3');
    const checked = await floor.owner('records.search', { owner: { publisher: 'recued-core', pack_slug: 'queue-desk' }, entity: 'counter', limit: 100 });
    assert.ok(!checked.records.some((row) => row.name === 'Counter 3'));
    // A name in letters that an id cannot have.
    const lines = await fold('Add a line', on); await on.fill('#ask-0-name', '取件'); await on.fill('#ask-0-code', 'B'); await lines.locator('text=Save').click(); await says(on, 'Saved');
    // The owner sets up a guard on the actual form. Verify with a newly
    // paired member and check the resulting number after cancelling once.
    await on.getByRole('button', { name: 'Business settings', exact: true }).click();
    const settings = on.getByRole('dialog', { name: 'Business settings' });
    const press = name => settings.getByRole('button', { name, exact: true }).click();
    await settings.getByLabel('Give a number', { exact: true }).fill('Check in');
    await press('Forms');
    await settings.getByLabel('What they need', { exact: true }).fill('Reason for visit');
    await settings.getByRole('checkbox', { name: /Require What they need/ }).check();
    await press('Workflow');
    await settings.getByLabel('Start staff on').selectOption('line');
    await settings.getByRole('checkbox', { name: 'Check in' }).check();
    await press('Review changes');
    await press('Save draft');
    await settings.getByText(/Draft saved in Recued/).waitFor();
    on.once('dialog', dialog => dialog.accept());
    await press('Publish changes');
    await settings.waitFor({ state: 'detached' });
    const give = await scan(hers, await codeNow(on)); await give.fill('#your-name', 'Cruz'); await give.click('text=Start'); await give.waitForSelector('.pane');
    await give.locator('.tabs a[aria-current]', { hasText: 'Who is in line' }).waitFor();
    await give.locator('.tabs a', { hasText: 'Check in' }).click();
    await give.waitForFunction(() => document.querySelector('.form-pane #field-queue')?.options.length > 2);
    assert.deepEqual((await give.locator('#field-queue option').allTextContents()).filter(Boolean).slice(-2).sort(), ['General', '取件']);
    await give.selectOption('#field-queue', { label: '取件' });
    await give.click('.form-end button');
    const reason = give.getByLabel('Reason for visit');
    assert.equal(await reason.getAttribute('aria-invalid'), 'true');
    await reason.fill('Collect a parcel');
    give.once('dialog', dialog => dialog.dismiss());
    await give.click('.form-end button');
    assert.equal(await reason.inputValue(), 'Collect a parcel');
    give.once('dialog', dialog => dialog.accept());
    await give.click('.form-end button');
    await give.locator('.thing-title', { hasText: 'B-1' }).waitFor(); assert.deepEqual(await floor.asks(), []);
    await give.locator('.tabs a', { hasText: 'Who is in line' }).click();
    await give.locator('.board-metrics button', { hasText: 'Longest wait' }).click();
    await give.locator('.card', { hasText: 'B-1' }).waitFor();
    await dashboard(on, 1, async box => {
      assert.equal(await box.getByRole('row', { name: 'Gave a number 1 0' }).count(), 1);
      assert.equal(await box.locator('.owner-metric').filter({ hasText: 'Waiting' }).first().locator('strong').innerText(), '1');
      assert.ok(!(await box.innerText()).includes('Collect a parcel'));
    });
    await importOne(on, 'Import service lines', 'Name,Code\nEnquiries,C');
    const { records } = await floor.owner('records.search', { owner: { publisher: 'recued-core', pack_slug: 'queue-desk' }, entity: 'queue', limit: 100 });
    assert.deepEqual(records.map((r) => r.code).sort(), ['A', 'B', 'C']);
    assert.deepEqual([two.problems, hers.problems], [[], []]); assert.equal(office.kept().industry, QUEUE(kits).id); assert.equal(await at.end(), 0);
  } finally { office.stop(); await two.end(); await hers.end(); }
  await anna.page.reload(); await anna.page.locator('.card', { hasText: '1234 ONE' }).waitFor();
});

it('installs Event Photos and can turn on the optional scan reader without giving staff the owner’s scanner', async () => {
  const booth = await makeComputer(folder, 'photobooth', floor.bin), device = makeDevice({ size: 'desk' }), staff = makeDevice();
  try {
    const at = booth.start(), on = await device.open(await at.link());
    await on.click('.pick-kit >> text=Event Photos');
    const tryIt = (name) => on.getByRole('button', { name, exact: true }).click();
    await tryIt('Try a practice event');
    await tryIt('Group sample faces');
    await tryIt('Identify as Sam Rivera');
    await fits('Practice approval', on);
    await on.getByLabel('Approve portrait').check();
    await tryIt('Preview selection');
    await on.getByText(/1 approved · 1 held/).waitFor();
    await tryIt('Finish practice');
    await reviewInstall(on);
    await on.click('.go .main');
    await says(on, 'Set up Event Photos', 'h1', 90_000);
    const guide = on.getByRole('region', { name: 'Photo setup' });
    const press = (name) => guide.getByRole('button', { name, exact: true }).click();
    await fits('Photo setup', on);
    await guide.getByText('Guest ZIPs', { exact: true }).waitFor();
    assert.deepEqual(booth.kept().photo_setup, { capture: 'camera', signup: 'group', delivery: 'zip' });
    await press('Change answers');
    await guide.getByLabel('Use existing profile photos').check();
    await press('Check my setup');
    await guide.getByText('People Library', { exact: true }).waitFor();
    assert.equal(booth.kept().photo_setup.signup, 'library');
    assert.equal(await guide.getByText(/Guest access|Email delivery/).count(), 0);
    assert.deepEqual(booth.kept().extras ?? [], []);
    await press('Change answers');
    await guide.getByLabel('Staff by name').check();
    await guide.getByLabel('Decide later').check();
    await press('Check my setup');
    await guide.getByText('Ready for the event').waitFor();
    const assistant = on.getByRole('region', { name: 'Setup assistant' });
    await assistant.getByRole('button', { name: 'Check readiness' }).click();
    await assistant.getByText('Your selected settings passed').waitFor();
    await guide.getByText(/Use Import folder on the People tab/).waitFor();
    assert.equal(await guide.getByText(/Guest access|Local face matching|Email delivery/).count(), 0);
    assert.deepEqual(booth.kept().extras ?? [], []);
    await press('Change answers');
    await press('In-house');
    await press('Check my setup');
    await press('Set up phones');
    await on.locator('#address-staff').waitFor();
    await press('Change answers');
    await press('Live event');
    assert.equal(await guide.getByLabel('Both').isChecked(), true);
    await guide.getByLabel('Professional camera').check();
    await guide.getByLabel('Email a private link').check();
    await press('Check my setup');
    await guide.getByText('Guest access', { exact: true }).waitFor();
    assert.deepEqual(booth.kept().photo_setup, { capture: 'camera', signup: 'selfie', delivery: 'email' });
    assert.deepEqual(booth.kept().extras ?? [], []);
    assert.equal(booth.kept().customer_url, '');
    await press('Choose mailbox');
    const sender = await fold('Event photo mailbox', on);
    await sender.locator('input').first().fill('taller');
    await sender.locator('text="Save"').click();
    await says(on, 'Saved');
    await guide.getByRole('button', { name: 'Turn on email' }).waitFor();
    await fits('Photo checklist', on);
    await press('Set up guest access');
    await on.locator('#address-customer').waitFor();
    assert.equal(booth.kept().customer_url, '');
    const installed = await on.evaluate(async () => (await (await fetch('/api/setup', { headers: { 'x-setup': sessionStorage.getItem('setup') } })).json()).guide.faces);
    const full = installed.source && installed.result !== 'basic' && installed.result !== 'broken';
    const automatic = full || (installed.bundled && installed.supported);
    if (automatic) {
      await press(full ? 'Turn on matching' : 'Install and turn on');
      await guide.getByText(/Test passed. Matching runs here/).waitFor({ timeout: 90_000 });
    }
    const local = await fold('Scan for faces', on);
    if (!automatic) await local.locator('text="Turn it on"').click();
    await local.locator('summary').getByText('On', { exact: true }).waitFor({ timeout: 90_000 });
    const option = await fold('Use Photo Attribution suggestions', on);
    await option.locator('text="Turn it on"').click();
    await option.locator('summary').getByText('On', { exact: true }).waitFor({ timeout: 90_000 });
    const grantsOf = async () => (await floor.owner('contract.grant.read', { contract_id: booth.kept().people[0].contract_id })).grants;
    assert.ok(!(await grantsOf()).some((one) => one.granted && one.entry_key.endsWith('/read-attribution-roster')));
    const roster = await fold('Import Recued roster', on);
    await roster.locator('text="Turn it on"').click();
    await roster.locator('summary').getByText('On', { exact: true }).waitFor({ timeout: 90_000 });
    const grants = await grantsOf();
    const has = (name) => grants.some((one) => one.granted && one.entry_key.endsWith('/' + name));
    for (const recipe of ['scan-event-photos', 'save-event-scan', 'match-event-pictures', 'list-photo-profiles', 'read-attribution-roster', 'list-photo-staff', 'leave-photo-staff']) assert.ok(has(recipe), recipe);
    assert.ok(!has('scan-folder') && !has('send-to-person') && !has('email-event-photos'));
    const start = await scan(staff, await codeNow(on));
    await start.fill('#your-name', 'Ari'); await start.click('text=Start');
    await start.getByText('New event', { exact: true }).waitFor();
    await dashboard(on, 2, async box => {
      assert.equal(await box.locator('.owner-metric').filter({ hasText: 'Awaiting review' }).locator('strong').innerText(), '0');
    });
    const use = (name) => start.getByRole('button', { name, exact: true }).click();
    await use('Staff Directory');
    await use('Add employee');
    await start.getByLabel('Employee number', { exact: true }).fill('001');
    await start.getByLabel('Name', { exact: true }).fill('Ari');
    await start.locator('dialog input[required][type=checkbox]').check();
    await use('Add employee');
    await start.getByText('Staff details saved.').waitFor();
    const accounts = await fold('People and screens', on);
    await accounts.getByRole('button', { name: 'Review staff access' }).click();
    await tryIt('Link employee');
    await on.getByLabel('Employee number', { exact: true }).fill('001');
    await tryIt('Find employee');
    await on.getByText('Ari · 001', { exact: true }).waitFor();
    await tryIt('Confirm link');
    await on.getByRole('dialog', { name: 'Review staff access' }).waitFor({ state: 'detached' });
    assert.ok(booth.kept().people[0].employee);
    await use('Start departure');
    await start.getByText('3. Workshop access').waitFor();
    await start.locator('dialog input[required][type=checkbox]').check();
    await use('Confirm departure');
    await start.getByText('View former staff').waitFor();
    await fold('People and screens', on);
    await tryIt('Review staff access');
    await on.getByText('Former employee · Ari · 001', { exact: true }).waitFor();
    await fits('Account review', on);
    await on.locator('dialog').getByRole('button', { name: 'Turn off' }).click();
    await on.locator('dialog').last().getByRole('button', { name: 'Turn off' }).click();
    await on.getByRole('dialog', { name: 'Review staff access' }).waitFor({ state: 'detached' });
    assert.deepEqual(booth.kept().people, []);
    assert.deepEqual([device.problems, staff.problems], [[], []]);
    assert.equal(await at.end(), 0);
  } finally { booth.stop(); await device.end(); await staff.end(); }
});

it('installs Customer Desk with private visit access only and opens the chosen staff view', async () => {
  const office = await makeComputer(folder, 'customers', floor.bin), device = makeDevice({ size: 'desk' }), owner = makeDevice();
  try {
    const at = office.start(), on = await device.open(await at.link());
    await on.click('.pick-kit >> text=Customer Desk');
    await on.getByRole('button', { name: 'Set up Customer Desk' }).click();
    await on.getByRole('button', { name: 'Use existing Recued', exact: true }).click();
    await on.getByLabel('Customize the name and appearance').check();
    await on.fill('#look-name', 'Robin’s office');
    await on.fill('#look-accent', '#742757');
    await on.getByLabel('Text style', { exact: true }).selectOption('serif');
    await reviewInstall(on, { connected: true, preset: 'Sales Office' });
    await on.click('.go .main');
    await says(on, 'Customer Desk is ready', 'h1', 90_000);
    await on.getByRole('button', { name: 'Apply appearance', exact: true }).click();
    await says(on, 'Robin’s office', '.lead');
    assert.equal(office.kept().pendingLook, null);
    assert.ok(await on.getByLabel('Sales Office', { exact: true }).isChecked());
    await on.getByRole('button', { name: 'Check my setup' }).click();
    await says(on, '1 of 1 settings ready', '#business-setup', 10_000);
    const page = await scan(owner, await codeNow(on));
    const { look } = await page.evaluate(async () => (await fetch('/api/look')).json());
    assert.equal(look.font, 'serif');
    for (const theme of ['light', 'dark']) assert.equal(look.colors?.[theme]?.accent ?? look.accent, '#742757');
    await page.fill('#your-name', 'Robin');
    await page.click('text=Start');
    await page.getByRole('button', { name: 'Sales', exact: true }).click();
    await page.getByRole('button', { name: 'Add sale', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Contacts', exact: true }).click();
    await page.getByRole('button', { name: 'Add contact', exact: true }).click();
    await page.getByLabel('Display name', { exact: true }).fill('Private customer name');
    await page.getByRole('button', { name: 'Save contact' }).click();
    await page.getByRole('button', { name: 'Log activity' }).waitFor();
    await dashboard(on, 3, async box => {
      assert.equal(await box.getByRole('row', { name: 'Added contact 1 0' }).count(), 1);
      assert.ok(!(await box.innerText()).includes('Private customer name'));
    });
    await on.getByText('Opening checklist', { exact: true }).click();
    await on.getByRole('button', { name: 'Test staff device' }).click();
    const check = await page.context().newPage();
    await check.goto(await on.getByRole('link', { name: 'Open test link' }).getAttribute('href'));
    await check.getByRole('button', { name: 'Confirm this device' }).click();
    await says(check, 'Device confirmed', 'h1', 10000);
    await says(on, 'Owner · Manager', '.opening-list', 10000);
    await check.close();
    await on.getByText('Something isn’t working', { exact: true }).click();
    await on.getByLabel('What is going wrong?').selectOption('access');
    await on.getByRole('button', { name: 'Find the problem' }).click();
    await says(on, 'active key and its standard permissions', '.diagnosis', 10000);
    const installed = office.kept();
    assert.ok(installed.page_key);
    assert.equal(installed.customer_url, '');
    const { grants } = await floor.owner('contract.grant.read', { contract_id: installed.contracts.customers });
    assert.deepEqual(grants.filter((g) => g.granted).map((g) => g.entry_key).sort(), [
      'recipe.recued-workshop/read-service-visit', 'recipe.recued-workshop/reply-to-service-visit',
    ]);
    assert.equal(installed.automation_key, undefined);
    const access = on.locator('summary').filter({ hasText: 'Automation access' });
    await access.click();
    await on.getByRole('button', { name: 'Allow automations' }).click();
    await access.getByText('On', { exact: true }).waitFor();
    const live = office.kept();
    assert.ok(live.automation_key);
    const automation = await floor.owner('contract.grant.read', { contract_id: live.contracts.automation });
    assert.deepEqual(automation.grants.filter((g) => g.granted).map((g) => g.entry_key).sort(),
      ['add-desk-entry', 'note-desk-entry', 'read-customer-desk', 'set-up-shop-phone'].map((slug) => 'recipe.recued-workshop/' + slug));
    const shown = await on.evaluate(async () => (await fetch('/api/setup?by_itself', { headers: { 'x-setup': sessionStorage.getItem('setup') } })).json());
    assert.equal(shown.automation.on, true);
    assert.ok(!JSON.stringify(shown).includes(live.automation_key));
    await access.click();
    await on.getByRole('button', { name: 'Turn off and pause all rules' }).click();
    await access.getByText('Off', { exact: true }).waitFor();
    assert.ok(!office.kept().automation_key && !office.kept().contracts.automation);
    assert.ok(!(await contracts()).some((c) => c.contract_id === live.contracts.automation));
    assert.deepEqual([device.problems, owner.problems], [[], []]);
    assert.equal(await at.end(), 0);
  } finally { office.stop(); await device.end(); await owner.end(); }
});

it('adds another app in place, switches setup and preserves both staff sign-ins through one restart', async () => {
  const before = shop.kept();
  const manage = name => page.getByRole('button', { name, exact: true }).click();
  const open = shop.start('--setup');
  await page.goto(await open.link());
  assert.equal(await open.over, 0);
  await manage('Workshop Manager');
  await page.getByRole('button', { name: 'Add Queue Desk' }).waitFor();
  await fitsIn(page, 'Workshop Manager', 'main *');
  await manage('Add another app');
  await manage('Add Queue Desk');
  await page.getByRole('heading', { name: 'Add Queue Desk' }).waitFor();
  const second = new URL(page.url()).origin;
  assert.notEqual(second, shop.base);
  await reviewInstall(page);
  await page.click('.go .main');
  await says(page, 'Queue Desk is ready', 'h1', 90_000);
  const other = JSON.parse(readFileSync(join(shop.file, '..', 'apps', 'queue-desk', 'config.json'), 'utf8'));
  assert.equal(other.recued, before.recued);
  assert.notEqual(other.secret, before.secret);
  assert.notEqual(other.pictures, before.pictures);
  assert.deepEqual(shop.kept(), before);
  const line = await anna.page.context().newPage();
  await line.goto(await codeNow());
  await line.fill('#your-name', 'Taylor');
  await line.click('text=Start');
  await line.waitForSelector('.pane');
  const check = async () => {
    for (const [origin, kit] of [[shop.base, REPAIR(kits)], [second, QUEUE(kits)]]) {
      const me = await (await line.request.get(origin + '/api/me')).json();
      assert.equal(me.ok, true);
      assert.deepEqual(me.layouts.map(l => l.id), [kit.layout]);
    }
  };
  await check();
  await manage('Workshop apps');
  await manage('Manage Auto Repair');
  await page.waitForURL(url => url.origin === shop.base && url.pathname === '/setup');
  await page.getByRole('button', { name: 'Workshop apps' }).waitFor();
  await manage('Workshop apps');
  await page.getByRole('button', { name: 'Manage Queue Desk' }).waitFor();
  assert.equal(await program.end(), 0);
  assert.ok(await isFree(other.staff_listen.port) && await isFree(other.customer_listen.port));
  program = shop.start();
  await program.until(/For the shop: \S+/);
  await check();
  await line.close();
});

it('links an existing visit to a previously saved office contact only after owner and front desk review', async () => {
  const open = shop.start('--setup');
  await page.goto(await open.link());
  assert.equal(await open.over, 0);
  const on = anna.page;
  const current = () => on.evaluate(id => shopApp.post('/api/customers', { layout: 'auto-repair', action: 'current', id }), car);
  await on.goto(shop.base);
  await on.waitForSelector('.pane');
  assert.equal((await current()).why, 'off');
  const turn = async enabled => {
    const group = await fold('Shared customers');
    await group.getByRole('button', { name: enabled ? 'Turn it on' : 'Turn it off', exact: true }).click();
    await says(page, enabled ? 'Turned on' : 'Turned off', '.note', 90_000);
  };
  await turn(true);
  await on.reload();
  await anna.open(car);
  const click = name => on.getByRole('button', { name, exact: true }).click();
  await click('Shared customer');
  await click('Link customer');
  await on.getByLabel('Name, mobile or email').fill('private customer');
  await click('Search customers');
  await click('Review Private customer name');
  await fitsIn(on, 'customer selection', 'dialog *');
  assert.equal((await current()).linked, false);
  await on.getByRole('dialog', { name: 'Shared customers' }).getByRole('button', { name: 'Link customer' }).click();
  await on.locator('.customer-choice').getByText('Private customer name', { exact: true }).waitFor();
  const result = await current();
  assert.equal(result.customer.name, 'Private customer name');
  assert.ok((await on.locator('.facts').innerText()).includes('Lola Ruiz'));
  assert.equal((await on.evaluate(() => shopApp.post('/api/run', { layout: 'auto-repair', recipe: 'read-customer-desk' }))).ok, false);
  await turn(false);
  assert.equal((await current()).why, 'off');
});

it('lets the manager see a previously linked visit only while the owner shares it in Customer Desk', async () => {
  const manage = name => page.getByRole('button', { name, exact: true }).click();
  await manage('Workshop apps');
  await manage('Add Customer Desk');
  await page.getByRole('heading', { name: 'Add Customer Desk' }).waitFor();
  await reviewInstall(page, { phones: false });
  await page.click('.go .main');
  await says(page, 'Customer Desk is ready', 'h1', 90_000);
  const manager = await anna.page.context().newPage();
  await manager.goto(await codeNow());
  await manager.fill('#your-name', 'Manager');
  await manager.click('text=Start');
  const open = async () => {
    await manager.getByRole('button', { name: 'Contacts', exact: true }).click();
    await manager.getByRole('button', { name: /Private customer name/ }).click();
    await manager.getByRole('button', { name: 'Log activity' }).waitFor();
  };
  const enable = async on => {
    const group = await fold('Linked work from Auto Repair');
    await group.getByRole('button', { name: on ? 'Turn it on' : 'Turn it off', exact: true }).click();
    await says(page, on ? 'Turned on' : 'Turned off', '.note', 90_000);
  };
  const panel = manager.getByRole('group', { name: 'Linked work', exact: true });
  await open();
  assert.equal(await panel.count(), 0);
  await enable(true);
  await manager.reload();
  await open();
  await panel.getByText('Seat Ibiza', { exact: true }).waitFor();
  assert.doesNotMatch(await panel.innerText(), /Lola Ruiz|1234 ONE|Squeals|Event Photos|Queue Desk/);
  await fitsIn(manager, 'linked visit on a phone', '.rg-linked *');
  const id = await manager.evaluate(() => shopApp.at.layout);
  const read = source => manager.evaluate(([layout, source]) => shopApp.post('/api/customers',
    { layout, source, action: 'work', id: 'unknown' }), [id, source]);
  assert.equal((await read('guest')).why, 'off');
  assert.equal((await manager.evaluate(layout => shopApp.post('/api/run',
    { layout, recipe: 'read-linked-visits', args: { customer: 'unknown' } }), id)).why, 'off');
  await enable(false);
  assert.equal((await read('visit')).why, 'off');
  await manager.close();
});

it('opens the local owner home with three apps, checks live counts on request and hands off to the chosen setup', async () => {
  const open = shop.start('--manager');
  const link = await open.link();
  assert.equal(await open.over, 0);
  assert.equal(new URL(link).pathname, '/manager');
  await page.goto(link);
  const press = name => page.getByRole('button', { name, exact: true }).click();
  const office = page.getByRole('region', { name: 'Customer Desk', exact: true });
  await office.waitFor();
  assert.equal(new URL(page.url()).hash, '');
  await page.getByText('3 / 3', { exact: true }).waitFor();
  await press('Connect to Recued');
  await office.getByText('Current work').click();
  await office.getByText('Service jobs', { exact: true }).waitFor();
  assert.doesNotMatch(await page.locator('main').innerText(), /Private customer name|Lola Ruiz|Seat Ibiza|1234 ONE/);
  const staff = new URL(await office.getByRole('link', { name: 'Open Customer Desk staff app' }).getAttribute('href'));
  assert.equal(staff.href, staff.origin + '/');
  await page.setViewportSize({ width: 360, height: 760 });
  await fitsIn(page, 'Manager on a phone', 'main *');
  await press('Dashboard · Customer Desk');
  const dialog = page.getByRole('dialog', { name: 'Owner dashboard' });
  await dialog.waitFor();
  assert.equal(page.url(), staff.origin + '/setup');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await press('Workshop Manager');
  await office.getByRole('button', { name: /Training left for/ }).click();
  await page.getByRole('dialog', { name: 'Team readiness' }).getByRole('button', { name: 'Close' }).click();
  await press('Workshop Manager');
  await press('People · Customer Desk');
  await page.locator('details[open]').filter({ hasText: 'People and screens' }).first().waitFor();
  await press('Workshop Manager');
  await press('Health and backups · Queue Desk');
  await page.locator('details[open]').filter({ hasText: 'Business health and backups' }).first().waitFor();
  await press('Workshop Manager');
  await press('Close Manager');
  await page.getByRole('heading', { name: 'The setup is closed' }).waitFor();
  await page.goto(shop.base + '/manager');
  await page.getByText('On the app’s own computer', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Manage Auto Repair' }).count(), 0);
});

it('issues two independent employee sign-ins, shares a business card only by choice and revokes both on departure', async () => {
  const open = shop.start('--manager'), staff = makeDevice();
  const link = await open.link();
  assert.equal(await open.over, 0);
  const press = (name, where = page) => where.getByRole('button', { name, exact: true }).click();
  const field = name => page.getByLabel(name, { exact: true });
  const confirm = name => press(name, page.getByRole('dialog', { name, exact: true }));
  const before = (await contracts()).map(c => c.contract_id).sort();
  try {
    await page.goto(link);
    await press('Business profile');
    await field('Business name').fill('Westside Service');
    await field('Opening hours').fill('Tuesday to Saturday, 8 to 6');
    await field('Time zone').selectOption('America/Vancouver');
    await field('Currency').selectOption('CAD');
    await field('Queue Desk').check();
    await fitsIn(page, 'profile on a phone', 'main *');
    await press('Save business profile');
    await page.getByText(/Business profile saved/).waitFor();
    await press('Review Queue Desk design');
    const design = page.locator('details[open]').filter({ hasText: 'Name, colour and logo' }).first();
    await press('Use business profile', design);
    assert.equal(await design.getByLabel('The name at the top').inputValue(), 'Westside Service');
    await press('Workshop Manager');
    await press('Employees');
    await press('Add employee');
    await field('Employee name').fill('Morgan Lee');
    await field('Employee number').fill('WS-27');
    await field('Email').fill('private@example.org');
    await press('Save employee');
    await page.getByText('Employee saved.').waitFor();
    assert.deepEqual((await contracts()).map(c => c.contract_id).sort(), before);
    let employee;
    for (const [app, job] of [['Queue Desk', 'counter'], ['Customer Desk', 'field']]) {
      await press('Give access', page.getByRole('region', { name: app, exact: true }));
      const grant = page.getByRole('dialog', { name: 'Give access · ' + app });
      await grant.getByLabel('Role', { exact: true }).selectOption(job);
      await press('Give access and show code', grant);
      const dialog = page.getByRole('dialog', { name: 'Sign in · ' + app });
      const url = await dialog.getByRole('link').getAttribute('href');
      assert.match(new URL(url).hash, /^#in=s\./);
      if (employee) await employee.goto(url);
      else employee = await staff.open(url);
      await press('My training', employee);
      const training = employee.getByRole('dialog', { name: 'My training' });
      await training.getByText('Welcome, Morgan Lee').waitFor();
      if (app === 'Queue Desk') {
        await training.getByText('Business details · Westside Service').click();
        await training.getByText('Tuesday to Saturday, 8 to 6').waitFor();
        assert.doesNotMatch(await training.innerText(), /private@example|WS-27/);
      } else assert.doesNotMatch(await training.innerText(), /Westside Service|private@example|WS-27/);
      await press('Done', dialog);
    }
    await press('Refresh');
    await page.getByText(/Local app opened/).first().waitFor();
    await fitsIn(page, 'employee roles on a phone', 'main *');
    assert.equal((await contracts()).length, before.length + 2);
    await press('Record departure');
    await confirm('Record departure');
    await page.getByText('Departure recorded.').waitFor();
    assert.deepEqual((await contracts()).map(c => c.contract_id).sort(), before);
    await press('Record return');
    await confirm('Record return');
    await page.getByText('Employee returned. No sign-ins were restored.').waitFor();
    assert.deepEqual((await contracts()).map(c => c.contract_id).sort(), before);
    await press('Close Manager');
  } finally { await staff.end(); }
});

it('reviews a sharing grant in Manager, reconciles it with Recued and leaves the reverse direction independent', async () => {
  const open = shop.start('--manager'), link = await open.link();
  assert.equal(await open.over, 0);
  await page.goto(link);
  const press = (name, parent = page) => parent.getByRole('button', { name, exact: true }).click();
  const dialog = page.getByRole('dialog');
  const directory = 'Customer directory · Auto Repair', summary = 'Linked work from Auto Repair · Customer Desk';
  const review = async name => { await press('Review ' + name); await page.getByRole('dialog', { name, exact: true }).waitFor(); };
  const change = async (name, on) => {
    await review(name);
    await press(on ? 'Turn on' : 'Turn off', dialog);
    const notice = name.replace(' · ', ' in ') + ' turned ' + (on ? 'on' : 'off');
    await page.getByRole('status').filter({ hasText: notice }).waitFor({ timeout: 90_000 });
  };
  const desk = () => JSON.parse(readFileSync(join(shop.file, '..', 'apps', 'customer-desk', 'config.json'), 'utf8'));
  const saved = desk().people.find(p => p.name === 'Owner').contract_id;
  const entry_key = 'recipe.recued-workshop/read-linked-visits';
  const hasGrant = async () => (await floor.owner('contract.grant.read', { contract_id: saved })).grants.some(g => g.entry_key === entry_key && g.granted);
  const prior = await setups();
  await press('Sharing');
  await review(summary);
  await fitsIn(page, 'sharing review', 'dialog *');
  await press('Cancel', dialog);
  assert.deepEqual(await setups(), prior);
  assert.equal(await hasGrant(), false);
  await fitsIn(page, 'sharing settings', 'main *');
  await change(directory, true);
  assert.equal(await hasGrant(), false);
  await change(summary, true);
  assert.ok(await hasGrant());
  await change(directory, false);
  assert.ok(await hasGrant());
  assert.equal(shop.kept().extras.includes('list-shared-customers'), false);
  await floor.owner('contract.grant.write', { contract_id: saved, entry_key, granted: null });
  await review(summary);
  await press('Check access in Recued', dialog);
  await dialog.getByText(/Missing sharing permissions/).waitFor();
  assert.equal(await hasGrant(), false);
  await press('Reapply current setting', dialog);
  await page.getByRole('status').filter({ hasText: 'Linked work from Auto Repair in Customer Desk turned on' }).waitFor({ timeout: 90_000 });
  assert.ok(await hasGrant());
  await change(summary, false);
  assert.equal(await hasGrant(), false);
  assert.equal(desk().extras.includes('read-linked-visits'), false);
  await press('Close Manager');
});

it('checks unattended permissions, pauses without replacing the key and verifies two separate app backups in Manager', async () => {
  const open = shop.start('--manager'), link = await open.link();
  assert.equal(await open.over, 0);
  await page.goto(link);
  const press = (name, parent = page) => parent.getByRole('button', { name, exact: true }).click();
  const dialog = page.getByRole('dialog');
  const summary = () => JSON.parse(readFileSync(join(shop.file, '..', 'apps', 'customer-desk', 'config.json'), 'utf8'));
  const confirm = async (name, choice, status) => {
    await press(name + ' · Customer Desk');
    await press(choice, dialog);
    await page.getByRole('status').filter({ hasText: status + ' in Customer Desk.' }).waitFor({ timeout: 60_000 });
  };
  const prior = await setups();
  await press('Automations');
  await press('Review automation access · Customer Desk');
  await press('Cancel', dialog);
  assert.deepEqual(await setups(), prior);
  await confirm('Review automation access', 'Allow automations', 'Automation access allowed');
  const original = summary().contracts.automation;
  assert.ok(original);
  await press('Check access and schedules');
  const office = page.getByRole('region', { name: 'Customer Desk', exact: true });
  await office.getByText('Recued permissions match the listed actions.').waitFor();
  await confirm('Pause checks', 'Pause checks', 'Checks paused');
  assert.ok(summary().automation_paused);
  await confirm('Resume checks', 'Resume checks', 'Checks resumed');
  assert.equal(summary().contracts.automation, original);
  const { tokens } = await floor.owner('chat.inbound_token.list');
  const { token_id } = tokens.find(t => t.contract_id === original);
  await floor.owner('chat.inbound_token.revoke', { token_id });
  await press('Check access and schedules');
  await office.getByText('Access inactive', { exact: true }).waitFor();
  await confirm('Review automation access', 'Turn off automation access', 'Automation access turned off');
  assert.ok(!(await contracts()).some(c => c.contract_id === original));
  await press('Backups');
  await press('Back up selected apps');
  for (const name of ['Auto Repair', 'Customer Desk', 'Queue Desk'])
    await dialog.getByLabel(name, { exact: true }).setChecked(name !== 'Auto Repair');
  await fitsIn(page, 'backup selection', 'dialog *');
  for (const label of ['Backup passphrase', 'Repeat passphrase'])
    await dialog.getByLabel(label, { exact: true }).fill('temporary test passphrase');
  await press('Make encrypted backups', dialog);
  await page.getByText('2 of 2 backups verified', { exact: true }).waitFor({ timeout: 60_000 });
  assert.equal(await page.locator('input[type=password]').count(), 0);
  await fitsIn(page, 'backup results', 'main *');
  await press('Check files before update');
  await office.getByText('Backed up within 24 hours and matches the current files.').waitFor();
  await press('Automations');
  await press('Review schedule · Auto Repair');
  await page.locator('details[open]').filter({ hasText: 'Tell me each morning' }).first().waitFor();
});

it('publishes a staff price and uses it once in a normal line with the same tax and customer total', async () => {
  const open = shop.start('--manager');
  await page.goto(await open.link());
  assert.equal(await open.over, 0);
  const click = (at, name) => at.getByRole('button', { name, exact: true }).click();
  await click(page, 'Pricing rules');
  await click(page, 'Try tax included');
  await page.getByLabel('Currency', { exact: true }).selectOption('EUR');
  await page.getByLabel('Rate (%)', { exact: true }).fill('21');
  await page.getByLabel('Unit price', { exact: true }).fill('121');
  await page.getByText('119.79', { exact: true }).waitFor();
  await page.getByLabel('Front desk', { exact: true }).first().check();
  await click(page.locator('.price-editor'), 'Review and publish');
  await click(page.getByRole('dialog'), 'Publish profile');
  await page.getByText('Live · v1', { exact: true }).waitFor();
  await click(page, 'Documents');
  await click(page, 'Numbering');
  const series = page.getByRole('dialog', { name: 'Document numbering' });
  await series.getByLabel('Quotation prefix').fill('PLAN');
  await series.getByLabel('Quotation next').fill('240');
  await click(series, 'Save numbering');
  await click(page.getByRole('dialog', { name: 'Confirm numbering?' }), 'Confirm numbering');
  await page.getByText('Document numbering saved.').waitFor();
  await click(page, 'Use Quotation');
  await page.getByLabel('Printed title').fill('Your service plan');
  await page.getByLabel('Front desk', { exact: true }).first().check();
  await page.getByLabel('Issue · Auto Repair · Front desk').check();
  await page.getByLabel('Require owner approval before issue').check();
  await click(page.locator('.doc-columns'), 'Save draft');
  await click(page, 'Continue draft');
  assert.equal(await page.getByLabel('Printed title').inputValue(), 'Your service plan');
  await click(page.locator('.doc-columns'), 'Review and publish');
  await click(page.getByRole('dialog'), 'Publish design');
  await page.getByText('Quotation published.', { exact: true }).waitFor();

  const at = anna.page;
  await at.goto(shop.base);
  await at.reload();
  await at.getByRole('button', { name: 'Prices', exact: true }).waitFor();
  const id = await anna.receive({ plate: '4621 NEW', car: 'Seat Ibiza', customer_name: 'Jana', wrong: 'Noise' });
  await anna.quotation(id);
  await click(at, 'Calculate a price');
  const modal = at.getByRole('dialog');
  await modal.getByLabel('Description', { exact: true }).fill('Service package');
  await modal.getByLabel('Unit price', { exact: true }).fill('121');
  await click(modal, 'Calculate price');
  await modal.getByText('119.79', { exact: true }).waitFor();
  await click(modal, 'Prepare document');
  const doc = at.getByRole('dialog', { name: 'Documents' });
  assert.equal(await doc.getByLabel('Unit price').inputValue(), '121');
  await doc.getByLabel('Prepared for').fill('Jana');
  await click(doc, 'Preview document');
  const paper = doc.getByRole('article');
  await paper.getByText('Your service plan').waitFor();
  await paper.getByText('119.79').waitFor();
  assert.match(await paper.innerText(), /Service package/);
  await fitsIn(at, 'document', 'dialog[aria-label="Documents"] *');
  await click(doc, 'Request owner approval');
  await click(at.getByRole('dialog', { name: 'Send for approval?' }), 'Submit request');
  await doc.getByText('Request 1 saved').waitFor();
  await click(page, 'Approval requests');
  await click(page, 'Open request 1');
  const request = page.getByRole('dialog', { name: 'Document request' });
  await request.getByRole('article').getByText('119.79').waitFor();
  await click(request, 'Approve and issue');
  await click(page, 'Confirm decision');
  await request.getByRole('button', { name: 'Open PLAN-000240' }).waitFor();
  await click(request, 'Back to requests');
  await click(page, 'Close requests');
  await click(doc, 'My requests');
  await click(at, 'Open request 1');
  await click(at, 'Open PLAN-000240');
  await at.getByRole('dialog', { name: 'Issued document', exact: true }).getByRole('article').getByText('PLAN-000240').waitFor();
  await click(at, 'Back to request');
  await click(at, 'Back to requests');
  await click(at, 'Close requests');
  await click(doc, 'Done');
  assert.equal(await modal.getByRole('button', { name: 'Use for Work' }).count(), 0);
  await modal.getByLabel('How does your shop enter line prices?').selectOption('net');
  await fitsIn(at, 'price sheet', 'dialog *');
  await click(modal, 'Use for Work');
  await at.waitForSelector('dialog #field-price');
  assert.equal(Number(await at.inputValue('dialog #field-price')), 99);
  await click(modal, 'Save');
  const amount = at.locator('.line').filter({ hasText: 'Service package' }).locator('.line-end .amount');
  assert.equal(await amount.innerText(), '€119.79');
  await click(page, 'Pricing rules');
  await click(page, 'Withdraw');
  await click(page.getByRole('dialog'), 'Withdraw profile');
  await page.getByText('Withdrawn', { exact: true }).waitFor();
  assert.equal(await at.evaluate(async () => (await shopApp.post('/api/pricing', { action: 'list' })).why), 'role');
  await at.reload();
  assert.equal(await amount.innerText(), '€119.79');
  assert.equal(await at.getByRole('button', { name: 'Prices', exact: true }).count(), 0);
  assert.equal(await at.getByRole('button', { name: 'Documents', exact: true }).count(), 0);
  await click(page, 'Documents');
  await click(page, 'Issued documents');
  const records = page.getByRole('dialog', { name: 'Issued documents', exact: true });
  await records.getByLabel('Search issued documents').fill('Jana');
  await click(records, 'Search');
  await click(records, 'Open PLAN-000240');
  const history = page.getByRole('dialog', { name: 'Issued document', exact: true });
  await history.getByRole('article').getByText('119.79').waitFor();
  await click(history, 'Void document');
  const check = page.getByRole('dialog', { name: 'Void PLAN-000240?' });
  await check.getByLabel('Reason for voiding').fill('Changed scope');
  await click(check, 'Confirm void');
  await history.getByRole('article').getByText('VOID', { exact: true }).waitFor();
  await click(history, 'Back to list');
  await click(records, 'Close list');
  await click(page, 'Close Manager');
});
