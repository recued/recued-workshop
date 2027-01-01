/** The original app keeps its settings, ports, links and startup entry.
 * Each additional app lives in a private folder with its own listeners.
 * Only an authenticated setup page on this computer can ask for a new pass. */
import { lstatSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readConfig, saver } from './config.mjs';
import { makeCare } from './care.mjs';
import { makeDocuments } from './documents.mjs';
import { makePricing } from './pricing.mjs';
import { makeExchange } from './prospects.mjs';
import { makeInbox } from './prospect-inbox.mjs';
import { makeMarketingResults } from './marketing-results.mjs';
import { hashOf } from './secrets.mjs';
import { makeSharing } from './sharing.mjs';
import { makeCompany } from './company.mjs';
import { nobodyAt } from './network.mjs';
import { OwnerError } from './owner.mjs';
import { leavePass } from './pass.mjs';
import { setupProgress } from './setup-progress.mjs';

const deny = message => { throw new OwnerError('said', message); };
const stat = path => lstatSync(path, { throwIfNoEntry: false });
const pair = config => ({ staff: config.staff_listen.port, customer: config.customer_listen.port });

export function makeWorkshop({ kits, file, settings, ports, first, create, log }) {
  const root = join(dirname(file), 'apps');
  const active = new Map(), failed = new Map();
  let stopping = false, last = Promise.resolve();
  // Two open setup pages can choose the same app or free ports at the same time.
  const serial = task => {
    const next = last.then(() => {
      if (stopping) throw new OwnerError('closed');
      return task();
    });
    last = next.catch(() => {});
    return next;
  };
  const original = () => settings.current?.industry;
  const siteOf = id => id === original() ? home : active.get(id);
  const configOf = kit => join(root, kit.id, 'config.json');
  const location = kit => {
    const path = configOf(kit);
    for (const dir of [root, dirname(path)]) {
      const info = stat(dir);
      if (info && !info.isDirectory()) deny('Check the Workshop apps folder before reopening this app.');
    }
    const info = stat(path);
    if (info && !info.isFile()) deny('Check the saved settings for this app.');
    return path;
  };
  const reserve = async () => {
    const taken = new Set([ports.staff, ports.customer]);
    for (const site of active.values()) for (const n of Object.values(site.ports)) taken.add(n);
    for (const issue of failed.values()) for (const n of issue.ports ?? []) taken.add(n);
    for (let i = 0; i < 20; i++) {
      const staff = first + i * 2, customer = staff + 1;
      if (customer <= 65535 && !taken.has(staff) && !taken.has(customer) &&
        (await Promise.all([staff, customer].map(nobodyAt))).every(Boolean)) return { staff, customer };
    }
    deny('Workshop could not find two free ports. Close unused programs and try again.');
  };
  const list = current => kits.map(kit => {
    const site = siteOf(kit.id), issue = failed.get(kit.id);
    const item = { id: kit.id, name: kit.name, description: kit.for, current: kit.id === current, first: kit.id === original() };
    if (issue) return { ...item, state: 'failed', message: issue.message };
    if (site?.app) {
      const layout = site.app.shop.layouts().get(kit.layout)?.layout;
      const connected = site.app.shop.status().recued === 'ok' && layout;
      return { ...item, state: connected ? 'running' : 'check', port: site.ports.staff,
        ...(typeof layout?.name === 'string' && layout.name && layout.name.toLowerCase() !== kit.name.toLowerCase() && { business: layout.name }) };
    }
    if (site?.setup.busy()) return { ...item, state: 'busy' };
    if (site?.settings.current) return { ...item, state: 'retry' };
    try {
      const path = location(kit), folder = dirname(path);
      if (stat(path)) return { ...item, state: 'retry' };
      const draft = setupProgress({ folder, kits: [kit], now: Date.now }).read();
      return { ...item, state: draft || site || stat(join(folder, 'unfinished.json')) ? 'resume' : 'available' };
    } catch { return { ...item, state: 'failed', message: 'Check the Workshop apps folder.' }; }
  });
  const start = async (kit, add) => {
    let site, config;
    try {
      const path = location(kit);
      config = readConfig(path);
      if (!config && !add) return;
      if (!config && failed.has(kit.id)) deny('Restore the saved settings before trying again.');
      if (config && (config.industry !== kit.id || config.recued !== settings.current.recued))
        deny('The saved app or Recued address does not match this Workshop. Check its settings.');
      const next = config ? pair(config) : await reserve();
      site = create({ file: path, settings: { current: config }, ports: next, kits: [kit],
        apps: access(kit.id), pictures: join(dirname(path), 'pictures') });
      await site.start();
      active.set(kit.id, site);
      failed.delete(kit.id);
      return site;
    } catch (error) {
      await site?.stop().catch(() => {});
      const message = error instanceof OwnerError ? error.message :
        error.code === 'EADDRINUSE' ? 'Port ' + error.port + ' is already in use. Free it and retry.' :
          'Could not start this app. Check its settings and try again.';
      if (config !== null) failed.set(kit.id, { message, ports: site && Object.values(site.ports) });
      log(kit.name + ' · ' + message);
      if (add) deny(message);
    }
  };
  const company = makeCompany({ settings, save: saver(settings, file), kits, list, siteOf });
  const sharing = makeSharing({ kits, settings, siteOf, list, company });
  const care = makeCare({ kits, settings, siteOf, list });
  const pricing = makePricing({ kits, settings, list, save: saver(settings, file) });
  const documents = makeDocuments({ settings, save: saver(settings, file), company, pricing, folder: dirname(file),
    site: id => siteOf(id)?.settings.current });
  const target = kits.find(kit => kit.prospects);
  const source = kits.find(kit => kit.shortlist?.companies);
  // An app switch conveys a request ID only. The destination still checks
  // its own paired manager and the live link in the employee directory.
  const direct = (member, remote) => {
    const site = siteOf(target.id), crm = site?.settings.current;
    const reviewer = siteOf(source.id)?.settings.current;
    const current = reviewer?.people?.find(p => p.contract_id === member.contract_id);
    if (!current || !site?.app || !crm || crm.recued !== reviewer.recued) return;
    const employee = settings.current.company?.employees?.find(e => !e.left && e.id === current.workshopId);
    const matches = crm.people.filter(p => p.job === target.prospects.role &&
      (employee ? employee.id === p.workshopId : current.name === 'Owner' && p.name === 'Owner'));
    if (matches.length !== 1 || !matches[0].contract_id) return;
    let base;
    if (remote) {
      if (!site.setup.remote.state().running || !crm.remote?.word || crm.remote.hostname !== reviewer.remote?.hostname ||
          crm.remote.public_port !== reviewer.remote.public_port) return;
      base = '/staff/' + encodeURIComponent(crm.remote.word) + '/';
    } else {
      const url = new URL(crm.staff_url);
      if (!['http:', 'https:'].includes(url.protocol) || url.hostname !== new URL(reviewer.staff_url).hostname) return;
      url.port = site.app.ports.staff;
      base = url.origin + '/';
    }
    return { contract: matches[0].contract_id, link: base + '#/' + target.layout + '/' + target.prospects.screen + '?prospect=' };
  };
  const inbox = target && source && makeInbox({ file: join(dirname(file), 'prospect-inbox.sealed'), direct,
    identity: () => {
      const config = siteOf(target.id)?.settings.current;
      return config?.secret && hashOf(JSON.stringify(['prospect-inbox', settings.current.secret, config.secret, config.recued]));
    } });
  const destination = () => {
    const site = target && siteOf(target.id), config = site?.settings.current;
    return site?.app && config?.industry === target.id && config.recued === settings.current?.recued &&
      config.extras?.includes(target.prospects.permission) ? site.app : null;
  };
  const results = makeMarketingResults({ settings, save: saver(settings, file), kit: target, available: () => {
    const marketing = source && siteOf(source.id);
    return !!(destination() && marketing?.app && marketing.settings.current?.industry === source.id &&
      marketing.settings.current.recued === settings.current.recued);
  } });
  const exchange = makeExchange(destination, Date.now, inbox, results);
  const access = id => ({
    // Every local Manager window uses the original installation's review file.
    reviewScope: () => ({ folder: dirname(file), secret: settings.current.secret }),
    exchange,
    results: (body, owner) => results.manage(body, owner),
    documents: body => serial(() => documents.manage(body)),
    documentFor: (job, body, member, context) => documents.staff(id ?? original(), job, body, member, context),
    documentReview: body => documents.customer(id ?? original(), body),
    id, recued: id && settings.current.recued,
    list: () => list(id ?? original()),
    pricing: body => serial(() => pricing.manage(body)),
    price: (job, body) => pricing.staff(id ?? original(), job, body),
    care: (body, owner) => serial(() => care(id ?? original(), body, owner)),
    sharing: (body, owner) => serial(() => sharing(id ?? original(), body, owner)),
    profile: company.profile,
    card: () => company.card(id ?? original()),
    company: (body, owner, display) => serial(async () => {
      const current = id ?? original();
      return { ...await company.run(current, body, owner, display), current };
    }),
    // One clock for every app, including a refresh across midnight. Read
    // through each running site's dashboard without opening another setup
    // session or starting a stopped app just to count its work.
    overview: async (at, owner) => {
      const recued = settings.current.recued;
      const items = list(id ?? original());
      await Promise.all(items.map(async item => {
        if (!item.port) return;
        const site = siteOf(item.id), app = site.app;
        const ready = () => site.app === app && site.settings.current?.recued === recued &&
          site.settings.current.industry === item.id && !site.setup.busy();
        if (!ready()) return;
        try {
          const report = await site.setup.report(at, owner, { manager: true, liveMs: 6_000 });
          if (ready()) item.report = report;
        } catch { /* A single failed report must not hide the other apps. */ }
      }));
      let register = null, marketing, handoffs = null;
      try { register = documents.overview(at); }
      catch { /* A missing register must not hide the other apps. */ }
      if (source && siteOf(source.id)?.app) {
        try {
          marketing = await results.manage({ action: 'status' });
          const counts = marketing.ready && inbox.summary(at);
          if (counts) handoffs = { app: target.id, ...counts };
        } catch { /* Keep the rest of the local snapshot available. */ }
      }
      return { at, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, apps: items,
        pendingReviews: register?.pending ?? null, register, marketing, handoffs };
    },
    copies: async () => {
      const missing = [], files = [];
      for (const kit of kits) {
        const site = active.get(kit.id);
        if (failed.has(kit.id) || site?.setup.busy()) { missing.push(kit.name); continue; }
        if (!site?.settings.current) continue;
        const copy = await site.setup.currentCopy().catch(() => null);
        if (copy) files.push([kit.id, copy]);
        else missing.push(kit.name);
      }
      return { missing, files: JSON.stringify(files) };
    },
    open: target => serial(async () => {
      const kit = kits.find(k => k.id === target);
      if (!kit || !original() || target === (id ?? original())) throw new OwnerError('other');
      const site = siteOf(target) ?? await start(kit, true);
      if (site.setup.busy()) throw new OwnerError('busy');
      if (site.settings.current && !site.app) await site.start();
      return { link: leavePass(dirname(site.file), site.ports.staff).link };
    }),
  });
  const home = create({ file, settings, ports, kits, apps: access() });
  return {
    home,
    async start() {
      await home.start();
      if (settings.current) await serial(async () => {
        for (const kit of kits) if (kit.id !== original()) await start(kit, false);
      });
    },
    async stop() {
      stopping = true;
      await last;
      await Promise.all([...active.values()].map(site => site.stop()));
      await home.stop();
    },
  };
}
