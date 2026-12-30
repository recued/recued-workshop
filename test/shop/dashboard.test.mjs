import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { it } from 'node:test';
import { shiftFile } from '../../app/server/operations.mjs';
import { kits, start } from '../helpers/setup.mjs';
import { fits, makeDevice } from '../helpers/browser.mjs';

it('shows the owner where to follow up, removes cleared work on refresh and keeps the report usable offline', async t => {
  const kit = kits.find(k => k.id === 'queue-desk');
  let status = 'ok', rows = [];
  const at = await start({ config: { industry: kit.id, people: [] }, shop: () => ({
    status: () => ({ recued: status }), layouts: () => new Map([[kit.layout, { layout: kit.pack.layout }]]),
    readBoard: async () => ({ rows }),
  }) });
  const device = makeDevice({ engine: 'webkit' });
  t.after(async () => { await device.end(); await at.end(); });
  const yesterday = new Date(at.time);
  yesterday.setDate(yesterday.getDate() - 1);
  rows = Array.from({ length: 4 }, (_, i) => ({ number: 'A-' + i, stage: 'waiting',
    since: at.time - (i < 2 ? 23 : 4) * 60000 }));
  rows.push({ number: 'A-5', stage: 'skipped', since: at.time - 60000 });
  const events = Array.from({ length: 30 }, (_, i) => ({ at: i < 16 ? at.time : yesterday.valueOf(),
    who: 'Private staff name', what: ['Gave a number', 'Called next', 'Finished service'][i % 3] }));
  const note = { id: 'one', note: 'Private note', at: at.time };
  const save = () => writeFile(shiftFile(at.folder, at.settings.current), JSON.stringify({
    'line/': { source: 'line', notes: [note], events, rules: [] },
  }));
  await save();
  const page = await device.open(at.link());
  page.setDefaultTimeout(12000);
  await page.getByRole('button', { name: 'Owner dashboard', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'Owner dashboard' });
  const press = name => box.getByRole('button', { name, exact: true }).click();
  await box.getByText('Waiting 20 minutes or more · 2').waitFor();
  await box.getByText('Set aside · 1').waitFor();
  await box.getByText('1 open handover').waitFor();
  assert.doesNotMatch(await box.innerText(), /Private/);
  assert.equal(await box.getByRole('row', { name: 'Total recorded 16 14' }).count(), 1);
  const steps = box.locator('section').filter({ has: page.getByRole('heading', { name: 'Suggested next steps' }) });
  assert.equal(await steps.getByRole('link', { name: 'View service line' }).getAttribute('href'), '/#/queue-desk/line?overview=');
  await fits(page, 'owner dashboard', 'dialog *');
  note.done = 'Someone'; await save();
  rows = [];
  await press('Refresh');
  await box.getByText('1 of 1', { exact: true }).waitFor();
  assert.doesNotMatch(await box.innerText(), /longest waits|open handover/);
  status = 'silent';
  await press('Refresh');
  await box.getByText('Live work is unavailable').waitFor();
  assert.equal(await box.getByRole('row', { name: 'Total recorded 16 14' }).count(), 1);
  assert.equal(await box.getByRole('link', { name: 'View service line' }).count(), 1);
  await press('Review business health');
  await page.locator('details[open]').filter({ hasText: 'Business health and backups' }).first().waitFor();
  assert.deepEqual(device.problems, []);
});
