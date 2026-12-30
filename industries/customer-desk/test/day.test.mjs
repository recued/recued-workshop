import assert from 'node:assert/strict';
import { it } from 'node:test';
import sharp from 'sharp';
import { readKits } from '../../../app/server/kits.mjs';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

const kit = (await readKits()).find((k) => k.id === 'customer-desk');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const label = (page, name) => page.getByLabel(name, { exact: true });

it('an office call becomes an assigned job, with live notes, evidence and a handoff on a phone', { timeout: 200_000 }, async () => {
  const people = { Dana: kit.jobs[0].recipes, Alex: kit.jobs[2].recipes, Board: kit.keys.screens };
  const changes = JSON.stringify({ screens: [
    { id: 'office', guidance: { tab: 'Contacts', labels: { mobile: 'Callback number' }, required: ['mobile'] } },
    { id: 'field', guidance: { tab: 'My jobs' } },
  ] });
  const runs = [['change-shop-layout', { layout: kit.layout, action: 'Save a draft', changes }],
    ['change-shop-layout', { layout: kit.layout, action: 'Publish the draft' }]];
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people, runs }, { industry: kit.id });
  const desk = makeDevice({ size: 'desk' }), phone = makeDevice({ engine: 'webkit' });
  try {
    const { floor } = shop;
    for (const name of Object.keys(people)) await floor.allowAhead(name);
    shop.config.people = ['Dana', 'Alex'].map((name, i) => ({ name, job: i ? 'field' : 'manager', contract_id: floor.people[name].contract_id }));
    shop.config.startPlan = { preset: 'service' };
    const page = await signIn(desk, shop.staff, floor.people.Dana.key, { name: 'Dana' });
    const worker = await signIn(phone, shop.staff, floor.people.Alex.key, { name: 'Alex' });
    await worker.getByRole('heading', { name: 'My jobs', exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Contacts', exact: true }).waitFor();
    const jobs = await desk.context.newPage();
    try {
      await jobs.goto(shop.staff + '/#/' + kit.layout + '/office?overview=Jobs');
      await jobs.getByRole('heading', { name: 'Jobs', exact: true }).waitFor({ timeout: 10_000 });
      assert.equal(jobs.url().includes('overview='), false);
      await jobs.reload();
      await jobs.getByRole('heading', { name: 'Contacts', exact: true }).waitFor({ timeout: 10_000 });
    } finally { await jobs.close(); }
    for (const [key, title] of [['terms', 'Business terms'], ['fields', 'Custom fields']]) {
      const tab = await desk.context.newPage();
      try {
        await tab.goto(shop.staff + '/#/' + kit.layout + '/office?customize=' + key);
        await tab.getByRole('dialog', { name: title }).waitFor({ timeout: 10_000 });
        assert.equal(tab.url().includes('customize='), false);
      } finally { await tab.close(); }
    }
    await click(page, 'Add contact');
    await label(page, 'Display name').fill('Robin Tang');
    await click(page, 'Save contact');
    assert.equal(await label(page, 'Callback number').evaluate(el => el.validity.valueMissing), true);
    await label(page, 'Callback number').fill('555 0123');
    await label(page, 'Address').fill('23 Hill Road');
    await page.getByText('Map coordinates', { exact: true }).click();
    await label(page, 'Latitude').fill('45.4');
    await label(page, 'Longitude').fill('-75.7');
    await click(page, 'Save contact');
    await click(page, 'Log activity');
    await label(page, 'Summary').fill('Change filter');
    await label(page, 'Duration in minutes').fill('5');
    await click(page, 'Save activity');
    await click(page, 'Create job');
    assert.equal(await label(page, 'Summary').inputValue(), 'Change filter');
    assert.equal(await label(page, 'Visit address').inputValue(), '23 Hill Road');
    await label(page, 'Assigned to').selectOption({ label: 'Alex' });
    await click(page, 'Save job');
    await worker.getByText('Change filter', { exact: true }).waitFor();
    await click(worker, 'Map');
    await worker.getByTitle('Change filter').click();
    await worker.getByText('Robin Tang', { exact: true }).waitFor();
    const destination = new URL(await worker.getByRole('link', { name: 'Directions' }).getAttribute('href'));
    assert.equal(destination.searchParams.get('destination'), '45.4,-75.7');
    await fits(worker, 'the assigned job');
    assert.equal(await worker.getByText('Contact history').count(), 0);
    await click(worker, 'Accept job');
    await worker.getByText('Accepted by Alex', { exact: true }).waitFor();
    await click(worker, 'Start job');
    await page.getByText('Working', { exact: true }).waitFor();
    await click(worker, 'Add work note');
    await label(worker, 'Work note').fill('Access through side gate.');
    await click(worker, 'Save note');
    await page.getByText('Access through side gate.').waitFor();
    await click(worker, 'Attach a file');
    await label(worker, 'Photo or PDF').setInputFiles({ name: 'filter.jpg', mimeType: 'image/jpeg',
      buffer: await sharp({ create: { width: 640, height: 480, channels: 3, background: '#83bcb8' } }).jpeg().toBuffer() });
    await click(worker, 'Attach file');
    const link = page.getByRole('link', { name: /filter.jpg/ });
    await link.waitFor();
    const url = await link.evaluate((el) => el.href);
    assert.equal((await worker.request.get(url)).status(), 200);
    await click(worker, 'Pause or return');
    await click(worker, 'Waiting for parts');
    await page.getByText('Waiting for parts', { exact: true }).waitFor();
    await click(page, 'Today');
    await click(page, 'Needs attention · 1');
    await page.getByText('Change filter', { exact: true }).waitFor();
    await click(page, 'Today');
    await click(page, 'What changed · 1');
    await page.getByText(/Alex · .*Waiting for parts/).waitFor();
    await click(page, 'Change filter');
    await click(worker, 'Resume job');
    await click(worker, 'Complete job');
    await label(worker, 'Work completed').fill('Filter replaced');
    await click(worker, 'Save and complete');
    await page.getByText('Completed', { exact: true }).waitFor();
    await click(page, 'Edit job');
    await label(page, 'Assigned to').selectOption({ label: 'Dana' });
    await click(page, 'Save changes');
    await worker.getByText('No longer available').waitFor();
    assert.equal((await worker.request.get(url)).status(), 403);
    await click(page, 'Contact history');
    await page.getByText('Timeline', { exact: true }).waitFor();
    await page.getByText(/5 min/).waitFor();
    await fits(page, 'contact timeline');
    const more = async (name) => { await click(page, 'More'); await click(page.locator('dialog'), name); };
    await more('Calendar');
    await page.getByRole('button', { name: /Change filter/ }).waitFor();
    await more('Custom fields');
    await click(page, 'Add field');
    await label(page, 'Field name').fill('Region');
    await click(page, 'Save settings');
    await page.locator('dialog').waitFor({ state: 'detached' });
    await more('Sales');
    await click(page, 'Add sale');
    await label(page, 'Contact').selectOption({ index: 1 });
    await label(page, 'Summary').fill('Annual service');
    await label(page, 'Amount').fill('450');
    await label(page, 'Region').fill('North');
    await click(page, 'Save sale');
    await page.getByText('North', { exact: true }).waitFor();
    await click(page, 'Mark won');
    await page.getByText('Won', { exact: true }).waitFor();
    await more('Reports');
    await page.getByRole('button', { name: 'Won · 1 · 450.00' }).waitFor();
    await more('Import contacts');
    await page.locator('dialog input[type=file]').setInputFiles({ name: 'contacts.csv', mimeType: 'text/csv', buffer: Buffer.from('Source,UserID,SyncID,Name\nold,007,22,Alex Liu') });
    await click(page, 'Import rows');
    await page.locator('dialog').waitFor({ state: 'detached' });
    await click(page, 'Contacts');
    await page.getByText('Alex Liu', { exact: true }).waitFor();
    await label(page, 'Search').fill('Alex');
    await click(page, 'Save view');
    await label(page, 'View name').fill('North contacts');
    await page.getByLabel('Share with the office').check();
    await click(page.locator('dialog'), 'Save view');
    await page.locator('dialog').waitFor({ state: 'detached' });
    await click(page, 'Jobs');
    await more('North contacts · Shared');
    assert.equal(await label(page, 'Search').inputValue(), 'Alex');
    assert.equal(await page.getByText('Robin Tang', { exact: true }).count(), 0);
    await click(worker, 'More');
    assert.equal(await worker.getByText(/North contacts/).count(), 0);
    await click(page, 'Add contact');
    await label(page, 'Display name').fill('Kim Jones');
    await click(page, 'Save draft');
    await page.getByText('Draft saved on this device.').waitFor();
    await page.reload();
    await click(page, 'Resume draft');
    assert.equal(await label(page, 'Display name').inputValue(), 'Kim Jones');
    await label(page, 'Callback number').fill('555 0183');
    await click(page, 'Save contact');
    await page.getByText('Kim Jones', { exact: true }).waitFor();
    await page.locator('button', { hasText: 'Resume draft' }).waitFor({ state: 'detached' });
    assert.deepEqual([...desk.problems, ...phone.problems], []);
  } catch (error) {
    for (const device of [desk, phone]) if (device.page) console.error(device.problems, (await device.page.textContent('body')).slice(-640));
    throw error;
  } finally {
    await Promise.all([desk.end(), phone.end()]);
    await shop.stop();
  }
});

it('brings in a customer and field names, schedules repeat site visits and checks the migration from the office', { timeout: 210_000 }, async () => {
  const people = { Lee: kit.jobs[0].recipes, Sam: kit.jobs[2].recipes, Board: kit.keys.screens };
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people }, { industry: kit.id });
  const desk = makeDevice({ size: 'desk' }), phone = makeDevice();
  try {
    const { floor } = shop;
    for (const name of Object.keys(people)) await floor.allowAhead(name);
    shop.config.people = ['Lee', 'Sam'].map((name, i) => ({ name, job: i ? 'field' : 'manager', contract_id: floor.people[name].contract_id }));
    shop.config.startPlan = { preset: 'service' };
    const page = await signIn(desk, shop.staff, floor.people.Lee.key, { name: 'Lee' });
    const worker = await signIn(phone, shop.staff, floor.people.Sam.key, { name: 'Sam' });
    const dialog = page.locator('dialog[open]').last();
    const more = async (name) => { await click(page, 'More'); await click(dialog, name); };
    const upload = async (name, text, submit) => {
      await more(name);
      await dialog.locator('input[type=file]').setInputFiles({ name: 'legacy.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
      await click(dialog, submit);
      await page.locator('dialog').waitFor({ state: 'detached' });
    };
    await more('Time zone');
    await label(dialog, 'Display times in').selectOption('America/Toronto');
    await click(dialog, 'Save time zone');
    await more('Business terms');
    await label(dialog, 'Dispatch').fill('Daily route');
    await label(dialog, 'Extra activity types, one per line').fill('Maintenance request');
    await click(dialog, 'Add stage');
    await label(dialog, 'Stage name').fill('Booked inspection');
    await label(dialog, 'Counts as').selectOption('Scheduled');
    await click(dialog, 'Save business terms');
    await page.getByRole('button', { name: 'Daily route', exact: true }).waitFor();
    await upload('Import field settings', 's1,sn1,s2,sn2\n1,Filter size,0,Old code', 'Apply field settings');
    await upload('Import contacts', 'Source,UserID,SyncID,Name\nlegacy,09,a1,Jo Smith\nlegacy,09,a2,Extra', 'Import rows');
    await click(page, 'Contacts');
    await page.getByText('Jo Smith', { exact: true }).click();
    await click(page, 'Add location');
    await label(page, 'Location name').fill('West office');
    await label(page, 'Service address').fill('15 Example Road');
    await click(page, 'Add equipment');
    await label(page, 'Equipment name').fill('Boiler');
    await click(page, 'Save location');
    await page.locator('summary', { hasText: 'West office' }).click();
    await click(page, 'Schedule service');
    assert.equal(await label(page, 'Visit address').inputValue(), '15 Example Road');
    assert.equal(await label(page, 'Equipment').locator('option:checked').innerText(), 'Boiler');
    await label(page, 'Summary').fill('Quarterly inspection');
    await label(page, 'Scheduled for').fill('2030-01-31T09:00');
    await label(page, 'Stage').selectOption({ label: 'Booked inspection · Scheduled' });
    await label(page, 'Assigned to').selectOption({ label: 'Sam' });
    await label(page, 'Filter size').fill('10');
    assert.equal(await label(page, 'Old code').count(), 0);
    await label(page, 'Repeat').selectOption('monthly');
    await label(page, 'Service contract (optional)').fill('Quarterly maintenance plan');
    page.once('dialog', (prompt) => prompt.accept());
    await click(page, 'Save job');
    await page.getByText('Booked inspection', { exact: true }).waitFor();
    await more('Service contracts');
    await dialog.getByText('Quarterly maintenance plan', { exact: true }).waitFor();
    await dialog.getByText(/3 of 3 visits/).waitFor();
    await click(dialog, 'View visits');
    await page.getByText('3 records', { exact: true }).waitFor();
    await more('Shift desk');
    await click(dialog, 'Team work');
    await dialog.getByRole('button', { name: /Quarterly inspection.*Sam/ }).first().click();
    await dialog.getByLabel('Hand over to').selectOption({ label: 'Lee' });
    await click(dialog, 'Delegate');
    await dialog.getByRole('button', { name: /Quarterly inspection.*Lee/ }).waitFor();
    await click(dialog, 'Close');
    await click(page, 'Bulk edit');
    await dialog.getByLabel('Select all shown').check();
    await label(dialog, 'Assign to').selectOption({ label: 'Lee' });
    page.once('dialog', (prompt) => prompt.accept());
    await click(dialog, 'Apply changes');
    await page.locator('dialog').waitFor({ state: 'detached' });
    await more('Import history');
    await dialog.getByText(/1 protected/).waitFor();
    page.once('dialog', (prompt) => prompt.accept());
    await click(dialog, 'Undo import');
    await page.locator('dialog').waitFor({ state: 'detached' });
    await click(page, 'Contacts');
    await page.getByText('1 record', { exact: true }).waitFor();
    await page.getByText('Jo Smith', { exact: true }).waitFor();

    // A corrected copy can be imported after undo. Its original key must still work after a merge.
    await upload('Import contacts', 'Source,UserID,SyncID,Name,Mobile\nlegacy,09,a2,Jo Smith,555-0100', 'Import rows');
    await more('Possible duplicates');
    const first = await dialog.getByText(/Jo Smith.*a[12]/).first().textContent();
    await click(dialog, first.includes('a1') ? 'Keep first' : 'Keep second');
    await click(dialog, 'Merge contacts');
    await page.getByRole('button', { name: 'Edit contact' }).waitFor();
    await page.getByText('Call 555-0100', { exact: true }).waitFor();
    await more('Import activities');
    await dialog.getByLabel('Times without an offset are UTC in this file').check();
    await dialog.locator('input[type=file]').setInputFiles({ name: 'calls.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Source,UserID,SyncID,ClientID,Description,Date,s1\nlegacy,09,c1,a2,Original call,2026-07-15 16:00:00,M10') });
    await click(dialog, 'Import rows');
    await page.locator('dialog').waitFor({ state: 'detached' });
    await page.getByText('Original call', { exact: true }).click();
    await page.getByText('M10', { exact: true }).waitFor();
    await click(page, 'Edit activity');
    assert.equal(await label(dialog, 'Date and time').inputValue(), '2026-07-15T12:00');
    await click(dialog, 'Save changes');
    await page.locator('dialog').waitFor({ state: 'detached' });
    await more('Export');
    const [file] = await Promise.all([page.waitForEvent('download'), click(dialog, 'Download')]);
    assert.equal(file.suggestedFilename(), 'register.xlsx');
    assert.equal(await file.failure(), null);
    const refused = await worker.request.post(shop.staff + '/api/register/export', { headers: { origin: shop.staff }, data: { layout: 'customer-desk', sheet: 'all' } });
    assert.equal(refused.status(), 403);
    assert.deepEqual([...desk.problems, ...phone.problems], []);
  } catch (error) {
    if (desk.page) console.error(desk.problems, (await desk.page.textContent('body')).slice(-900));
    throw error;
  } finally {
    await Promise.all([desk.end(), phone.end()]);
    await shop.stop();
  }
});
