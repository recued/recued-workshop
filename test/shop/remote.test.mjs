/** Use the actual Recued HTTPS route with a disposable local certificate, a
 * Workshop install and two browsers. No public DNS, router or live account. */
import assert from 'node:assert/strict';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:https';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { it } from 'node:test';
import { chromium } from 'playwright-core';
import { makeNamed } from '../../app/server/named.mjs';
import { makePricing } from '../../app/server/pricing.mjs';
import { makeDocuments } from '../../app/server/documents.mjs';
import { startApp } from '../../app/server/main.mjs';
import { readConfig } from '../../app/server/config.mjs';
import { BOARD, makeRecued } from '../helpers/app.mjs';
import { makeCertificate } from '../helpers/named.mjs';
import { RECUED } from '../helpers/recued.mjs';
import { reception } from '../helpers/reception.mjs';
import { KIT, endAll, keyOf, start } from '../helpers/setup.mjs';

const source = join(RECUED, 'packages/server-tls/src/staff-program.ts');
const skip = existsSync(source) ? false : 'Recued source predates staff paths';
const host = 'workshop.example.test';

it('pairs a named employee’s phones, uses the same staff app after restart and revokes one phone', { skip, timeout: 120_000 }, async () => {
  const { tsImport } = await import(createRequire(join(RECUED, 'package.json')).resolve('tsx/esm/api'));
  const { withStaffPrograms } = await tsImport(source, { parentURL: import.meta.url, tsconfig: join(RECUED, 'tsconfig.base.json') });
  const cert = makeCertificate(host), recued = makeRecued(), errors = [];
  let binding, app, browser, at, pause = false;
  const tls = createServer(cert, withStaffPrograms({
    target: (name, word) => binding && name === host && word === binding.word ? binding : null,
    isPaused: () => pause,
  }, (_, res) => res.writeHead(404).end(), () => false));
  await new Promise((done) => tls.listen(0, '127.0.0.1', done));
  const public_port = { port: tls.address().port, listening: true };
  const base = `https://${host}:${public_port.port}/staff/repair/`;
  const line = { call: async (method, args) => {
    if (method === 'reception.staff.list') return { programs: binding ? [binding] : [], public_port };
    if (method === 'reception.staff.set') {
      assert.equal(binding, undefined);
      binding = { ...args, secret: randomBytes(32).toString('hex') };
      return { public_port, secret: binding.secret };
    }
    assert.equal(method, 'reception.staff.remove');
    assert.equal(args.id, binding.id);
    binding = undefined;
    return { removed: true };
  } };
  try {
    at = await start({ more: ({ settings }) => ({ named: makeNamed({ settings, pathWord: () => KIT.pathWord, trusts: [cert.cert] }) }),
      shop: () => app?.shop ?? null });
    const connect = at.owner.line;
    at.owner.line = () => {
      const owner = connect();
      return { ...owner, call: async (method, args) => {
        if (method === 'collection.hostname.list') return { hostnames: [{ hostname: host, enabled: true, ownership_status: 'verified', cert_fingerprint: 'ready' }] };
        if (method === 'network.local_urls') return { urls: [] };
        return method.startsWith('reception.staff.') ? line.call(method, args) : owner.call(method, args);
      } };
    };
    await at.installed();
    const pricing = makePricing({ settings: at.settings, kits: [KIT], list: () => [{ id: KIT.id, port: 1 }],
      save: value => Object.assign(at.settings.current, value) });
    at.setup.price = (job, body) => pricing.staff(KIT.id, job, body);
    const documents = makeDocuments({ settings: at.settings, folder: at.folder, pricing, company: { profile: () => null },
      save: value => Object.assign(at.settings.current, value) });
    at.setup.documentFor = (job, body, member) => documents.staff(KIT.id, job, body, member);
    at.setup.documentReview = body => documents.customer(KIT.id, body);
    const published = pricing.manage({ action: 'publish', version: pricing.manage({ action: 'read' }).version, confirmed: true,
      roles: [KIT.id + '/mechanic'], profile: { name: 'Field service', currency: 'EUR', mode: 'added',
        categories: [{ id: 'work', name: 'Work' }], taxes: [{ id: 'sales', name: 'Tax', rate: '10' }], rules: [] } });
    const library = documents.manage({ action: 'read' });
    const design = library.starters.find(d => d.design.kind === 'invoice').design;
    const live = documents.manage({ action: 'publish', version: library.version, design, confirmed: true,
      roles: [KIT.id + '/mechanic'], issuers: [KIT.id + '/mechanic'], customerReview: true });
    const launch = () => startApp(at.settings.current, { folder: at.folder, door: recued.door, setup: at.setup, standIns: at.standIns });
    Object.assign(at.settings.current, { board_key: BOARD, staff_listen: { host: '127.0.0.1', port: 0 }, customer_listen: { host: '127.0.0.1', port: 0 } });
    app = await launch();
    const privateAddress = at.settings.current.staff_url;
    // The browser process fetches the worker outside the page's TLS context.
    const spki = new X509Certificate(cert.cert).publicKey.export({ type: 'spki', format: 'der' });
    const local = createHash('sha256').update(spki).digest('base64');
    browser = await chromium.launch({ args: ['--ignore-certificate-errors-spki-list=' + local, '--no-proxy-server', '--host-resolver-rules=MAP ' + host + ' 127.0.0.1'] });
    const open = async (width) => {
      const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width, height: 900 } });
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      page.setDefaultTimeout(12_000);
      return page;
    };
    const owner = await open(1280), phone = await open(390), second = await open(390);
    const press = (label) => owner.getByRole('button', { name: label, exact: true }).first().click();
    await owner.goto(at.link());
    await owner.locator('#remote-access summary').click();
    await owner.getByText(base.slice(0, -1), { exact: true }).waitFor();
    assert.equal(binding, undefined);
    await press('Enable remote access');
    await owner.getByText(/verified the staff page/).waitFor();
    assert.equal(at.settings.current.customer_url, '');
    assert.equal(at.settings.current.staff_url, privateAddress);
    assert.equal((await second.goto(base)).status(), 404);
    assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await owner.locator('summary').filter({ hasText: 'People and screens' }).click();
    await owner.fill('#person-name', 'Anna');
    await press('Make their code');
    await press('Done');
    await owner.getByRole('button', { name: 'Make a remote code' }).waitFor({ state: 'hidden' });
    await owner.locator('summary').filter({ hasText: 'People and screens' }).click();
    await owner.locator('li').filter({ hasText: 'Anna' }).getByRole('button', { name: 'New code' }).click();
    await press('Replace code');
    await owner.getByRole('button', { name: 'Make a remote code' }).waitFor();
    const staffKey = keyOf(at.owner.named('Anna'));
    recued.keys.set(staffKey, KIT.jobs.find((job) => job.id === 'mechanic').recipes);
    const issue = async (label) => {
      const reply = owner.waitForResponse((res) => res.url().endsWith('/api/setup/remote/code'));
      await press(label);
      const { link } = await (await reply).json();
      assert.ok(link.startsWith(base + '?pair='));
      return link;
    };
    const link = await issue('Make a remote code');
    await phone.goto(link);
    await phone.waitForFunction(() => globalThis.shopApp?.offlineReady && navigator.serviceWorker.controller);
    assert.equal(await phone.evaluate(async () => (await navigator.serviceWorker.ready).scope), base);
    const cached = await phone.evaluate(async () => {
      const cache = await caches.open((await caches.keys()).find((key) => key.startsWith('workshop:')));
      return (await cache.keys()).map((req) => req.url);
    });
    assert.ok(cached.includes(base + 'index.html'));
    await phone.getByRole('button', { name: 'Prices', exact: true }).click();
    const sheet = phone.getByRole('dialog');
    await sheet.getByLabel('Unit price').fill('12,50');
    await sheet.getByRole('button', { name: 'Calculate price' }).click();
    await sheet.getByText('13.75', { exact: true }).waitFor();
    await sheet.getByText('Compare with another total').click();
    await sheet.getByLabel('Accounting or payment total').fill('13.70');
    await sheet.getByText('Other total differs by EUR -0.05').waitFor();
    await phone.emulateMedia({ media: 'print' });
    await phone.evaluate(() => { window.print = () => { window.paper = document.body.innerText; }; });
    await sheet.getByRole('button', { name: 'Print or save PDF' }).click();
    const paper = await phone.evaluate(() => window.paper);
    assert.match(paper, /Field service[\s\S]*13\.75/);
    assert.doesNotMatch(paper, /Calculate price|Accounting or payment/);
    await phone.emulateMedia({ media: 'screen' });
    await sheet.getByRole('button', { name: 'Prepare document' }).click();
    const doc = phone.getByRole('dialog', { name: 'Documents' });
    const preview = doc.getByRole('button', { name: 'Preview document' });
    await preview.click();
    await doc.getByRole('alert').filter({ hasText: 'Bill to' }).waitFor();
    await doc.getByLabel('Bill to').fill('Cedar <b>Works</b>');
    await preview.click();
    await doc.getByRole('article').getByText('13.75').waitFor();
    await phone.emulateMedia({ media: 'print' });
    const print = doc.getByRole('button', { name: 'Print or save PDF' });
    await print.click();
    await phone.waitForFunction(() => window.paper?.includes('Cedar <b>Works</b>'));
    const invoice = await phone.evaluate(() => window.paper);
    assert.match(invoice, /draft/i);
    assert.match(invoice, /13\.75/);
    assert.doesNotMatch(invoice, /Calculate price|Preview document|Compare with another total/);
    await phone.emulateMedia({ media: 'screen' });
    await doc.getByLabel('Reference').fill('TEST-01');
    assert.equal(await doc.getByRole('article').count(), 0);
    await preview.click();
    await doc.getByRole('article').getByText('TEST-01').waitFor();
    await doc.getByRole('button', { name: 'Review and issue' }).click();
    const confirmIssue = phone.getByRole('dialog', { name: 'Issue this document?' });
    await confirmIssue.getByRole('button', { name: 'Issue document' }).click();
    await doc.getByRole('article').getByText('INV-000001').waitFor();
    assert.doesNotMatch(await doc.getByRole('article').innerText(), /draft/i);
    await phone.emulateMedia({ media: 'print' });
    await print.click();
    await phone.waitForFunction(() => window.paper?.includes('INV-000001'));
    assert.doesNotMatch(await phone.evaluate(() => window.paper), /Draft|My issued documents/i);
    await phone.emulateMedia({ media: 'screen' });
    await doc.getByRole('button', { name: 'Done' }).click();
    await sheet.getByRole('button', { name: 'Prepare document' }).click();
    await doc.getByRole('button', { name: 'My issued documents' }).click();
    await phone.getByRole('button', { name: 'Open INV-000001' }).click();
    const reopened = phone.getByRole('dialog', { name: 'Issued document', exact: true });
    await reopened.getByRole('article').getByText('TEST-01').waitFor();
    const publicSide = await reception(app.ports.customer);
    try {
      at.settings.current.customer_url = publicSide.url;
      await reopened.getByRole('button', { name: 'Refresh response' }).click();
      await reopened.getByRole('button', { name: 'Create review link' }).click();
      await phone.getByRole('button', { name: 'Create link' }).click();
      const share = phone.getByRole('dialog', { name: 'Private review link' });
      const link = await share.getByLabel('Review link', { exact: true }).inputValue();
      assert.ok(link.startsWith(publicSide.url + '/review#'));
      await share.getByRole('img').waitFor();
      await share.getByRole('button', { name: 'Done' }).click();
      const customer = await open(360);
      await customer.goto(link);
      const other = await open(390);
      await other.goto(link);
      await other.getByLabel('Your name').fill('Lee');
      await other.getByRole('button', { name: 'Approve', exact: true }).click();
      await other.getByRole('button', { name: 'Confirm response' }).waitFor();
      const copy = customer.getByRole('article');
      await copy.getByText('13.75').waitFor();
      assert.match(await copy.innerText(), /Cedar <b>Works<\/b>/);
      assert.equal(await customer.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await customer.getByLabel('Your name').fill('Sam');
      await customer.getByRole('button', { name: 'Request changes' }).click();
      await customer.getByRole('alert').filter({ hasText: 'Describe the changes you need.' }).waitFor();
      await customer.getByLabel('Message').fill('Please change the address.');
      await customer.getByRole('button', { name: 'Request changes' }).click();
      await customer.getByRole('button', { name: 'Confirm response' }).click();
      await customer.getByRole('heading', { name: 'Changes requested' }).waitFor();
      await other.getByRole('button', { name: 'Confirm response' }).click();
      await other.getByRole('heading', { name: 'Changes requested' }).waitFor();
      await other.getByText(/Someone already answered/).waitFor();
      await customer.reload();
      await customer.getByRole('heading', { name: 'Changes requested' }).waitFor();
      assert.doesNotMatch(await customer.locator('body').innerText(), /13\.75|Sam|Please change/);
      await reopened.getByRole('button', { name: 'Refresh response' }).click();
      await reopened.getByText('Please change the address.').waitFor();
      assert.doesNotMatch(await reopened.getByRole('article').innerText(), /Sam|Please change/);
      await reopened.getByRole('button', { name: 'Prepare revision' }).click();
      const revision = phone.getByRole('dialog', { name: 'Prepare revision' });
      assert.equal(await revision.getByLabel('Bill to').inputValue(), 'Cedar <b>Works</b>');
      assert.equal(await revision.getByLabel('Reference').inputValue(), 'INV-000001');
      await revision.getByLabel('Bill to').fill('Cedar Works\n17 Oak Lane');
      await revision.getByRole('button', { name: 'Preview document' }).click();
      await revision.getByRole('article').getByText('13.75').waitFor();
      assert.doesNotMatch(await revision.getByRole('article').innerText(), /Please change/);
      await revision.getByRole('button', { name: 'Request owner approval' }).click();
      await phone.getByRole('button', { name: 'Submit request' }).click();
      await revision.getByRole('button', { name: 'My requests' }).click();
      await phone.getByRole('button', { name: 'Open request 1' }).click();
      await phone.getByRole('button', { name: 'Cancel request' }).click();
      await phone.getByRole('button', { name: 'Confirm decision' }).click();
      await phone.getByRole('dialog', { name: 'Document request' }).getByText('Cancelled', { exact: true }).waitFor();
      await phone.getByRole('button', { name: 'Back to requests' }).click();
      await phone.getByRole('button', { name: 'Close requests' }).click();
      await revision.getByRole('button', { name: 'Done' }).click();
      await reopened.getByRole('button', { name: 'Prepare revision' }).waitFor();
    } finally {
      at.settings.current.customer_url = '';
      await publicSide.stop();
    }
    documents.manage({ action: 'void', entry: 1, number: 'INV-000001', reason: 'Owner only', confirmed: true });
    await reopened.getByRole('button', { name: 'Print or save PDF' }).click();
    await reopened.getByRole('article').getByText('VOID', { exact: true }).waitFor();
    assert.doesNotMatch(await reopened.innerText(), /Owner only/);
    await reopened.getByRole('button', { name: 'Back to list' }).click();
    await phone.getByRole('button', { name: 'Close list' }).click();
    await doc.getByLabel('Bill to').fill('New draft');
    await preview.click();
    await doc.getByRole('article').getByText('New draft').waitFor();
    documents.manage({ action: 'withdraw', version: live.version, id: live.templates[0].id, confirmed: true });
    await print.click();
    await doc.getByRole('alert').waitFor();
    assert.equal(await doc.getByRole('article').count(), 0);
    await doc.getByRole('button', { name: 'Cancel' }).click();
    pricing.manage({ action: 'withdraw', version: published.version, id: published.profiles[0].id, confirmed: true });
    await sheet.getByRole('button', { name: 'Calculate price' }).click();
    await sheet.getByRole('alert').waitFor();
    assert.equal(await sheet.getByText('13.75', { exact: true }).count(), 0);
    await sheet.getByRole('button', { name: 'Close', exact: true }).last().click();
    assert.ok(cached.every((url) => url.startsWith(base) && !/api\/|\?|setup|\/p\//.test(url.slice(base.length))));
    await phone.getByRole('button', { name: 'My training' }).click();
    await phone.getByLabel('Replace front brake pads').check();
    await phone.getByRole('button', { name: 'Save inspection' }).click();
    await phone.getByText('Hand over the finding').waitFor();
    await phone.context().setOffline(true);
    await phone.reload();
    await phone.waitForFunction(() => globalThis.shopApp?.me && !shopApp.online);
    await phone.context().setOffline(false);
    await phone.reload();
    await phone.waitForFunction(() => globalThis.shopApp?.online && shopApp.me);
    await phone.getByText(/Continue practice · 1 of 2 steps done/).waitFor();
    await owner.getByRole('button', { name: 'Team readiness' }).click();
    const account = owner.getByRole('region', { name: 'Anna' });
    await account.getByText('1 remote device').waitFor();
    await account.getByText(/1 of 2 steps done/).waitFor();
    await owner.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    assert.equal(await phone.evaluate(async (url) => (await fetch(url)).status, link.split('#')[0]), 404);
    assert.equal((await second.goto(link)).status(), 404, 'one phone only');
    assert.equal((await phone.evaluate(() => fetch('./api/setup').then((r) => r.status))), 404);
    assert.deepEqual(await phone.evaluate(async () => [
      (await fetch('./manager')).status,
      (await fetch('./manager-setup.js')).status,
      (await fetch('./company-setup.js')).status,
      (await fetch('./sharing-setup.js')).status,
      (await fetch('./care-setup.js')).status,
      (await fetch('./pricing-setup.js')).status,
      (await fetch('./results-setup.js')).status,
      (await fetch('./documents-setup.js')).status,
      (await fetch('./api/setup/documents', { method: 'POST', body: '{}' })).status,
      (await fetch('./api/setup/pricing', { method: 'POST', body: '{}' })).status,
      (await fetch('./api/setup/marketing-results', { method: 'POST', body: '{"action":"report"}' })).status,
      (await fetch('./api/setup/care', { method: 'POST', body: '{}' })).status,
      (await fetch('./api/setup/sharing', { method: 'POST', body: '{}' })).status,
      (await fetch('./api/setup/company', { method: 'POST', body: '{}' })).status,
      (await fetch('./api/setup/manager', { method: 'POST', body: '{}' })).status,
    ]), Array(15).fill(404));
    assert.equal((await phone.evaluate(() => fetch('./setup-guide.js').then((r) => r.status))), 404);
    assert.equal((await phone.evaluate(() => fetch('./recued').then((r) => r.status))), 404);
    assert.equal(await phone.evaluate(() => document.cookie), '');
    await owner.getByText('Opening checklist', { exact: true }).click();
    await press('Test remote access');
    const testLink = await owner.getByRole('link', { name: 'Open test link' }).getAttribute('href');
    assert.ok(testLink.startsWith(base + 'training.html#'));
    assert.equal((await second.goto(testLink)).status(), 404, 'a check does not pair a phone');
    const check = await phone.context().newPage();
    await check.goto(testLink);
    await check.getByLabel(/using mobile data/).check();
    await check.getByRole('button', { name: 'Confirm this device' }).click();
    await check.getByText('Device confirmed').waitFor();
    await owner.locator('.opening-list').getByText(/Anna · Mechanic .*mobile data confirmed by tester/).waitFor();
    await check.close();
    const call = () => phone.evaluate(() => shopApp.post('/api/run', { layout: 'auto-repair', recipe: 'see-cars', reads: true }));
    assert.equal((await call()).ok, true);
    assert.ok(recued.calls.some((one) => one.recipe === 'see-cars' && one.key === staffKey));
    await second.goto(await issue('Replace remote code'));
    await second.waitForFunction(() => globalThis.shopApp?.me?.layouts?.length > 0);
    await app.stop();
    at.settings.current = readConfig(at.file);
    app = await launch();
    await phone.reload();
    await phone.waitForFunction(() => globalThis.shopApp?.me?.layouts?.length > 0);
    const afterRestart = await call();
    assert.equal(afterRestart.ok, true, afterRestart.why);
    pause = true;
    assert.equal((await second.goto(base)).status(), 404);
    pause = false;
    await owner.setViewportSize({ width: 390, height: 860 });
    await owner.locator('#remote-access summary').click();
    await owner.getByText(/verified the staff page/).waitFor();
    assert.equal(await owner.getByRole('button', { name: 'Remove device' }).count(), 2);
    assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await press('Remove device');
    await press('Remove');
    await owner.getByText(/On · 1 paired/).waitFor();
    assert.equal((await phone.goto(base)).status(), 404);
    await phone.context().setOffline(true);
    await assert.rejects(phone.goto(base), /ERR_FAILED|ERR_INTERNET_DISCONNECTED/);
    await phone.context().setOffline(false);
    assert.equal((await second.goto(base)).status(), 200);
    await press('Turn off remote access');
    await owner.getByRole('dialog').getByRole('button', { name: 'Turn off', exact: true }).click();
    await owner.getByRole('button', { name: 'Enable remote access' }).waitFor();
    assert.equal(binding, undefined);
    assert.equal((await second.goto(base)).status(), 404);
    assert.equal((await fetch('http://127.0.0.1:' + app.ports.staff + '/')).status, 200);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await app?.stop();
    await endAll();
    tls.closeAllConnections();
    tls.close();
  }
});
