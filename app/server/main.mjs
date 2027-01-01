/** Starts the app: one listener for the shop's own network, and one that serves only the customers' pages. Until the app is set up, there
 *  is the setup page and nothing else, for this computer alone.
 *
 *    npm start            starts the app, also in the place of one that runs by itself; the first time it opens the setup page
 *    npm run manager      opens Workshop Manager, or guided setup on a new computer
 *    npm run setup        opens the setup page of an app that runs, or starts it first
 *    npm stop             ends it
 *
 *  Once it is set up, the computer starts it by itself (`by-itself.mjs`), and then it has no window. There is never more than one with the
 *  same settings: a window that is closed leaves the app to the computer. */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeLog, makeStarter, takeGiven } from './by-itself.mjs';
import { makeCaddy } from './caddy.mjs';
import { DEFAULTS, commands, configFile, readConfig, saver } from './config.mjs';
import { compare, workshop as version } from './updates.mjs';
import { makeRecuedInstaller } from './recued-installer.mjs';
import { makeCustomer } from './customer.mjs';
import { makeDoor } from './door.mjs';
import { Refused, askedHere, fromOwnPage, handler, json, makeFiles } from './http.mjs';
import { readKits, toolsIn } from './kits.mjs';
import { makeNamed } from './named.mjs';
import { addressHere, isInside, nobodyAt } from './network.mjs';
import { makeOld } from './old.mjs';
import { dropPass, leavePass, proofOf } from './pass.mjs';
import { makePictures } from './pictures.mjs';
import { makeRouter } from './router.mjs';
import { sample } from './sample.mjs';
import { makeSecrets } from './secrets.mjs';
import { makeSetup } from './setup.mjs';
import { makeWorkshop } from './workshop.mjs';
import { makeShop } from './shop.mjs';
import { makeFaceScans } from './face-scan.mjs';
import { makeMatchStore } from './album-matches.mjs';
import { makeFaceRuntime } from './face-runtime.mjs';
import { makeStaff } from './staff.mjs';
import { makeOperations } from './operations.mjs';
import { makeBackgroundImport } from './background-import.mjs';
import { makeMigrations } from './migrations.mjs';
import { makeAutomations } from './automations.mjs';
import { makeTailscale } from './tailscale.mjs';
import { makeStandIns } from './stand-ins.mjs';
import { logoIn } from './yours.mjs';

const PAGE = resolve(dirname(fileURLToPath(import.meta.url)), '../page');
const SHARED = ['shell.css', 'ui.js', 'steady.js', 'words.js', 'look.js', 'format.js', 'fields.js', 'times.js', 'screens.js', 'blocks/offer.js', 'blocks/book.js', 'blocks/signup.js', 'blocks/visit.js', 'blocks/visit-report.js'];
const DOCUMENTS = ['document-model.js', 'document-paper.js', 'document-history.js', 'document-payments.js', 'document-requests.js', 'document-staff.js', 'documents.css'];
const examples = Object.fromEntries(['model.js', 'sheets.js', 'menu.js', 'rehearsal.js', 'launch.js', 'register-columns.js', 'scenarios.js', 'forms.js', 'blueprint.js', 'choices.js', 'studio.js', 'welcome.js', 'industries.js', 'service.js', 'style.css']
  .map(file => ['shared/sample/' + file, new URL('../../shared/sample/' + file, import.meta.url)]));
const GUIDES = [...Object.keys(examples), 'sample-setup.js', 'start-setup.js', 'first-steps.js', 'overview-setup.js', 'weekly-review.js', 'results-setup.js', 'documents-setup.js', 'pricing-setup.js', 'care-setup.js', 'sharing-setup.js', 'company-setup.js', 'manager-setup.js', 'manager-setup.css', 'apps-setup.js', 'file-review.js', 'import-setup.js', 'business-setup.js', 'dashboard-setup.js', 'team-setup.js', 'templates-setup.js', 'opening-setup.js', 'launch-setup.js', 'updates-setup.js', 'trouble-setup.js', 'exercise.js', 'blocks/roster.js', 'read-excel-file.min.js', 'spreadsheet.js', 'onboarding.js', 'setup-assistant.js', 'appearance.js', 'practice.js', 'practice-portrait.jpg', 'practice-wide.jpg'];
const REVIEWS = ['blocks/shortlist.js', 'shortlist.css', 'blocks/audience.js', 'blocks/audience-model.js', 'audience.css', 'blocks/prospects.js', 'blocks/prospect-model.js', 'blocks/register-clock.js'];
const SETUP = [...REVIEWS, ...GUIDES, ...DOCUMENTS, 'pricing.js', 'prices.js', 'shell.css', 'ui.js', 'words.js', 'look.js', 'format.js', 'setup.html', 'setup.js', 'setup-guide.js', 'recued-setup.js', 'maintenance-setup.js', 'album-setup.js', 'icon.svg'];
const STAFF = [...REVIEWS, ...SHARED, ...DOCUMENTS, 'pricing.js', 'prices.js', 'my-training.js', 'training.html', 'training.js', 'operations-model.js', 'blocks/operations.js', 'blocks/shift-work.js', 'automation.js', 'blocks/automations.js', 'index.html', 'app.js', 'store.js', 'things.js', 'send.js', 'camera.js', 'pictures.js', 'share.js', 'fill.js', 'setup.html', 'setup.js', 'setup-guide.js', 'recued-setup.js', 'maintenance-setup.js', 'album-setup.js', 'sw.js', 'icon.svg', 'app.webmanifest',
  'background.js', 'staff-request.js', 'blocks/field-sync.js', 'blocks/field-draft.js',
  'register.css', 'register-pages.js', 'blocks/register-visit.js', 'blocks/register-offline.js', 'blocks/register-work.js', 'blocks/register-tools.js', 'blocks/register.js', 'blocks/register-model.js', 'blocks/register-summary.js', 'blocks/register-editor.js', 'blocks/register-schedule.js', 'blocks/register-views.js', 'blocks/register-links.js', 'blocks/register-import.js', 'blocks/register-migration.js', 'blocks/register-sources.js',
  'blocks/customers.js', 'blocks/library.js', 'blocks/library-ui.js', 'blocks/directory.js',
  ...GUIDES, 'blocks/album.js', 'blocks/album-desk.js', 'blocks/collection.js', 'blocks/guest-review.js', 'blocks/board.js', 'blocks/number.js', 'blocks/page.js', 'blocks/form.js', 'blocks/checklist.js', 'blocks/lines.js', 'blocks/message.js', 'blocks/draft.js'];
const CUSTOMER = [...SHARED, 'document-review.html', 'document-review.js', 'document-paper.js', 'documents.css', 'check.html', 'check.js', 'customer.html', 'customer.js', 'blocks/service-page.js', 'answers.js', 'icon.svg'];
// Chromium fetches a module worker without the remote device cookie. Give it
// a self-contained classic worker built from the same small, DOM-free modules
// as the page. Only these named imports and top-level exports are used here.
function staffWorker(script) {
  const modules = ['store.js', 'staff-request.js', 'send.js', 'blocks/field-sync.js', 'background.js'];
  return [...modules.map((file) => readFileSync(resolve(PAGE, file), 'utf8')), script]
    .map((text) => text.replace(/^import \{[^}]*\} from '[^']+';$/gm, '').replace(/^export /gm, '')).join('\n');
}
// Browser mounts shared/ beside the page. Keep imports inside the current
// staff path, including when the entire app is hosted under /staff/<app>/.
const pageImports = code => code.replaceAll("from '../../shared/sample/", "from './shared/sample/")
  .replaceAll("from '../../../shared/sample/", "from '../shared/sample/");
const withSetup = (names) => makeFiles(PAGE, names, {
  'pricing.js': pageImports, 'blocks/register-import.js': pageImports,
  'launch-setup.js': pageImports, 'start-setup.js': pageImports, 'sample-setup.js': pageImports,
  'sw.js': staffWorker, 'setup.html': (html) => html.replace('__COMMANDS__', JSON.stringify(commands)) },
  { ...examples, 'read-excel-file.min.js': new URL('bundle/read-excel-file.min.js', import.meta.resolve('read-excel-file/package.json')) });
const FORMAT = readFileSync(resolve(PAGE, '../LAYOUT.md'), 'utf8');

/** How long an idle connection stays open. A proxy lets go of its own after two minutes (Caddy), and has to be first: one that
 *  this end closes in the moment a tap comes over it answers nothing. */
const KEPT = { keepAliveTimeout: 150_000 };
const print = (line) => console.log(`${new Date().toISOString()} ${line}`);
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const listen = (server, { host, port }) => new Promise((done, fail) => { server.once('error', fail); server.listen(port, host, () => done(server.address().port)); });
const end = (server) => new Promise((done) => { server.closeAllConnections(); server.close(done); });

export const startApp = async (config, { log = print, folder = dirname(configFile()), seconds, door = makeDoor({ url: config.recued, log }), setup, standIns = makeStandIns() } = {}) => {
  const secrets = makeSecrets(config.secret), pictures = makePictures({ folder: config.pictures });
  const attached = process.env.WORKSHOP_CAMERA_FOLDER;
  const matches = makeMatchStore({ folder, root: config.pictures });
  const scans = makeFaceScans({ root: config.pictures, runtime: setup?.faces ?? makeFaceRuntime({ folder }), cameraFolder: () => attached || config.camera_folder });
  const shop = makeShop({ door, config, file: join(folder, 'layouts.json'), ...(seconds ? { seconds } : {}), log });
  const old = makeOld({ list: join(folder, 'pictures.txt'), left: join(folder, 'left.json'), shop, pictures, log });
  /** What both doors have besides their own pages: the shop's logo, and the proof that this is the door an address should lead to. */
  const both = (name, route) => (req, res, url) => {
    if (url.pathname === '/here' && /^[a-f0-9]{8,64}$/.test(url.searchParams.get('n') ?? '')) return json(res, 200, { here: secrets.here(name, url.searchParams.get('n')) });
    if (url.pathname !== '/logo') return route(req, res, url);
    const logo = logoIn(folder);
    if (logo === undefined) { res.writeHead(404); res.end(); return undefined; }
    res.writeHead(200, { 'content-type': logo.endsWith('.svg') ? 'image/svg+xml' : logo.endsWith('.png') ? 'image/png' : 'image/jpeg', 'cache-control': 'max-age=300', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
    res.end(readFileSync(logo)); return undefined;
  };
  /** Staff are in the shop. Whoever knocks from further away gets no answer at all, also on a computer that is open to the internet. */
  const near = (route) => (req, res, url) => { if (!isInside(req)) { req.socket.destroy(); return undefined; } return route(req, res, url); };
  const kits = setup?.kits ?? await readKits(), kit = kits.find((k) => k.id === config.industry);
  const toolsFor = setup?.toolsFor ?? toolsIn(kits);
  const automations = kit?.automations && makeAutomations({ kit, folder, config, shop, door, log });
  if (automations) shop.automationHealth = automations.health;
  const operations = kit?.operations && makeOperations({ kit, folder, config, shop, door, matches, log });
  // Pause only between checks, after the current result is saved. Keep
  // the runner's own ordering with staff edits, approvals and retries.
  const rules = automations ?? (kit?.operations?.access && operations);
  if (rules) shop.ruleChecks = { exclusive: rules.exclusive, wake: rules.wake };
  const backgroundImport = kit?.operations?.camera && makeBackgroundImport({ kit, folder, config, shop, door, matches, pictures, secrets, scans, operations, log });
  const migrations = kit?.migrations && makeMigrations({ kit, folder, config, door, shop, automations });
  const staffPage = both('staff', makeStaff({ migrations, operations, backgroundImport, automations, toolsFor, shop, door, pictures, scans, matches, secrets, config, files: withSetup(STAFF), old, sample, format: FORMAT, setup, standIns }));
  const staff = createServer(KEPT, handler(near(staffPage), log));
  const customer = createServer(KEPT, handler(both('customer', makeCustomer({ documentReview: setup?.documentReview, confirmDevice: setup?.firstDay?.customer, operations, shop, door, pictures, scans, secrets, config, files: makeFiles(PAGE, CUSTOMER), waiting: join(folder, 'waiting.json') })), log));
  const ports = { staff: await listen(staff, config.staff_listen) };
  try { ports.customer = await listen(customer, config.customer_listen); } catch (error) { await end(staff); throw error; }
  await shop.start();
  const remoteFiles = new Set(['/', '/logo', '/layout.md', ...STAFF.filter((name) => !/setup/.test(name)).map((name) => '/' + name)]);
  await setup?.remote?.start({ route: staffPage, files: remoteFiles }, shop);
  automations?.start(); operations?.start(); backgroundImport?.start();
  const clean = () => matches.tidy().catch((error) => log(error.message));
  await clean();
  const cleanup = setInterval(clean, 60_000);
  const daily = async () => { await pictures.tidy(); await old.tidy(); };
  const timer = setInterval(() => void daily().catch((error) => log(String(error?.stack ?? error))), 6 * 3_600_000);
  return { ports, shop, daily, stop: async () => { clearInterval(timer); clearInterval(cleanup); await migrations?.stop(); await backgroundImport?.stop(); await operations?.stop(); await automations?.stop(); shop.stop(); await Promise.all([end(staff), end(customer), setup?.remote?.stop(), scans.stop(), clean()]); } };
};

/** The setup page by itself, until there is an app to start. Only this computer can reach it, and only by its own address: a website can call
 *  itself by any name, also by one that leads here. */
export const startSetup = async ({ setup, port, log = print }) => {
  const files = withSetup(SETUP);
  const server = createServer(KEPT, handler((req, res, url) => {
    if (!askedHere(req) || (req.method !== 'GET' && !fromOwnPage(req))) throw new Refused(403, { why: 'page' });
    if (url.pathname.startsWith('/api/setup')) return setup.route(req, res, url);
    if (url.pathname === '/api/look') return json(res, 200, { ok: true, words: {}, look: {} });
    if (url.pathname === '/') { res.writeHead(302, { location: '/setup' }); res.end(); return undefined; }
    if (files.send(req, res, url.pathname === '/setup' ? '/setup.html' : url.pathname)) return undefined;
    throw new Refused(404, { why: 'page' });
  }, log));
  return { port: await listen(server, { host: '127.0.0.1', port }), stop: () => end(server),
    // Release the listening socket immediately, but let a restore in flight
    // return its result after the installed server has bound the same port.
    handover: () => { server.close(); } };
};

/** The ports the app can take for the shop, each with the next one for customers: the usual ones, unless another program has them. */
const portsFrom = (first) => Array.from({ length: 20 }, (_, i) => first + 2 * i);
const freePorts = async (first) => { for (const port of portsFrom(first)) if ((await Promise.all([port, port + 1].map(nobodyAt))).every(Boolean)) return { staff: port, customer: port + 1 }; throw new Error(`Nothing is free between port ${first} and ${first + 40}.`); };
/** The app that answers there, if it is one with these settings: only then it can read the pass that was just left for it. It also says whether the
 *  computer started it. Somebody else may leave another pass between its look and ours, so one wrong answer is not the last word. */
export const appAt = async (port, folder) => {
  for (let i = 0; i < 4; i += 1) {
    const n = randomBytes(16).toString('hex'), said = await fetch(`http://127.0.0.1:${port}/api/setup/here?n=${n}`, { redirect: 'manual', signal: AbortSignal.timeout(2500) }).then((reply) => reply.json()).catch(() => undefined);
    if (typeof said?.here !== 'string') return undefined; if (said.here === proofOf(folder, port, n)) return { port, by_itself: said.by_itself === true, version: String(said.version ?? '0') };
  }
  return undefined;
};
/** Whether the app has this door already, with these same settings. Asking takes no pass, which somebody may be about to use. */
const isOurs = async ({ secret, staff_listen: { port } }) => {
  const n = randomBytes(16).toString('hex'), said = await fetch(`http://127.0.0.1:${port}/here?n=${n}`, { redirect: 'manual', signal: AbortSignal.timeout(2500) }).then((reply) => reply.json()).catch(() => undefined);
  return said?.here === makeSecrets(secret).here('staff', n);
};
/** Opens the page in the browser, by the file with the pass. */
const openPage = (file) => {
  const [command, ...args] = { darwin: ['open', file], win32: ['rundll32', 'url.dll,FileProtocolHandler', file] }[process.platform] ?? ['xdg-open', file];
  const child = spawn(command, args, { stdio: 'ignore', detached: true }); child.once('error', () => undefined); child.unref();
};
/** Somebody sits here if there is a terminal, or if the Mac app started it. */
const show = ({ link, file }, seen) => { if (seen) openPage(file); console.log(`This page sets it up. If it does not open by itself, or shows an error, open it here, on this computer:\n\n  ${link}\n\nThe link is for you alone: it works once, for ten minutes.`); };
const ALONE = `It needs no window, so you can close this one. “${commands.stop}” ends it.`;

/** One setup and one pair of doors per app. Only the original app owns
 * the computer's startup entry and the managed Recued installation. */
export function serveApp({ kits, file, settings, ports, apps, pictures }, options) {
  const folder = dirname(file), save = saver(settings, file), standIns = makeStandIns();
  const pathWord = () => kits.find(kit => kit.id === settings.current?.industry)?.pathWord ?? 'shop';
  const named = makeNamed({ settings, save, pathWord, caddy: makeCaddy({ folder, log: print }), router: makeRouter(), log: print, ...options.naming });
  let app = null, only = null;
  const start = async () => {
    if (!settings.current) { only = await startSetup({ setup, port: ports.staff }); return; }
    if (only) return begin(settings.current);
    app = await startApp(settings.current, { folder, setup, standIns });
    void named.start();
  };
  const begin = async config => {
    if (apps.id && (config.industry !== apps.id || config.recued !== apps.recued))
      throw new Error('Check the selected app and Recued address before restoring.');
    only?.handover();
    await app?.stop(); only = null; app = null;
    try { app = await startApp(config, { folder, setup, standIns }); settings.current = config; }
    catch (error) { only = await startSetup({ setup, port: ports.staff }); throw error; }
  };
  const setup = makeSetup({ ...options, kits, file, settings, begin, apps, pictures,
    ...(apps.id && { starter: null, installer: null, end: null }),
    shop: () => app?.shop ?? null, format: FORMAT, ports, standIns, log: print, tailscale: makeTailscale(), save, named });
  return { file, ports, settings, setup, get app() { return app; }, start,
    async stop() {
      await Promise.all([named.stop(), setup.stop()]);
      await Promise.all([app?.stop(), only?.stop()]);
    },
  };
}

/** `given`: what stands in for the computer's own list, in a test. */
export const run = async (args = process.argv.slice(2), given = {}) => {
  const by_itself = args.includes('--by-itself'); if (by_itself) takeGiven(args);
  const file = configFile(), folder = dirname(file), log = join(folder, 'app.log'), starter = makeStarter({ folder, by_itself, ...given });
  if (args.includes('--unseen')) { starter.unseen(); return; }
  if (by_itself) {
    // Nobody sees what it says, so that goes to a file, together with whatever may end it.
    const write = makeLog(log); console.log = write; console.error = write; process.on('uncaughtExceptionMonitor', (error) => write(String(error?.stack ?? error)));
    process.once('exit', (code) => { if (code !== 0) starter.again(); }); if (args.includes('--again')) await wait(10_000); starter.came();
  }
  const settings = { current: readConfig(file) }, first = Number(process.env.WORKSHOP_PORT) || 8790;
  const manager = args.includes('--manager') && settings.current !== null;
  const setsUp = manager || args.includes('--setup') || settings.current === null;
  const openPage = port => show(leavePass(folder, port, manager), process.stdout.isTTY || args.includes('--app'));
  // Somebody took the settings away, and the app with them.
  if (by_itself && settings.current === null) return;

  const could = settings.current === null ? portsFrom(first) : [settings.current.staff_listen.port];
  const running = async () => { leavePass(folder, could[0]); return (await Promise.all(could.map((port) => appAt(port, folder)))).find((one) => one !== undefined); };
  /** Ends the one that runs, and waits until its doors are free. With a pass that somebody else has taken the place of, it is asked again. */
  const ended = async ({ port }) => {
    for (let i = 0, why = 'pass'; i < 20 && why === 'pass'; i += 1) ({ why } = await fetch(`http://127.0.0.1:${port}/api/setup/end`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pass: leavePass(folder, port).pass }), signal: AbortSignal.timeout(5000) }).then((reply) => reply.json()).catch(() => ({})));
    const doors = [port, settings.current?.customer_listen.port ?? port];
    for (let i = 0; i < 150; i += 1) { if ((await Promise.all(doors.map(nobodyAt))).every(Boolean)) return; await wait(100); }
    throw new Error(`The app at port ${port} does not end.`);
  };
  const where = ({ staff_url, customer_url, staff_listen, customer_listen }) => { console.log(`For the shop: ${staff_url} (this computer: port ${staff_listen.port}).`); console.log(customer_url ? `For customers: ${customer_url} (this computer: port ${customer_listen.port}).` : `Customers have no address yet (this computer: port ${customer_listen.port}).`); };

  if (!by_itself) {
    const one = await running();
    if (args.includes('--stop')) {
      if (one === undefined) { dropPass(folder); console.log('The app does not run.'); return; }
      await ended(one); console.log(starter.isOn() ? `The app has stopped. It starts again when you sign in to this computer, or with “${commands.start}”.` : 'The app has stopped.'); return;
    }
    // It may run already. Then only its page is wanted, and never a second one beside it with the same settings. But one from before an update makes
    // room for this one: whoever opens the new one wants that, and the old one may go on unseen otherwise.
    const before = setsUp && one !== undefined && compare(one.version, version) < 0;
    if (setsUp && one !== undefined && !before) { openPage(one.port); return; }
    if (one?.by_itself === false && !before) { dropPass(folder); console.error(`The app runs already, in another window. “${commands.setup}” opens its page, “${commands.stop}” ends it.`); process.exitCode = 1; return; }
    if (one !== undefined) await ended(one); else dropPass(folder);
    if (settings.current !== null && starter.isOn()) {
      const { staff_listen: { port } } = settings.current; let up = await starter.start().catch((error) => { console.log(error.message); return false; }); for (let i = 0; up && !(await isOurs(settings.current)); i += 1) { await wait(100); if (i > 150) up = false; }
      if (up) { where(settings.current); console.log(`The app runs. ${ALONE}`); if (setsUp) openPage(port); else console.log(`To add people or change something: ${commands.setup}`); return; }
      console.log(`The app did not start by itself, so it runs in this window now. If it got that far, ${log} says why.`);
    }
  }

  let over = null;
  const ports = settings.current === null ? await freePorts(first) : { staff: settings.current.staff_listen.port, customer: settings.current.customer_listen.port };
  /** The end. One in a window leaves the app to the computer, where that is to start it: the shop does not stop because somebody closes a window. */
  const end = (stays) => { over ??= (async () => {
    // What lets customers in from the internet goes first. Whoever starts the app anew waits for its two doors, and finds the ports free then.
    await workshop.stop();
    if (stays && !by_itself && settings.current !== null && starter.isOn()) console.log(await starter.start(8, false).catch(() => false) ? `The app goes on by itself. ${ALONE}` : `The app did not start by itself. “${commands.start}” starts it again.`);
    process.exit(0);
  })(); };
  // For a computer on several networks, or one the shop knows by a name: WORKSHOP_ADDRESS says what the phones use.
  const chosen = process.env.WORKSHOP_ADDRESS, address = chosen ? async () => chosen : () => addressHere();
  const installer = makeRecuedInstaller();
  const workshop = makeWorkshop({ kits: await readKits(), file, settings, ports, first, log: print,
    create: spec => serveApp(spec, { installer, address, starter, naming: given.named, by_itself,
      said: by_itself ? log : null, end: () => { setTimeout(() => end(false), 50); } }) });
  // A closed window ends it as Ctrl+C does. Then nobody is left to read what it says, and that must not end it early.
  for (const out of [process.stdout, process.stderr]) out.on('error', () => undefined);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => end(true));

  if (settings.current === null) { await workshop.start(); openPage(ports.staff); return; }
  const config = settings.current;
  if (config.recued === DEFAULTS.recued && installer.managed()) {
    await installer.ensureRunning().catch(() => print('Workshop could not start Recued. Start Recued and reopen the setup.'));
  }
  try { await workshop.start(); } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    // The one in a window has the doors, and leaves them to this one when it is closed.
    if (by_itself && await isOurs(config)) return;
    console.error(by_itself ? `Another program has port ${error.port}. The app tries again in a moment.` : `Port ${error.port} is taken by another program. Close that, or give the app another port in ${file}.`); process.exitCode = 1; return;
  }
  const { app } = workshop.home;
  where(config); const state = app.shop.status().recued;
  if (state !== 'ok') console.log(state === 'board_key_off' ? `The key of the screens was revoked in Recued. “${commands.setup}” makes a new one.` : `Recued does not answer at ${config.recued} yet. The app keeps trying.`);
  const here = await address(), at = new URL(config.staff_url);
  if (at.protocol === 'http:' && at.hostname !== '127.0.0.1' && here !== null && here !== at.hostname) console.log(`This computer is now at ${here}, and the phones still look for it at ${at.hostname}. Run “${commands.setup}”.`);
  if (by_itself) return;
  if (setsUp) openPage(app.ports.staff); else console.log(`To add people or change something: ${commands.setup}`);
};
// A launcher can reach this file through a link. Node 24.0 and 24.1 lack import.meta.main.
if (import.meta.main ?? (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === import.meta.filename)) {
  // An older installation must still be able to stop before switching Node.js.
  if (!process.versions.node.startsWith('24.') && !process.argv.includes('--stop')) {
    console.error(`Workshop needs Node.js 24.x. This computer is using ${process.version}. Switch to Node.js 24 and try again.`);
    process.exitCode = 1;
  } else await run().catch((error) => { if (!process.argv.includes('--app')) throw error; console.error(error.message); process.exit(1); }); // The Mac app shows this to the owner.
}
