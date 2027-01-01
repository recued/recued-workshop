import { menuProfile } from '../../shared/sample/menu.js';
/** The setup page's side of the server. The page can do in Recued what its owner can, so it opens only for them: for whoever starts this
 *  program on this computer, who is handed a pass, or, once the app is installed, for someone with a pairing code from its Recued. Recued
 *  is asked for nothing until a button needs it, and is let go of as soon as the page is closed. No key of the owner's is ever written down. */
import { practiceRoom } from './practice-room.mjs';
import { improvements } from './improvements.mjs';
import { launchSteps } from './launch.mjs';
import { makeFirstDay } from './first-day.mjs';
import { accountFor } from './company.mjs';
import { dashboard } from './dashboard.mjs';
import { exampleResults } from './marketing-results.mjs';
import { keepTraining, makeTeamTraining } from './team-training.mjs';
import { makeTemplates } from './setup-templates.mjs';
import { makeRemote } from './remote.mjs';
import { asStarter } from '../../shared/sample/blueprint.js';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import QRCode from 'qrcode';
import { maintenance } from './maintenance.mjs';
import { DEFAULTS, configFile, saver, writeConfig } from './config.mjs';
import { Refused, askedHere, directlyHere, isPrivate, isThisComputer, json, jsonOf, makeLimit } from './http.mjs';
import { checkCameraFolder, pickCameraFolder } from './camera-folder.mjs';
import { makeOnboarding } from './onboarding.mjs';
import { canStore, photoChoices, preferences, setupProgress } from './setup-progress.mjs';
import { extraPacks, toolsIn } from './kits.mjs';
import { makeFaceRuntime } from './face-runtime.mjs';
import { contractName, install, letOut, letRun, makeKey, newEnough, newKey, prepare, resolvePacks, savedNow, stopRun, turnOff, unlessEnded } from './install.mjs';
import { addressHere } from './network.mjs';
import { exactly } from './listener.mjs';
import { OwnerError, pairOwner, whyOf } from './owner.mjs';
import { workshop } from './updates.mjs';
import { proofOf, takePass } from './pass.mjs';
import { answering, codeFrom, findRecued } from './recued.mjs';
import { makeSecrets, same } from './secrets.mjs';
import { makeStandIns } from './stand-ins.mjs';
import { makeUnfinished } from './unfinished.mjs';
import { normalCode } from '../page/blocks/roster.js';
import { makeYours } from './yours.mjs';

/** How long the page stays open when nobody touches it. */
const MINUTE = 60_000, OPEN_FOR = 15 * MINUTE;
/** Where Recued is, as a person types it: with or without http, and nothing after the address. */
const originOf = (typed) => { try { const { protocol, origin } = new URL(exactly(/^https?:\/\//i.test(typed) ? typed : `http://${typed}`)); return /^https?:$/.test(protocol) ? origin : null; } catch { return null; } };

/** `settings.current` is the app's own settings, or null before it is set up. `begin` starts the app with new ones, also in the place of one
 *  that runs, and `end` ends this program. `starter` puts it on the computer's list of what it starts, `by_itself` says that it was started by
 *  that, and `said` is the file it then writes to. `named` gives the customers' page a name on the internet. */
export const makeSetup = ({ kits, file = configFile(), settings, begin, installer = null, apps = null, shop = () => null, format = '', ports = { staff: 8790, customer: 8791 }, pictures = join(homedir(), 'Shop pictures'),
  local = findRecued, askCode = codeFrom, pair = pairOwner, address = addressHere, get = fetch, now = Date.now, standIns = makeStandIns({ now }), log = () => {}, starter = null, tailscale = null, save: persist = saver(settings, file), named = null, by_itself = false, said = null, end = () => {},
  faces = makeFaceRuntime({ folder: dirname(file) }), pickFolder = pickCameraFolder, attached = process.env.WORKSHOP_CAMERA_FOLDER }) => {
  const save = (change) => {
    const rows = settings.current?.staffProgress;
    // Retire training together with a departing account or changed identity.
    return persist(change.people && rows ? { ...change, staffProgress: keepTraining(change.people, rows) } : change);
  };
  const remote = makeRemote({ settings, save, named, standIns, now, log, trusts: named?.trusts });
  const folder = dirname(file), unfinished = makeUnfinished(join(folder, 'unfinished.json'));
  const progress = setupProgress({ folder, kits, now });
  const forget = () => { try { progress.clear(); } catch { log('Could not remove the saved setup choices.'); } };
  /** The one open page: its token, the line to Recued once there is one, what is under way, and the code last made for a device. */
  let open = null;
  /** Devices of the setup's that may still be on the owner's list: a line that was cut cannot take itself off. The next one does it. */
  let behind = [];
  const tries = makeLimit(6, now);
  /** A new line to Recued. One that broke off after the code went out may have left its device there, though nobody ever had the line. */
  const lineTo = async (url, code) => { try { return { url, owner: await pair({ url, code }) }; } catch (error) { if (error.device) behind.push({ url, id: error.device }); throw error; } };
  const letGo = async ({ url, owner }) => { if (owner !== null && !(await owner.leave())) behind.push({ url, id: owner.id }); };
  /** A page is over: the code it showed opens nothing any more, and Recued is let go of. */
  const over = async (was) => { if (was === null) return; was.practice?.stop(); hide(was); await named?.settled(); await letGo(was); };
  const leave = async () => { const was = open; open = null; await over(was); if (behind.length > 0) log('Recued did not confirm that the setup is off your devices. Look there, under Settings → Devices, for “Workshop setup”.'); };
  const busy = () => open?.work?.running || installer?.status().running;
  const close = () => { if (open !== null && !busy() && !open.maintaining && !open.copying && now() - open.seen > OPEN_FOR) void leave(); };
  const idle = setInterval(close, MINUTE); idle.unref();
  /** `by_itself`: the page looks again without anybody there, and that keeps it open no longer. */
  const mine = (req, by_itself) => { close(); if (open === null || !same(String(req.headers['x-setup'] ?? ''), open.token)) return null; if (!by_itself) open.seen = now(); return open; };
  /** One thing after the other, whoever asks. Two presses never make the same person twice, and another window takes over only between two. */
  let last = Promise.resolve(), pending = 0;
  const inTurn = (task) => {
    pending++;
    const next = last.then(task).finally(() => { pending--; });
    last = next.catch(() => undefined);
    return next;
  };
  /** Nothing cuts into an install: its keys would be left behind. */
  const free = () => { if (busy()) throw new OwnerError('busy'); };
  const atComputer = (one, req) => one.here && directlyHere(req);

  const kitNow = () => kits.find((kit) => kit.id === settings.current?.industry);
  const automationAccess = (kit) => {
    if (kit.operations?.access) return kit.operations.access;
    const { recipes } = kit.automations;
    return [recipes.identify, recipes.read, recipes.create, recipes.note];
  };
  const importAccess = (kit) => {
    const { identify, read, add, scan, save } = kit.operations.camera;
    return [identify, read, add, ...(extrasOn().includes(scan) && !halfway().includes(scan) ? [scan, save] : [])];
  };

  /** What got into the settings is in use. The app can stop between the two, and then it stands on the list as well. */
  const cross = () => { const { contracts = {}, people = [] } = settings.current ?? {}; unfinished.drop([...Object.values(contracts), ...people.map(({ contract_id }) => contract_id)]); };
  /** Turns off what was made in this Recued and got into no settings. Each one that Recued confirmed counts for the page. What does not work now
   *  is tried again on the next line; the first reason is given back, for whoever asked for just this. */
  const tidy = async (one) => {
    cross(); let failed;
    for (const { recued, contract_id } of unfinished.list()) if (recued === one.url) await turnOff(one.owner, contract_id).then(() => { one.off += 1; unfinished.drop([contract_id]); }, (error) => { if (error.why === 'silent') throw error; failed ??= error; });
    return failed;
  };
  /** What was made is written down before anything else is done with it. Where that cannot be, on a full disk, it is turned off on the spot. */
  const noted = (one, contract_id, name) => unfinished.add({ recued: one.url, contract_id, name });
  const making = (one) => async (contract_id, name) => {
    try { noted(one, contract_id, name); } catch (error) {
      await turnOff(one.owner, contract_id).catch(() => log(`“${name}” is still on in Recued, and the app could not write that down. Look there, under Contracts, and revoke it.`)); throw error;
    }
  };
  /** What is still on, by name. One that was made in another Recued this page cannot turn off: its owner does, and says so here. */
  const leftNow = (one) => {
    cross(); const here = originOf(settings.current?.recued ?? one.url ?? '');
    return { unfinished: unfinished.list().map(({ recued, contract_id, name = '' }) => ({ contract_id, name, ...(here !== null && recued !== here ? { elsewhere: recued } : {}) })), ...(unfinished.isDamaged() ? { damaged: true } : {}) };
  };
  /** When making something fails, what there is of it goes at once, over a new line if the old one is what failed. */
  const orNothing = async (one, task) => { try { return await task(); } catch (error) { if (unfinished.list().length > 0) await ownerOf(one).then(() => tidy(one)).catch(() => undefined); throw error; } };

  /** What earlier lines could not do any more, this one does: it takes their devices off, and turns off what they had made. */
  const catchUp = async (one) => {
    for (const { id } of behind.filter(({ url }) => url === one.url)) await one.owner.call('pair.revoke', { instance_id: id }).catch(unlessEnded).then(() => { behind = behind.filter((each) => each.id !== id); }, () => undefined);
    await tidy(one);
  };
  /** Gives the page its line to Recued. If the page was closed meanwhile nobody is there to use it, so it is let go. */
  const attach = async (one, { url, owner }) => {
    if (open !== one) { await letGo({ url, owner }); throw new OwnerError('closed'); }
    const was = { url: one.url, owner: one.owner }; Object.assign(one, { url, owner, checked: false }); await letGo(was); await catchUp(one); return owner;
  };
  // The owner may have installed Recued since opening the guide.
  const command = () => typeof local === 'function' ? local() : local;
  /** Recued as its owner. On this computer its own command gives the code; from another one, somebody has to type it. */
  const ownerOf = async (one, missing = 'code', firstPair = null, expected) => {
    if (one.owner?.open()) return one.owner;
    const wanted = settings.current?.recued ?? one.url;
    // The app, or this page, works with a Recued at another address. The one here is not even asked then: Recued keeps one code at a time, so
    // a new one could end the code that the owner has in hand.
    if (wanted !== null && !wanted.startsWith('http://127.0.0.1:')) throw new OwnerError('code');
    const path = command();
    if (path === null) throw new OwnerError(missing);
    const { code, url, first } = await askCode(path, { first: !!firstPair });
    // The address displayed by the preview can veto a changed destination.
    // It must never select where a code is sent.
    if (expected !== undefined && expected !== url) throw new OwnerError('recued_address');
    if (first) {
      if (!firstPair) throw new OwnerError('new');
      if (!await answering(url)) throw new OwnerError('silent');
      if (open !== one) throw new OwnerError('closed');
      firstPair({ code, url });
      return null;
    }
    if (wanted !== null && originOf(wanted) !== originOf(url)) throw new OwnerError('code');
    return attach(one, await lineTo(url, code));
  };
  const typedCode = async (from, code, address) => {
    if (!tries(from)) throw new OwnerError('often');
    const url = originOf(settings.current?.recued ?? apps?.recued ?? address);
    if (url === null) throw new OwnerError('address');
    if (String(code ?? '').trim() === '') throw new OwnerError('code_wrong');
    return lineTo(url, String(code));
  };

  /** The page opens. The one before is over at once, and lets go of Recued before this one asks it for anything. */
  const begun = async (res, got) => {
    const was = open, token = randomBytes(24).toString('base64url'); open = { token, seen: now(), owner: null, url: null, work: null, device: null, off: 0, ...got };
    json(res, 200, { ok: true, token }); await over(was);
  };
  const enter = async (req, res, { pass, code }) => {
    // Whoever reads along could take the page over, and it can do what the owner can.
    if (!isPrivate(req)) throw new OwnerError('not_private');
    if (pass !== undefined) return inTurn(() => { free(); if (!takePass(folder, pass, now)) throw new OwnerError('pass'); return begun(res, { here: askedHere(req), url: apps?.recued ?? null }); });
    // A code says who its Recued belongs to. Until the app has one of its own, anybody's Recued could give one.
    if (settings.current === null) throw new OwnerError('here');
    const got = await typedCode('door', code);
    return inTurn(async () => { try { free(); } catch (error) { await letGo(got); throw error; } await begun(res, got); await catchUp(open).catch(() => undefined); });
  };

  /** Where phones reach this computer, and whether they may: a computer on no network answers only itself. */
  const doorAt = (network, port) => ({ staff_url: `http://${network ?? '127.0.0.1'}:${port}`, staff_listen: { host: network === null || network === '127.0.0.1' ? '127.0.0.1' : '0.0.0.0', port } });
  /** A router can give this computer another address than the one the phones know. A name on the internet does not change. */
  const movedTo = async () => { const { protocol, hostname } = new URL(settings.current.staff_url), network = await address(); return protocol === 'http:' && network !== null && network !== hostname ? network : undefined; };

  /** The code a phone scans. A desk or a screen opens the same link on its own browser. */
  const hide = (one) => {
    one.endEmployeeCode?.(); delete one.endEmployeeCode;
    if (one.device !== null) standIns.end(one.device.standIn);
    one.device = null;
  };
  const codeFor = async (one, key, name, as, contract) => {
    if (one.endEmployeeCode) hide(one);
    remote.cancel();
    const standIn = standIns.give(key, contract), link = `${settings.current.staff_url}/#in=${standIn}&as=${as}${name === 'Owner' ? '' : `&name=${encodeURIComponent(name)}`}`;
    one.device = { standIn, name, as, link, svg: await QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) };
  };
  const shownNow = ({ device }) => { if (device === null || !standIns.isGood(device.standIn)) return null; const { standIn, ...shown } = device; return shown; };

  // An older setup page sends just the kit. The wizard pins the Recued and network
  // the owner reviewed. Never open a listener just because Wi-Fi came back.
  const reviewedNetwork = async (setup) => {
    if (setup?.network === null) return null;
    const network = await address();
    if (setup && (!network || network === '127.0.0.1' || doorAt(network, ports.staff).staff_url !== setup.network)) {
      throw new OwnerError('said', 'The network changed. Go back and check Recued again, then review phone access.');
    }
    return network;
  };
  const installSettings = async (one, kit, setup) => {
    if (setup === undefined) return {};
    if (!one.url || setup?.recued !== one.url || typeof setup.start !== 'boolean') throw new OwnerError('said', 'Check your Recued again before installing.');
    const plan = preferences(kit, setup);
    await reviewedNetwork(setup);
    return plan;
  };

  /** All of the install. The settings are written once everything is made, and if the app cannot start with them, all of it is undone. */
  const run = async (one, kit, plan, reviewed) => {
    const { work } = one, step = (id) => { if (work.stop) throw new OwnerError('stopped'); work.at = id; };
    try {
      await orNothing(one, async () => {
        step('connect'); const { screens, customers, you } = await install(await ownerOf(one), kit, step, making(one), reviewed);
        step('app');
        const network = await reviewedNetwork(work.setup);
        mkdirSync(pictures, { recursive: true, mode: 0o700 });
        try {
          await begin(writeConfig({
            ...DEFAULTS, ...plan, installedAt: now(), recued: one.url, industry: kit.id, board_key: screens.key, page_key: customers?.key ?? '',
            contracts: { screens: screens.contract_id, ...(customers ? { customers: customers.contract_id } : {}) },
            people: [{ name: 'Owner', job: kit.jobs[0].id, contract_id: you.contract_id, ...(kit.guide?.directory && { directory: true }) }],
            pictures, ...doorAt(network, ports.staff), customer_url: '', customer_listen: { host: '127.0.0.1', port: ports.customer },
          }, file));
        } catch (error) { rmSync(file, { force: true }); throw error; }
        // It is installed now, whatever is left of an earlier try.
        forget();
        await tidy(one).catch(() => undefined); await codeFor(one, you.key, 'Owner', 'phone', you.contract_id);
      });
      // The app runs. Whether it also starts by itself undoes nothing: the page says so when it does not.
      if (work.steps.includes('by_itself')) { work.at = 'by_itself'; await starter.on().catch((error) => log(`It could not be put on this computer’s list: ${error.message}`)); }
      work.done = true;
    } catch (error) {
      if (!(error instanceof OwnerError)) log(`The install stopped: ${error?.stack ?? error}`);
      work.failed = whyOf(error);
    } finally { work.running = false; one.seen = now(); }
  };

  /** What the page lists before anyone agrees: every pack, every key, and every recipe each key may run. */
  const mayDo = ({ pack, brings }, what) => [pack, ...brings].filter(({ needs }) => needs.includes(what)).map(({ name }) => name);
  const planOf = (kit) => ({ id: kit.id, name: kit.name, for: kit.for, packs: [kit.pack, ...kit.brings].filter(p => !p.missing).map(({ name }) => name), mails: mayDo(kit, 'mail_send'), notifies: mayDo(kit, 'notification_send'),
    design: { ...kit.pack.layout.look, name: kit.pack.layout.name, screens: kit.pack.layout.screens.slice(0, 3).map((screen) => screen.name) },
    ...(kit.shortlist && { sharing: kit.shortlist.setup }),
    ...(kit.shortlist?.companies && { exampleResults: exampleResults() }),
    ...(kit.transfer && { transfer: { ...kit.transfer, layout: kit.layout } }),
    ...(kit.intro && { intro: kit.intro }), ...(kit.guide && { practice: true }), screens: kit.keys.screens.map(kit.nameOf), starts: kit.starts, customers: kit.keys.customers.map(kit.nameOf),
    ...(Object.values(kit.operations?.sources || {}).some((s) => s.tools?.waiting) && { waiting: true }), jobs: kit.jobs.map(({ id, name, says, as, recipes, also = [] }) =>
      ({ id, name, says, as, recipes: recipes.map(kit.nameOf), ...(also.length && { grants: also }) })) });
  const personAt = (contract_id) => { const one = settings.current?.people?.find((person) => person.contract_id === contract_id); if (one === undefined) throw new OwnerError('person'); return one; };
  const extrasOn = () => settings.current.extras ?? [], halfway = () => settings.current.halfway ?? [];
  /** What a job may do now: its own recipes, and what the owner turned on for it since. */
  const mayOf = (kit, job) => { const on = kit.extras.filter(({ recipe, jobs }) => extrasOn().includes(recipe) && jobs.includes(job.id)); return { recipes: [...job.recipes, ...on.flatMap(({ recipes }) => recipes)], also: [...(job.also ?? []), ...on.flatMap(({ also = [] }) => also)] }; };
  const installed = () => { if (settings.current === null || kitNow() === undefined) throw new OwnerError('not_yet'); return kitNow(); };
  /** Where Recued finds this app: on this computer by its own address, and otherwise, or where Recued runs in a container, by the one the phones have. */
  const hereNow = () => {
    const { recued, staff_url, staff_listen, secret } = settings.current, own = isThisComputer(new URL(recued).hostname) ? [`http://127.0.0.1:${staff_listen.port}`] : [];
    return { token: makeSecrets(secret).forRecued, at: [...new Set([...own, staff_url.replace(/\/+$/, '')])] };
  };
  /** What the app gets from Recued now. It goes on trying by itself, and it can show something once it has the industry's layout. */
  const goes = () => { const now = shop(); if (now === null) return 'stopped'; const { recued } = now.status(); return recued === 'ok' && !now.layouts().has(kitNow().layout) ? 'no_layout' : recued; };
  const yours = makeYours({ settings, kitNow, shop, format, folder, get, save, tailscale });
  const templates = makeTemplates({ folder, kits, settings, save, now, shop });
  const firstDay = makeFirstDay({ settings, now, kitNow, shop, remote, goes, current: () => { close(); return open; } });
  const launch = launchSteps({ folder, settings, kitNow, firstDay, goes, save, now });
  const teamTraining = makeTeamTraining({ settings, now, kitNow, save, firstDay, goes, folder });
  const onboarding = makeOnboarding({ kitNow, settings, shop, save, now, reaches: yours.reaches, goes });
  const guided = () => {
    const kit = installed();
    if (!kit.guide) throw new OwnerError('industry');
    return kit;
  };
  // Only the setup session can associate a Workshop contract with an employee.
  // Keep the opaque record id and the start of this employment, never a name match.
  const directoryKit = () => {
    const kit = guided();
    if (!kit.guide.directory) throw new OwnerError('industry');
    return kit;
  };
  const updatePerson = (person, fields) => save({ people: settings.current.people.map((p) => p === person ? { ...p, ...fields } : p) });
  const checkName = called => {
    if (settings.current.people.some(p => p.name.toLowerCase() === called.toLowerCase())) throw new OwnerError('taken');
  };
  const makeAccount = async (one, kit, job, called, link) => {
    const { people } = settings.current;
    const made = await makeKey(one.owner, { name: contractName(kit, called), ...mayOf(kit, job), publisher: kit.publisher }, making(one));
    save({ people: [...people, { name: called, job: job.id, contract_id: made.contract_id, ...link,
      ...(kit.guide?.directory && job === kit.jobs[0] && { directory: true }) }] });
    unfinished.drop([made.contract_id]);
    return made;
  };
  const forgetAccess = ({ contract_id }) => {
    standIns.revoke(contract_id);
    remote.revoke(contract_id);
    firstDay.forget(contract_id);
    if (open?.device && !standIns.isGood(open.device.standIn)) hide(open);
  };
  const removeAccount = async (owner, person) => {
    await turnOff(owner, person.contract_id);
    forgetAccess(person);
    save({ people: settings.current.people.filter(each => each !== person) });
    shop()?.recheck();
  };
  const replaceKey = async (owner, person) => {
    try {
      const key = await newKey(owner, person);
      forgetAccess(person);
      teamTraining.forgetDevice(person.contract_id);
      return key;
    } finally { shop()?.recheck(); }
  };
  // Only the app that owns a contract sees its key. Manager holds a short
  // lived code and a way to expire it when its own setup session ends.
  const showEmployeeCode = async (display, key, name, contract) => {
    const holder = { device: null };
    await codeFor(holder, key, name, 'phone', contract);
    display(() => hide(holder));
    return { ...shownNow(holder), port: ports.staff };
  };
  const account = reference => accountFor(installed(), settings.current, reference);
  const hold = task => {
    if (pending || busy() || open?.maintaining) throw new OwnerError('busy');
    return inTurn(task);
  };
  const employees = {
    link: (reference, workshopId) => updatePerson(account(reference), { workshopId: workshopId || undefined }),
    remove: (owner, reference) => removeAccount(owner, account(reference)),
    replace: async (owner, reference, display) => {
      const person = account(reference);
      const key = await replaceKey(owner, person);
      return showEmployeeCode(display, key, person.name, person.contract_id);
    },
    grant: async (owner, workshopId, name, id, display) => {
      const kit = installed(), job = kit.jobs.find(j => j.id === id && j.as === 'phone');
      if (!job) throw new OwnerError('job');
      checkName(name);
      const line = { owner, url: settings.current.recued, off: 0 };
      let made;
      try { made = await makeAccount(line, kit, job, name, { workshopId }); }
      catch (error) { await tidy(line).catch(() => {}); throw error; }
      return showEmployeeCode(display, made.key, name, made.contract_id);
    },
  };
  const staffAccess = async (one) => {
    const kit = directoryKit(), accounts = [];
    for (const { contract_id, employee, employeeSince } of settings.current.people) {
      if (!employee) continue;
      const record = await savedNow(await ownerOf(one), kit, { entity: kit.guide.directory.entity, id: employee });
      const status = !record?.active || !record.staff_since ? 'removed' : record.left_on ? 'former'
        : employeeSince !== record.staff_since ? 'returned' : 'active';
      accounts.push({ contract_id, status, code: record?.code, name: record?.name });
    }
    return { accounts };
  };
  const guideOf = (one, kit) => {
    const source = attached || settings.current.camera_folder;
    return { ...kit.guide, mailbox: kit.asks.findIndex((ask) => ask.recipe === kit.guide.mailbox),
      here: one.here === true, choices: settings.current.photo_setup, faces: faces.status(),
      camera: source && basename(source), fixed: Boolean(attached) };
  };

  const canStart = async () => (await starter?.can()) === true;
  /** Whether it starts by itself, whether that worked when it was tried, and what the computer may ask about it. */
  const startNow = async () => (await canStart() ? { by_itself: { on: starter.isOn(), came: starter.has(), asks: starter.asks(settings.current?.recued, named?.asksRouter()) } } : {});
  const stateOf = async (one, req) => {
    const kit = kitNow(), { work } = one, connected = one.owner?.open() === true;
    const recued = { here: command() !== null, connected, url: one.url, ...(one.checked && connected && { checked: true }) };
    if (installer && one.here && settings.current === null && !one.url) recued.installer = installer.status();
    if (one.here && settings.current === null) {
      const draft = progress.read();
      if (draft) recued.resume = draft;
    }
    if (one.here && settings.current?.recued === DEFAULTS.recued && installer?.managed()) recued.managed = true;
    const always = { maintenance: !!one.here, recued, work, said, ...await startNow(), ...leftNow(one) };
    if (one.here && apps && (kit || apps.id)) {
      always.apps = { additional: !!apps.id };
      if (atComputer(one, req)) {
        const profile = apps.profile?.();
        if (profile) always.apps.design = { name: profile.name, accent: profile.accent, logo: profile.logo };
      }
    }
    if (settings.current === null) { const network = await address(); return { ...always, kits: kits.map(planOf), pictures, network: network === null || network === '127.0.0.1' ? null : doorAt(network, ports.staff).staff_url }; }
    const { people = [], staff_url, customer_url, staff_listen, customer_listen } = settings.current;
    return { ...always, ...(named?.staffNames && { remote: remote.state() }), device: shownNow(one), installed: true, moved: await movedTo(), moving: one.moving, ...(kit ? { kit: planOf(kit), goes: goes() } : {}), staff_url, customer_url, named: await named?.now(), ports: { staff: staff_listen.port, customer: customer_listen.port },
      ...(kit?.training && { opening: firstDay.view(one) }),
      ...(kit?.training && atComputer(one, req) && { firstAction: settings.current.firstAction?.stage ?? 'prepare' }),
      ...(one.here && kit?.operations?.dashboard && { dashboard: true }),
      ...(kit?.templates && one.here && { templates: templates.active(kit) }),
      ...(settings.current.pendingLook && { pendingLook: settings.current.pendingLook }),
      ...(kit?.intro && { startPlan: settings.current.startPlan, team: settings.current.team ?? [] }),
      ...(kit?.operations?.camera && { backgroundImport: { on: !!settings.current.import_key, recipes: importAccess(kit).map(kit.nameOf) } }),
      ...((kit?.automations || kit?.operations?.access) && { automation: { alerts: !!kit.operations?.access, on: !!settings.current.automation_key, paused: !!settings.current.automation_paused, recipes: automationAccess(kit).map(kit.nameOf) } }),
      people: people.map(({ name, job, contract_id, employee, directory, member }) => ({ name, job, contract_id, ...(member && { member }),
        ...(kit?.guide?.directory && { linked: !!employee, directory: !!directory }) })),
      ...(kit?.guide ? { guide: guideOf(one, kit) } : {}),
      ...(kit ? { ...await yours.about(), extras: kit.extras.map((extra) => ({ recipe: extra.recipe, name: extra.name, needs: extra.needs, jobs: extra.jobs, ...(extra.requiresPack && { grants: extra.also }), ...(extra.localOnly && { grants: [] }), ...extraPacks(kit, extra), on: extrasOn().includes(extra.recipe), half: halfway().includes(extra.recipe) })) } : {}) };
  };
  const maintain = maintenance({ settings, file, kits, now, ports, begin, attached, ownerOf, installer, get, apps,
    connected: () => ({ status: goes(), automation: shop()?.automationHealth?.() }) });
  const readDashboard = (at, owner, { manager = false, liveMs } = {}) => dashboard({
    folder, config: settings.current, kit: installed(), shop: shop(), owner, at, liveMs, manager,
    connection: goes(), team: teamTraining.view, health: () => maintain(null, { action: 'health', overview: manager }) });
  const signature = (kit, setup, plan) => JSON.stringify([kit.id, setup.recued, setup.network, setup.start, plan]);
  const reconnect = () => { throw new OwnerError('said', 'Reconnect to Recued and review your choices again.'); };
  const checkStorage = () => {
    if (!canStore(folder) || !canStore(pictures)) throw new OwnerError('said', 'Check free space and write access to the settings and pictures folders on this computer.');
  };
  const checkStart = async (setup) => {
    if (setup.start && !await canStart()) throw new OwnerError('said', 'Automatic startup is unavailable. Turn off “Start Workshop when I sign in” and try again.');
  };
  /** Something the job can do from now on, or no more: for everyone who has it, and for whoever gets it later. Until it is so for everyone it is
   *  neither on nor off, and that is written down first: a stop on the way must not look like the one or the other. */
  const changeExtra = async (owner, extra, on, agreed) => {
    const kit = installed();
    if (!kit.extras.includes(extra)) throw new OwnerError('industry');
    const { recipe, recipes, also = [], jobs, fetches } = extra, { publisher } = kit;
    const others = extrasOn().filter(each => each !== recipe), half = halfway().filter(each => each !== recipe);
    if (extra.localOnly) {
      save({ extras: on ? [...others, recipe] : others, halfway: half });
      apps?.exchange?.clear();
      return {};
    }
    // What it needs comes first: without that nobody gets anything, and all stays as it was.
    if (on === true) await prepare(owner, kit, extra, hereNow(), agreed);
    save({ extras: others, halfway: [...half, recipe] });
    if (extra.requiresPack && on !== true) apps?.exchange?.clear();
    // What a job has for another reason as well, such as the owner's mail for another extra, stays when this one goes.
    const without = (job) => { const kept = mayOf(kit, kit.jobs.find(({ id }) => id === job)); return { recipes: recipes.filter((each) => !kept.recipes.includes(each)), also: also.filter((each) => !kept.also.includes(each)), publisher }; };
    try { for (const { contract_id, job } of settings.current.people) if (jobs.includes(job)) await (on === true ? letRun(owner, contract_id, { recipes, also, publisher }) : stopRun(owner, contract_id, without(job))).catch(unlessEnded); } finally { shop()?.recheck(); }
    if (on !== true && fetches !== undefined) await letOut(owner);
    save({ extras: [...others, ...(on === true ? [recipe] : [])], halfway: half }); return {};
  };
  const changeAutomation = async (one, { on, importing }, connect = () => ownerOf(one)) => {
    const kit = installed(), name = kit.name + (importing ? ' background imports' : ' automations');
    const supported = importing ? kit.operations?.camera : kit.automations || kit.operations?.access;
    const field = importing ? 'import_key' : 'automation_key', role = importing ? 'imports' : 'automation';
    if (!supported || typeof on !== 'boolean' || on === !!settings.current[field]) throw new OwnerError('plan_changed');
    const reset = importing ? {} : { automation_paused: false };
    if (!on) {
      const { [role]: automation, ...contracts } = settings.current.contracts;
      // A failed revocation stays on the target app's cleanup list.
      noted(one, automation, name);
      save({ [field]: '', contracts, ...reset });
      await connect();
      const failed = await tidy(one);
      if (failed) throw failed;
      return {};
    }
    const owner = await connect();
    try {
      const grant = await makeKey(owner, { name, recipes: importing ? importAccess(kit) : automationAccess(kit), publisher: kit.publisher }, making(one));
      save({ [field]: grant.key, contracts: { ...settings.current.contracts, [role]: grant.contract_id }, ...reset });
      unfinished.drop([grant.contract_id]);
      return {};
    } catch (error) {
      await connect().then(() => tidy(one)).catch(() => {});
      throw error;
    }
  };
  const care = {
    maintain,
    recipes: importing => (importing ? importAccess : automationAccess)(installed()),
    pending: unfinished.pending,
    schedule: yours.schedule,
    access: (owner, choice) => changeAutomation({ owner, url: settings.current.recued, off: 0 }, choice, async () => owner),
    pause: paused => {
      const checks = shop()?.ruleChecks;
      if (!checks) throw new OwnerError('busy');
      return checks.exclusive(() => {
        save({ automation_paused: paused });
        if (!paused) checks.wake();
      });
    },
  };
  const managerOwner = async one => {
    const line = await ownerOf(one);
    if (open !== one || one.url !== settings.current.recued) throw new OwnerError('closed');
    return line;
  };
  const api = {
    'POST /api/setup/apps': async (one, body, _url, req) => {
      if (!apps || !atComputer(one, req) || (!kitNow() && !apps.id)) throw new OwnerError('here');
      if (body.action === 'list') return { apps: apps.list() };
      if (body.action !== 'open') throw new OwnerError('other');
      const next = await apps.open(body.id);
      // Leave the previous owner connection and expire any displayed device
      // code only after the destination is ready to answer on loopback.
      await leave();
      return next;
    },
    'POST /api/setup/manager': async (one, body, _url, req) => {
      if (!apps || !atComputer(one, req) || !kitNow()) throw new OwnerError('here');
      // Use only the requesting owner's connection. Opening or refreshing
      // Manager must never ask for a pairing code in the background.
      const owner = one.owner?.open() ? one.owner : body.connect === true ? await ownerOf(one) : null;
      const result = await apps.overview(now(), owner);
      if (open !== one || (owner && (one.owner !== owner || !owner.open() || one.url !== settings.current.recued)))
        throw new OwnerError('closed');
      const scope = apps.reviewScope?.() ?? { folder, secret: settings.current.secret };
      return { ...result, suggestions: improvements(scope.folder, scope.secret, result, body.suggestion) };
    },
    'POST /api/setup/marketing-results': async (one, body, _url, req) => {
      if (!apps?.results || !atComputer(one, req) || !kitNow()) throw new OwnerError('here');
      const got = await apps.results(body, async () => {
        const line = await managerOwner(one);
        return { call: (method, args) => line.call(method, args),
          open: () => open === one && one.owner === line && one.url === settings.current.recued && line.open() };
      });
      if (open !== one) throw new OwnerError('closed');
      return got;
    },
    'POST /api/setup/documents': async (one, body, _url, req) => {
      if (!apps || !atComputer(one, req) || !kitNow()) throw new OwnerError('here');
      const got = await apps.documents(body);
      if (open !== one) throw new OwnerError('closed');
      if (got.starters && settings.current?.sampleForm)
        return { ...got, starters: [...got.starters, asStarter(settings.current.sampleForm)] };
      if (got.link) got.qr = await QRCode.toDataURL(got.link, { margin: 2, width: 400 });
      if (open !== one) throw new OwnerError('closed');
      return got;
    },
    'POST /api/setup/pricing': async (one, body, _url, req) => {
      if (!apps || !atComputer(one, req) || !kitNow()) throw new OwnerError('here');
      const got = await apps.pricing(body);
      if (open !== one) throw new OwnerError('closed');
      return got.profiles && settings.current?.sampleMenu ? { ...got, startingMenu: menuProfile(settings.current.sampleMenu) } : got;
    },
    'POST /api/setup/care': async (one, body, _url, req) => {
      if (!apps || !atComputer(one, req) || !kitNow()) throw new OwnerError('here');
      one.copying = body.action === 'backup';
      try {
        const got = await apps.care(body, () => managerOwner(one));
        if (open !== one) throw new OwnerError('closed');
        return got;
      } finally { one.copying = false; one.seen = now(); }
    },
    'POST /api/setup/sharing': async (one, body, _url, req) => {
      if (!apps || !atComputer(one, req) || !kitNow()) throw new OwnerError('here');
      const got = await apps.sharing(body, () => managerOwner(one));
      if (open !== one) throw new OwnerError('closed');
      return got;
    },
    'POST /api/setup/company': async (one, body, _url, req) => {
      if (!apps || !atComputer(one, req) || !kitNow()) throw new OwnerError('here');
      const got = await apps.company(body, () => managerOwner(one), end => {
        if (open !== one) { end(); throw new OwnerError('closed'); }
        hide(one);
        one.endEmployeeCode = end;
      });
      if (open !== one) throw new OwnerError('closed');
      return got;
    },
    'POST /api/setup/dashboard': async (one, body, _url, req) => {
      if (!atComputer(one, req)) throw new OwnerError('here');
      const kit = installed();
      if (!kit.operations?.dashboard) throw new OwnerError('industry');
      const connection = goes();
      // Opening a report never starts pairing. Only the explicit Connect
      // button may ask Recued for an owner session.
      let owner = one.owner?.open() ? one.owner : null;
      if (!owner && body.connect === true && connection === 'ok' && kit.operations.dashboard.some(s => s.entity))
        owner = await ownerOf(one);
      const report = await readDashboard(now(), owner);
      if (open !== one) throw new OwnerError('closed');
      return { report };
    },
    'POST /api/setup/templates': (one, body, _url, req) => {
      if (!atComputer(one, req)) throw new OwnerError('here');
      return templates.run(one, body);
    },
    'GET /api/setup/opening': (one) => ({ day: firstDay.view(one) }),
    'POST /api/setup/practice-room': async (one, body, _url, req) => {
      if (!atComputer(one, req)) throw new OwnerError('here');
      if (body.action !== 'start') return one.practice?.host(body) ?? { ended: true };
      one.practice?.stop();
      one.practice = await practiceRoom({ host: await address(), now, id: body.id, trade: body.trade, custom: body.custom });
      if (open !== one) { one.practice?.stop(); throw new OwnerError('closed'); }
      return one.practice?.invitation ?? { ended: true };
    },
    'POST /api/setup/launch': async (one, body, _url, req) => {
      if (!atComputer(one, req)) throw new OwnerError('here');
      const result = await launch(one, body);
      if (open !== one) throw new OwnerError('closed');
      return result;
    },
    'POST /api/setup/opening': (one, body) => firstDay.owner(one, body),
    'POST /api/setup/team-readiness': async (one, { check }) => {
      if (!installed().training) throw new OwnerError('industry');
      const view = teamTraining.view();
      if (check === true) {
        const { tokens } = await (await ownerOf(one)).call('chat.inbound_token.list');
        const live = new Set(tokens.filter((t) => t.revoked_at == null).map((t) => t.contract_id));
        for (const entry of view.accounts) entry.active = live.has(entry.contract);
        if (kitNow().guide?.directory && view.accounts.some((a) => a.linked)) {
          const { accounts } = await staffAccess(one);
          for (const entry of view.accounts) entry.employment = accounts.find((a) => a.contract_id === entry.contract)?.status;
        }
        view.checked = now();
      }
      return { view };
    },
    // Only the stored destinations are tested. Never accept an address or
    // request a fresh key as a way to diagnose an existing account.
    'POST /api/setup/diagnose': async (one, { issue, contract }) => {
      const kit = installed(), config = settings.current;
      if (!['phone', 'access', 'customer', 'updates', 'computer'].includes(issue)) throw new OwnerError('other');
      const result = { connection: goes() };
      if (issue === 'updates') {
        const access = await shop()?.checkAccess?.(kit.layout);
        if (access && access !== 'ok') result.connection = access;
      }
      if (issue === 'phone' || issue === 'computer') {
        result.local = isThisComputer(new URL(config.staff_url).hostname);
        result.moved = !!await movedTo();
        const access = remote.state();
        if (access.url) result.remote = await remote.check();
        if (access.cleanup) result.cleanup = true;
      }
      if (issue === 'customer') {
        result.customer = config.customer_url ? await yours.reaches(config.customer_url.replace(/\/+$/, ''), 'customer') : 'missing';
      }
      if (issue === 'access' && contract) {
        const person = personAt(contract), job = kit.jobs.find((j) => j.id === person.job);
        if (!job) throw new OwnerError('job');
        const owner = await ownerOf(one);
        const { tokens } = await owner.call('chat.inbound_token.list');
        result.role = job.name;
        result.active = tokens.some((t) => t.contract_id === contract && t.revoked_at == null);
        if (result.active) {
          const { grants } = await owner.call('contract.grant.read', { contract_id: contract });
          const allowed = new Set(grants.filter((g) => g.granted).map((g) => g.entry_key));
          result.missing = job.recipes.filter((id) => !allowed.has('recipe.' + kit.publisher + '/' + id)).map(kit.nameOf);
          result.missing.push(...(job.also ?? []).filter(key => !allowed.has(key)));
        }
      }
      if (issue === 'access' || issue === 'updates') result.advice = kit.training?.advice;
      if (issue === 'computer') result.stored = [folder, config.pictures].every((path) => existsSync(path) && canStore(path));
      return { result };
    },
    'POST /api/setup/maintenance': async (one, body, _url, req) => {
      if (!atComputer(one, req)) throw new OwnerError('here');
      one.maintaining = true;
      try {
        const result = await maintain(one, body);
        if (result.installed) {
          forget();
          // A connection made on the welcome page might be to a different
          // Recued. Obtain new owner access for the restored address.
          const before = { url: one.url, owner: one.owner };
          Object.assign(one, { owner: null, url: settings.current.recued, work: null });
          await letGo(before);
        }
        return result;
      } finally { one.maintaining = false; one.seen = now(); }
    },
    'POST /api/setup/staff-access': staffAccess,
    'POST /api/setup/staff-link': async (one, { contract_id, code, seen, unlink }) => {
      const kit = directoryKit(), person = personAt(contract_id);
      if (kit.jobs.find((job) => job.id === person.job)?.as !== 'phone') throw new OwnerError('job');
      if (unlink === true) { updatePerson(person, { employee: undefined, employeeSince: undefined }); return {}; }
      if (typeof code !== 'string' || !code.trim() || code.length > 100) throw new OwnerError('said', 'Enter an employee number.');
      const employee = makeSecrets(settings.current.secret).thingFor(kit.layout, 'profile/' + normalCode(code));
      const record = await savedNow(await ownerOf(one), kit, { entity: kit.guide.directory.entity, id: employee });
      if (!record?.active || record.left_on || !record.staff_since || normalCode(record.code) !== normalCode(code)) throw new OwnerError('said', 'No active employee has that number. Check Staff Directory.');
      if (seen === undefined) return { employee: { name: record.name, code: record.code, seen: record._record.revision } };
      if (!Number.isSafeInteger(seen) || seen !== record._record.revision) throw new OwnerError('said', 'This employee changed. Check their number again.');
      updatePerson(person, { employee, employeeSince: record.staff_since });
      return {};
    },
    'POST /api/setup/staff-permission': async (one, { contract_id, confirmed }) => {
      const kit = directoryKit(), person = personAt(contract_id);
      if (person.job !== kit.jobs[0].id || confirmed !== true) throw new OwnerError('job');
      const owner = await ownerOf(one), { installed_versions = [] } = await owner.call('packs.list');
      const pack = installed_versions.find((p) => p.slug === kit.pack.slug && p.publisher === kit.publisher);
      if (!pack || pack.version !== kit.pack.version) throw new OwnerError('said', `Update ${kit.pack.name} to version ${kit.pack.version} in Recued first.`);
      await letRun(owner, contract_id, { recipes: kit.guide.directory.recipes, publisher: kit.publisher });
      updatePerson(person, { directory: true });
      await shop()?.readLayouts(); shop()?.recheck();
      return {};
    },
    // Preferences shape the checklist only. The owner still sees and agrees to each
    // permission, address and download separately, through the existing setup session.
    'POST /api/setup/guide': async (_one, plan) => {
      guided();
      save({ photo_setup: photoChoices(plan) });
      return {};
    },
    'POST /api/setup/camera': async (one, { action }) => {
      guided();
      if (!one.here || attached || !['pick', 'remove'].includes(action)) throw new OwnerError('here');
      if (action === 'remove') { save({ camera_folder: '' }); return {}; }
      const path = await pickFolder().catch(() => { throw new OwnerError('said', 'Could not open the folder chooser. You can still use Import folder on the People tab.'); });
      if (!path) return { cancelled: true };
      const selected = await checkCameraFolder(settings.current.pictures, path).catch(() => {
        throw new OwnerError('said', 'Choose a readable photo folder separate from the Workshop pictures folder.'); });
      save({ camera_folder: selected });
      return {};
    },
    'GET /api/setup/faces': async () => { guided(); return { faces: faces.status() }; },
    'POST /api/setup/faces': async (one, { action }) => {
      guided();
      if (action !== 'install' && action !== 'test') throw new OwnerError('other');
      if (action === 'install' && !one.here) throw new OwnerError('here');
      return { faces: faces.start(action === 'install') };
    },
    'POST /api/setup/readiness': async () => {
      guided();
      const { pictures, camera_folder, staff_url, customer_url, photo_setup: plan } = settings.current, source = attached || camera_folder;
      const links = plan && (plan.signup === 'selfie' || ['link', 'email'].includes(plan.delivery));
      const phones = plan && plan.capture !== 'camera' && staff_url.startsWith('https:');
      const [camera, guest, staff, away] = await Promise.all([
        source && plan?.capture !== 'phone' ? checkCameraFolder(pictures, source).then(() => true, () => false) : undefined,
        links && customer_url ? yours.reaches(customer_url.replace(/\/+$/, ''), 'customer') : 'missing',
        phones ? yours.reaches(staff_url.replace(/\/+$/, ''), 'staff') : 'missing',
        plan && plan.capture !== 'camera' && remote.state().running ? remote.check() : undefined,
      ]);
      return { camera, guest, staff, ...(away !== undefined && { away }), goes: goes() };
    },
    /** From another computer's Recued: where it is, and a code from it. An install that failed before is over with that. */
    'POST /api/setup/recued': async (one, { code, url }) => { await attach(one, await typedCode('page', code, String(url ?? '').trim() || (one.url ?? DEFAULTS.recued))); if (one.work?.failed) one.work = null; return {}; },
    'POST /api/setup/progress': (one, { draft }, _url, req) => {
      if (!atComputer(one, req)) throw new OwnerError('here');
      if (settings.current !== null) throw new OwnerError('already');
      if (draft === null) progress.clear();
      else progress.save(draft);
      return {};
    },
    'POST /api/setup/recued-start': async (one, { confirmed }, _url, req) => {
      if (!atComputer(one, req) || confirmed !== true || settings.current?.recued !== DEFAULTS.recued || !installer?.managed()) throw new OwnerError('here');
      if (!await installer.ensureRunning().catch(() => false)) throw new OwnerError('silent');
      shop()?.recheck();
      return {};
    },
    'POST /api/setup/recued-install': async (one, { confirmed }, _url, req) => {
      if (!atComputer(one, req) || confirmed !== true || !installer) throw new OwnerError('here');
      if (settings.current !== null) throw new OwnerError('already');
      if (one.url || !installer.start()) throw new OwnerError('recued_changed');
      return { installer: installer.status() };
    },
    'GET /api/setup/recued-local': async (one, _body, _url, req) => {
      if (!atComputer(one, req) || settings.current !== null || one.url || apps?.id || !installer?.inspect) throw new OwnerError('here');
      const here = command() !== null, current = installer.status();
      const local = here || current.existing || current.managed ? await installer.inspect() : null;
      if (open !== one) throw new OwnerError('closed');
      return { here, local, installer: current };
    },
    // Only a deliberate press may request an owner code. Looking for the local
    // command, including after a manual install, never pairs a practice session.
    'POST /api/setup/check-recued': async (one, { code, url, expected }, _address, req) => {
      if (settings.current !== null) throw new OwnerError('already');
      let firstPair;
      const receive = !one.url && atComputer(one, req) ? (pairing) => { firstPair = pairing; } : null;
      const owner = code === undefined ? await ownerOf(one, 'missing', receive, expected)
        : await attach(one, await typedCode('page', code, String(url ?? '').trim() || DEFAULTS.recued));
      if (firstPair) return { firstPair };
      one.checked = false;
      try { await newEnough(owner); } catch (error) {
        one.owner = null;
        await letGo({ url: one.url, owner });
        throw error;
      }
      one.checked = true;
      one.work = null;
      return stateOf(one, req);
    },
    // Readiness never pairs, grants access, installs a pack or runs a recipe.
    // Keep the exact inventory and the owner who reviewed it on the server.
    'POST /api/setup/review-install': async (one, { kit: id, setup }) => {
      if (settings.current !== null) throw new OwnerError('already');
      const kit = kits.find((each) => each.id === id);
      if (!kit || !setup) throw new OwnerError('industry');
      one.review = null;
      if (!one.checked || !one.owner?.open() || setup.recued !== one.url) return { blocked: 'connection' };
      let checking = 'computer';
      try {
        checkStorage();
        checking = 'startup';
        await checkStart(setup);
        checking = 'network';
        const plan = await installSettings(one, kit, setup);
        checking = 'packs';
        const packs = await resolvePacks(one.owner, kit);
        if (packs.some((pack) => !pack.expected_manifest_hash)) throw new OwnerError('said', 'Recued could not verify the packs. Check for updates to Recued and try again.');
        const review = randomBytes(18).toString('base64url');
        one.review = { review, owner: one.owner, key: signature(kit, setup, plan), packs, until: now() + OPEN_FOR };
        return { review };
      } catch (error) {
        if (!(error instanceof OwnerError)) throw error;
        return { blocked: !one.owner.open() || error.why === 'silent' ? 'connection' : checking, problem: whyOf(error) };
      }
    },
    'POST /api/setup/install': async (one, { kit: id, setup, review }) => {
      const kit = kits.find((each) => each.id === id);
      if (settings.current !== null) throw new OwnerError('already');
      if (kit === undefined) throw new OwnerError('industry');
      const plan = await installSettings(one, kit, setup);
      const seen = one.review;
      if (review !== undefined || seen || plan.pendingLook || plan.sampleMenu || plan.sampleForm || plan.setupChecklist) {
        if (!setup || !seen || seen.review !== review || seen.owner !== one.owner || !one.owner?.open() ||
            seen.until < now() || seen.key !== signature(kit, setup, plan)) reconnect();
        checkStorage();
        await checkStart(setup);
      }
      one.review = null;
      const steps = ['connect', 'recued', 'packs', 'screens', ...(kit.keys.customers.length > 0 ? ['customers'] : []), 'you', ...(kit.first.length > 0 ? ['first'] : []), 'app'];
      if (setup?.start !== false && await canStart()) steps.push('by_itself');
      one.work = { running: true, kit: id, at: 'connect', steps,
        ...(setup && { setup: { plan: plan.startPlan ?? plan.photo_setup, network: setup.network, start: setup.start, recued: one.url,
          ...(plan.sampleMenu && { sampleMenu: plan.sampleMenu }),
          ...(plan.sampleForm && { sampleForm: plan.sampleForm }),
          ...(plan.setupChecklist && { checklist: plan.setupChecklist }),
          ...(plan.pendingLook && { appearance: plan.pendingLook }) } }) };
      one.running = run(one, kit, plan, seen?.packs); return {};
    },
    /** Turns off what something that stopped halfway left on. A line to Recued does that by itself, as soon as there is one. */
    'POST /api/setup/tidy': async (one) => { const before = one.off; await ownerOf(one); const failed = await tidy(one); if (failed !== undefined) throw failed; return { off: one.off - before, ...leftNow(one) }; },
    /** The owner turned one off themselves, in a Recued this page does not work with. Without a name: they looked for what a damaged list no
     *  longer says. */
    'POST /api/setup/looked': async (one, { contract_id }) => {
      if (contract_id === undefined) unfinished.looked(); else if (leftNow(one).unfinished.some((each) => each.contract_id === contract_id && each.elsewhere)) unfinished.drop([contract_id]); else throw new OwnerError('other');
      return leftNow(one);
    },
    /** One more person or screen: a contract with their name on it, what their job may do, and a code for their device. */
    'POST /api/setup/person': async (one, { name, job: id, member }) => {
      const kit = installed(), job = kit.jobs.find((each) => each.id === id), called = String(name ?? '').trim().slice(0, 60);
      if (job === undefined) throw new OwnerError('job'); if (called === '') throw new OwnerError('name');
      const link = member === undefined ? {} : onboarding.forNewKey(member, called, id);
      checkName(called);
      await ownerOf(one);
      const { key, contract_id } = await orNothing(one, () => makeAccount(one, kit, job, called, link));
      await codeFor(one, key, called, job.as, contract_id); return {};
    },
    'POST /api/setup/automation': (one, body) => changeAutomation(one, body),
    /** The key of the screens was revoked in Recued. A new one may do what the first one could. */
    'POST /api/setup/screens': async (one) => {
      const kit = installed(), name = `${kit.name}: screens`, old = settings.current.contracts?.screens, { contract_id } = await orNothing(one, async () => {
        const made = await makeKey(await ownerOf(one), { name, recipes: kit.keys.screens, publisher: kit.publisher }, making(one));
        // Only its key may have been turned off. Then the old one goes too, now or on the next line.
        if (old !== undefined) noted(one, old, name);
        save({ board_key: made.key, contracts: { ...settings.current.contracts, screens: made.contract_id } }); return made;
      });
      unfinished.drop([contract_id]); await tidy(one).catch(() => undefined); await shop()?.readLayouts(); return {};
    },
    /** For another phone, or a lost one. The old key stops at once, so only one phone has a person's key. */
    'POST /api/setup/code': async (one, { contract_id }) => {
      const kit = installed(), person = personAt(contract_id);
      const key = await replaceKey(await ownerOf(one), person);
      await codeFor(one, key, person.name, kit.jobs.find(job => job.id === person.job)?.as ?? 'phone', contract_id);
      return {};
    },
    'POST /api/setup/off': async (one, { contract_id }) => {
      const person = personAt(contract_id);
      await removeAccount(await ownerOf(one), person);
      return {};
    },
    /** The phones find this computer at its new address. Everyone needs a new code: the old one leads to the old address. */
    'POST /api/setup/moved': async (one) => {
      installed(); const network = await movedTo(); if (network === undefined) return {};
      const { staff_url, staff_listen } = settings.current, next = doorAt(network, staff_listen.port);
      if (next.staff_listen.host === staff_listen.host) { save(next); hide(one); return {}; }
      // The answer goes out over the door that then opens anew, so the page asks afterwards what came of it. Where it cannot open, all stays as it was.
      one.moving = { now: true };
      setTimeout(() => void inTurn(async () => {
        let came; try { save(next); await begin(settings.current); hide(one); } catch (error) {
          log(String(error?.stack ?? error)); came = error?.code === 'EADDRINUSE' ? { why: 'port', say: String(staff_listen.port) } : { why: 'app' };
          // The way back can fail as well. Then nothing is as it was, and the page may not say so.
          try { save({ staff_url, staff_listen }); await begin(settings.current); } catch (again) { log(String(again?.stack ?? again)); came.stuck = true; }
        }
        one.moving = came;
      }), 200);
      return { restarts: true };
    },
    'POST /api/setup/extra': async (one, { recipe, on, agreed }) => {
      const kit = installed(), extra = kit.extras.find(each => each.recipe === recipe);
      if (!extra) throw new OwnerError('other');
      return changeExtra(await ownerOf(one), extra, on, Array.isArray(agreed) ? agreed : []);
    },
    /** Whether this computer starts the app when somebody signs in. What runs now goes on either way. */
    'POST /api/setup/by-itself': async (_one, { on }) => {
      installed(); if (!await canStart()) throw new OwnerError('other');
      try { await (on === true ? starter.on() : starter.off()); } catch (error) { throw new OwnerError('no_list', error.message); }
      return {};
    },
    /** The code was scanned, or is not wanted any more. */
    'POST /api/setup/remote/code': async (one) => {
      if (!await remote.check()) throw new OwnerError('staff_unavailable');
      return remote.issue(one.device);
    },
    'POST /api/setup/hide': async (one) => { hide(one); return {}; },
    'POST /api/setup/close': async () => { await leave(); return { gone: behind.length === 0 }; },
    ...Object.fromEntries(Object.entries({ ...yours.api, ...onboarding.api, ...named?.api, ...remote.api }).map(([name, does]) => [name, (one, body, url) => { installed(); return does({ owner: () => ownerOf(one), body, url, hide: (name) => {
      if (name !== undefined) {
        const contract = settings.current.people.find((person) => person.name === name)?.contract_id;
        if (contract) forgetAccess({ contract_id: contract });
      }
      if (name === undefined || one.device?.name === name) hide(one);
    } }); }])),
  };

  const route = async (req, res, url) => {
    const name = `${req.method} ${url.pathname}`;
    // `npm run setup` asks this before it sends a browser here.
    if (name === 'GET /api/setup/here' && end) { const here = proofOf(folder, req.socket.localPort, url.searchParams.get('n'), now); return json(res, 200, here === undefined ? {} : { here, by_itself, version: workshop }); }
    const body = req.method === 'POST' ? await jsonOf(req, url.pathname === '/api/setup/documents' ? 1_100_000 : 600_000) : {}; let one = null;
    try {
      if (name === 'POST /api/setup/open') return await enter(req, res, body);
      // `npm stop`, and `npm start` before it starts the app anew: whoever can read the pass is this account.
      if (name === 'POST /api/setup/end') { if (!end || !takePass(folder, body.pass, now)) throw new OwnerError('pass'); json(res, 200, { ok: true }); end(); return undefined; }
      one = mine(req, url.searchParams.has('by_itself'));
      if (one === null) return json(res, 200, { ok: false, why: 'closed', installed: settings.current !== null });
      if (name === 'GET /api/setup') return json(res, 200, { ok: true, ...(await stateOf(one, req)) });
      if (name === 'GET /api/setup/recued-install' || name === 'POST /api/setup/recued-install/cancel') {
        if (!installer || !atComputer(one, req) || settings.current !== null || one.url) throw new OwnerError('here');
        if (req.method === 'POST') installer.cancel();
        return json(res, 200, { ok: true, installer: installer.status(), here: command() !== null });
      }
      if (name === 'POST /api/setup/maintenance' && body.action === 'restore') res.setHeader('connection', 'close');
      if (api[name] === undefined) throw new Refused(404, { why: 'page' });
      return json(res, 200, { ok: true, ...(await inTurn(() => { free(); if (open !== one) throw new OwnerError('closed'); return api[name](one, body, url, req); })) });
    } catch (error) {
      if (error instanceof Refused || res.headersSent) throw error;
      if (!(error instanceof OwnerError)) log(`${name}: ${error?.stack ?? error}`);
      // What did not work may have left something on, whatever it was. The page says so at once.
      return json(res, 200, { ok: false, ...whyOf(error), ...(one !== null && one === open ? leftNow(one) : {}) });
    }
  };
  /** When the program ends, what is under way ends first: an install turns off what it had made, and anything else gets a moment to finish. */
  const stop = async () => {
    clearInterval(idle);
    await installer?.stop();
    if (open?.work?.running) { open.work.stop = true; log('Turning off what was made so far. One moment.'); await open.running; }
    await faces.stop();
    await Promise.race([last, new Promise((done) => { setTimeout(done, 5000).unref(); })]); await leave();
  };
  const extraFor = job => kitNow()?.extras.find(extra => extra.requiresPack && extra.jobs.includes(job) &&
    extrasOn().includes(extra.recipe) && !halfway().includes(extra.recipe));
  return { route, stop, faces, remote, extraFor, exchange: apps?.exchange, firstDay, teamTraining, employees, hold, changeExtra, care, documentFor: apps?.documentFor, documentReview: apps?.documentReview, price: apps?.price, card: apps?.card, kits, toolsFor: toolsIn(kits),
    appId: apps?.id, busy: () => !!(busy() || open?.maintaining), currentCopy: maintain.currentCopy, report: readDashboard };
};
