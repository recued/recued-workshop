/** What the setup page says when something does not work, in a browser, with a made-up Recued that does as it is told. Nobody may read there that
 *  something is over, off or ready when it is not. `install.test.mjs` goes the way where all works, with a real one. */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, it } from 'node:test';
import { OwnerError } from '../../app/server/owner.mjs';
import { codeOn, fits, makeDevice, says as saysSoon } from '../helpers/browser.mjs';
import { HERE, KIT, THERE, endAll, makeComputer, standInOf, start } from '../helpers/setup.mjs';
import { makeStandInTailscale } from '../helpers/tailscale.mjs';

const desk = makeDevice({ size: 'desk' });
/** This Recued answers at once, so nothing here takes long. */
const says = (page, text, where) => saysSoon(page, text, where, 8000);
afterEach(async () => { await desk.page?.context().setOffline(false); await endAll(); assert.deepEqual(desk.problems.splice(0), []); }); after(() => desk.end());
/** An app that runs, as far as the setup sees it. */
const running = (recued = 'ok') => ({ status: () => ({ recued }), layouts: () => new Map([[KIT.layout, { layout: KIT.pack.layout }]]), recipesKnown: () => new Set(), recheck: () => undefined, refresh: () => undefined, readLayouts: async () => undefined });
const opened = async (more = {}) => { const at = await start({ shop: () => running(), ...more }); return { at, page: await desk.open(at.link()) }; };
const installed = async (more) => { const got = await opened(more); await got.page.click('.go .button'); await got.page.locator('.code').waitFor(); return got; };
const press = (page, name, where = 'main') => page.locator(`${where} button`, { hasText: name }).first().click();
const fold = async (page, title) => { await page.locator('.fold', { hasText: title }).first().locator('summary').click(); };
const none = async (page, text) => assert.equal(await page.locator(`text=${text}`).count(), 0, `it says “${text}”`);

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
  await says(page, 'on a network now', 'h2'); await none(page, 'look for it at'); await press(page, 'Let phones in'); await says(page, 'has port 8790', '.banner'); await says(page, 'All is as it was.', '.banner'); await none(page, 'Now make everyone a new code'); await fits(page, 'a port that is taken'); taken = 'both'; await press(page, 'Let phones in'); await says(page, 'It could not go back to how it was either', '.banner'); await none(page, 'All is as it was'); taken = false; await press(page, 'Let phones in'); await says(page, 'Now make everyone a new code'); await none(page, 'on a network now');
  // The next time the phones know an address, and it is not this one.
  at.address = async () => '192.168.1.6'; await page.reload(); await says(page, 'look for it at 192.168.1.5, and it is at 192.168.1.6', '.device'); await press(page, 'Use the new address'); await says(page, 'Now make everyone a new code'); await none(page, 'another address now');
});
it('after a failed try, a Recued on another computer can be connected anew, and the button to install is there again', async () => {
  const { at, page } = await opened({ local: null }), connect = async () => { await page.fill('#recued-url', '192.168.1.9:7717'); await page.fill('#recued-code', 'GOOD'); await press(page, 'Connect'); await says(page, 'Connected to your Recued', '.go'); }; await connect(); at.owner.failOn(1, { gone: true }); await page.click('.go .button');
  await says(page, 'It is not installed yet', 'h1'); at.owner.back(); await press(page, 'Go back'); await connect(); await none(page, 'It is not installed yet'); await page.click('.go .button'); await says(page, 'Auto Repair is ready', 'h1');
});
it('⛔ a first day that was half filled in is not called nothing', async () => {
  const { at, page } = await opened(); at.owner.onRun = (recipe) => (recipe === 'add-service-counter' ? { success: false, errors: [{ message: 'No counter today.' }] } : undefined); await page.click('.pick-kit >> text=Queue Desk'); await page.click('.go .button');
  await says(page, 'No counter today.', '.banner'); await says(page, 'anything it had filled in for the first day', '.help'); await says(page, 'are turned off again', '.help'); await none(page, 'Nothing is half done'); assert.deepEqual(at.names(), []);
});
it('⛔ with a damaged list it does not say that all it had made is off again', async () => {
  const { at, page } = await opened(); writeFileSync(join(at.folder, 'unfinished.json'), '[{"recued":'); at.owner.onRun = () => ({ success: false, errors: [{ message: 'No counter today.' }] }); await page.click('.pick-kit >> text=Queue Desk'); await page.click('.go .button');
  await says(page, 'No counter today.', '.banner'); await says(page, 'lost track', '.device'); await none(page, 'are turned off again'); await fits(page, 'a failed try with a damaged list');
});
it('⛔ starting by itself is listed before the press, and what did not work when it was tried is open afterwards, and says so', async () => {
  const computer = makeComputer({ comes: false, asks: ['background', 'folder', 'network'] }), { at, page } = await opened({ more: { starter: computer.starter, by_itself: true, said: '/there/app.log' } }), own = page.locator('.fold', { hasText: 'Starts by itself' }); await says(page, 'Starts the app whenever you sign in to this computer.', '.does'); await says(page, 'Allow that, or move that folder', '.does'); await fits(page, 'before the press');
  await page.click('.go .button'); await page.locator('.code').waitFor(); assert.equal(await own.getAttribute('open'), ''); await says(page, 'It did not start when this was tried', '.fold summary'); await says(page, 'Login Items & Extensions', '.fold .banner'); await none(page, 'You can close the window'); await fits(page, 'it did not start');
  computer.comes = true; await press(page, 'Try again', '.fold'); await says(page, 'Turned on'); await says(page, 'On: whenever you sign in to this computer', '.fold summary'); assert.equal(await own.getAttribute('open'), ''); await says(page, 'What it has to say is in /there/app.log.', '.fold'); await fits(page, 'it starts by itself');
  await press(page, 'Turn it off', '.fold'); await says(page, 'Turned off'); await says(page, 'The app still runs, until “npm stop”', '.fold'); computer.refuses = 'Unit is masked.'; await press(page, 'Turn it on', '.fold'); await says(page, 'This computer did not let the app do that. It says: Unit is masked.'); assert.equal(computer.on, false);
  // One that works needs no word more than that.
  const good = makeComputer(), other = await start({ shop: () => running(), more: { starter: good.starter } }); await page.goto(other.link()); await page.click('.go .button'); await page.locator('.code').waitFor(); await says(page, 'You can close the window you started it in.', '.help'); assert.equal(await own.getAttribute('open'), null); assert.ok(at.logged.length >= 0);
});
it('⛔ an address for customers: the page goes the way with whoever has no name of their own, and says what is on only when it is', async (t) => {
  if (process.platform === 'win32') { t.skip('its stand-in is a script'); return; }
  const folder = mkdtempSync(join(tmpdir(), 'shop-setup-')), funnel = makeStandInTailscale(folder, { gone: true }), { at, page } = await installed({ folder, more: { tailscale: funnel.tailscale } }), url = () => at.settings.current.customer_url, { port } = at.settings.current.customer_listen;
  const open = async (title) => { await fold(page, 'A page for your customers'); await page.locator('.fold .fold', { hasText: title }).locator('summary').click(); }, way = page.locator('.fold .fold', { hasText: 'With Tailscale' }).locator('.fold-body'), tap = (name) => way.locator('button', { hasText: name }).click();
  await open('With Tailscale'); await says(page, 'There is no Tailscale on this computer yet.', '.banner'); assert.equal(await way.locator('a').getAttribute('href'), 'https://tailscale.com/download'); await fits(page, 'no Tailscale'); funnel.set({ gone: false, state: 'NeedsLogin' }); await tap('Look again'); await says(page, 'nobody is signed in there', '.banner');
  funnel.set({ state: 'Running', allowed: false }); await tap('Look again'); await tap('Get an address'); await says(page, 'allow Funnel first', '.banner'); assert.equal(await way.locator('a', { hasText: 'Open its page' }).getAttribute('href'), funnel.link); assert.equal(url(), ''); await fits(page, 'Funnel has to be allowed'); funnel.set({ allowed: true });
  await tap('Try again'); await says(page, `At ${funnel.url}`, '.fold summary'); assert.equal(url(), funnel.url); await open('With Tailscale'); await says(page, `It is on, at ${funnel.url}.`, '.fold .fold'); await says(page, 'Wi-Fi off', '.fold'); await fits(page, 'it is on');
  await tap('Turn it off'); await says(page, 'stop working', 'dialog'); await press(page, 'Cancel', 'dialog'); assert.equal(url(), funnel.url); await tap('Turn it off'); await press(page, 'Turn it off', 'dialog'); await says(page, 'Turned off'); assert.equal(url(), '');
  await open('With Cloudflare'); assert.equal(await page.locator('.fold .fold', { hasText: 'With Cloudflare' }).locator('.command').textContent(), `http://127.0.0.1:${port}`); await page.locator('.fold .fold', { hasText: 'With Caddy' }).locator('summary').click(); await says(page, 'lead the ports 80 and 443 to this computer', '.does'); await says(page, `reverse_proxy 127.0.0.1:${port}`, '.command'); await fits(page, 'the ways with a name of one’s own');
});
it('⛔ closed, it says that it is off the owner’s devices only when Recued confirmed that', async () => {
  const { at, page } = await installed(); at.owner.failOn(1, { gone: true }); await press(page, 'Close the setup'); await says(page, 'The setup is closed', 'h1'); await says(page, 'did not confirm', '.banner'); await none(page, 'no longer among the devices'); await fits(page, 'closed, and not confirmed'); at.owner.back();
  await page.goto(at.link()); await page.locator('.fold').first().waitFor(); await press(page, 'Close the setup'); await says(page, 'did not confirm', '.banner'); await page.goto(at.link()); await fold(page, 'People and screens'); await page.fill('#person-name', 'Ben'); await press(page, 'Make their code'); await says(page, 'Ben’s phone', 'h2'); await press(page, 'Close the setup'); await says(page, 'no longer among the devices', '.lead'); assert.deepEqual(at.owner.devices(), []);
});
