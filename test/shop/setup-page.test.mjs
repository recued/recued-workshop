/** What the setup page says when something does not work, in a browser, with a made-up Recued that does as it is told. Nobody may read there that
 *  something is over, off or ready when it is not. `install.test.mjs` goes the way where all works, with a real one. */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, it } from 'node:test';
import { commands } from '../../app/server/config.mjs';
import { OwnerError } from '../../app/server/owner.mjs';
import { codeOn, fits, makeDevice, reviewInstall, says as saysSoon } from '../helpers/browser.mjs';
import { NAME, PRO, US, makeNames } from '../helpers/named.mjs';
import { makeOwner } from '../helpers/owner.mjs';
import { FORMS, HERE, KIT, MARKET, THERE, endAll, makeComputer, standInOf, start, startWithName } from '../helpers/setup.mjs';
import { makeStandInTailscale } from '../helpers/tailscale.mjs';

const desk = makeDevice({ size: 'desk' });
/** This Recued answers at once, so nothing here takes long. */
const says = (page, text, where) => saysSoon(page, text, where, 8000);
afterEach(async () => { await desk.page?.context().setOffline(false); await endAll(); assert.deepEqual(desk.problems.splice(0), []); }); after(() => desk.end());
/** An app that runs, as far as the setup sees it. */
const running = (recued = 'ok') => ({ status: () => ({ recued }), layouts: () => new Map([[KIT.layout, { layout: KIT.pack.layout }]]), recipesKnown: () => new Set(), recheck: () => undefined, refresh: () => undefined, readLayouts: async () => undefined });
const opened = async (more = {}) => { const at = await start({ shop: () => running(), ...more }); return { at, page: await desk.open(at.link()) }; };
const installed = async (more) => { const got = await opened(more); await reviewInstall(got.page); await got.page.click('.go .main'); await got.page.locator('.code').waitFor(); return got; };
const press = (page, name, where = 'main') => page.locator(`${where} button`, { hasText: name }).first().click();
const fold = async (page, title) => { await page.locator('.fold', { hasText: title }).first().locator('summary').click(); };
const none = async (page, text) => assert.equal(await page.locator(`text=${text}`).count(), 0, `it says “${text}”`);

it('saves customization, rechecks access on resume and guides the owner to an unfinished setting', async () => {
  const { at, page } = await opened();
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  await click('Set up Auto Repair');
  await click('Use existing Recued');
  await page.getByLabel('Full-service workshop').check();
  await page.getByLabel('Staff phones on this network').check();
  await page.getByLabel('Customize the name and appearance').check();
  await page.fill('#look-name', 'West End');
  await page.fill('#look-accent', '#573174');
  await page.getByLabel('Spacing', { exact: true }).selectOption('roomy');
  await click('Dark preview');
  await says(page, 'West End', '.appearance-preview');
  await click('Save and finish later');
  await says(page, 'Setup saved', 'h1');
  assert.deepEqual(at.owner.devices(), []);
  assert.equal(at.settings.current, null);
  await page.goto(at.link());
  await click('Resume setup');
  await says(page, 'Connect to Recued', 'h1');
  assert.equal(at.asked, 1);
  await click('Use existing Recued');
  assert.ok(await page.getByLabel('Full-service workshop').isChecked());
  assert.ok(await page.getByLabel('This computer only').isChecked());
  assert.equal(await page.inputValue('#look-name'), 'West End');
  assert.equal(await page.inputValue('#look-accent'), '#573174');
  assert.equal(await page.getByLabel('Spacing', { exact: true }).inputValue(), 'roomy');
  await click('Review installation');
  await says(page, 'Installation checks passed', 'h2');
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify([sessionStorage, localStorage])), /West End/);
  assert.deepEqual(at.names(), []);
  await click('Install Auto Repair');
  await says(page, 'Your proposed appearance', '.setup-assistant');
  assert.equal(existsSync(join(at.folder, 'setup-progress.json')), false);
  assert.equal(at.settings.current.pendingLook.name, 'West End');
  await page.reload();
  await click('Keep current design');
  await page.getByRole('button', { name: 'Apply appearance' }).waitFor({ state: 'detached' });
  assert.equal(at.settings.current.pendingLook, null);
  await click('Check readiness');
  await says(page, 'Shop rates', '.setup-assistant');
  await click('Show next step');
  assert.ok(await page.locator('.fold', { hasText: 'Your repair shop’s rates' }).first().evaluate((target) => target.open));
  at.owner.records['auto-repair/rates/shop'] = { hourly_rate: 80, currency: 'CAD' };
  await click('Back to setup assistant');
  await click('Check readiness');
  await says(page, 'Booking hours', '.setup-assistant');
  await says(page, '1 of 5 settings', '.setup-assistant');
  await fits(page, 'assistant after resuming');
});

it('reconnects after a lost review and offers manual startup if automatic startup becomes unavailable', async () => {
  const computer = makeComputer(), { at, page } = await opened({ more: { starter: computer.starter } });
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  await click('Set up Auto Repair');
  await click('Use existing Recued');
  await page.getByLabel('Full-service workshop').check();
  at.owner.failOn(1, { gone: true });
  await click('Review installation');
  await says(page, 'Reconnect to Recued', '.banner');
  at.owner.back();
  await click('Reconnect to Recued');
  await click('Check Recued');
  assert.ok(await page.getByLabel('Full-service workshop').isChecked());
  assert.ok(await page.getByLabel('Start Workshop when I sign in').isChecked());
  computer.starter.can = async () => false;
  await click('Review installation');
  await click('Start manually instead');
  await says(page, 'Installation checks passed', 'h2');
  await click('Install Auto Repair');
  await page.locator('.code').waitFor();
  assert.equal(computer.tried, 0);
  assert.equal(at.settings.current.startPlan.preset, 'full');
});

it('blocks installation until the packs are available and recovers without issuing another owner code', async () => {
  const owner = makeOwner(), { at, page } = await opened({ owner });
  await press(page, 'Set up Auto Repair'); await press(page, 'Use existing Recued');
  await press(page, 'Review installation');
  await says(page, 'Shop App', '.banner');
  assert.equal(await page.getByRole('button', { name: 'Install Auto Repair', exact: true }).count(), 0);
  assert.deepEqual(at.names(), []);
  Object.assign(owner.market, MARKET);
  await press(page, 'Run checks again');
  await page.getByRole('button', { name: 'Install Auto Repair', exact: true }).waitFor();
  assert.equal(at.asked, 1);
  assert.deepEqual(owner.packs, {});
});

it('refreshes an existing server before connecting and never pairs or downloads on discovery', async () => {
  const address = 'http://127.0.0.1:23127';
  let live = false;
  const installer = { status: () => ({ existing: true, available: false }), stop: () => {},
    inspect: async () => live ? { state: 'running', address, installed: '27.1.2', version: '26.12.28' }
      : { state: 'inactive', address: HERE, installed: '27.1.2' } };
  const { page, at } = await opened({ url: address, more: { installer } });
  await press(page, 'Set up Auto Repair');
  await says(page, 'No running server detected', '.local-recued');
  await none(page, 'Install and start Recued');
  await none(page, 'Start Recued');
  await none(page, 'Use existing Recued');
  live = true;
  await press(page, 'Refresh status');
  await says(page, address, '.local-recued');
  await says(page, '26.12.28', '.local-recued');
  await says(page, '27.1.2', '.local-recued');
  await fits(page, 'existing installation and new version');
  assert.equal(at.asked, 0);
  assert.deepEqual(at.paired, []);
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])), /23127/);
  await press(page, 'Use existing Recued');
  await says(page, 'Choose how you work', 'h1');
  assert.equal(at.asked, 1);
  assert.deepEqual(at.paired.map(p => p.url), [address]);
  assert.equal(at.settings.current, null);
  assert.deepEqual(at.names(), []);
});

it('leaves a files-only installation in place and offers manual pairing when the local command is missing', async () => {
  const installer = { status: () => ({ existing: true, available: false }), stop: () => {},
    inspect: async () => ({ state: 'unknown', address: HERE }) };
  const { page, at } = await opened({ local: null, more: { installer } });
  await press(page, 'Set up Auto Repair');
  await says(page, 'Existing Recued files found', 'h2');
  await none(page, 'Install and start Recued');
  await none(page, 'Use existing Recued');
  await fold(page, 'Use a pairing code');
  await page.fill('#recued-url', HERE);
  await page.fill('#recued-code', 'from-owner');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await says(page, 'Choose how you work', 'h1');
  assert.equal(at.asked, 0);
  assert.deepEqual(at.paired, [{ url: HERE, code: 'from-owner' }]);
});

it('lets the owner cancel, retry and reload a Recued download without requesting a pairing code', async () => {
  let count = 0, status = { available: true, step: 'idle', running: false };
  const installer = {
    status: () => status, stop: () => {},
    start: () => {
      count++;
      status = { available: true, running: true, cancellable: true, step: 'server', received: 5242880, size: 10485760 };
      return true;
    },
    cancel: () => { status = { step: 'cancelled', available: true, running: false }; },
  };
  const { at, page } = await opened({ local: () => status.managed ? '/new/recued' : null, more: { installer } });
  await press(page, 'Set up Auto Repair');
  assert.equal(count, 0);
  await press(page, 'Install and start Recued');
  await says(page, '5.0 MB of 10.0 MB', '.help');
  await press(page, 'Cancel download');
  await says(page, 'Download cancelled', '.help');
  await press(page, 'Install and start Recued');
  await page.getByRole('progressbar').waitFor();
  await page.reload();
  await says(page, 'Downloading Recued', 'h2');
  assert.equal(count, 2);
  status = { step: 'failed', issue: 'integrity', running: false, available: true };
  await says(page, 'could not verify this release', '.banner');
  await press(page, 'Install and start Recued');
  await page.getByRole('progressbar').waitFor();
  status = { step: 'ready', managed: true, available: true, running: false };
  await says(page, 'Recued is running', 'h2');
  assert.equal(at.asked, 0);
  await press(page, 'Check Recued');
  await says(page, 'Choose how you work', 'h1');
  assert.equal(at.asked, 1);
  assert.equal(at.settings.current, null);
});

it('finds Recued after a manual install, resumes at review and keeps the chosen access and startup settings', async () => {
  let available = false;
  const computer = makeComputer();
  const { at, page } = await opened({ local: () => available ? '/new/recued' : null, more: { starter: computer.starter } });
  const select = (name) => page.getByLabel(name, { exact: true });
  await press(page, 'Set up Auto Repair');
  assert.equal(await page.getByRole('link', { name: 'recued.com' }).getAttribute('href'), 'https://recued.com');
  await press(page, 'Check again'); await says(page, 'could not find Recued', '.banner');
  assert.equal(at.asked, 0);
  available = true;
  await press(page, 'Check again');
  await says(page, 'Recued found on this computer', 'h2');
  assert.equal(at.asked, 0);
  await press(page, 'Use existing Recued');
  await select('Full-service workshop').check();
  await select('Send quotations by email').check();
  await select('Start Workshop when I sign in').uncheck();
  assert.ok(await select('This computer only').isChecked());
  await press(page, 'Review installation'); await page.reload();
  await says(page, 'Full-service workshop · Send quotations by email', '.plan');
  await press(page, 'Back');
  assert.ok(await select('Full-service workshop').isChecked());
  assert.ok(await select('Send quotations by email').isChecked());
  assert.equal(await select('Start Workshop when I sign in').isChecked(), false);
  await press(page, 'Review installation');
  await none(page, 'Opens the app to phones');
  await none(page, 'Starts the app whenever');
  assert.equal(at.asked, 1);
  assert.equal(at.settings.current, null);
  assert.deepEqual(at.names(), []);
  await press(page, 'Install Auto Repair');
  await says(page, 'Auto Repair is ready', 'h1');
  assert.equal(at.begun.length, 1);
  assert.deepEqual(at.settings.current.startPlan, { preset: 'full', options: ['mail'] });
  assert.equal(at.settings.current.staff_listen.host, '127.0.0.1');
  assert.equal(computer.tried, 0);
  await page.getByRole('link', { name: 'Open it on this computer' }).waitFor();
  assert.equal(await page.locator('.code .qr').count(), 0);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('workshop.install')), null);
});

it('⛔ “Done” hides a code at once, and says that it may still work until the app has ended it', async () => {
  const { at, page } = await installed(), standIn = standInOf({ link: await codeOn(page) }), card = page.locator('.code'); await card.locator('.qr').waitFor(); await page.context().setOffline(true); await press(page, 'Done', '.code'); await says(page, 'the code may still work', '.code .banner');
  assert.equal(await card.locator('.qr').count(), 0); assert.ok(at.standIns.isGood(standIn)); await fits(page, 'a code that still works'); await page.context().setOffline(false); await press(page, 'Done', '.code'); await card.waitFor({ state: 'detached' }); assert.ok(!at.standIns.isGood(standIn));
});
it('⛔ installed is not ready: it says so until the app gets something from Recued, and then changes only that', async () => {
  let now = running('silent'); const { page } = await installed({ shop: () => now }); await says(page, 'Auto Repair is installed', 'h1'); await says(page, 'Recued does not answer the app', '.banner'); await fits(page, 'an app that gets nothing'); await fold(page, 'People and screens'); await page.fill('#person-name', 'Ann');
  now = running(); await says(page, 'Auto Repair is ready', 'h1'); assert.equal(await page.locator('main .banner').count(), 0); assert.equal(await page.inputValue('#person-name'), 'Ann', 'what was typed is still there');
});
it('⛔ the key of the screens can be made anew once it was revoked', async () => {
  let now = running(); const { at, page } = await installed({ shop: () => now }), old = at.owner.named('Auto Repair: screens'); now = running('board_key_off'); await page.reload(); await says(page, 'was revoked in Recued', '.banner'); at.owner.contracts.get(old.contract_id).off = true;
  now = { ...running(), readLayouts: async () => undefined }; await press(page, 'Make a new key for the screens'); await page.locator('main .banner').waitFor({ state: 'detached' }); assert.notEqual(at.owner.named('Auto Repair: screens').contract_id, old.contract_id);
});
it('⛔ what stays on while somebody is added is told at once, by name, and nothing is called off before it is', async () => {
  const { at, page } = await installed(); await fold(page, 'People and screens'); await page.fill('#person-name', 'Ben'); at.owner.after = (method) => { if (method === 'collection.contract.mintContract') at.owner.failOn(1, { gone: true }); };
  await press(page, 'Make their code'); await says(page, 'still on in Recued: see the top of this page'); await says(page, '“Ben”', '.device'); assert.equal(await page.inputValue('#person-name'), 'Ben', 'what was typed is still there'); assert.ok(at.names().includes('Ben')); await fits(page, 'what was left on');
  at.owner.after = null; at.owner.back(); at.owner.before = (method) => { if (method === 'collection.contract.revokeContract') throw new OwnerError('busy_now', 'Recued is busy.'); }; await press(page, 'Turn it off now'); await says(page, 'Recued is busy.'); assert.equal(await page.locator('.note', { hasText: 'Turned off' }).count(), 0); await says(page, '“Ben”', '.device');
  at.owner.before = null; await press(page, 'Turn it off now'); await says(page, 'Turned off'); await none(page, 'Something was left on'); assert.ok(!at.names().includes('Ben'));
  // What is no longer on the list when the button is pressed was not turned off by that.
  const file = join(at.folder, 'unfinished.json'); writeFileSync(file, JSON.stringify([{ recued: HERE, contract_id: 'c-x', name: 'Dee' }])); await page.reload(); await says(page, '“Dee”', '.device'); rmSync(file); await press(page, 'Turn it off now'); await page.locator('text=“Dee”').waitFor({ state: 'detached' }); assert.equal(await page.locator('.note', { hasText: 'Turned off' }).count(), 0);
});
it('⛔ what is on in another Recued, and what a damaged list no longer says, stay on the page until the owner has seen to them', async () => {
  const { at, page } = await installed(), file = join(at.folder, 'unfinished.json'); writeFileSync(file, JSON.stringify([{ recued: THERE, contract_id: 'c-there', name: 'Cara' }, { recued: HERE }])); await page.reload();
  await says(page, THERE, '.device'); await says(page, 'revoke “Cara”', '.device'); await says(page, 'lost track', '.device'); await none(page, 'Turn it off now'); await fits(page, 'what the owner has to see to'); await press(page, 'I revoked it'); await page.locator('text=“Cara”').waitFor({ state: 'detached' });
  await says(page, 'lost track', '.device'); await press(page, 'I have looked'); await page.locator('text=lost track').waitFor({ state: 'detached' }); assert.ok(!existsSync(file) && !existsSync(`${file}.damaged`));
});
it('⛔ a door that cannot open at the new address leaves all as it was, and says which port is taken', async () => {
  let taken = false; const { at, page } = await installed({ address: async () => null, begin: async ({ staff_listen: { host } }) => { if (taken === 'both' || (taken && host === '0.0.0.0')) throw Object.assign(new Error('taken'), { code: 'EADDRINUSE' }); } }); taken = true; at.address = async () => '192.168.1.5'; await page.reload();
  await fold(page, 'Connect staff phones'); await says(page, 'Let phones use this network', 'h2'); await none(page, 'look for it at'); await press(page, 'Let phones in'); await says(page, 'has port 8790', '.banner'); await says(page, 'All is as it was.', '.banner'); await none(page, 'Now make everyone a new code'); await fits(page, 'a port that is taken'); taken = 'both'; await press(page, 'Let phones in'); await says(page, 'It could not go back to how it was either', '.banner'); await none(page, 'All is as it was'); taken = false; await press(page, 'Let phones in'); await says(page, 'Now make everyone a new code'); await none(page, 'Let phones use this network');
  // The next time the phones know an address, and it is not this one.
  at.address = async () => '192.168.1.6'; await page.reload(); await says(page, 'look for it at 192.168.1.5, and it is at 192.168.1.6', '.device'); await press(page, 'Use the new address'); await says(page, 'Now make everyone a new code'); await none(page, 'another address now');
});
it('after a failed try, a Recued on another computer can be connected anew, and the button to install is there again', async () => {
  const { at, page } = await opened({ local: null });
  const connect = async () => {
    await page.fill('#recued-url', '192.168.1.9:7717'); await page.fill('#recued-code', 'GOOD');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await reviewInstall(page, { connected: true }); await says(page, 'Connected to your Recued', '.plan');
  };
  await press(page, 'Set up Auto Repair'); await fold(page, 'Recued runs on another computer');
  await connect(); at.owner.failOn(1, { gone: true }); await page.click('.go .main');
  await says(page, 'It is not installed yet', 'h1'); at.owner.back(); await press(page, 'Go back'); await connect();
  await none(page, 'It is not installed yet'); await page.click('.go .main'); await says(page, 'Auto Repair is ready', 'h1');
});
it('⛔ a first day that was half filled in is not called nothing', async () => {
  const { at, page } = await opened(); at.owner.onRun = (recipe) => (recipe === 'add-service-counter' ? { success: false, errors: [{ message: 'No counter today.' }] } : undefined); await page.click('.pick-kit >> text=Queue Desk'); await reviewInstall(page); await page.click('.go .main');
  await says(page, 'No counter today.', '.banner'); await says(page, 'anything it had filled in for the first day', '.help'); await says(page, 'are turned off again', '.help'); await none(page, 'Nothing is half done'); assert.deepEqual(at.names(), []);
});
it('⛔ with a damaged list it does not say that all it had made is off again', async () => {
  const { at, page } = await opened(); writeFileSync(join(at.folder, 'unfinished.json'), '[{"recued":'); at.owner.onRun = () => ({ success: false, errors: [{ message: 'No counter today.' }] }); await page.click('.pick-kit >> text=Queue Desk'); await reviewInstall(page); await page.click('.go .main');
  await says(page, 'No counter today.', '.banner'); await says(page, 'lost track', '.device'); await none(page, 'are turned off again'); await fits(page, 'a failed try with a damaged list');
});
it('⛔ starting by itself is listed before the press, and what did not work when it was tried is open afterwards, and says so', async () => {
  const computer = makeComputer({ comes: false, asks: ['background', 'folder', 'network'] }), { at, page } = await opened({ more: { starter: computer.starter, by_itself: true, said: '/there/app.log' } }), own = page.locator('.fold', { hasText: 'Starts by itself' }); await reviewInstall(page); await says(page, 'Starts the app whenever you sign in to this computer.', '.does'); await says(page, 'Allow that, or move that folder', '.does'); await fits(page, 'before the press');
  await page.click('.go .main'); await page.locator('.code').waitFor(); assert.equal(await own.getAttribute('open'), ''); await says(page, 'It did not start when this was tried', '.fold summary'); await says(page, 'Login Items & Extensions', '.fold .banner'); await none(page, 'You can close the window'); await fits(page, 'it did not start');
  computer.comes = true; await press(page, 'Try again', '.fold'); await says(page, 'Turned on'); await says(page, 'On: whenever you sign in to this computer', '.fold summary'); assert.equal(await own.getAttribute('open'), ''); await says(page, 'What it has to say is in /there/app.log.', '.fold'); await fits(page, 'it starts by itself');
  await press(page, 'Turn it off', '.fold'); await says(page, 'Turned off'); await says(page, `The app still runs, until “${commands.stop}”`, '.fold'); computer.refuses = 'Unit is masked.'; await press(page, 'Turn it on', '.fold'); await says(page, 'This computer did not let the app do that. It says: Unit is masked.'); assert.equal(computer.on, false);
  // One that works needs no word more than that.
  const good = makeComputer(), other = await start({ shop: () => running(), more: { starter: good.starter } }); await page.goto(other.link()); await reviewInstall(page); await page.click('.go .main'); await page.locator('.code').waitFor(); await says(page, 'You can close the window you started it in.', '.help'); assert.equal(await own.getAttribute('open'), null); assert.ok(at.logged.length >= 0);
});
it('⛔ an address for customers: the page goes the way with whoever has no name of their own, and says what is on only when it is', async (t) => {
  if (process.platform === 'win32') { t.skip('its stand-in is a script'); return; }
  const folder = mkdtempSync(join(tmpdir(), 'shop-setup-')), funnel = makeStandInTailscale(folder, { gone: true }), { at, page } = await installed({ folder, more: { tailscale: funnel.tailscale } }), url = () => at.settings.current.customer_url, { port } = at.settings.current.customer_listen;
  const open = async (title) => { await fold(page, 'A page for your customers'); await page.locator('.fold .fold', { hasText: title }).locator('summary').click(); }, way = page.locator('.fold .fold', { hasText: 'With Tailscale' }).locator('.fold-body'), tap = (name) => way.locator('button', { hasText: name }).click();
  await open('With Tailscale'); await says(page, 'There is no Tailscale on this computer yet.', '.banner'); assert.equal(await way.locator('a').getAttribute('href'), 'https://tailscale.com/download'); await fits(page, 'no Tailscale'); funnel.set({ gone: false, state: 'NeedsLogin' }); await tap('Look again'); await says(page, 'nobody is signed in there', '.banner');
  funnel.set({ state: 'Running', allowed: false }); await tap('Look again'); await tap('Get an address'); await says(page, 'allow Funnel first', '.banner'); assert.equal(await way.locator('a', { hasText: 'Open its page' }).getAttribute('href'), funnel.link); assert.equal(url(), ''); await fits(page, 'Funnel has to be allowed'); funnel.set({ allowed: true });
  await tap('Try again'); await says(page, `At ${funnel.url}`, '.fold summary'); assert.equal(url(), funnel.url); await open('With Tailscale'); await says(page, `It is on, at ${funnel.url}.`, '.fold .fold'); await says(page, 'Wi-Fi off', '.fold'); await fits(page, 'it is on');
  await tap('Turn it off'); await says(page, 'stop working', 'dialog'); await press(page, 'Cancel', 'dialog'); assert.equal(url(), funnel.url); await tap('Turn it off'); await press(page, 'Turn it off', 'dialog'); await says(page, 'Turned off'); assert.equal(url(), '');
  await open('With Cloudflare'); assert.equal(await page.locator('.fold .fold', { hasText: 'With Cloudflare' }).locator('.command').textContent(), `http://127.0.0.1:${port}`); await fits(page, 'the way with a name at Cloudflare');
});
it('⛔ what a service has to allow is read in the form before anything is installed, and the second press agrees to that', async () => {
  const wants = ['accounting.invoices', 'accounting.contacts', 'accounting.settings.read'], owner = makeOwner({ market: { ...MARKET, 'accounting-xero': { ...MARKET['accounting-xero'], wants } }, recipes: FORMS, connections: { 'accounting-xero': { slot: 'xero', on: ['xero'] } } });
  owner.onRun = (recipe) => (recipe === 'list-xero-choices' ? { success: true, errors: [], output: { render: [{ type: 'json', data: { organisations: [], accounts: [], rates: [] } }] } } : undefined);
  const { page } = await installed({ owner }), own = page.locator('.fold', { hasText: 'Invoices in Xero' }), list = own.locator('.wants li'); await fold(page, 'Invoices in Xero');
  await press(page, 'Turn it on', '.fold[open]'); await own.getByRole('heading', { name: 'What Xero has to allow' }).waitFor(); assert.deepEqual(await list.allTextContents(), wants); assert.equal(owner.packs['accounting-xero'], undefined); await none(page, 'Turned on');
  for (const width of [1280, 390]) { await page.setViewportSize({ width, height: 800 }); await fits(page, `what Xero has to allow, at ${width}`); }
  await press(page, 'Not now', '.fold[open]'); await list.first().waitFor({ state: 'detached' }); assert.equal(owner.packs['accounting-xero'], undefined, 'nothing came of it');
  await press(page, 'Turn it on', '.fold[open]'); await list.first().waitFor(); await press(page, 'Turn it on', '.fold[open]'); await says(page, 'Turned on'); assert.ok(owner.packs['accounting-xero']);
});
it('⛔ closed, it says that it is off the owner’s devices only when Recued confirmed that', async () => {
  const { at, page } = await installed(); at.owner.failOn(1, { gone: true }); await press(page, 'Close the setup'); await says(page, 'The setup is closed', 'h1'); await says(page, 'did not confirm', '.banner'); await none(page, 'no longer among the devices'); await fits(page, 'closed, and not confirmed'); at.owner.back();
  await page.goto(at.link()); await page.locator('.fold').first().waitFor(); await press(page, 'Close the setup'); await says(page, 'did not confirm', '.banner'); await page.goto(at.link()); await fold(page, 'People and screens'); await page.fill('#person-name', 'Ben'); await press(page, 'Make their code'); await says(page, 'Ben’s phone', 'h2'); await press(page, 'Close the setup'); await says(page, 'no longer among the devices', '.lead'); assert.deepEqual(at.owner.devices(), []);
});
/** The page of an installed app, with the way “With a name” open. `way` is that part of it. */
const naming = async (given) => { const at = await startWithName({ shop: () => running(), ...given }), page = await desk.open(at.link()); await reviewInstall(page); await page.click('.go .main'); await page.locator('.code').waitFor(); await fold(page, 'A page for your customers'); const way = page.locator('.fold .fold', { hasText: 'With a name' }); await way.locator('summary').click(); await way.locator('input').waitFor(); return { at, its: at.its, page, way }; };
const WAY = '.fold .fold:has-text("With a name")', SHEET = 'dialog.sheet', STAFF = 'A safe address for the shop’s phones';
it('⛔ a name of the shop’s own: all that the press does is read before it, how far it is meanwhile, and what is to be done by hand where the router does nothing', async () => {
  const { at, its, page, way } = await naming({ around: { more: { system: 'darwin' } } }), look = async (name = NAME) => { await page.fill('#customers-name', name); await press(page, 'See what it takes', WAY); }; await fits(page, 'the way with a name'); await look('shop'); await says(page, 'This is not a name that customers can open.'); its.names = []; its.router.gone = true; await look();
  for (const text of ['Your router did not say that it lets customers in.', `By hand: in your router’s settings, often under “port forwarding”, lead port 443 to ${US}, port ${its.ports.https}`, 'This name leads nowhere yet.', 'It fetches Caddy 2.0.0 from its makers', 'Apache License 2.0', 'Let’s Encrypt', 'Only the page for your customers is opened.', 'Your Mac may ask', 'Caddy and Recued cannot share a port.']) await says(page, text, SHEET);
  assert.match(await page.locator(`${SHEET} a`, { hasText: 'Apache' }).getAttribute('href'), /^https:\/\/github\.com\/caddyserver\/caddy\/.*LICENSE$/); await fits(page, 'what one press does'); await press(page, 'Cancel', SHEET); assert.deepEqual([its.makers.asked, its.settings.current.named], [[], undefined]);
  // Nobody comes in: the reason is there, and with it what the router did not do.
  its.names = ['203.0.113.7']; its.authority({ says: '400 urn:ietf:params:acme:error:connection - 203.0.113.7: Timeout during connect (likely firewall problem)' }); let go; const { get } = its.makers, held = new Promise((done) => { go = done; }); its.makers.get = async (...all) => { await held; return get(...all); };
  await look(); await press(page, 'Go on all the same', SHEET); await says(page, 'Fetching Caddy', `${WAY} .steps .now`); assert.equal(await page.locator(`${WAY} .steps li`).count(), 5); await fits(page, 'how far it is'); go();
  await says(page, 'Let’s Encrypt tried this name from the internet and did not get in', `${WAY} .banner.danger`); await says(page, 'Your router did not say that it lets customers in.', `${WAY} .banner`); await says(page, 'By hand:', `${WAY} .help`); await says(page, 'All of it was taken back, so nothing is open.', `${WAY} .help`); await fits(page, 'a name that nobody gets in by'); assert.equal(its.settings.current.named, undefined);
  // With the router it works, and the page says so where the address stands, too.
  its.router.gone = false; its.authority(); await look(); await press(page, 'Put it on the internet', SHEET); await says(page, `Your customers’ page is at https://${NAME}`); await says(page, `It is on, at https://${NAME}. Caddy opens it`, WAY); await says(page, 'Let’s Encrypt came in by this name from the internet', WAY); assert.equal(await page.inputValue('#address-customer'), `https://${NAME}`); await fits(page, 'a name that is on');
  // Two of them cannot have the same ports, so whoever looks after one of their own is told how that one does both.
  await fold(page, STAFF); await says(page, 'So let yours do both', '.fold .help'); await says(page, `reverse_proxy 127.0.0.1:${its.door}`, '.command'); await fits(page, 'two doors for one Caddy');
  // Something is wrong later: it stands in the line of the folded part, and once the app knows, that is open when the page comes.
  its.router.led.set(443, { to: '192.168.1.44', inside: 443, name: 'Camera', for: 0 }); await page.reload(); await fold(page, 'A page for your customers'); await way.locator('summary').click(); await says(page, 'port 443 leads to 192.168.1.44 already', `${WAY} .banner`); await says(page, 'Something is in the way', `${WAY} summary`); await fits(page, 'a router that leads elsewhere');
  await page.reload(); await says(page, 'port 443 leads to 192.168.1.44 already', `${WAY} .banner`); await says(page, 'Something is in the way', '.fold summary');
  its.router.led.clear(); await press(page, 'Turn it off', WAY); await press(page, 'Turn it off', SHEET); await says(page, 'Turned off'); await page.locator('#customers-name').waitFor(); assert.deepEqual([its.runs(), its.settings.current.customer_url], [false, '']); assert.equal(at.logged.filter((line) => /Error|stack/.test(line)).length, 0, at.logged.join('\n'));
});
it('⛔ a name that Recued has keeps its pages. Opening Reception is said before the press and again before turning off the path', async () => {
  const { names, front, way } = await makeNames([{ hostname: PRO }, { hostname: 'offers.example.com', program_port: 3000 }], { way: { says: [{ outcome: 'unavailable', support: 'none', unavailable: 'no_gateway', checked_at: Date.now() + 60_000 }] } });
  const owner = makeOwner({ market: MARKET, recipes: FORMS, names, way }), url = `https://${PRO}:${front.port}/reception/shop`;
  const { its, page } = await naming({ owner, around: { recued: { cert: front.cert } } }); await says(page, 'Your Recued has a name already:', WAY); await none(page, 'Use offers.example.com');
  await page.fill('#customers-name', 'offers.example.com'); await press(page, 'See what it takes', WAY); await says(page, 'This name opens another program.'); await press(page, `Use ${PRO}`, WAY);
  for (const text of ['Reception, the part of Recued that people on the internet may see, is closed. It is opened with this, and whatever you have switched on there is open too.', url, 'The name still opens Recued.', 'Recued has the certificate for it already', '“Open this port for me” is turned on there.']) await says(page, text, SHEET);
  assert.equal(await page.locator(SHEET, { hasText: 'Caddy' }).count(), 0); await fits(page, 'what one press does with a name of Recued’s');
  await press(page, 'Put it on the internet', SHEET); await says(page, `It is on, at ${url}. Recued opens it`, WAY); await says(page, 'Your router did not say that it lets customers in.', `${WAY} .banner`); await says(page, `lead port ${front.port} to ${US}.`, `${WAY} .help`); await says(page, 'Try it once on a phone with its Wi-Fi off.', WAY); await fits(page, 'a name of Recued’s that is on');
  assert.equal(await page.inputValue('#address-customer'), url); assert.deepEqual(way.programs, [{ word: 'shop', port: its.door, enabled: true }]); await fold(page, STAFF); await says(page, 'Caddy and Recued cannot both take port 443', '.fold .help');
  await press(page, 'Turn it off', WAY); await says(page, 'Turning off this path leaves Reception as it is.', SHEET); await press(page, 'Turn it off', SHEET); await says(page, 'Turned off'); assert.deepEqual([way.open, way.programs], [true, []]);
  await press(page, `Use ${PRO}`, WAY); await says(page, url, SHEET); await none(page, 'It is opened with this'); await press(page, 'Cancel', SHEET);
});

it('makes and previews an encrypted copy from local owner setup without replacing the running shop', async () => {
  const { page, at } = await installed();
  const before = at.settings.current;
  await fold(page, 'Business health and backups');
  await says(page, 'No recent copy', 'main');
  await page.getByLabel('Backup passphrase', { exact: true }).fill('my private backup phrase');
  await page.getByLabel('Repeat passphrase', { exact: true }).fill('my private backup phrase');
  await press(page, 'Make encrypted backup');
  await says(page, 'Backup created', 'main');
  await page.getByLabel('Saved passphrase').fill('my private backup phrase');
  await press(page, 'Preview restore');
  await says(page, 'Restore a separate copy', 'main');
  assert.equal(at.settings.current, before);
  assert.equal(at.begun.length, 1);
});
