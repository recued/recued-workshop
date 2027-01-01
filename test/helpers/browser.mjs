/** Devices as people hold them: Chrome's engine and Safari's, at the size of a phone, a desk or a wall screen. Each keeps its
 *  storage, so one that was closed opens again as itself. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices, webkit } from 'playwright-core';

/** The line between a device and the shop's computer. It can be cut and put back, for everything the device does. With `late`, what the device
 *  sends is so many milliseconds on its way, and is lost if the device lets go of it meanwhile, as on a phone's own network. */
export const makeNetwork = async (to, { host = '127.0.0.1', name = 'localhost', late = 0 } = {}) => {
  const open = new Set(); let there = true, last = null;
  const server = createServer((from) => {
    if (!there) { from.destroy(); return; }
    const on = connect(to, '127.0.0.1'), end = () => { from.destroy(); on.destroy(); open.delete(end); };
    open.add(end); for (const one of [from, on]) { one.on('close', end); one.on('error', end); }
    from.on('data', (bytes) => { if (last?.(bytes)) { last = null; there = false; on.unpipe(from); setTimeout(() => { for (const each of [...open]) each(); }, 300); } });
    if (late > 0) from.on('data', (bytes) => { setTimeout(() => { if (!from.destroyed && !on.destroyed) on.write(bytes); }, late); }); else from.pipe(on);
    on.pipe(from);
  });
  await new Promise((done) => { server.listen(0, host, done); });
  return { url: `http://${name}:${server.address().port}`, cut: () => { there = false; for (const end of [...open]) end(); },
    /** Cuts it at the first thing sent that `is` true of. That still arrives and is done, and whoever sent it never hears so. */
    cutAfter: (is) => { last = is; }, back: () => { there = true; }, stop: () => { there = false; for (const end of [...open]) end(); server.close(); } };
};

/** Safari's engine has no made-up camera of its own: a picture that changes all the time, with a tone. */
const standInCamera = () => {
  const canvas = document.createElement('canvas'); canvas.width = 1600; canvas.height = 1200;
  const pen = canvas.getContext('2d'); let n = 0;
  const draw = () => { n += 1; pen.fillStyle = `hsl(${(n * 7) % 360} 60% 40%)`; pen.fillRect(0, 0, 1600, 1200); pen.fillStyle = 'white'; pen.font = '300px sans-serif'; pen.fillText(String(n), 200, 700); };
  setInterval(draw, 40); draw();
  // On a page that is not https there is no camera to stand in for.
  if (globalThis.MediaDevices === undefined) return;
  // On the prototype: Safari's engine makes `navigator.mediaDevices` anew now and then, without what was put on it.
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', { configurable: true, value: async ({ audio }) => {
    const stream = canvas.captureStream(25);
    if (audio) { const sound = new AudioContext(), tone = sound.createOscillator(), out = sound.createMediaStreamDestination(); tone.connect(out); tone.start(); for (const track of out.stream.getAudioTracks()) stream.addTrack(track); }
    return stream;
  } });
};

/** Chrome's engine is mute here by itself; Safari's plays aloud, and what these tests film has a beep in it. */
const silent = () => addEventListener('play', (event) => { event.target.volume = 0; }, true);

/** A tap on a link that opens another app, or a page that is not on this computer, is only written down in `wentTo`: no test opens Messages here or
 *  sends anything out. With `leaves` set the page goes away at that moment, as a phone's does when the other app comes in front. */
const keepsIn = () => addEventListener('click', (event) => {
  const link = event.target?.closest?.('a[href]'); if (!link || !(/^(sms|tel|mailto):$/.test(link.protocol) || (/^https?:$/.test(link.protocol) && !['localhost', '127.0.0.1'].includes(link.hostname)))) return;
  event.preventDefault(); (globalThis.wentTo ??= []).push(link.href); if (globalThis.leaves === true) setTimeout(() => { location.href = 'about:blank'; }, 0);
}, true);

/** Waits until `check` is true in the page. Playwright's own `waitForFunction` takes the promise of an async check for a yes. */
export const untilTrue = async (page, check, arg, ms = 90_000) => { const end = Date.now() + ms; while (!(await page.evaluate(check, arg))) { if (Date.now() > end) throw new Error(`still not so after ${ms} ms: ${check}`); await page.waitForTimeout(200); } };

/** Waits until the page says something somewhere, or tells what it says instead, and what it said for a moment. */
export const says = async (on, text, where = '.note', ms = 30_000) => {
  const noted = await on.evaluate(() => { globalThis.noted ??= (() => { const all = []; new MutationObserver((some) => { for (const { addedNodes } of some) for (const one of addedNodes) if (one.classList?.contains('note')) all.push(one.textContent); }).observe(document.body, { childList: true, subtree: true }); return all; })(); return globalThis.noted.length; }).catch(() => 0);
  await on.locator(where, { hasText: text }).first().waitFor({ timeout: ms }).catch(async () => { throw new Error(`it never said “${text}”, but: ${JSON.stringify(await on.evaluate((from) => globalThis.noted?.slice(from) ?? [], noted))} ${(await on.locator('body').innerText()).slice(0, 900)}`); });
};
/** The link in the code that a setup page shows now. */
export const codeOn = (on) => on.evaluate(async () => (await (await fetch('/api/setup?by_itself', { headers: { 'x-setup': sessionStorage.getItem('setup') } })).json()).device.link);
/** Nothing sticks out of the page, on a phone and on a computer. `where` names a part of it, such as a form beside a board: a board can be moved
 *  sideways, and has more than it shows. */
export const fits = async (on, what, where = 'main *, dialog.sheet *') => {
  const size = on.viewportSize();
  // The page draws itself anew for another width, within the next frame. A tap before that lands on what has moved away.
  const resize = async (to) => { await on.setViewportSize(to); await on.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); })); };
  for (const width of [390, 1280]) {
    await resize({ width, height: 844 });
    const out = await on.evaluate((where) => [...document.querySelectorAll(where)].filter((el) => { const { left, right, width } = el.getBoundingClientRect(); return width > 0 && (right > innerWidth + 1 || left < -1); }).map((el) => `${el.tagName}.${el.className} “${el.textContent.slice(0, 60)}”`), where);
    if (out.length > 0) throw new Error(`${what}, on a page ${width} wide: ${out.slice(0, 3).join(' · ')}`);
  }
  await resize(size);
};

const SIZES = { desk: { viewport: { width: 1366, height: 900 } }, wall: { viewport: { width: 1920, height: 1080 } } };
/** Chrome's engine keeps a device in a folder, and the whole browser can go at once. Safari's test engine has no cache for the
 *  app's files in such a folder, so there the browser stays and only the page goes. A time is “4:00 PM” on one computer and “16:00” on another, so
 *  the language does not come from the computer the tests run on. */
export const makeDevice = ({ engine = 'chromium', size = 'phone', more = {} } = {}) => {
  const folder = mkdtempSync(join(tmpdir(), `shop-device-${engine}-`)); let browser = null;
  const look = { locale: 'en-US', ...(size === 'phone' ? devices[engine === 'webkit' ? 'iPhone 13' : 'Pixel 7'] : SIZES[size]) };
  const one = {
    size, engine, page: null, problems: [],
    /** Opens the browser, with what it had kept. One that is open goes to the address. */
    open: async (url) => {
      if (one.page && !one.page.isClosed()) { if (url) await one.page.goto(url); return one.page; }
      if (engine === 'chromium') { one.context = await chromium.launchPersistentContext(folder, { ...look, permissions: ['camera', 'microphone', 'clipboard-read', 'clipboard-write'], args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], ...more }); await one.context.addInitScript(keepsIn); one.page = one.context.pages()[0]; }
      else { if (browser === null) { browser = await webkit.launch(); one.context = await browser.newContext({ ...look, ...more }); await one.context.addInitScript(standInCamera); await one.context.addInitScript(silent); await one.context.addInitScript(keepsIn); } one.page = await one.context.newPage(); }
      one.page.setDefaultTimeout(30_000);
      one.page.on('pageerror', (error) => one.problems.push(`page: ${error.message}`));
      // A refused call is part of these tests, and Safari's test engine lacks three of its own player's icons. What the page itself got wrong is not.
      one.page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource|EventSource|ERR_|Could not connect|network connection was lost|access control checks|iconName = \S+-placard/i.test(message.text())) one.problems.push(`console: ${message.text()}`); });
      if (url) await one.page.goto(url);
      return one.page;
    },
    close: async () => { if (engine === 'webkit') { await one.page?.close().catch(() => undefined); return; } await one.context?.close().catch(() => undefined); one.context = null; },
    /** As a phone short of memory does it: from one moment to the next, with no word to the page. A phone writes down who is
     *  signed in when its browser leaves the screen; here Chrome's engine does so half a minute after the sign-in. */
    kill: async () => {
      if (engine === 'webkit') { await one.close(); return; }
      await new Promise((done) => { setTimeout(done, Math.max(0, (one.signed ?? 0) + 31_000 - Date.now())); });
      const mine = execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8', maxBuffer: 50_000_000 }).split('\n').filter((line) => line.includes(folder)).map((line) => Number(line.trim().split(' ')[0]));
      for (const pid of mine) try { process.kill(pid, 'SIGKILL'); } catch { /* it went with another */ }
      await one.close();
    },
    end: async () => { await one.close(); await browser?.close(); rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); },
  };
  return one;
};
/** Signs a device in with a person's key, as scanning their code does, and gives their name if nobody has yet. */
export const signIn = async (device, base, key, { as = device.size, name } = {}) => {
  const page = await device.open(`${base}/#in=${encodeURIComponent(key)}&as=${as}`); device.signed = Date.now();
  await page.waitForSelector('#your-name, .pane');
  if (await page.locator('#your-name').count() > 0) { await page.fill('#your-name', name); await page.click('text=Start'); await page.waitForSelector('.pane'); }
  return page;
};

/** Follow the same first run as an owner. Shops with phones must explicitly
 *  choose their trusted network before the review. */
export const reviewInstall = async (page, { connected = false, preset, phones = true } = {}) => {
  if (!connected) {
    await page.getByRole('button', { name: /^Set up / }).click();
    await page.getByRole('button', { name: /^(Use existing Recued|Check Recued)$/ }).click();
  }
  await page.getByRole('heading', { name: 'Choose how you work' }).waitFor();
  if (preset) await page.getByLabel(preset, { exact: true }).check();
  const staff = page.getByLabel('Staff phones on this network');
  if (phones && await staff.count()) await staff.check();
  await page.getByRole('button', { name: 'Review installation' }).click();
  await page.locator('.go .main').waitFor();
};
