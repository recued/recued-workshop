import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readKits } from '../../../app/server/kits.mjs';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

const kit = (await readKits()).find(k => k.id === 'customer-desk');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const label = (page, name) => page.getByLabel(name, { exact: true });

it('a phone finds a contact beyond page one, filters, returns, and records a call without reading the whole office book', { timeout: 150_000 }, async () => {
  const people = { Manager: kit.jobs[0].recipes, Field: kit.jobs[2].recipes, Board: kit.keys.screens };
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people }, { industry: kit.id });
  const phone = makeDevice(), worker = makeDevice();
  try {
    for (const name of Object.keys(people)) await shop.floor.allowAhead(name);
    const page = await signIn(phone, shop.staff, shop.floor.people.Manager.key, { name: 'Manager' });
    await page.getByText('Start with a customer').waitFor();
    for (let start = 1; start < 75; start += 25) {
      const rows = Array.from({ length: 25 }, (_, index) => {
        const n = start + index;
        return { id: 'client-' + n, tap: 'import-' + n, name: 'Customer ' + n, category: n > 70 ? 'South' : 'North', email: 'person' + n + '@example.org', mobile: '',
          external_source: 'vendor', external_account_id: '01', external_id: 'a' + n, details: '{}' };
      });
      const result = await page.evaluate(async body => (await fetch('/api/run', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      })).json(), { layout: kit.layout, recipe: 'migrate-desk-contacts', args: { rows } });
      assert.equal(result.answer?.count, 25, JSON.stringify(result));
    }
    const requests = [];
    page.on('request', r => {
      if (r.method() === 'POST' && /\/api\/(run|register\/search)$/.test(r.url())) requests.push(r.postDataJSON());
    });
    await page.reload();
    await page.getByRole('button', { name: /75.*Contacts/ }).waitFor();
    await click(page, 'Contacts');
    await page.getByText('1–60 of 75').waitFor();
    await fits(page, 'contact page');
    await click(page, 'Next page');
    await page.getByText('Customer 74', { exact: true }).click();
    await page.getByText('Timeline', { exact: true }).waitFor();
    await click(page, 'Back');
    await page.getByText('61–75 of 75').waitFor();
    await click(page, 'Filters');
    await label(page, 'Category').selectOption('South');
    await click(page, 'Apply');
    await page.getByText('5 records', { exact: true }).waitFor();
    await label(page, 'Search').fill('person75@');
    await page.getByText('1 record', { exact: true }).waitFor();
    assert.equal(await label(page, 'Search').inputValue(), 'person75@');
    await click(page, 'Activity');
    await click(page, 'Log activity');
    await label(page, 'Find a contact').fill('person73@');
    await label(page, 'Contact').selectOption('client-73');
    await label(page, 'Summary').fill('Call from the road');
    await click(page, 'Save activity');
    await click(page, 'Contact history');
    await page.getByText('Customer 73', { exact: true }).first().waitFor();
    await page.getByText('Call from the road', { exact: true }).waitFor();
    assert.ok(requests.some(r => r.page?.filters?.q === 'person75@' && r.page.filters.category === 'South'));
    assert.ok(!requests.some(r => r.action === 'all' || r.recipe === 'read-customer-desk'));
    const field = await signIn(worker, shop.staff, shop.floor.people.Field.key, { name: 'Worker' });
    const denied = await field.evaluate(async layout => (await fetch('/api/register/search', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ layout, page: { tab: 'Contacts' } }),
    })).status, kit.layout);
    assert.ok([403, 404].includes(denied));
    assert.deepEqual(phone.problems, []);
  } catch (error) {
    if (phone.page && !phone.page.isClosed()) console.error(phone.problems, (await phone.page.textContent('body')).slice(-1000));
    throw error;
  } finally { await phone.end(); await worker.end(); await shop.stop(); }
});
