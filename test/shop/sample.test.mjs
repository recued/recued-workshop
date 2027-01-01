import { it } from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../helpers/setup.mjs';
import { leavePass } from '../../app/server/pass.mjs';
import { fits, makeDevice } from '../helpers/browser.mjs';

async function open(t) {
  const server = await start({ local: null }), device = makeDevice({ size: 'desk' });
  t.after(async () => { await device.end(); await server.end(); });
  const page = await device.open(leavePass(server.folder, server.port).link);
  page.setDefaultTimeout(5000);
  const press = async name => {
    if (['Reset sample data', 'Start over completely'].includes(name)) await box.getByText('Reset options').click();
    await page.getByRole('button', { name, exact: true }).first().click();
  };
  await press('Explore a sample business');
  const requests = [];
  page.on('request', req => { if (req.method() !== 'GET' || !req.url().includes('/practice-')) requests.push(req.url()); });
  const box = page.getByRole('dialog', { name: 'Sample business' });
  const choose = name => box.getByRole('button', { name: new RegExp(name) }).first().click();
  const see = value => box.getByText(value, { exact: true }).first().waitFor();
  const isolated = () => {
    assert.deepEqual(requests, []);
    assert.deepEqual(device.problems, []);
    assert.equal(server.owner.lines(), 0);
  };
  return { page, press, box, see, choose, isolated };
}

it('rehearses a linked sale, role changes, both resets and exit without touching a real business', async t => {
  const { page, press, see, box, isolated } = await open(t);
  await fits(page, 'Sample businesses', '.lab *');
  await press('Start with a prospect');
  await box.getByLabel('View as').selectOption({ label: 'Reader' });
  assert.equal(await box.getByRole('button', { name: /^Keep / }).count(), 0);
  await box.getByLabel('View as').selectOption({ label: 'Reviewer' });
  for (const name of ['Keep Birch Design', 'Hand off to office', 'Review in Customer Desk', 'Accept prospect']) await press(name);
  await box.getByLabel('What did you discuss?').fill('Practice requirements');
  for (const name of ['Log conversation', 'Record trial', 'Record conversion', 'Prepare quotation']) await press(name);
  await box.getByLabel('Price in CAD').fill('205.40');
  for (const name of ['Create sample quotation', 'View as customer', 'Approve quotation', 'Return to office', 'Assign to Alex',
    'View as Alex', 'Start job', 'Complete job', 'Return to office', 'Issue sample invoice', 'Record sample payment',
    'Sample manager']) await press(name);
  await see('CA$205.40');
  await fits(page, 'Sample manager', '.lab *');
  await press('Customize');
  await box.getByLabel('Business name').fill('Red Pine');
  await press('Apply to sample');
  await press('Reset sample data');
  await press('Cancel');
  await see('CA$205.40');
  await press('Reset sample data');
  await press('Restore sample records');
  await see('Red Pine');
  await press('Sample manager');
  await see('CA$0.00');
  await box.getByText('Reset options').click();
  await page.keyboard.press('Escape');
  assert.ok(await box.isVisible());
  assert.equal(await box.getByRole('button', { name: 'Start over completely' }).count(), 0);
  await press('Start over completely');
  await press('Restore all defaults');
  await see('Maple Home Services');
  await press('Exit sample');
  await press('Explore a sample business');
  await see('What would you like to try?');
  isolated();
});

it('lets visitors try a gallery, a busy service line and a driver decision in separate practice views', async t => {
  const { page, press, box, see, choose, isolated } = await open(t);
  await choose('Event Photos');
  await box.getByLabel('Include portrait').check();
  await press('Approve sample gallery');
  await press('View as guest');
  assert.equal(await box.getByRole('img').count(), 1);
  await press('Switch business');
  await choose('Queue Desk');
  await press('Give a number');
  await press('Call A-7');
  await press('View wall screen');
  await see('Counter 1');
  assert.equal(await box.getByText('Give a number').count(), 0);
  await press('Switch business');
  await choose('Auto Repair');
  await fits(page, 'Sample garage', '.lab *');
  await press('View as driver');
  await press('Approve repair');
  await see('Approved');
  await press('Return to front desk');
  await press('Complete repair');
  await box.getByText(/Morgan Chen.*Complete/).first().waitFor();
  isolated();
});

it('opens a personalized task, resets its records and keeps a solo plan when moving to setup', async t => {
  const { page, press, box, see, isolated } = await open(t);
  await press('Try my business');
  await box.getByLabel('What do you do?').selectOption('contacts');
  await box.getByLabel('How many people').selectOption('solo');
  await box.getByLabel('What should we try').selectOption('1');
  await fits(page, 'Personal example', '.lab *');
  await press('Build my example');
  await see('Alder Consulting');
  await press('Accept prospect');
  await see('Client');
  await press('Reset sample data');
  await press('Restore sample records');
  await press('Contacts');
  await see('Customers · 8');
  isolated();
  await press('Start my business');
  assert.ok(await page.getByLabel('Just me').isChecked());
  await page.getByText('Sales Office', { exact: true }).waitFor();
});
