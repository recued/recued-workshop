/** What a phone, a desk or a wall screen can ask of this app. Every tap runs with the key of the person who made it. */
import { pipeline } from 'node:stream/promises';
import { officeLinks, shareArgs } from './service.mjs';
import { makeProspects, offeredCompany, prospectRole } from './prospects.mjs';
import { companyScope, sampleRole } from './companies.mjs';
import { makeShortlist } from './shortlist.mjs';
import { customerDirectory, linkedWork } from './customers.mjs';
import { makeRegisterSearch } from './register-search.mjs';
import { csv, tables, workbook } from './register-export.mjs';
import QRCode from 'qrcode';
import { albumArgs, removeReference, staffAlbum } from './albums.mjs';
import { bookedIn } from './book.mjs';
import { OPENED, TAP, untilSettled } from './door.mjs';
import { isPaper, ofThing, papersIn } from '../page/screens.js';
import { makeSay } from '../page/words.js';
import { recipesOf } from './layout.mjs';
import { Refused, bodyOf, cookieOf, directlyHere, fromOwnPage, isPrivate, json, jsonOf } from './http.mjs';
import { MAX_PART, MAX_PARTS, isId, named, sendFile } from './pictures.mjs';
import { hashOf, same } from './secrets.mjs';
import { prepare } from '../page/blocks/register-model.js';

const YEAR = 31_536_000;
const KINDS = ['phone', 'desk', 'wall'];
/** The recipe that puts a person on the shop's list. */
const SET_UP = 'set-up-shop-phone';
/** What a call came to is an answer, not an error of the app's, so it goes back as 200 with its reason. */
const STATUS = { out: 401 };

export const makeStaff = ({ migrations, operations, backgroundImport, automations, toolsFor, shop, door, pictures, scans, matches, secrets, config, files, old, sample, format, setup, standIns }) => {
  /** The address can change while the app runs, so it is looked at each time. */
  // Cookies span ports on the same host. Preserve existing sign-ins on the
  // first app and keep every additional app's sign-in and sign-out separate.
  const cookieName = setup?.appId ? 'shop_' + setup.appId : 'shop';
  const cookie = (value, age) => `${cookieName}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Strict${config.staff_url.startsWith('https:') ? '; Secure' : ''}`;
  /** `lost`: the browser had no cookie this app can open. That says nothing about the person's key, so the page throws nothing away. */
  const signedOut = (res, lost) => json(res, 401, { ok: false, why: 'out', ...(lost ? { lost: true } : {}) }, { 'set-cookie': cookie('', 0) });
  /** Uploads that wait for the owner's answer: the phone asks again, and the question must not be asked twice. `fresh` says the
   *  file was made for this one, so it goes if the answer is no. */
  const asked = new Map();
  /** Which thing a call that waits for the owner is about, so the others hear of it once it is done. */
  const held = new Map();
  const review = makeShortlist(door), companies = makeShortlist(door, companyScope);
  const reviewTools = new Set(setup?.kits?.flatMap(k => [k.shortlist, k.shortlist?.companies]
    .filter(Boolean).flatMap(scope => [scope.read, scope.decide].map(name => name.split('/')[1]))));
  const prospects = makeProspects(door, setup?.exchange, () => {
    const kit = setup.kits.find(k => k.id === config.industry);
    shop.touched(kit.layout, 'register');
  });
  const namedMember = (me, remote) => setup.teamTraining.eligible(me, remote) && setup.firstDay.identify(me, remote);
  // Re-read with the issuing person's current key. No key or grant moves
  // into the receiving app, including across a change of account or screen.
  const offerFrom = (kit, me, remote) => async campaign => {
    const read = await shop.who(me.person.key, { newest: true, strict: true });
    if (!read.ok) return;
    const session = { ...me, person: read.person };
    const role = () => {
      const who = namedMember(session, remote);
      if (!who?.member || !who.screens.some(s => s.block === 'shortlist')) return;
      return sampleRole(kit, setup, who.job, read.person);
    };
    const job = role();
    if (!job) return;
    const sample = await companies(kit, job, read.person, { action: 'review', campaign });
    if (!role() || !sample.ok) return;
    return { ok: true, company(selection) {
      const member = namedMember(session, remote)?.member;
      if (!member || (selection.recipient && setup.exchange.inbox.direct(member, remote)?.contract !== selection.recipient)) return;
      const reporting = selection.reporting === true && setup.exchange.results?.enabled();
      return offeredCompany(sample, { campaign, revision: selection.revision, id: selection.row ?? selection.id, reporting });
    } };
  };
  const reviews = handle => async (req, res) => {
    const body = await jsonOf(req, 4096);
    const me = await whoIs(req, res, { newest: true, strict: true });
    if (!me) return;
    const kit = setup?.kits?.find(k => k.id === config.industry);
    const remote = req.workshopStaff?.id;
    const who = kit?.shortlist && namedMember(me, remote);
    if (!who?.member || !who.screens.some(s => s.block === 'shortlist')) throw new Refused(403, { why: 'role' });
    const job = handle === companies ? sampleRole(kit, setup, who.job, me.person) : who.job;
    const source = handle === companies && job && setup.exchange?.ready() && {
      issuer: hashOf(JSON.stringify([config.secret, me.person.id, who.member.contract_id, remote])),
      read: offerFrom(kit, me, remote), member: who.member, remote,
    };
    const inbox = source && setup.exchange.inbox;
    if (inbox) inbox.connect(source.issuer, source.read);
    if (handle === companies && body?.action === 'offer') {
      if (!source || body.confirm !== true) throw new Refused(403, { why: 'role' });
      const selection = { campaign: body.campaign, id: body.id, revision: body.revision,
        reporting: body.reporting === true && !!setup.exchange.results?.enabled() };
      if (body.mode !== undefined) {
        if (!inbox || !['inbox', 'direct'].includes(body.mode)) throw new Refused(403, { why: 'role' });
        return reply(res, await inbox.send(source, selection, body.mode === 'direct'));
      }
      return reply(res, await setup.exchange.offer(async () => (await source.read(selection.campaign))?.company(selection)));
    }
    const result = await handle(kit, job, me.person, body);
    if (source && result.ok && result.access === 'decide' && setup.exchange.ready()) {
      result.handoff = true;
      if (setup.exchange.results?.enabled()) result.reporting = true;
      result.inbox = !!inbox;
      result.direct = !!inbox?.direct(who.member, remote);
    }
    reply(res, result);
  };
  const after = (req, outcome, layout, id, ran, picture, finish) => {
    if (outcome.asked && typeof id === 'string') { if (held.size > 500) held.delete(held.keys().next().value); held.set(outcome.ref, { ...held.get(outcome.ref), layout, id, ran, picture, finish }); }
    if (!outcome.ok) return;
    shop.refresh(ran);
    automations?.wake();
    if (typeof id === 'string') shop.touched(layout, id, req.headers['x-screen']);
  };

  /** The person behind the cookie, or the answer that nobody is. */
  const identify = async (req, res, options) => {
    if (req.workshopStaff) return req.workshopStaff;
    const session = secrets.unseal(cookieOf(req, cookieName) ?? '');
    if (session === null || typeof session.key !== 'string') { signedOut(res, true); return null; }
    const read = await shop.who(session.key, options);
    if (!read.ok) { if (read.why === 'out') signedOut(res); else json(res, 200, { ok: false, why: read.why }); return null; }
    return { ...session, person: read.person };
  };
  // A browser may have paired again between waking its worker and sending
  // a piece of work. Only the original person's session can deliver it.
  const whoIs = async (req, res, options) => {
    const me = await identify(req, res, options);
    const screen = req.headers['x-screen'];
    if (me && typeof screen === 'string' && screen.startsWith('sync-') && screen !== 'sync-' + me.person.id.slice(0, 16)) {
      json(res, 409, { ok: false, why: 'out' });
      return null;
    }
    return me;
  };
  const layoutOf = (person, id) => { const one = shop.layoutsFor(person).find((l) => l.id === id); if (one === undefined) throw new Refused(404, { why: 'layout' }); return one.layout; };
  const run = async (person, recipe, args, rank = TAP) => {
    const tool = person.tools.get(recipe);
    if (tool === undefined) return { ok: false, why: 'off' };
    const outcome = await untilSettled(() => door.run(person.key, tool, args, rank));
    if (outcome.why === 'out') shop.out(person);
    if (recipe === SET_UP && outcome.ok && outcome.answer?.id) person.staff = { id: outcome.answer.id, name: outcome.answer.name };
    if (operations?.tracks(recipe)) {
      if (outcome.asked) {
        if (held.size > 500) held.delete(held.keys().next().value);
        const { album, tap, id } = args;
        held.set(outcome.ref, { ran: recipe, activity: { album, tap, id }, owner: person.id });
      }
      if (outcome.ok && outcome.answer?.done) {
        if (!person.staff && person.tools?.has(SET_UP)) await run(person, SET_UP, {}, OPENED).catch(() => {});
        await operations.changed(person, recipe, args, outcome);
      }
    }
    return outcome;
  };
  /** A recipe that takes the customer's link is given its fingerprint, for the thing it is about or the one this tap makes. The phone cannot
   *  know it, so what it says is never passed on. */
  const withLink = (person, layout, recipe, { link: _theirs, ...args }) => {
    const thing = args.id ?? args.tap; if (person.tools.get(recipe)?.fields.link === undefined || typeof thing !== 'string' || thing === '') return args;
    layoutOf(person, layout); return { ...args, link: hashOf(secrets.linkFor(layout, thing)) };
  };
  /** What Recued has just let go of is deleted here as well: the one `picture` that was taken off, or every page of a paper, whose ids the answer
   *  has. It is the same whether the owner had to say yes first. */
  const letGo = async (person, id, recipe, picture, outcome) => {
    const layout = shop.layoutsFor(person).find((one) => one.id === id)?.layout, gone = outcome.ok ? outcome.answer?.gone : undefined; if (layout === undefined) return;
    if (outcome.ok && outcome.answer?.withdrawn && layout.screens.some((s) => s.block === 'album' && s.contacts === recipe)) {
      await Promise.all([removeReference(pictures, id, outcome.answer.album, outcome.answer.id),
        matches?.withdraw(id, outcome.answer.album, outcome.answer.id)]);
    }
    for (const one of Array.isArray(gone) ? gone : gone === true && recipe === layout.pictures?.changes ? [picture] : []) if (isId(one)) await pictures.remove(id, one);
  };
  const reply = (res, outcome) => (outcome.why === 'out' ? signedOut(res) : json(res, STATUS[outcome.why] ?? 200, outcome));
  const customers = () => config.customer_url.replace(/\/+$/, ''), linkOf = (layout, thing) => `${customers()}/q/${secrets.linkFor(layout, thing)}`;

  const albums = staffAlbum({ backgroundImport, config, pictures, scans, matches, secrets, layoutOf, run, reply, after });
  const search = makeRegisterSearch({ changes: shop.changes });
  const directory = () => (config.people ?? []).filter(p => p.job !== 'wall').map(({ contract_id, name, job }) => ({ id: contract_id, name, job }));
  const officeAnswer = (layout, answer, screen) => {
    officeLinks(config, secrets, layout, answer, screen.shareJob);
    answer.preset = config.startPlan?.preset ?? 'personal';
    answer.people = directory();
  };
  const lookup = (person, layout, recipe, body) => search(JSON.stringify([person.id, layout, recipe]),
    body, args => run(person, recipe, args, OPENED), directory());
  // Server tools also need a complete input. Recheck changes under the same
  // staff contract without starting a separate cold read for each tool.
  const complete = async (person, layout, recipe) => {
    if (!person.tools.get(recipe)?.fields.register_prefix) return run(person, recipe, {}, OPENED);
    const request = { action: 'all', fresh: true };
    let result = await lookup(person, layout, recipe, request);
    while (result.pending) result = await lookup(person, layout, recipe, { ...request, poll: true });
    return result;
  };
  const migration = async (req, res, url) => {
    const me = await whoIs(req, res, { newest: true, strict: true });
    if (!me) return;
    const denied = () => { throw new Refused(403, { ok: false, why: 'off' }); };
    if (!migrations || me.as === 'wall' || !migrations.can(me.person, layoutOf(me.person, migrations.layout))) denied();
    if (!me.person.staff) {
      const identity = await run(me.person, SET_UP, {}, OPENED);
      if (!identity.ok || !me.person.staff) denied();
    }
    if (req.method === 'GET') {
      const format = url.searchParams.get('report');
      const archive = migrations.archive(me.person, url.searchParams.get('id'), format);
      if (!archive) denied();
      if (format) {
        res.writeHead(200, { 'content-type': format === 'txt' ? 'text/plain; charset=utf-8' : 'application/json',
          'cache-control': 'no-store', 'content-disposition': 'attachment; filename="migration-report.' + format + '"' });
        return res.end(archive);
      }
      res.writeHead(200, { 'content-type': 'application/zip', 'cache-control': 'no-store', 'content-disposition': 'attachment; filename="migration.zip"' });
      return pipeline(archive, res);
    }
    const body = await jsonOf(req, 27_000_000);
    if (body.layout !== migrations.layout) denied();
    return json(res, 200, migrations.handle(me.person, body));
  };
  const access = { kit: setup?.kits?.find(k => k.id === config.industry), config, run };
  const customersFor = customerDirectory(access), workFor = linkedWork(access);
  const api = {
    'POST /api/customers': async (req, res) => {
      const me = await whoIs(req, res, { newest: true, strict: true });
      if (!me) return;
      const body = await jsonOf(req, 16_384);
      const reader = body?.action === 'work' ? workFor : customersFor;
      if (!reader || !shop.layoutsFor(me.person).some(one => one.id === reader.layout))
        throw new Refused(403, { ok: false, why: 'off' });
      const result = await reader.handle(me, body);
      if (result.ok && body.action === 'link') shop.touched(body.layout, body.id, req.headers['x-screen']);
      reply(res, result);
    },
    'POST /api/register/migration': migration,
    'POST /api/register/search': async (req, res) => {
      const me = await whoIs(req, res, { newest: true, strict: true });
      if (!me) return;
      const body = await jsonOf(req, 96_000);
      const screen = layoutOf(me.person, body.layout).screens.find(s => s.block === 'register' && s.view === 'office');
      if (me.as === 'wall' || !screen || !me.person.tools.get(screen.from)?.fields.register_prefix)
        throw new Refused(403, { ok: false, why: 'off' });
      const result = await lookup(me.person, body.layout, screen.from, body);
      if (result.ok && result.answer && body.action !== 'schedule') officeAnswer(body.layout, result.answer, screen);
      reply(res, result);
    },
    'GET /api/register/migration': migration,
    /** Swaps the stand-in from the QR code, or a key itself, for a cookie no script can read. */
    'POST /api/in': async (req, res) => {
      const { key: shown, as } = await jsonOf(req), key = standIns.keyOf(shown);
      if (key === undefined || key.length < 16 || key.length > 400) return json(res, 200, { ok: false, why: 'key' });
      const read = await shop.who(key.trim(), { newest: true });
      if (!read.ok) return json(res, 200, { ok: false, why: read.why === 'out' ? 'key' : read.why });
      json(res, 200, { ok: true }, { 'set-cookie': cookie(secrets.seal({ key: key.trim(), contract_id: standIns.contractOf?.(shown), as: KINDS.includes(as) ? as : 'phone' }), YEAR) });
    },
    /** Draws the QR code a new phone scans, and says first whether the key works and what it opens. A key is typed only where nobody can read along. */
    'POST /api/qr': async (req, res) => {
      if (!isPrivate(req)) return json(res, 200, { ok: false, why: 'not_private' });
      const { key, as } = await jsonOf(req);
      if (typeof key !== 'string' || key.trim().length < 16) return json(res, 200, { ok: false, why: 'key' });
      const read = await shop.who(key.trim(), { newest: true });
      if (!read.ok) return json(res, 200, { ok: false, why: read.why === 'out' ? 'key' : read.why });
      const link = `${config.staff_url.replace(/\/+$/, '')}/#in=${standIns.give(key.trim())}&as=${KINDS.includes(as) ? as : 'phone'}`;
      const screens = shop.layoutsFor(read.person).flatMap(({ layout }) => layout.screens.map((screen) => screen.name));
      // `names`: whether this key can put its person on the shop's list, which every change they make asks for.
      json(res, 200, { ok: true, link, screens, names: read.person.tools.has(SET_UP), svg: await QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) });
    },

    /** The shop's words and look, for the pages where nobody is signed in. There is nothing about the shop's work in them. */
    'GET /api/look': async (req, res) => json(res, 200, { ok: true, ...shop.plain() }),
    'POST /api/operations': async (req, res) => {
      const me = await whoIs(req, res, { newest: true, strict: true });
      if (!me) return;
      const body = await jsonOf(req, 32000);
      if (!operations || me.as === 'wall' || operations.layout !== body.layout || !operations.accessible(me.person, body.source))
        throw new Refused(403, { ok: false, why: 'off' });
      const office = layoutOf(me.person, body.layout).screens.find(s => s.block === 'register' && s.view === 'office');
      if (!me.person.staff) {
        const identity = await run(me.person, SET_UP, {}, OPENED);
        if (!identity.ok || !me.person.staff) throw new Refused(403, { ok: false, why: 'off' });
      }
      return json(res, 200, await operations.handle(me.person, body, (recipe, args) =>
        recipe === office?.from ? complete(me.person, body.layout, recipe) : run(me.person, recipe, args, OPENED)));
    },
    'POST /api/register/automations': async (req, res) => {
      const me = await whoIs(req, res, { newest: true, strict: true });
      if (!me) return;
      const body = await jsonOf(req, 32000);
      const screen = layoutOf(me.person, body.layout).screens.find((s) => s.block === 'register' && s.view === 'office');
      if (!screen || body.layout !== automations?.layout || !automations?.can(me.person)) throw new Refused(403, { ok: false, why: 'off' });
      const office = async () => {
        const read = await complete(me.person, body.layout, screen.from);
        if (!read.ok || !Array.isArray(read.answer?.clients)) throw new Refused(409, { why: 'busy' });
        return prepare(read.answer);
      };
      if (migrations?.saving() && body.action === 'enable') return json(res, 200, { ok: false, say: 'Finish the import before enabling rules.' });
      return json(res, 200, await automations.handle(body, me.person.id.slice(0, 16), office));
    },
    'POST /api/register/export': async (req, res) => {
      const me = await whoIs(req, res, { newest: true, strict: true }); if (!me) return;
      const { layout, sheet } = await jsonOf(req);
      const screen = layoutOf(me.person, layout).screens.find((s) => s.block === 'register' && s.view === 'office');
      if (!screen) throw new Refused(403, { why: 'off' });
      const read = await complete(me.person, layout, screen.from);
      if (!read.ok || !Array.isArray(read.answer?.clients)) throw new Refused(409, { why: 'busy' });
      const sheets = tables({ ...read.answer, people: (config.people ?? []).map((p) => ({ id: p.contract_id, name: p.name })) });
      if (sheet !== 'all' && !Object.hasOwn(sheets, sheet)) throw new Refused(400, { why: 'page' });
      const type = sheet === 'all' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv; charset=utf-8';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'content-disposition': 'attachment' });
      if (sheet === 'all') return pipeline(workbook(sheets), res);
      res.end(csv(sheets[sheet]));
    },
    'POST /api/shortlist': reviews(review),
    'POST /api/companies': reviews(companies),
    'POST /api/prospects': async (req, res) => {
      const body = await jsonOf(req, 550000);
      const me = await whoIs(req, res, { newest: true, strict: true });
      if (!me) return;
      const kit = setup?.kits?.find(k => k.id === config.industry), remote = req.workshopStaff?.id;
      const who = kit?.prospects && namedMember(me, remote);
      const tools = who?.member && prospectRole(kit, config, who.job, me.person);
      const authorized = () => {
        const current = namedMember(me, remote);
        return current?.member && current.member.contract_id === who.member.contract_id &&
          current.screens.some(s => s.id === kit.prospects.screen) && prospectRole(kit, config, current.job, me.person);
      };
      if (!tools || !setup.exchange || !authorized()) throw new Refused(403, { ok: false, why: 'role' });
      const people = () => directory().filter(p => kit.jobs.some(job => job.id === p.job && job.recipes.includes(kit.prospects.read)));
      const read = () => complete(me.person, kit.layout, kit.prospects.read);
      const documents = (input, context) => setup.documentFor?.(who.job.id, input, who.member, context);
      reply(res, await prospects({ person: me.person, by: who.member.name, contract: who.member.contract_id,
        people, tools, authorized, read, documents, prepare: kit.prospects.prepare }, body));
    },
    'POST /api/documents': async (req, res) => {
      const body = await jsonOf(req, 550000);
      const me = await whoIs(req, res, { newest: true, strict: true });
      if (!me) return;
      const remote = req.workshopStaff?.id;
      const who = setup?.documentFor && setup.teamTraining.eligible(me, remote) && setup.firstDay.identify(me, remote);
      if (!who?.member || !setup.documentFor(who.job.id)) throw new Refused(403, { why: 'role' });
      const result = setup.documentFor(who.job.id, body, who.member);
      if (result.link) result.qr = await QRCode.toDataURL(result.link, { margin: 2, width: 400 });
      json(res, 200, result);
    },
    'POST /api/pricing': async (req, res) => {
      const body = await jsonOf(req, 64000);
      const me = await whoIs(req, res, { newest: true, strict: true });
      if (!me) return;
      const remote = req.workshopStaff?.id;
      const who = setup?.price && setup.teamTraining.eligible(me, remote) && setup.firstDay.identify(me, remote);
      if (!who?.member || !setup.price(who.job.id)) throw new Refused(403, { why: 'role' });
      const result = setup.price(who.job.id, body);
      if (result.summary && setup.documentFor) {
        const list = setup.documentFor(who.job.id, { action: 'list' });
        result.canPrepare = !!list.templates?.some(t => t.profiles?.some(p =>
          p.id === result.summary.id && p.number === result.summary.number));
      }
      json(res, 200, result);
    },
    'POST /api/training': async (req, res) => {
      if (!setup?.firstDay) throw new Refused(404, { why: 'page' });
      const body = await jsonOf(req, 2048);
      const me = await whoIs(req, res, { newest: true, strict: true });
      if (!me) return;
      if (body.action === 'welcome' || body.action === 'my-step') {
        const result = setup.teamTraining.staff(me, req.workshopStaff?.id, body);
        if (result.ok && result.task && setup.card) result.business = setup.card();
        return json(res, 200, result);
      }
      json(res, 200, setup.firstDay.staff(me, req.workshopStaff?.id, body, hashOf(cookieOf(req, cookieName) ?? '')));
    },
    'GET /api/me': async (req, res) => {
      const me = await whoIs(req, res); if (me === null) return;
      const layouts = shop.layoutsFor(me.person).map((one) => {
        const hints = me.as !== 'wall' && toolsFor?.(one.id);
        const extra = me.as !== 'wall' && automations?.layout === one.id && automations.can(me.person) ? { automations: true } : {};
        if (me.as !== 'wall' && migrations?.layout === one.id && migrations.can(me.person, one.layout)) extra.migrations = true;
        if (me.as !== 'wall' && operations?.layout === one.id && operations.list(me.person).length) extra.shifts = operations.list(me.person);
        if (customersFor?.layout === one.id && customersFor.can(me)) extra.customers = customersFor.screens;
        if (workFor?.layout === one.id) {
          const sources = workFor.sources(me);
          if (sources.length) extra.linkedWork = sources;
        }
        if (!hints) return { ...one, ...extra };
        const { summary, reference } = hints;
        return { ...one, ...extra, summary, ...(reference?.runs.some((name) => me.person.tools.has(name)) && { reference }) };
      });
      const named = new Set(layouts.flatMap(({ layout }) => [...recipesOf(layout)]));
      const personal = setup?.teamTraining?.eligible(me, req.workshopStaff?.id);
      const job = personal && setup.firstDay.identify(me, req.workshopStaff?.id)?.job?.id;
      const kit = personal && setup.kits.find(k => k.id === config.industry);
      const role = kit?.jobs?.find(j => j.id === job);
      const companyAccess = kit?.shortlist && sampleRole(kit, setup, role, me.person);
      if (setup?.exchange && prospectRole(kit, config, role, me.person)) {
        for (const one of layouts) if (one.id === kit.layout) one.prospects = true;
      }
      if (companyAccess) for (const one of layouts) if (one.id === kit.layout) one.companies = true;
      const prices = job && setup.price?.(job), documents = job && setup.documentFor?.(job);
      const register = me.person.tools.has(SET_UP) ? SET_UP : undefined;
      const tools = Object.fromEntries([...me.person.tools].filter(([name]) => named.has(name) || name === register).map(([name, { title, fields, required }]) => [name, { title, fields, required }]));
      json(res, 200, { ok: true, as: me.as, id: me.person.id.slice(0, 16), build: files.build, state: shop.status(), layouts, tools,
        ...(personal && { training: true }), ...(documents && { documents: true }), ...(prices && { pricing: true, lineTaxes: setup.kits.find(k => k.id === config.industry)?.lineTaxes }),
        ...(register && { setup: register }) });
    },
    /** The open line to one screen: the board when it changes, Recued's state, and the news that its key was turned off. */
    'GET /api/live': async (req, res, url) => {
      const me = await whoIs(req, res); if (me === null) return;
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no', connection: 'keep-alive' });
      const screen = { as: me.as, id: url.searchParams.get('screen'), person: me.person, send: (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`), close: () => res.end() };
      const beat = setInterval(() => res.write(': here\n\n'), 15_000);
      const leave = shop.listen(screen);
      operations?.connected(screen);
      res.on('close', () => { clearInterval(beat); leave(); });
    },

    'POST /api/run': async (req, res) => {
      const me = await whoIs(req, res); if (me === null) return;
      const { layout, recipe, args = {}, reads = false } = await jsonOf(req, 1_000_000);
      const layouts = shop.layoutsFor(me.person);
      if (reviewTools.has(recipe) || customersFor?.owns(recipe) || workFor?.owns(recipe)) throw new Refused(403, { ok: false, why: 'off' });
      // An attachment can only be registered by the file handler after it checks the upload.
      if (recipe && layouts.some((one) => one.layout.screens.some((s) => s.block === 'register' && s.attach === recipe))) throw new Refused(403, { ok: false, why: 'off' });
      // Library writes require the checked file and the server-derived guest id.
      if (recipe && layouts.some((one) => one.layout.screens.some((s) => s.block === 'album' &&
        [s.addsProfile, s.replacesProfile, s.retiresProfile, s.enrols, s.addsStaff, s.editsStaff, s.leavesStaff, s.returnsStaff].includes(recipe)))) throw new Refused(403, { ok: false, why: 'off' });
      const own = layouts.find((one) => one.id === layout)?.layout;
      const sharing = recipe && own?.screens.some((s) => s.block === 'register' && s.shareJob === recipe);
      const values = sharing ? shareArgs(config, secrets, layout, args) : withLink(me.person, layout, recipe, args ?? {});
      const outcome = await run(me.person, recipe, own ? albumArgs(config, secrets, own, layout, recipe, values) : values, reads === true ? OPENED : TAP);
      if (outcome.ok && own?.screens.some((s) => s.block === 'album' && s.from === recipe)) {
        await matches?.fill(layout, args.album, outcome.answer);
        if (outcome.answer?.people) outcome.answer.hasAddress = Boolean(config.customer_url);
      }
      const register = own?.screens.find((s) => s.block === 'register' && s.from === recipe);
      if (register && outcome.ok && outcome.answer && register.view === 'office') {
        officeAnswer(layout, outcome.answer, register);
      }
      if (reads !== true) {
        const changed = own?.screens.some((s) => s.block === 'register' && s.saves === recipe) ? args.tap : args.id;
        after(req, outcome, layout, changed, recipe, args.picture);
        await letGo(me.person, layout, recipe, args.picture, outcome);
      }
      reply(res, outcome);
    },
    'POST /api/follow': async (req, res) => {
      const me = await whoIs(req, res); if (me === null) return;
      const { ref } = await jsonOf(req), outcome = await door.follow(me.person.key, String(ref)), { layout, id, ran, picture, finish, activity, owner } = held.get(ref) ?? {};
      if (!outcome.asked) {
        held.delete(ref);
        if (activity && owner === me.person.id) await operations.changed(me.person, ran, activity, outcome);
      }
      after(req, outcome, layout, id, ran, picture, finish);
      if (finish && !outcome.asked) await finish(outcome, me.person.id);
      await letGo(me.person, layout, ran, picture, outcome);
      reply(res, outcome);
    },

    /** The customer's link, and what goes out with it. The secret in it is made here; Recued is given only its hash. */
    'POST /api/offer': async (req, res) => {
      const me = await whoIs(req, res); if (me === null) return;
      const { layout: id, screen: name, does, args = {} } = await jsonOf(req, 1_000_000);
      const layout = layoutOf(me.person, id), screen = layout.screens.find((s) => s.id === name && (s.block === 'lines' || s.block === 'message' || s.link !== undefined));
      if (screen === undefined || typeof args.id !== 'string') throw new Refused(404, { why: 'screen' });
      const url = linkOf(id, args.id), secret = secrets.linkFor(id, args.id);
      if (does === 'send' && screen.sends) {
        const outcome = await run(me.person, screen.sends, withLink(me.person, id, screen.sends, args));
        after(req, outcome, id, args.id, screen.sends);
        return reply(res, outcome.ok && outcome.answer?.done === true ? { ...outcome, url } : outcome);
      }
      if (does === 'email' && screen.emails) {
        if (!config.customer_url) return json(res, 200, { ok: false, why: 'no_address' });
        const outcome = await run(me.person, screen.emails, { ...args, url, secret, body: String(args.body ?? '').replaceAll('{link}', url) });
        after(req, outcome, id, args.id, screen.emails);
        return reply(res, outcome);
      }
      // A link to a page nobody can open is worse than none.
      if (does === 'link' && !config.customer_url) return json(res, 200, { ok: true, none: true });
      if (does === 'link') return json(res, 200, { ok: true, url, ...(bookedIn(shop)?.[0] === id ? { book: `${customers()}/book` } : {}), svg: await QRCode.toString(url, { type: 'svg', margin: 1 }) });
      throw new Refused(404, { why: 'off' });
    },

    /** The draft of a layout: what is wrong with it, or how it would look, with made-up things in it. */
    'GET /api/draft': async (req, res, url) => {
      const me = await whoIs(req, res); if (me === null) return;
      // Whoever wrote the draft looks at it a moment later, so it is read now.
      await shop.readLayouts();
      const drafts = shop.drafts();
      const one = drafts.find((d) => d.id === url.searchParams.get('layout')) ?? (drafts.length === 1 ? drafts[0] : null);
      json(res, 200, { ok: true, drafts: drafts.map(({ id, note, problems, published }) => ({ id, note, problems, ...(published ? { published } : {}) })), ...(one?.layout ? { layout: one.layout, ...sample(one.layout, shop.toolOf) } : {}) });
    },
  };

  /** A picture arrives in pieces, is put together, and only then recorded in Recued. If Recued or the owner refuses it, the file
   *  goes, and the phone hears so: it has let go of its own copy by then. */
  const picture = async (req, res, id, piece) => {
    const me = await whoIs(req, res); if (me === null) return;
    if (!isId(id)) throw new Refused(400, { why: 'picture' });
    if (![...shop.layoutsFor(me.person)].some(({ layout }) => layout.pictures !== null)) throw new Refused(403, { ok: false, why: 'off' });
    if (req.method === 'PUT') {
      if (piece !== 'still' && !(/^\d{1,4}$/.test(piece) && Number(piece) < MAX_PARTS)) throw new Refused(400, { why: 'picture' });
      const bytes = await bodyOf(req, MAX_PART);
      if (bytes.length === 0) throw new Refused(400, { why: 'picture' });
      await pictures.part(id, piece === 'still' ? 'still' : Number(piece), bytes);
      return json(res, 200, { ok: true });
    }
    const { layout: name, thing, parts, of = '', caption = '', seconds, shown = true } = await jsonOf(req);
    const layout = layoutOf(me.person, name);
    if (layout.pictures === null) return json(res, 200, { ok: false, why: 'off' });
    if (typeof thing !== 'string' || (parts !== null && !(Number.isInteger(parts) && parts >= 1 && parts <= MAX_PARTS))) throw new Refused(400, { why: 'picture' });
    const waiting = asked.get(id);
    let outcome, fresh = waiting?.fresh;
    if (waiting) outcome = await door.follow(me.person.key, waiting.ref);
    else {
      const paper = isPaper(layout, { of }), kept = await pictures.keep(name, id, parts, { paper });
      if (!kept.ok) return json(res, 200, { ok: false, why: kept.missing ? 'missing' : 'picture', ...kept });
      outcome = await run(me.person, layout.pictures.runs, { id: thing, picture: id, file: kept.name, fingerprint: kept.fingerprint, kind: kept.kind, of, caption, bytes: kept.bytes, ...(Number.isFinite(seconds) ? { seconds: Math.round(seconds) } : {}), shown }, OPENED);
      if (outcome.ok || outcome.asked) old.add(name, id, thing, paper ? 'paper' : kept.kind);
      fresh = kept.fresh === true;
    }
    if (outcome.asked) asked.set(id, { ref: outcome.ref, fresh }); else asked.delete(id);
    if (fresh && ['said', 'no', 'off'].includes(outcome.why)) { await pictures.remove(name, id); outcome = { ...outcome, gone: true }; }
    // Recued started again and no longer knows the question. The phone sends the picture's note once more, which asks anew.
    if (outcome.why === 'gone') return json(res, 200, { ok: false, why: 'busy' });
    after(req, outcome, name, thing, layout.pictures.runs);
    reply(res, outcome);
  };

  /** Recued comes here for a paper that goes out with an email, over the connection the setup made for that. A `message` is a reason that Recued hands on, word for
   *  word, to whoever pressed the button. */
  const fetched = async (req, res, url, id, picture) => {
    const layout = shop.layouts().get(id)?.layout, say = makeSay(layout?.words);
    // Not a 401: that tells Recued of a sign-in that ran out, and its owner would look for one.
    if (!same(req.headers.authorization ?? '', `Bearer ${secrets.forRecued}`)) throw new Refused(400, { message: say('problem_unreached') });
    if (id === undefined) return json(res, 200, { ok: true });
    const of = url.searchParams.get('of'), file = layout !== undefined && isPaper(layout, { of }) && isId(picture) ? await pictures.find(id, picture) : null;
    if (file === null) throw new Refused(404, { message: say('file_gone') });
    return sendFile(req, res, file, { 'cache-control': 'no-store', ...named(`${[papersIn(layout)[of], url.searchParams.get('name')].filter(Boolean).join(' ')}.${file.ext}`) });
  };

  return async (req, res, url) => {
    const path = url.pathname, changes = req.method !== 'GET' && req.method !== 'HEAD';
    if (changes && !fromOwnPage(req)) throw new Refused(403, { why: 'page' });
    if (setup !== undefined && path.startsWith('/api/setup')) return setup.route(req, res, url);
    if (path === '/api/album') {
      const me = await whoIs(req, res); if (me === null) return;
      return albums(req, res, url, me.person);
    }
    const route = api[`${req.method} ${path}`];
    if (route) return route(req, res, url);
    const [, area, a, b, c] = path.split('/');
    if (area === 'api' && a === 'picture' && b && ((req.method === 'PUT' && c) || (req.method === 'POST' && !c))) return picture(req, res, b, c);
    if (changes) throw new Refused(404, { why: 'page' });
    if (area === 'recued') return fetched(req, res, url, a, b);
    if (area === 'p' && a && isId(b)) {
      const me = await whoIs(req, res); if (me === null) return;
      const { screens } = layoutOf(me.person, a);
      const register = screens.find((s) => s.block === 'register');
      if (register) {
        const check = register.download && await run(me.person, register.download, { id: b }, OPENED);
        if (!check?.ok || check.answer?.id !== b) throw new Refused(403, { why: 'off' });
      } else if (!screens.some(ofThing)) throw new Refused(403, { why: 'off' });
      const file = c === 'small' ? await pictures.small(a, b) : await pictures.find(a, b);
      if (file === null) throw new Refused(404, { why: 'gone' });
      return sendFile(req, res, file, register ? { 'cache-control': 'no-store' } : {});
    }
    if (path === '/layout.md') { res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-store' }); res.end(format); return; }
    if (path === '/sw.js') {
      // The staff shell needs all of its blocks to reopen offline, including the customer picker.
      const shell = files.names.filter(n => !n.includes('setup') && !['/customer.html', '/customer.js', '/sw.js'].includes(n));
      files.send(req, res, path, text => text.replace('__BUILD__', files.build).replace('__FILES__', JSON.stringify(shell)));
      return;
    }
    if (path === '/manager' && (!setup || !directlyHere(req))) throw new Refused(404, { why: 'page' });
    if (files.send(req, res, path === '/' ? '/index.html' : ['/setup', '/manager'].includes(path) ? '/setup.html' : path)) return;
    throw new Refused(404, { why: 'page' });
  };
};
