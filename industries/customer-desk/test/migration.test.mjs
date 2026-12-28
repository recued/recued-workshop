import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readKits } from '../../../app/server/kits.mjs';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

const kit = (await readKits()).find(k => k.id === 'customer-desk');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
it('shows loss before approval, finishes after the phone closes and keeps the source private', { timeout: 180_000 }, async () => {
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
    await click(page, 'More'); await click(page, 'Migration assistant'); await click(page, 'Vendor files');
    await page.getByLabel('Source account ID').fill('123');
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
    assert.equal((await read()).clients.length, 0);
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
    assert.equal(state.clients.length, 2);
    const note = state.items.find(r => r.external_id === 'n1');
    assert.equal(note.client, state.clients.find(r => r.external_id === '001').id);
    assert.equal(note.subject, 'Waiting');
    assert.equal(note.when_at, '2026-12-15T18:00:00.000Z');
    assert.equal(state.items.find(r => r.external_id === 'n3').when_at, null);
    assert.ok(!JSON.stringify(state).includes('Original'));
    await fits(page, "Migration assistant");
    assert.deepEqual(mobile.problems, []);
  } catch (error) {
    if (mobile.page && !mobile.page.isClosed()) console.error(mobile.problems, (await mobile.page.textContent('body')).slice(-1550));
    throw error;
  } finally { await mobile.end(); await office.end(); await shop.stop(); }
});
