import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { makeDoor } from '../../../app/server/door.mjs';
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
    // An import of 75 contacts, as the app hands it to Recued.
    const { key } = shop.floor.people.Manager, door = makeDoor({ url: shop.floor.recued }), { tools } = await door.tools(key);
    const rows = Array.from({ length: 75 }, (_, i) => i + 1).map(n => ({ id: 'client-' + n, tap: 'import-' + n, name: 'Customer ' + n,
      category: n > 70 ? 'South' : 'North', email: 'person' + n + '@example.org', mobile: '',
      external_source: 'vendor', external_account_id: '01', external_id: 'a' + n, archived: false, details: '{}' }));
    const { answer: { ref } } = await door.run(key, tools.get('import-desk-contacts'), { rows, list: 'address-book', last: true });
    const until = async (phase, tries = 100) => {
      const { answer } = await door.follow(key, ref);
      if (answer.phase === phase) return answer;
      assert.ok(tries > 0, JSON.stringify(answer));
      await delay(100);
      return until(phase, tries - 1);
    };
    const { review } = await until('review');
    const yes = await door.run(key, tools.get('save-desk-import'), { import_id: ref, review_id: review.review_id });
    assert.equal(yes.ok, true, JSON.stringify(yes));
    assert.equal((await until('finished')).saved, 75);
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
