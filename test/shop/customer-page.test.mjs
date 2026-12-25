/** One app, open by a path and also at its own port. Use the same pages and keys at both. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { makeRecued, startWith } from '../helpers/app.mjs';
import { makeDevice } from '../helpers/browser.mjs';
import { reception } from '../helpers/reception.mjs';

it('the same booking opens through Recued and directly, even when the shop gives out the longer address', async () => {
  const app = await startWith(makeRecued()), front = await reception(app.app.ports.customer), device = makeDevice(); app.config.customer_url = front.url;
  try {
    const page = await device.open(front.url); await page.waitForSelector('.slot'); assert.equal(page.url(), `${front.url}/book`);
    // A booking with an answer still to come is found by its tap, through the page's own POST.
    await page.goto(`${front.url}/book/#t=0123456789abcdef01234567`); await page.waitForSelector('.offer-lines');
    const path = page.url().slice(front.url.length); assert.match(path, /^\/q\/[\w-]{43}$/);
    await page.goto(`${app.customer}/book/`); await page.waitForSelector('.slot');
    await page.goto(app.customer + path); await page.waitForSelector('.offer-lines'); assert.deepEqual(device.problems, []);
  } finally { await device.end(); await front.stop(); await app.stop(); }
});

it('a page in place of an answer from the app offers another try', async () => {
  const app = await startWith(makeRecued()), front = await reception(app.app.ports.customer), device = makeDevice({ engine: 'webkit' });
  try {
    const page = await device.open();
    for (const status of [502, 503]) {
      await page.route('**/book/times', (route) => route.fulfill({ status, contentType: 'text/html', body: '<p>Not now</p>', headers: { 'access-control-allow-origin': '*' } }), { times: 1 });
      await page.goto(`${front.url}/book`); await page.getByRole('button', { name: 'Try again' }).click(); await page.waitForSelector('.slot');
    }
    assert.deepEqual(device.problems, []);
  } finally { await device.end(); await front.stop(); await app.stop(); }
});
