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
  await press('Customize');
  await page.getByLabel('Customize a service and form').check();
  await page.getByLabel('Form title').fill('Maintenance request');
  await page.getByLabel('Workflow').selectOption('review');
  await press('Apply to sample');
  await press('Try Maintenance request');
  await page.getByLabel('Household', { exact: true }).fill('Private practice household');
  await page.getByLabel('What do you need?', { exact: true }).fill('Private practice response');
  await press('Save sample request');
  await press('Approve request');
  await see(/Private practice household · Complete/);
  await press('Back to work');
  await press('Service menu');
  await page.getByLabel('Service name', { exact: true }).fill('Home care');
  await page.getByLabel('Minutes', { exact: true }).fill('90');
  await page.getByLabel('Price in CAD').fill('100');
  await page.getByLabel('Tax %').fill('5');
  await press('Review totals');
  await see(/Total CA\$105.00/);
  await press('Save menu and return');
  await press('Start my business');
  const rates = page.getByLabel(/Keep this service menu/);
  assert.equal(await rates.isChecked(), false);
  await rates.check();
  const form = page.getByLabel(/Keep this form/);
  assert.equal(await form.isChecked(), false);
  await form.check();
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
  assert.equal(setup.installedAt, at.time);
  assert.equal(setup.pendingLook.name, 'Maple Home Services');
  assert.deepEqual(setup.startPlan, { preset: 'service', options: [] });
  assert.equal(setup.people.length, 1);
  assert.equal(setup.staff_listen.host, '127.0.0.1');
  assert.deepEqual(setup.sampleMenu.services, [{ name: 'Home care', price: '100.00', minutes: '90' }]);
  assert.equal(setup.pricing, undefined);
  assert.equal(setup.sampleForm.name, 'Maintenance request');
  assert.equal(setup.sampleForm.workflow, 'review');
  assert.doesNotMatch(JSON.stringify(setup), /Practice Stranger|Private practice/);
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

it('shows only progress in Manager, resumes at the first unfinished task and offers help after completion', async t => {
  const tasks = ['First private step', 'Second private step'].map(text => ({ role: 'owner', text }));
  const at = await start({ config: { industry: 'auto-repair', people: [],
    setupChecklist: { name: 'Private instructions', done: [0], tasks } },
  more: server => ({ apps: { overview: async time => ({
    at: time, zone: 'UTC', apps: [{ id: 'auto-repair', name: 'Auto Repair', current: true, port: 8790, state: 'running',
      report: await server.setup.report(time, null, { manager: true }) }],
  }) } }) });
  const device = makeDevice({ engine: 'webkit' });
  t.after(async () => { await device.end(); await at.end(); assert.deepEqual(device.problems, []); });
  const page = await device.open(at.link());
  page.setDefaultTimeout(6500);
  const press = name => page.getByRole('button', { name, exact: true }).click();
  const see = text => page.getByText(text).first().waitFor();
  const reports = [];
  page.on('response', async r => { if (r.url().endsWith('/api/setup/manager')) reports.push(await r.json()); });
  await press('Workshop Manager');
  await see('1 of 2 tasks done');
  await fits(page, 'First day in Manager');
  assert.equal(reports.length, 1);
  assert.deepEqual(reports[0].apps[0].report.opening, { done: 1, total: 2 });
  assert.doesNotMatch(JSON.stringify(reports), /private step|Private instructions/);
  await press('Hide first-day tips');
  await press('Refresh');
  await press('Show first-day tips');
  await press('Continue setup · Auto Repair');
  const current = page.getByRole('checkbox', { name: /Second private step/ });
  await current.waitFor();
  assert.ok(await current.evaluate(el => el === document.activeElement));
  await current.check();
  await see(/2 of 2 tasks done/);
  await press('Workshop Manager');
  await see('Your apps');
  assert.equal(await page.getByRole('region', { name: 'First day' }).count(), 0);
  await press('Help me');
  await press('Find an app setting');
  await press('Try this app safely');
  const box = page.getByRole('dialog', { name: 'Sample business' });
  await box.getByText(/Westside Garage/).first().waitFor();
  assert.equal(at.asked, 0);
  assert.deepEqual(at.settings.current.setupChecklist.done, [0, 1]);
});
