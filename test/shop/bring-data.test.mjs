import assert from 'node:assert/strict';
import { it } from 'node:test';
import { leavePass } from '../../app/server/pass.mjs';
import { start } from '../helpers/setup.mjs';
import { fits, makeDevice } from '../helpers/browser.mjs';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const csv = async (page, rows) => {
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), click(page, 'Choose file')]);
  await picker.setFiles({ name: 'staff.csv', mimeType: 'text/csv', buffer: Buffer.from(rows) });
  await page.locator('dialog').getByText('staff.csv', { exact: true }).waitFor();
};
const report = async (page) => decodeURIComponent((await page.getByRole('link', { name: 'Download row report' }).getAttribute('href')).split(',')[1]);
async function setup(t, industry, device) {
  const at = await start({ config: { industry, people: [] } });
  t.after(async () => { await device.end(); await at.end(); });
  const page = await device.open(leavePass(at.folder, at.port).link);
  page.setDefaultTimeout(6500);
  await click(page, 'Bring your data');
  return { at, page };
}

it('matches owner columns locally, distinguishes conflicts from clean matches and sends only selected rows', async t => {
  const device = makeDevice({ engine: 'webkit' });
  const { at, page } = await setup(t, 'queue-desk', device);
  const box = page.locator('dialog.sheet');
  const records = at.owner.records;
  records['queue-desk/queue/general'] = { name: 'General', status: 'open', code: 'A' };
  at.owner.onRun = (recipe, values) => {
    if (recipe === 'add-queue-service') records['queue-desk/queue/' + values.queue_id] = { name: values.name, code: values.code, status: 'open' };
  };
  const sent = [];
  page.on('request', req => { if (/start-(preview|save)$/.test(req.url())) sent.push(req.postData()); });
  await fits(page, 'migration guide', 'dialog *');
  await click(page, 'Choose service lines');
  await csv(page, 'Department,Prefix,Pay\nGeneral,a,secret\nSupport,A,secret\nPickup,B,secret\nDelivery,b,secret\nOther,C,secret');
  await box.getByLabel('Name', { exact: true }).selectOption('0');
  await box.getByLabel('Code', { exact: true }).selectOption('0');
  await box.getByText(/only once/).waitFor();
  await box.getByLabel('Code', { exact: true }).selectOption('1');
  await box.getByText('These columns will be skipped · Pay').waitFor();
  assert.equal(await box.locator('input[type=checkbox]:enabled').count(), 1);
  assert.equal(await box.locator('input:checked').count(), 0);
  assert.deepEqual((await report(page)).split('\r\n').slice(1), ['1,Repeated in file', '2,Repeated in file', '3,Repeated in file', '4,Repeated in file', '5,New']);
  await csv(page, 'Name,Code,Pay\nGeneral,A,secret\nGeneral service,B,secret\nOther,C,secret\nDeliveries,D,secret');
  await box.getByText('Already matches · Already open with these settings.').waitFor();
  await box.getByLabel('Show rows').selectOption('add');
  await box.locator('label', { hasText: 'Other' }).getByRole('checkbox').check();
  await fits(page, 'mapped preview', 'dialog *');
  await click(page, 'Save selected');
  await box.getByText(/1 of 1 selected rows verified/).waitFor();
  assert.ok(sent.length >= 4 && !sent.join('').includes('secret'));
  assert.match(await report(page), /1,Already matches\r\n2,Not selected\r\n3,Verified\r\n4,Not selected/);
  assert.deepEqual(Object.keys(records).filter(k => k.includes('/queue/')).sort(), ['queue-desk/queue/general', 'queue-desk/queue/other']);
  await fits(page, 'verified rows', 'dialog *');
  await click(page, 'Done');
  assert.deepEqual(device.problems, []);
});

it('stops after a lost reply, checks what actually saved and resumes from the same file without issuing staff access', async t => {
  const device = makeDevice({ size: 'desk' });
  const { at, page } = await setup(t, 'customer-desk', device);
  const box = page.locator('dialog.sheet');
  const href = await box.getByRole('link', { name: 'Open contacts and history' }).getAttribute('href');
  assert.equal(href, '/#/customer-desk/office?bring=1');
  const data = 'Employee number,Name,Role\n001,Sam,Office\n002,Sam,Manager\n003,Robin,Office';
  const choose = async () => { await click(page, 'Choose staff'); await csv(page, data); };
  await choose();
  await click(page, 'Select available');
  let writes = 0;
  await page.route('**/api/setup/start-save', async route => {
    const response = await route.fetch();
    if (++writes === 2) return route.fulfill({ json: { ok: false, why: 'silent' } });
    await route.fulfill({ response });
  });
  await click(page, 'Save selected');
  await box.getByText(/2 of 3 selected rows verified/).waitFor();
  assert.match(await report(page), /1,Verified\r\n2,Verified\r\n3,Not attempted/);
  assert.equal(writes, 2);
  await click(page, 'Check again');
  await box.getByText(/2 of 3 selected rows verified/).waitFor();
  assert.equal(writes, 2);
  await click(page, 'Done');
  await page.reload();
  await click(page, 'Bring your data');
  await choose();
  await box.getByText(/2 skipped/).waitFor();
  await box.locator('input[type=checkbox]:enabled').check();
  await click(page, 'Save selected');
  await box.getByText(/1 of 1 selected rows verified/).waitFor();
  assert.equal(writes, 3);
  assert.deepEqual(at.settings.current.team.map(p => p.code), ['001', '002', '003']);
  assert.deepEqual(at.settings.current.people, []);
  assert.deepEqual(device.problems, []);
});
