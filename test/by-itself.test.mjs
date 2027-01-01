/** The app starts by itself: what it writes on the list each kind of computer keeps, and what the program does then. The lists here are made up, so nothing is
 *  ever put on this computer's own. */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer as createWebServer } from 'node:http';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, afterEach, describe, it } from 'node:test';
import { lastingNode, makeLog, makeStarter, runs, takeGiven } from '../app/server/by-itself.mjs';
import { DEFAULTS, readConfig, writeConfig } from '../app/server/config.mjs';
import { come } from '../app/server/named.mjs';
import { leavePass, proofOf, takePass } from '../app/server/pass.mjs';
import { freeOnes, makeCertificate, makeStandInRouter, NAME, US } from './helpers/named.mjs';
import { isClosed } from './helpers/strangers.mjs';

const root = mkdtempSync(join(tmpdir(), 'shop-by-itself-')); after(() => rmSync(root, { recursive: true, force: true }));
/** A name with whatever a folder may have in it. On Windows it may have less. */
const ODD = process.platform === 'win32' ? "& 'co' 100%" : '& <co> 100%';
let homes = 0; const newHome = () => { const home = join(root, `home ${homes += 1} ${ODD}`); mkdirSync(home); return home; };
/** A computer that notes what it is told. `says` answers for one command. */
const computer = ({ says = () => undefined, ...more } = {}) => {
  const home = newHome(), folder = join(home, '.recued-workshop'), told = [], begun = [];
  const starter = makeStarter({ folder, home, account: home, uid: 501, env: { APPDATA: join(home, 'AppData'), SystemRoot: 'C:\\Windows' }, node: '/there/node', main: '/the app/main.mjs', begin: (command) => { begun.push(command); return true; },
    run: async (command, args) => { told.push([command, ...args].join(' ')); return { ok: true, said: '', ...says([command, ...args].join(' '), folder) }; }, ...more });
  return { home, folder, told, begun, starter, comes: () => { mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, 'by-itself.txt'), ''); } };
};

describe('the list a computer keeps of what it starts', () => {
  it('⛔ on a Mac it is one file, that starts the app when somebody signs in, and again when it breaks off but not when it ends', async () => {
    const at = computer({ platform: 'darwin', says: (line) => { if (line.includes(' bootstrap ')) at.comes(); } }), entry = join(at.home, 'Library', 'LaunchAgents', 'com.recued.workshop.plist');
    assert.deepEqual([await at.starter.can(), at.starter.isOn(), at.starter.has()], [true, false, false]); assert.equal(await at.starter.on(), true); assert.deepEqual([at.starter.isOn(), at.starter.has()], [true, true]);
    const text = readFileSync(entry, 'utf8'); assert.match(text, /<array>\s*<string>\/there\/node<\/string>\s*<string>\/the app\/main\.mjs<\/string>\s*<string>--by-itself<\/string>\s*<\/array>/); assert.match(text, /<key>RunAtLoad<\/key><true\/>/); assert.match(text, /<key>SuccessfulExit<\/key><false\/>/);
    assert.deepEqual(at.told, ['launchctl bootout gui/501/com.recued.workshop', `launchctl bootstrap gui/501 ${entry}`]);
    await at.starter.off(); assert.deepEqual([at.starter.isOn(), at.starter.has(), existsSync(entry)], [false, false, false]); assert.equal(at.told.at(-1), 'launchctl bootout gui/501/com.recued.workshop');
  });
  it('a Mac reads what the app wrote there', { skip: process.platform !== 'darwin' }, async () => {
    const at = computer({ platform: 'darwin', main: '/a & b/<main>.mjs', says: (line) => { if (line.includes(' bootstrap ')) at.comes(); } }); await at.starter.on(); const said = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', join(at.home, 'Library', 'LaunchAgents', 'com.recued.workshop.plist')], { encoding: 'utf8' }));
    assert.deepEqual(said, { Label: 'com.recued.workshop', ProgramArguments: ['/there/node', '/a & b/<main>.mjs', '--by-itself'], RunAtLoad: true, KeepAlive: { SuccessfulExit: false }, ProcessType: 'Interactive' });
  });
  it('⛔ what belongs to the Mac app says so, and a Mac then calls it by the app’s name', async () => {
    const entryOf = async (node) => { const at = computer({ platform: 'darwin', node, says: (line) => { if (line.includes(' bootstrap ')) at.comes(); } }); await at.starter.on(); return readFileSync(join(at.home, 'Library', 'LaunchAgents', 'com.recued.workshop.plist'), 'utf8'); };
    assert.match(await entryOf('/Applications/Recued Workshop.app/Contents/MacOS/node'), /<key>AssociatedBundleIdentifiers<\/key><string>com\.recued\.workshop<\/string>/); assert.doesNotMatch(await entryOf('/there/node'), /AssociatedBundle/);
  });
  it('⛔ a Mac that is still taking the old one off, or was told never to start it, is asked again', async () => {
    let refuses = 2; const at = computer({ platform: 'darwin', says: (line) => { if (!line.includes(' bootstrap ')) return undefined; if (refuses > 0) { refuses -= 1; return { ok: false, said: 'Bootstrap failed: 5: Input/output error' }; } at.comes(); return undefined; } });
    assert.equal(await at.starter.on(), true); assert.deepEqual(at.told.map((line) => line.split(' ')[1]), ['bootout', 'bootstrap', 'enable', 'bootstrap', 'enable', 'bootstrap']);
  });
  it('⛔ on Linux it is a unit of the account’s own, whatever stands in a path', async () => {
    const at = computer({ platform: 'linux', main: '/100% "my" $HOME\\app/main.mjs', says: (line) => { if (line.includes(' restart ')) at.comes(); } }), entry = join(at.home, '.config', 'systemd', 'user', 'recued-workshop.service'); assert.equal(await at.starter.on(), true);
    const text = readFileSync(entry, 'utf8'); assert.ok(text.includes('ExecStart="/there/node" "/100%% \\"my\\" $$HOME\\\\app/main.mjs" "--by-itself"\n'), text); assert.match(text, /Restart=on-failure/); assert.match(text, /WantedBy=default\.target/);
    const unit = 'recued-workshop.service', ways = ['show-environment', 'daemon-reload', `enable ${unit}`, `restart ${unit}`]; await at.starter.can(); assert.deepEqual(at.told.sort(), ways.map((way) => `systemctl --user ${way}`).sort());
    at.told.length = 0; await at.starter.off(); assert.ok(!existsSync(entry)); assert.deepEqual(at.told, [`systemctl --user disable ${unit}`, 'systemctl --user daemon-reload'], 'what runs is not ended');
  });
  it('a Linux without such a list is not asked to keep one', async () => { const at = computer({ platform: 'linux', says: () => ({ ok: false, said: 'Failed to connect to bus' }) }); assert.equal(await at.starter.can(), false); assert.equal(await computer({ platform: 'freebsd' }).starter.can(), false); });
  it('⛔ on Windows it is a link that starts the app without a window, and one that breaks off leaves another in its place', async () => {
    const at = computer({ platform: 'win32', node: 'C:\\Program Files\\nodejs\\node.exe', main: 'C:\\Users\\Ann O’Neil\\it\'s\\main.mjs', begin: (command) => { at.begun.push(command); at.comes(); return true; } }); assert.equal(await at.starter.can(), true); await at.starter.on(); const [line] = at.told; assert.match(line, /powershell\.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand [\w+/=]+$/);
    const does = Buffer.from(line.split(' ').at(-1), 'base64').toString('utf16le'); assert.ok(does.includes("$one.TargetPath='C:\\Program Files\\nodejs\\node.exe'")); assert.ok(does.includes('$one.Arguments=\'"C:\\Users\\Ann O’’Neil\\it\'\'s\\main.mjs" "--unseen" "--by-itself"\''), does); assert.match(does, /Startup\/Recued Workshop\.lnk|Startup\\Recued Workshop\.lnk/); assert.match(does, /\$one\.WindowStyle=7/);
    const command = ['C:\\Program Files\\nodejs\\node.exe', 'C:\\Users\\Ann O’Neil\\it\'s\\main.mjs', '--by-itself']; assert.deepEqual(at.begun, [command]); at.starter.unseen(); assert.deepEqual(at.begun.at(-1), command); at.starter.again(); assert.equal(at.begun.length, 2, 'one in a window leaves nothing behind');
    const own = computer({ platform: 'win32', by_itself: true }); own.starter.again(); assert.deepEqual(own.begun, [['/there/node', '/the app/main.mjs', '--by-itself', '--again']]); for (const platform of ['darwin', 'linux']) { const other = computer({ platform, by_itself: true }); other.starter.again(); assert.deepEqual(other.begun, [], `${platform} does that itself`); }
  });
  it('⛔ with another home than the account’s it touches nothing: a test, or `sudo`, is not this account signing in', async () => {
    for (const platform of ['darwin', 'linux', 'win32']) { const at = computer({ platform, account: homedir() }); assert.equal(await at.starter.can(), false); assert.equal(at.starter.isOn(), false); assert.deepEqual([at.told, at.begun], [[], []]); }
    // Nor does the one a test makes without a word about it.
    const home = newHome(), before = process.env.HOME; process.env.HOME = home; try { if (process.platform !== 'win32') assert.equal(await makeStarter({ folder: join(home, '.recued-workshop') }).can(), false); } finally { process.env.HOME = before; }
  });
  it('⛔ an app with settings of its own has an entry of its own, and is told them, because it starts with nothing else', async () => {
    const home = newHome(), all = ['one', 'two'].map((name) => computer({ platform: 'darwin', home, account: home, folder: join(home, name), env: { WORKSHOP_CONFIG: join(home, name, 'config.json'), WORKSHOP_ADDRESS: 'shop=1.local', SECRET: 'x' }, says: (line) => { if (line.includes(' bootstrap ')) { mkdirSync(join(home, name), { recursive: true }); writeFileSync(join(home, name, 'by-itself.txt'), ''); } } }));
    for (const at of all) await at.starter.on(); const files = all.map((at) => at.told.at(-1).split(/LaunchAgents[\\/]/)[1]); assert.equal(new Set(files).size, 2); for (const file of files) assert.match(file, /^com\.recued\.workshop-[a-f0-9]{8}\.plist$/);
    const given = [...readFileSync(join(home, 'Library', 'LaunchAgents', files[1]), 'utf8').matchAll(/<string>(WORKSHOP[^<]*)</g)].map(([, one]) => one.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')), env = {}; assert.doesNotMatch(given.join(), /SECRET/); takeGiven(['--by-itself', ...given, 'NODE_OPTIONS=--x', 'PATH=/x'], env); assert.deepEqual(env, { WORKSHOP_CONFIG: join(home, 'two', 'config.json'), WORKSHOP_ADDRESS: 'shop=1.local' });
  });
  it('⛔ what the computer starts and does not come is not said to work', async () => {
    const silent = computer({ platform: 'darwin' }); assert.equal(await silent.starter.start(0.2), false); assert.deepEqual([silent.starter.isOn(), silent.starter.has()], [true, false]);
    const refused = computer({ platform: 'linux', says: (line) => (line.includes(' enable ') ? { ok: false, said: 'Unit is masked.' } : undefined) }); await assert.rejects(refused.starter.on(), /Unit is masked\./); assert.equal(refused.starter.has(), false);
    // It came once. That says nothing about the entry as it is now.
    const at = computer({ platform: 'linux' }); at.comes(); assert.equal(await at.starter.start(0.2), false);
  });
  it('⛔ a closed window leaves no time to write the entry anew, which on Windows can take longer than a window has', async () => {
    const windows = computer({ platform: 'win32', begin: (command) => { windows.begun.push(command); windows.comes(); return true; } }); await windows.starter.on(); windows.told.length = 0; assert.equal(await windows.starter.start(1, false), true); assert.deepEqual([windows.told, windows.begun.length], [[], 2]);
    const mac = computer({ platform: 'darwin', says: (line) => { if (line.includes(' bootstrap ')) mac.comes(); } }), entry = join(mac.home, 'Library', 'LaunchAgents', 'com.recued.workshop.plist'); await mac.starter.on(); writeFileSync(entry, 'as it was'); assert.equal(await mac.starter.start(1, false), true); assert.equal(readFileSync(entry, 'utf8'), 'as it was'); await mac.starter.start(1); assert.notEqual(readFileSync(entry, 'utf8'), 'as it was');
  });
  it('⛔ what the computer says stays readable: never the whole command again', async () => {
    const node = process.execPath, does = (text, ms) => runs(node, ['-e', text], ms); assert.deepEqual(await does('console.error("Access is denied. "); process.exit(5)'), { ok: false, said: 'Access is denied.' }); assert.deepEqual(await does('process.exit(3)'), { ok: false, said: 'It ended with 3.' });
    assert.deepEqual(await does('setTimeout(() => {}, 60_000)', 300), { ok: false, said: 'It took too long.' }); assert.match((await runs(join(root, 'nothing'), [])).said, /ENOENT/); assert.deepEqual(await does('console.log("fine")'), { ok: true, said: 'fine' });
  });
  it('⛔ turned on by the one the computer started, it is not started a second time, and turned off by it, it runs on', async () => {
    const at = computer({ platform: 'darwin', by_itself: true }); await at.starter.on(); assert.deepEqual([at.starter.isOn(), at.starter.has(), at.told], [true, true, []]); await at.starter.off(); assert.deepEqual([at.starter.isOn(), at.told], [false, []]);
  });
  it('a Mac asks about some folders, about a Recued on another computer, and about the router', () => {
    const asks = (main, recued, { router, ...more } = {}) => computer({ platform: 'darwin', main, home: root, account: root, ...more }).starter.asks(recued, router), HERE = 'http://127.0.0.1:7717';
    assert.deepEqual(asks(join(root, 'recued-workshop', 'main.mjs'), HERE), ['background']); assert.deepEqual(asks(join(root, 'Documents', 'recued-workshop', 'main.mjs'), HERE), ['background', 'folder']); assert.deepEqual(asks(join(root, 'Documents of mine', 'main.mjs')), ['background']);
    assert.deepEqual(asks('/there/main.mjs', HERE, { router: true }), ['background', 'router']); assert.deepEqual(asks('/there/main.mjs', 'http://192.168.1.9:7717', { router: true }), ['background', 'network', 'router']); assert.deepEqual(asks('/there/main.mjs', HERE, { router: true, platform: 'linux' }), []);
    assert.deepEqual(asks(join(root, 'Downloads', 'main.mjs'), 'http://192.168.1.9:7717'), ['background', 'folder', 'network']); assert.deepEqual(asks('/Volumes/Stick/main.mjs', 'https://recued.example'), ['background', 'folder', 'network']); assert.deepEqual(asks(join(root, 'Documents', 'main.mjs'), 'http://192.168.1.9:7717', { platform: 'linux' }), []);
  });
  it('⛔ Homebrew clears away the version that runs now, so the entry leads to the link that stays', { skip: process.platform === 'win32' }, () => {
    const brew = join(root, 'homebrew'), node = join(brew, 'Cellar', 'node@24', '24.1.0', 'bin', 'node'); mkdirSync(dirname(node), { recursive: true }); writeFileSync(node, ''); assert.equal(lastingNode(node), node, 'there is no link'); mkdirSync(join(brew, 'opt')); symlinkSync(join(brew, 'Cellar', 'node@24', '24.1.0'), join(brew, 'opt', 'node@24'));
    assert.equal(lastingNode(node), join(brew, 'opt', 'node@24', 'bin', 'node')); const other = node.replace('24.1.0', '24.0.0'); mkdirSync(dirname(other), { recursive: true }); writeFileSync(other, ''); assert.equal(lastingNode(other), other, 'the link leads to another one'); assert.equal(lastingNode('/usr/bin/node'), '/usr/bin/node');
  });
});

describe('the file it writes to when it has no window', () => {
  it('⛔ only its owner reads it, every line says when, and it never grows past two of them', () => {
    const file = join(newHome(), 'settings', 'app.log'), write = makeLog(file, { most: 300, now: () => new Date(0) }); write('The app keeps trying.'); write('2026-12-25T10:00:00.000Z GET /api: %s', 7); assert.equal(readFileSync(file, 'utf8'), '1970-01-01T00:00:00.000Z The app keeps trying.\n2026-12-25T10:00:00.000Z GET /api: 7\n'); assert.ok(isClosed(file));
    for (let i = 0; i < 50; i += 1) write(`line ${i}`); assert.ok(statSync(file).size <= 300 && statSync(`${file}.1`).size <= 300); assert.match(readFileSync(file, 'utf8'), /line 49\n$/); const next = makeLog(file, { most: 300 }); for (let i = 50; i < 60; i += 1) next(`line ${i}`); assert.ok(statSync(file).size <= 300, 'it knows how long the one was that it found'); assert.ok(isClosed(file) && isClosed(`${file}.1`));
  });
  it('⛔ one that cannot be written ends nothing', () => { const folder = join(newHome(), 'app.log'); mkdirSync(folder); makeLog(folder)('Something'); });
});

it('a launcher that reaches the app through a folder link actually runs the command', () => {
  const home = newHome(), link = join(home, 'Recued Workshop'), file = join(home, 'settings', 'config.json');
  symlinkSync(dirname(import.meta.dirname), link, 'junction');
  writeConfig({ ...DEFAULTS, staff_listen: { host: '127.0.0.1', port: 0 } }, file);
  const said = execFileSync(process.execPath, [join(link, 'app/server/main.mjs'), '--stop'], {
    encoding: 'utf8', env: { HOME: home, USERPROFILE: home, WORKSHOP_CONFIG: file, PATH: '', SystemRoot: process.env.SystemRoot },
  });
  assert.match(said, /The app does not run/);
});

/** A closed window and an ended program are signals here. Windows has none that a test could send: there it was tried by hand, with a real window. */
describe('the program', { skip: process.platform === 'win32' }, () => {
  const isFree = (port) => new Promise((done) => { const server = createServer(); server.once('error', () => done(false)); server.listen(port, '127.0.0.1', () => server.close(() => done(true))); });
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); }), until = async (is, what) => { for (const end = Date.now() + 90_000; !(await is());) { if (Date.now() > end) throw new Error(`it never came: ${what}`); await wait(40); } };
  const ends = []; afterEach(async () => { for (const end of ends.splice(0)) await end(); });
  /** An app that is set up, on a computer of its own. Its Recued does not answer, which is no reason not to start. `more`: what else its settings say, and `around` what is there for a name on the internet. */
  const setUp = async (more = {}, around) => {
    const home = newHome(), folder = join(home, '.recued-workshop'); if (around) writeFileSync(join(home, 'around.json'), JSON.stringify(around)); let port; do port = 20_000 + 2 * Math.floor(Math.random() * 15_000); while (!(await isFree(port)) || !(await isFree(port + 1)));
    writeConfig({ ...DEFAULTS, recued: 'http://127.0.0.1:1', industry: 'auto-repair', board_key: 'b', page_key: 'p', people: [], pictures: join(home, 'pictures'), staff_url: `http://127.0.0.1:${port}`, staff_listen: { host: '127.0.0.1', port }, customer_listen: { host: '127.0.0.1', port: port + 1 }, ...more }, join(folder, 'config.json')); if (around) writeFileSync(join(folder, 'authority.json'), JSON.stringify(around.given));
    const shown = join(home, 'shown.txt'), browser = join(home, 'browser'); mkdirSync(browser); for (const name of ['open', 'xdg-open']) writeFileSync(join(browser, name), '#!/bin/sh\necho "$1" >> "$HOME/shown.txt"\n', { mode: 0o755 });
    const start = (...args) => { const child = spawn(process.execPath, [join(import.meta.dirname, 'helpers', 'program.mjs'), ...args], { env: { HOME: home, PATH: `${browser}:/usr/bin:/bin` }, stdio: ['ignore', 'pipe', 'pipe'] }); let said = ''; for (const out of [child.stdout, child.stderr]) out.on('data', (text) => { said += text; }); const over = new Promise((done) => { child.once('exit', (code, signal) => done(code ?? signal)); }); return { over, said: () => said, end: (signal) => { child.kill(signal); return over; } }; };
    /** Who has the door: `window`, `by itself` or nobody. */
    const who = async () => { leavePass(folder, port); const said = await fetch(`http://127.0.0.1:${port}/api/setup/here?n=${'a'.repeat(32)}`).then((reply) => reply.json(), () => undefined); return said === undefined ? 'nobody' : said.by_itself ? 'by itself' : 'window'; };
    let token; const ask = async (path, body) => (await fetch(`http://127.0.0.1:${port}/api/setup${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, ...(token ? { 'x-setup': token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
    const turn = async (on) => { token = undefined; ({ token } = await ask('/open', { pass: leavePass(folder, port).pass })); assert.deepEqual(await ask('/by-itself', { on }), { ok: true }); return (await ask('')).by_itself; };
    const window = start(); ends.push(async () => { await start('off').over; await window.end('SIGKILL'); }); await until(async () => await who() === 'window', 'the one in a window');
    return { home, folder, port, start, who, ask, turn, window, shown: () => (existsSync(shown) ? readFileSync(shown, 'utf8') : ''), log: () => readFileSync(join(folder, 'app.log'), 'utf8') };
  };
  it('⛔ closing its window does not end it once it starts by itself, and it writes to its file then', async () => {
    const at = await setUp(), entry = join(at.home, 'Library', 'LaunchAgents', 'com.recued.workshop.plist'); assert.deepEqual(await at.turn(true), { on: true, came: true, asks: ['background'] }); const written = statSync(entry).mtimeMs; assert.equal(await at.who(), 'window', 'there is one at a time'); assert.equal(await at.start('--by-itself').over, 0, 'so the computer does not try it again'); assert.equal(await at.window.end('SIGHUP'), 0); assert.match(at.window.said(), /The app goes on by itself\./); await until(async () => await at.who() === 'by itself', 'the one by itself'); assert.equal(statSync(entry).mtimeMs, written, 'a window that is closed has no time to write it again');
    await until(() => at.log().includes('Recued does not answer'), 'its file'); assert.match(at.log(), /^\d{4}-\d\d-\d\dT\S+ For the shop: http/m); assert.ok(isClosed(join(at.folder, 'app.log')));
    // The next time somebody signs in, and never before that, the computer starts it.
    assert.equal(await at.start('off').over, 0); assert.equal(await at.who(), 'nobody'); assert.equal(await at.start('on').over, 0); await until(async () => await at.who() === 'by itself', 'after the computer was off');
  });
  it('⛔ `npm start` starts it anew, for an update, `npm run setup` opens its page and leaves it alone, and `npm stop` ends it', async () => {
    const at = await setUp(); await at.turn(true); const second = at.start(); assert.equal(await second.over, 1); assert.match(second.said(), /runs already, in another window/); assert.equal(await at.who(), 'window'); await at.window.end('SIGTERM'); await until(async () => await at.who() === 'by itself', 'the one by itself');
    const pid = () => Object.values(JSON.parse(readFileSync(join(at.home, 'computer.json'), 'utf8')))[0].pid, before = pid(), page = at.start('--setup'); assert.equal(await page.over, 0); assert.match(page.said(), /#pass=/); assert.equal(pid(), before);
    const anew = at.start(); assert.equal(await anew.over, 0); assert.match(anew.said(), /For the shop: [\s\S]*The app runs\./); assert.equal(await at.who(), 'by itself'); assert.notEqual(pid(), before);
    const stop = at.start('--stop'); assert.equal(await stop.over, 0); assert.match(stop.said(), /It starts again when you sign in/); assert.equal(await at.who(), 'nobody'); await wait(300); assert.equal(await at.who(), 'nobody'); const none = at.start('--stop'); assert.equal(await none.over, 0); assert.match(none.said(), /does not run/);
    // From nothing, too.
    const cold = at.start('--setup'); assert.equal(await cold.over, 0); assert.match(cold.said(), /The app runs\.[\s\S]*#pass=/); assert.equal(await at.who(), 'by itself');
  });
  it('⛔ without a terminal its page opens for the Mac app, and for nobody else', async () => {
    const at = await setUp(); assert.equal(await at.start('--manager').over, 0); await wait(300); assert.equal(at.shown(), ''); assert.equal(await at.start('--manager', '--app').over, 0);
    await until(() => at.shown() !== '', 'the browser'); assert.equal(at.shown(), `${join(at.folder, 'setup.html')}\n`); assert.equal(await at.who(), 'window', 'the one that runs goes on');
  });
  it('⛔ whoever opens it after an update gets the new one: the one from before makes room, and a newer one does not', async () => {
    const at = await setUp(); assert.equal(await at.window.end('SIGTERM'), 0);
    /** One of another version at the same door. Those before 5.26 do not say which they are. */
    const other = async (version) => {
      let over = false; const server = createWebServer((req, res) => {
        const url = new URL(req.url, 'http://x'); if (url.pathname === '/api/setup/end') { over = true; server.close(); res.once('finish', () => server.closeAllConnections()); } res.end(JSON.stringify(url.pathname === '/api/setup/here' ? { here: proofOf(at.folder, at.port, url.searchParams.get('n')), by_itself: false, ...(version && { version }) } : { ok: true }));
      }); await new Promise((done) => { server.listen(at.port, '127.0.0.1', done); }); ends.push(async () => { server.closeAllConnections(); server.close(); }); return () => over;
    };
    const newer = await other('999.0.0'), page = at.start('--manager'); assert.equal(await page.over, 0); assert.match(page.said(), /#pass=/); assert.equal(newer(), false); await ends.pop()(); await wait(100);
    const before = await other(), now = at.start('--manager'); try { await until(async () => before() && await at.who() === 'window' && /#pass=/.test(now.said()), 'the new one'); } finally { await now.end('SIGTERM'); }
  });
  it('⛔ turned off, it runs on until it is ended, and then as long as a window is open', async () => {
    const at = await setUp(); await at.turn(true); await at.window.end('SIGTERM'); await until(async () => await at.who() === 'by itself', 'the one by itself'); assert.deepEqual(await at.turn(false), { on: false, came: false, asks: ['background'] }); assert.equal(await at.who(), 'by itself'); assert.match((await at.ask('')).said, /app\.log$/);
    const window = at.start(); try { await until(async () => await at.who() === 'window', 'the one in a window'); assert.equal(await window.end('SIGTERM'), 0); assert.doesNotMatch(window.said(), /by itself/); assert.equal(await at.who(), 'nobody'); await at.start('on').over; await wait(300); assert.equal(await at.who(), 'nobody'); } finally { await window.end('SIGKILL'); }
  });
  it('⛔ a name on the internet comes up with the app and goes with it, however that ends: nothing is left that lets anybody in', async () => {
    const router = await makeStandInRouter(), [https, http] = await freeOnes(2), given = makeCertificate(NAME); ends.push(() => router.end()); const at = await setUp({ named: { by: 'caddy', name: NAME, led: US }, customer_url: `https://${NAME}` }, { router: { url: router.url }, ports: { https, http }, given });
    const { secret } = readConfig(join(at.folder, 'config.json')), opens = async () => (await come({ name: NAME, port: https, secret, trusts: [given.cert] })).ours === true, caddy = () => JSON.parse(readFileSync(join(at.folder, 'caddy', 'data', 'around.json'), 'utf8')).pid, lives = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    await until(opens, 'the page'); const first = caddy(); assert.deepEqual(router.leads(), [`443 ${US}:${https} Recued Workshop`, `80 ${US}:${http} Recued Workshop`]); assert.equal(await at.window.end('SIGTERM'), 0); assert.deepEqual([lives(first), router.leads()], [false, []]);
    // Killed, it can tell nobody. The Caddy ends all the same, and the router forgets it within the hour.
    const again = at.start(); ends.push(() => again.end('SIGKILL')); await until(opens, 'the page again'); const second = caddy(); assert.notEqual(second, first); await again.end('SIGKILL'); await until(() => !lives(second), 'the end of the Caddy');
  });
  it('⛔ another program at its port is no app of ours: it says so in its file, and that it breaks off makes the computer try again', async () => {
    const at = await setUp(); await at.turn(true); const stop = at.start('--stop'); await stop.over; const other = createServer((socket) => socket.destroy()); await new Promise((done) => { other.listen(at.port, '127.0.0.1', done); });
    try { const one = at.start('--by-itself'); assert.equal(await one.over, 1); assert.match(at.log(), new RegExp(`Another program has port ${at.port}`)); assert.equal(one.said(), '', 'there is no window'); } finally { await new Promise((done) => { other.close(done); }); }
    // A list that cannot be written keeps nobody from starting it in a window.
    const place = join(at.home, 'Library', 'LaunchAgents'), entry = join(place, 'com.recued.workshop.plist'); rmSync(entry); mkdirSync(entry); const window = at.start(); ends.push(() => window.end('SIGKILL')); await until(async () => await at.who() === 'window', 'the one in a window'); assert.match(window.said(), /EISDIR[\s\S]*so it runs in this window now/); await window.end('SIGKILL'); rmSync(entry, { recursive: true });
    // Whatever else ends it stands there too. Windows starts nothing a second time, so there it leaves another one in its place, that waits a moment first.
    writeFileSync(join(at.folder, 'config.json'), '{'); const broken = at.start('--by-itself'), begun = () => readFileSync(join(at.home, 'computer.log'), 'utf8').split('\n').filter((line) => line.startsWith('begins')); assert.equal(await broken.over, 1); assert.match(at.log(), /SyntaxError[\s\S]*config/i);
    assert.deepEqual(begun(), []); assert.equal(await at.start('win32', '--by-itself').over, 1); assert.deepEqual(begun(), ['begins --by-itself --again']);
    rmSync(join(at.folder, 'config.json')); for (const there of [[], ['win32']]) assert.equal(await at.start(...there, '--by-itself').over, 0, 'an app that was taken away is not tried for ever'); assert.equal(begun().length, 1);
  });
  it('⛔ a pass that somebody else leaves in the same moment keeps nobody from finding or ending the one that runs', async () => {
    const at = await setUp(), asked = []; await at.window.end('SIGTERM');
    const app = createWebServer((req, res) => { const { pathname, searchParams } = new URL(req.url, 'http://it'), what = pathname.split('/').at(-1), first = !asked.includes(what); asked.push(what); let body = ''; req.on('data', (text) => { body += text; }); req.on('end', () => {
      if (what === 'here') { const here = proofOf(at.folder, at.port, searchParams.get('n')); if (first) leavePass(at.folder, at.port); res.end(JSON.stringify({ here, by_itself: true })); return; }
      if (first) leavePass(at.folder, at.port); const ok = takePass(at.folder, JSON.parse(body).pass); res.end(JSON.stringify(ok ? { ok } : { ok, why: 'pass' })); if (ok) { app.close(); app.closeAllConnections(); }
    }); }); await new Promise((done) => { app.listen(at.port, '127.0.0.1', done); });
    try { const stop = at.start('--stop'); assert.equal(await stop.over, 0, stop.said()); assert.match(stop.said(), /The app has stopped\./); assert.deepEqual(asked, ['here', 'here', 'end', 'end']); } finally { app.close(); app.closeAllConnections(); }
  });
  it('⛔ nobody ends it without the pass that only this account can read', async () => {
    const at = await setUp(), end = (body, headers = {}) => fetch(`http://127.0.0.1:${at.port}/api/setup/end`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }).then((reply) => reply.json()); leavePass(at.folder, at.port);
    for (const body of [{}, { pass: 'x'.repeat(32) }, { pass: null }]) assert.equal((await end(body)).why, 'pass'); assert.equal((await end({}, { origin: 'https://elsewhere.example' })).why, 'page'); assert.equal(await at.who(), 'window');
  });
});
