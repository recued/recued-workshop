import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readKits } from '../../../app/server/kits.mjs';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

const kit = (await readKits()).find(k => k.id === 'customer-desk');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
it('opens a file without a connection or account number, checks losses, finishes on its own and keeps address books separate', { timeout: 180_000 }, async () => {
  const people = { Manager: kit.jobs[0].recipes, Office: kit.jobs[1].recipes, Board: kit.keys.screens };
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people }, { industry: kit.id });
  const mobile = makeDevice({ more: { timezoneId: 'America/Toronto' } }), office = makeDevice({ size: 'desk' });
  try {
    for (const name of Object.keys(people)) await shop.floor.allowAhead(name);
    const sign = () => signIn(mobile, shop.staff, shop.floor.people.Manager.key, { name: 'Manager' });
    const worker = await signIn(office, shop.staff, shop.floor.people.Office.key, { name: 'Office' });
    const read = async () => worker.evaluate(async (layout) => (await (await fetch('/api/run', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ layout, recipe: 'read-customer-desk', reads: true }) })).json()).answer, kit.layout);
    let page = await sign();
    assert.equal(await worker.getByRole('button', { name: 'Import from a file' }).count(), 0);
    await click(page, 'Import from a file');
    await page.getByRole('button', { name: 'HubSpot', exact: true }).waitFor();
    assert.equal(await page.getByText('Connected accounts').count(), 0);
    await click(page, 'Other spreadsheet');
    const sheet = page.getByRole('dialog', { name: 'Import a contact list' });
    await sheet.locator('input[type=file]').setInputFiles({ name: 'Customers.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Customer,Telephone,Email address,ID\nJamie,5550102,jamie@example.com,private') });
    await sheet.getByText(/Match a name or company/).waitFor();
    await sheet.getByLabel('Full name').selectOption({ label: 'Customer · Jamie' });
    await sheet.getByLabel('Mobile phone').selectOption({ label: 'Customer · Jamie' });
    await sheet.getByText(/only once/).waitFor();
    assert.equal(await sheet.getByRole('button', { name: 'Import rows' }).count(), 0);
    await sheet.getByLabel('Mobile phone').selectOption({ label: 'Telephone · 5550102' });
    await sheet.getByText('These columns will be skipped · ID').waitFor();
    await fits(page, 'match contact columns');
    await click(page, 'Import rows');
    await sheet.waitFor({ state: 'detached' });
    const [jamie] = (await read()).clients;
    assert.equal(jamie.mobile, '5550102');
    assert.equal(jamie.email, 'jamie@example.com');
    assert.ok(!jamie.external_id);
    await click(page, 'Contacts');
    await click(page, 'Import from a file');
    await click(page, 'HubSpot');
    await fits(page, 'choose a file');
    const input = (label, name, text) => page.getByLabel(label, { exact: true }).setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
    await input('Contacts or ZIP', 'Contacts.csv', 'Record ID,First Name,Private label\n001,Robin,Original\n003,Alex,Original');
    await input('Notes (optional)', 'Notes.csv', 'Record ID,Associated Contact IDs,Note Body,Activity date\nn1,001,Waiting,2026-12-15T18:00:00Z\nn2,002,Missing,\nn3,003,Another,');
    await click(page, 'Prepare comparison');
    await page.getByText(/Only in the source copy · Private label/).waitFor();
    await page.getByText(/1 record excluded/).waitFor();
    await page.getByText(/With dates · 1 · America\/Toronto/).waitFor();
    await page.getByText(/n1 · .*1:00\s*PM/).waitFor();
    await click(page, 'Approve import');
    await page.getByText(/tick the acknowledgement/).waitFor();
    assert.equal((await read()).clients.length, 1);
    const retain = page.getByLabel(/Keep a private copy/);
    assert.equal(await retain.isChecked(), false);
    await retain.check();
    await page.getByLabel(/I understand what/).check();
    await click(page, 'Approve import');
    await page.getByText(/You can close this window/).waitFor();
    await mobile.close();
    page = await sign();
    await click(page, 'More'); await click(page, 'Migration assistant');
    await page.getByText('Import finished', { exact: true }).waitFor();
    const link = await page.getByText('Download source copy').getAttribute('href');
    assert.equal(await worker.evaluate(async url => (await fetch(url)).status, link), 403);
    assert.equal(await page.evaluate(async url => (await fetch(url)).status, link), 200);
    const state = await read();
    assert.equal(state.clients.length, 3);
    assert.equal(state.clients.filter(r => r.external_account_id === 'Main').length, 2);
    const note = state.items.find(r => r.external_id === 'n1');
    assert.equal(note.client, state.clients.find(r => r.external_id === '001').id);
    assert.equal(note.subject, 'Waiting');
    assert.equal(note.when_at, '2026-12-15T18:00:00.000Z');
    assert.equal(state.items.find(r => r.external_id === 'n3').when_at, null);
    assert.ok(!JSON.stringify(state).includes('Original'));
    await fits(page, "Migration assistant");
    page.once('dialog', dialog => dialog.accept());
    await click(page, 'Remove saved copy and report');
    await page.getByRole('button', { name: 'HubSpot', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await click(page, 'Contacts');
    await click(page, 'Import from a file');
    await click(page, 'HubSpot');
    await input('Contacts or ZIP', 'Contacts.csv', 'Record ID,First Name\n001,Robin');
    await click(page, 'Prepare comparison');
    await page.getByText(/Choose the address book this export belongs to/).waitFor();
    const books = page.getByLabel('Which HubSpot account is this file from?');
    await books.selectOption({ label: 'Main · 2 contacts' });
    await click(page, 'Prepare comparison');
    await page.getByText(/Contacts · 1 source · 0 saved this run · 1 matching/).waitFor();
    page.once('dialog', dialog => dialog.accept());
    await click(page, 'Cancel import');
    await click(page, 'HubSpot');
    await input('Contacts or ZIP', 'Contacts.csv', 'Record ID,First Name\n001,Pat');
    await books.selectOption({ label: 'A different account' });
    await click(page, 'Prepare comparison');
    await page.getByText(/Contacts · 1 source · 0 saved this run · 0 matching · 0 different · 1 missing/).waitFor();
    await page.getByLabel(/I understand what/).check();
    await click(page, 'Approve import');
    await page.getByText('Import finished', { exact: true }).waitFor();
    const sameIds = (await read()).clients.filter(row => row.external_id === '001');
    assert.deepEqual(Object.fromEntries(sameIds.map(row => [row.external_account_id, row.name])), { Main: 'Robin', 'Main-2': 'Pat' });
    await click(page, 'Save and close');
    await page.getByRole('button', { name: 'Other spreadsheet', exact: true }).waitFor();
    // A second employee imports one of the names between preview and approval.
    // A manager must see a fresh comparison before creating anything.
    // Setup opens a new tab. Navigating the current one would dismiss the
    // open sheet and return to the previous location like the Back button.
    page = await mobile.context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror', e => mobile.problems.push(e.message));
    await page.goto(shop.staff + '/#/' + kit.layout + '/office?bring=1');
    await click(page, 'Import from a file');
    await click(page, 'Other spreadsheet');
    const second = page.getByRole('dialog', { name: 'Import a contact list' });
    await second.locator('input[type=file]').setInputFiles({ name: 'again.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Name,Phone,Email\nJamie,5550102,JAMIE@example.com\nTaylor,5550108,\nNew name,5550109,') });
    const check = name => second.locator('.sheet-rows label', { hasText: name }).getByRole('checkbox');
    assert.equal(await check('Jamie').isChecked(), false);
    assert.equal(await check('Taylor').isChecked(), true);
    await click(worker, 'More');
    await click(worker.locator('dialog'), 'Import contacts');
    await worker.locator('dialog input[type=file]').setInputFiles({ name: 'other.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Name,Mobile\nTaylor,(555) 0108') });
    await click(worker, 'Import rows');
    await worker.locator('dialog').waitFor({ state: 'detached' });
    await click(page, 'Import rows');
    await second.getByText(/The register changed/).waitFor();
    assert.equal(await check('Taylor').isChecked(), false);
    assert.equal((await read()).clients.filter(row => row.name === 'New name').length, 0);
    await fits(page, 'possible matches before import');
    await click(page, 'Import rows');
    await second.waitFor({ state: 'detached' });
    const clients = (await read()).clients;
    for (const name of ['Jamie', 'Taylor', 'New name']) assert.equal(clients.filter(c => c.name === name).length, 1);
    await click(page, 'More');
    await click(page.locator('dialog'), 'Import history');
    await page.getByText(/3 source rows · 1 saved · 0 already present · 0 missing · 2 left out/).waitFor();
    assert.deepEqual(mobile.problems, []);
  } catch (error) {
    if (mobile.page && !mobile.page.isClosed()) console.error(mobile.problems, (await mobile.context.pages().at(-1).textContent('body')).slice(-1550));
    throw error;
  } finally { await mobile.end(); await office.end(); await shop.stop(); }
});

it('keeps a contact log on Workshop across phone restarts, applies reviewed settings and lets only its manager retrieve the source', { timeout: 180_000 }, async () => {
  const people = { Manager: kit.jobs[0].recipes, Second: kit.jobs[0].recipes, Board: kit.keys.screens };
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people }, { industry: kit.id });
  const mobile = makeDevice({ more: { timezoneId: 'America/Toronto' } }), other = makeDevice({ size: 'desk' });
  try {
    for (const name of Object.keys(people)) await shop.floor.allowAhead(name);
    const sign = () => signIn(mobile, shop.staff, shop.floor.people.Manager.key, { name: 'Manager' });
    const second = await signIn(other, shop.staff, shop.floor.people.Second.key, { name: 'Second' });
    let page = await sign();
    await click(page, 'Import from a file');
    await click(page, 'Contact log files');
    const file = (label, text) => page.getByLabel(label + ' file').setInputFiles({
      name: label + '.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
    await file('Contacts', 'Source,UserID,SyncID,FirstName,CategoryID,Other\nold,007,001,Robin,grp,Private value');
    await file('Categories', 'Source,UserID,SyncID,Name\nold,007,grp,Home');
    await file('Activities', 'Source,UserID,SyncID,ClientID,Description,Duration,Date,BellTime,s10\nold,007,a1,001,Call back,7,2026-12-12 01:15:00,2026-12-14 12:05:00,Unit 1');
    await file('Settings', 'Source,UserID,s10,sn10\nold,007,0,Unit number');
    await page.getByLabel('Times without an offset are UTC').check();
    await click(page, 'Compare account');
    await page.getByText(/Only in the source copy · Other/).waitFor();
    await click(page, 'Save for later');
    await page.getByRole('button', { name: 'Contact log files', exact: true }).waitFor();
    await mobile.close();
    page = await sign();
    await click(page, 'Import from a file');
    await click(page, 'Saved imports');
    await page.getByText('Contact log · old · 007', { exact: true }).waitFor();
    await page.getByText(/Contacts\.csv · Activities\.csv/).waitFor();
    await click(page, 'Review saved import');
    await click(page, 'Resume and compare');
    await page.getByLabel(/I understand what/).check();
    await click(page, 'Approve import');
    await page.getByText(/Confirm the changes to shared settings/).waitFor();
    await page.getByLabel(/Apply these category/).check();
    await page.getByLabel(/Keep a private copy/).check();
    await click(page, 'Approve import');
    await page.getByText('Import finished', { exact: true }).waitFor();
    await click(page, 'Save and close');
    await page.getByRole('button', { name: 'Contact log files', exact: true }).waitFor();
    await click(page, 'Saved imports');
    await fits(page, 'private import history');
    await click(page, 'View report');
    const href = text => page.getByRole('link', { name: text, exact: true }).getAttribute('href');
    const source = await href('Download source copy'), report = await href('Download loss report');
    const status = (where, link) => where.evaluate(async url => (await fetch(url)).status, link);
    assert.equal(await status(second, source), 403);
    assert.equal(await status(second, report), 403);
    assert.equal(await status(page, source), 200);
    const text = await page.evaluate(async url => (await fetch(url)).text(), report);
    assert.match(text, /Source only · Other · 1 non-empty cell\r/);
    assert.doesNotMatch(text, /Private value/);
    page.once('dialog', prompt => prompt.accept());
    await click(page, 'Remove source copy only');
    await page.getByText(/Report only/).waitFor();
    assert.equal(await status(page, source), 403);
    assert.equal(await status(page, report), 200);
    const answer = await second.evaluate(async layout => (await (await fetch('/api/run', { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ layout, recipe: 'read-customer-desk', reads: true }) })).json()).answer, kit.layout);
    assert.equal(answer.clients.length, 1);
    assert.equal(answer.clients[0].category, 'Home');
    assert.equal(answer.clients[0].external_account_id, '007');
    assert.equal(answer.items.length, 1);
    assert.equal(answer.items[0].client, answer.clients[0].id);
    assert.equal(answer.items[0].duration, 7);
    assert.equal(answer.items[0].bell, '2026-12-14T12:05:00.000Z');
    assert.equal(JSON.parse(answer.items[0].details).values.s10, 'Unit 1');
    assert.equal(JSON.parse(answer.preferences.details).fields.find(f => f.id === 's10').enabled, false);
    assert.deepEqual(mobile.problems, []);
  } catch (error) {
    if (mobile.page && !mobile.page.isClosed()) console.error(mobile.problems, (await mobile.page.textContent('body')).slice(-1500));
    throw error;
  } finally { await mobile.end(); await other.end(); await shop.stop(); }
});

it('brings in a service business from its client and visit reports with an optional second comparison on a phone', { timeout: 140_000 }, async () => {
  const people = { Manager: kit.jobs[0].recipes, Board: kit.keys.screens };
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people }, { industry: kit.id });
  const mobile = makeDevice({ more: { timezoneId: 'America/Toronto' } });
  try {
    for (const name of Object.keys(people)) await shop.floor.allowAhead(name);
    const page = await signIn(mobile, shop.staff, shop.floor.people.Manager.key, { name: 'Manager' });
    const input = (label, name, text) => page.getByLabel(label, { exact: true }).setInputFiles({
      name, mimeType: 'text/csv', buffer: Buffer.from(text) });
    await click(page, 'Import from a file');
    await click(page, 'OnePageCRM');
    const dialog = page.getByRole('dialog', { name: 'Migration assistant' });
    assert.equal(await dialog.locator('input[type=file]').count(), 1);
    await input('Contacts or ZIP', 'onepagecrm_contacts.csv', 'Contact ID,First name,Notes,Call notes\n001,Lee,Asked about a visit,Confirmed');
    await click(page, 'Prepare comparison');
    await page.getByText(/Linked activities · 2 · With dates · 0/).waitFor();
    page.once('dialog', prompt => prompt.accept());
    await click(page, 'Cancel import');
    await click(page, 'Jobber');
    await input('Clients or ZIP', 'Clients.csv', [
      'J-ID,First name,Email,Main Phone,Property Street 1,Property City',
      '023_11,Robin,robin@example.org,555-0143,1 King St,Toronto',
      '023_12,Robin,robin@example.org,555-0143,2 Queen St,Toronto',
    ].join('\n'));
    await input('Visits (optional)', 'Visits.csv', [
      'Job #,Date,Visit title,Client email,Client phone,Visit completed,Time tracked',
      '705,2026-10-15,Repaired pump,robin@example.org,5550143,Yes,1:05',
      '706,2026-10-17,Return visit,robin@example.org,5550143,No,',
    ].join('\n'));
    await click(page, 'Prepare comparison');
    await page.getByText(/Visits · 0 of 2/).waitFor();
    await click(page, 'Compare with additional matching');
    await page.getByText(/Visits · 1 of 2/).waitFor();
    await page.getByText('Review matched IDs').click();
    await page.getByText('job-705@2026-10-15 → 023').waitFor();
    await fits(page, 'visit matching');
    await page.getByLabel(/I understand what/).check();
    await click(page, 'Approve import');
    await page.getByText('Import finished', { exact: true }).waitFor();
    const answer = await page.evaluate(async layout => (await (await fetch('/api/run', { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ layout, recipe: 'read-customer-desk', reads: true }) })).json()).answer, kit.layout);
    assert.equal(answer.clients.length, 1);
    assert.equal(answer.clients[0].external_id, '023');
    assert.equal(JSON.parse(answer.clients[0].details).sites.length, 2);
    assert.equal(answer.items.length, 1);
    assert.equal(answer.items[0].subject, 'Repaired pump');
    assert.equal(answer.items[0].duration, 65);
    assert.equal(answer.items[0].client, answer.clients[0].id);
    assert.deepEqual(mobile.problems, []);
  } catch (error) {
    if (mobile.page && !mobile.page.isClosed()) console.error(mobile.problems, (await mobile.page.textContent('body')).slice(-1600));
    throw error;
  } finally { await mobile.end(); await shop.stop(); }
});
