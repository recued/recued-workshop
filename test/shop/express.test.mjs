import { it } from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../helpers/setup.mjs';
import { fits, makeDevice } from '../helpers/browser.mjs';
import { styleCard } from '../../shared/sample/choices.js';

async function open(t, size = 'desk') {
  const at = await start(), device = makeDevice({ size });
  t.after(async () => { await device.end(); await at.end(); assert.deepEqual(device.problems, []); });
  const page = await device.open(at.link());
  page.setDefaultTimeout(7000);
  const press = name => page.getByRole('button', { name, exact: true }).click();
  const see = text => page.getByText(text).first().waitFor();
  return { at, page, press, see };
}

it('makes the sample handoff optional, checks access and installs the team plan without fictional work or phone access', async t => {
  const { at, page, press, see } = await open(t);
  await press('Explore a sample business');
  await page.getByRole('button', { name: /Customer Desk/ }).first().click();
  await press('Add a customer');
  await page.getByLabel('Customer name').fill('Practice Stranger');
  await press('Save customer');
  await press('Start my business');
  const style = page.getByLabel(/Keep this name/);
  assert.equal(await style.isChecked(), false);
  assert.ok(await page.getByLabel('My team').isChecked());
  await style.check();
  assert.equal(at.asked, 0);
  for (const name of ['Continue to Recued', 'Check Recued', 'Review installation']) await press(name);
  await see('Installation checks passed');
  assert.deepEqual(at.names(), []);
  await press('Install Customer Desk');
  await see(/First day with my team · 0 of 4/);
  const setup = at.settings.current;
  assert.equal(setup.pendingLook.name, 'Maple Home Services');
  assert.deepEqual(setup.startPlan, { preset: 'service', options: [] });
  assert.equal(setup.people.length, 1);
  assert.equal(setup.staff_listen.host, '127.0.0.1');
  assert.doesNotMatch(JSON.stringify(setup), /Practice Stranger/);
});

it('refuses extra fields and drops the style when changing apps, with personal and import choices on a phone', async t => {
  const { at, page, press, see } = await open(t, 'phone');
  await page.getByText('Open demo style', { exact: true }).click();
  const file = styleCard({ id: 'customer-desk', name: 'My demo', accent: '#114488' });
  const upload = contents => page.getByLabel(/Preview a saved demo/).setInputFiles({
    name: 'workshop-style.json', mimeType: 'application/json', buffer: Buffer.from(contents),
  });
  await upload(JSON.stringify({ ...JSON.parse(file), network: 'all' }));
  await see(/Choose a Workshop style file/);
  await upload(file);
  await see('My demo');
  await page.getByLabel(/Keep this name/).check();
  await page.getByLabel('Which app?').selectOption('queue-desk');
  assert.equal(await page.getByLabel(/Keep this name/).count(), 0);
  await press('Back');
  await press('Bring my existing data');
  const app = page.getByLabel('Which app?');
  assert.equal(await app.locator('[value="marketing-desk"]').count(), 0);
  await app.selectOption('customer-desk');
  assert.ok(await page.getByLabel('Just me').isChecked());
  await fits(page, 'personal setup');
  assert.equal(at.asked, 0);
  await press('Continue to Recued');
  await press('Check Recued');
  await see('Personal Contact Log');
  await see(/Preview a small file/);
  await press('Change preferences');
  assert.ok(await page.getByLabel('This computer only').isChecked());
  assert.equal(await page.getByLabel('Customize the name and appearance').isChecked(), false);
  assert.equal(at.settings.current, null);
});
