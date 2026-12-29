/** Run the personnel workflow before an event, even when the local scanner is off. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readKits } from '../../../app/server/kits.mjs';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { makePerson } from '../../../test/helpers/person.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

it('syncs reviewed changes, keeps departures separate and returns without a headshot or account', { timeout: 240_000 }, async () => {
  const kit = (await readKits()).find((k) => k.id === 'event-photos');
  const people = { Desk: kit.jobs[0].recipes, Cam: kit.jobs[1].recipes, Board: kit.keys.screens, Page: kit.keys.customers };
  const device = makeDevice({ size: 'desk' });
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people });
  try {
    for (const name of Object.keys(people)) await shop.floor.allowAhead(name);
    const desk = await makePerson(shop, 'Desk', kit.layout), cam = await makePerson(shop, 'Cam', kit.layout);
    const api = '/api/album?layout=' + kit.layout + '&action=library-';
    const entries = async () => (await desk.post(api + 'directory', {})).profiles;
    assert.equal((await cam.post(api + 'directory', {})).why, 'off');
    assert.equal((await desk.post('/api/run', { layout: kit.layout, recipe: 'add-photo-staff', args: {} })).why, 'off');
    const on = await signIn(device, shop.staff, shop.floor.people.Desk.key, { name: 'Desk' });
    on.setDefaultTimeout(9000);
    const press = (name) => on.getByRole('button', { name, exact: true }).click();
    const yes = () => on.locator('dialog input[required][type=checkbox]').check();
    const wait = (text) => on.getByText(text, { exact: true }).waitFor();
    const csv = async (rows, complete = false) => {
      await press('Sync spreadsheet');
      await on.getByLabel('Staff spreadsheet', { exact: true }).setInputFiles({ name: 'staff.csv', mimeType: 'text/csv',
        buffer: Buffer.from('Employee number,Name,Department,Branch,Payroll\n' + rows) });
      if (complete) await on.getByLabel('This is the complete active staff list.', { exact: false }).check();
      await press('Preview changes');
      await wait('Review spreadsheet changes');
      await wait('These columns will be skipped · Payroll');
    };
    await press('Staff Directory');
    await csv('001,Sam Rivera,Events,North\n002,Alex Chen,Front desk,West');
    await press('Select new employee group');
    await yes();
    await press('Apply selected changes');
    await wait('2 of 2 staff changes saved.');
    await wait('Verified · 2');
    await press('Back to directory');
    await wait('Sam Rivera');
    await fits(on, 'Directory before the first event');
    await on.getByLabel('Branches', { exact: true }).selectOption('West');
    assert.equal(await on.getByText('Sam Rivera').count(), 0);
    await csv('001,Sam Rivera,Events,East\n003,Robin Chen,Sales,South', true);
    await wait('Possible departure · 1');
    await fits(on, 'Sync and review departures');
    await on.getByLabel('Select Sam Rivera · 001').check();
    await yes();
    await press('Apply selected changes');
    await wait('1 of 1 staff changes saved.');
    const report = await on.getByRole('link', { name: 'Download row report' }).getAttribute('href');
    assert.equal(decodeURIComponent(report.split(',')[1]), 'Data row,Result\r\n1,Verified\r\n2,Not selected');
    const saved = await entries();
    assert.equal(saved.length, 2);
    assert.equal(saved.find((p) => p.code === '001').branch, 'East');
    assert.ok(!saved.find((p) => p.code === '002').left);
    await press('Review departure');
    await wait('3. Workshop access');
    await fits(on, 'Departure');
    await yes();
    await press('Confirm departure');
    await press('View former staff');
    await press('Manage Alex Chen · 002');
    await press('Reactivate employee');
    await fits(on, 'Return to staff');
    await yes();
    await press('Reactivate employee');
    await wait('Staff details saved.');
    const returned = (await entries()).find((p) => p.code === '002');
    assert.ok(!returned.left && !returned.photo && !returned.linked);
    assert.equal(returned.id, saved.find((p) => p.code === '002').id);
    assert.deepEqual(device.problems, []);
  } catch (err) {
    if (device.page) console.error(device.problems, (await device.page.locator('body').innerText()).slice(-1800));
    throw err;
  } finally { await device.end(); await shop.stop(); }
});
