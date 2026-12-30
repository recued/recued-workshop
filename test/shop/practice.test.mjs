import assert from 'node:assert/strict';
import { it } from 'node:test';
import { leavePass } from '../../app/server/pass.mjs';
import { start } from '../helpers/setup.mjs';
import { fits, makeDevice } from '../helpers/browser.mjs';

it('rehearses the service, contact, event and queue examples before setup without calling Recued or submitting any data', async (t) => {
  const at = await start({ local: null, address: async () => null }), device = makeDevice();
  t.after(async () => { await device.end(); await at.end(); });
  const page = await device.open(leavePass(at.folder, at.port).link);
  await page.locator('.pick-kit').first().waitFor();
  const calls = [];
  page.on('request', (r) => { if (r.method() !== 'GET' || r.url().includes('/api/')) calls.push(r.url()); });
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  const tryIt = async (kit, clicks) => {
    await page.locator('.pick-kit', { hasText: kit }).click();
    for (const label of clicks) await click(label);
  };
  const finish = async (text) => {
    const dialog = page.locator('dialog');
    assert.ok((await dialog.innerText()).includes(text));
    await dialog.getByText('How Recued makes this work').waitFor();
    await fits(page, 'end of practice', 'dialog *');
    await click('Set up my own business');
    await page.locator('h1:focus', { hasText: 'Connect to Recued' }).waitFor();
    await click('Back');
  };
  await tryIt('Auto Repair', ['Try a practice repair', 'Receive the car', 'Record worn brakes', 'Share $280 quotation', 'Switch to driver’s view', 'Approve $280']);
  await finish('$280 agreed');
  await tryIt('Customer Desk', ['Try a practice business', 'Personal Contact Log', 'Log the call', 'Remind me tomorrow']);
  await finish('Tomorrow · Call Robin');
  await tryIt('Customer Desk', ['Try a practice business', 'Sales Office', 'Record $450 offer', 'Mark won']);
  await finish('Won · $450');
  await tryIt('Customer Desk', ['Try a practice business', 'Home Services', 'Assign to Alex', 'Start job', 'Keep working']);
  await finish('Working · Alex');
  await tryIt('Queue Desk', ['Try a practice queue', 'Give A-1', 'Give A-2', 'Call A-1 to Counter 1']);
  await page.getByText('A-1 → Counter 1').waitFor();
  await click('Return to Counter 1'); await click('Set A-1 aside');
  await finish('Waiting · A-2');
  await tryIt('Event Photos', ['Try a practice event', 'Group sample faces', 'Identify as Sam Rivera']);
  await page.getByLabel('Approve portrait').check(); await click('Preview selection');
  await finish('1 approved · 1 held');
  assert.deepEqual(calls, []); assert.equal(at.asked, 0); assert.equal(at.settings.current, null);
  assert.deepEqual(device.problems, []);
});

it('carries only the chosen practice preset into setup and releases the remote owner when leaving before install', async (t) => {
  const at = await start({ local: null }), device = makeDevice({ engine: 'webkit' });
  t.after(async () => { await device.end(); await at.end(); });
  const page = await device.open(at.link());
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  await page.locator('.pick-kit', { hasText: 'Customer Desk' }).click();
  for (const label of ['Try a practice business', 'Home Services', 'Assign to Alex', 'Start job', 'Keep working', 'Set up my own business']) await click(label);
  await page.locator('summary', { hasText: 'Recued runs on another computer' }).click();
  await page.fill('#recued-url', '192.168.1.9:7717'); await page.fill('#recued-code', 'one-use-secret');
  await click('Connect');
  await page.locator('.plan-options').first().waitFor();
  assert.ok(await page.getByLabel('Home Services').isChecked());
  await click('Review installation');
  await fits(page, 'review before remote installation');
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify([sessionStorage, localStorage])), /one-use-secret|192\.168\.1\.9|Alex/);
  assert.equal(at.owner.lines(), 1);
  await click('Close the setup');
  await page.getByRole('heading', { name: 'The setup is closed' }).waitFor();
  assert.equal(at.owner.lines(), 0);
  assert.deepEqual(at.owner.devices(), []);
  assert.equal(at.settings.current, null);
  assert.deepEqual(device.problems, []);
});

it('an existing account stays separate until the owner links it, then leaves with the employee and stays off on return', async (t) => {
  const at = await start({ config: { industry: 'auto-repair', people: [] } }), device = makeDevice();
  t.after(async () => { await device.end(); await at.end(); });
  const owner = await at.open();
  assert.equal((await owner.ask('/person', { name: 'Jo', job: 'mechanic' })).ok, true);
  const account = at.owner.named('Jo');
  const page = await device.open(leavePass(at.folder, at.port).link);
  page.setDefaultTimeout(5000);
  const click = (name, root = page) => root.getByRole('button', { name, exact: true }).click();
  const dialog = page.locator('dialog');
  await click('Import staff');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'team.tsv', mimeType: 'text/tab-separated-values',
    buffer: Buffer.from('Employee number\tName\tRole\n001\tJo\tMechanic') });
  await dialog.locator('input[type=checkbox]').check();
  await click('Save selected'); await click('Done');
  await click('Link existing access');
  await click('Jo', dialog); await click('Link access', dialog);
  await page.getByText('Access linked to Jo').waitFor();
  await fits(page, 'linked staff');
  await click('Mark as left'); await click('Mark as left', dialog);
  await page.getByText('No matching staff.').waitFor();
  assert.equal(account.off, true);
  await page.getByLabel('Show staff').selectOption({ label: 'Former' });
  await click('Welcome back'); await click('Welcome back', dialog);
  await page.getByText('No linked access', { exact: true }).waitFor();
  assert.deepEqual(at.owner.alive(), []);
  assert.deepEqual(device.problems, []);
});
