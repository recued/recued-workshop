/** The public side of the app runs with its own key. It handles bookings, signups and
 *  personal links to a single visit or gallery. */
import { servicePages } from './service.mjs';
import { customerAlbums } from './albums.mjs';
import { papersIn } from '../page/screens.js';
import { makeSay } from '../page/words.js';
import { forAnybody, makeBook } from './book.mjs';
import { calendarOf } from './calendar.mjs';
import { OPENED, TAP, untilSettled } from './door.mjs';
import { layoutFor } from './layout.mjs';
import { Refused, fromOwnPage, json, jsonOf, makeLimit, oneOf } from './http.mjs';
import { isId, named, sendFile } from './pictures.mjs';
import { hashOf } from './secrets.mjs';
import { makeWaits } from './waits.mjs';

const PRIVATE = { 'x-robots-tag': 'noindex, nofollow' };

/** How far something is on its way through the shop, in the words the layout has for customers. What the shop itself calls its stages stays there.
 *  `offer` is `open` while the customer has something to answer, and `shut` when they said no, or cannot answer now. Then a stage that only an offer
 *  leads to does not ask for their answer, and the last words of all do not send them to collect what they first have to decide about. */
export const wayOf = ({ stages }, { stage, counts_as }, offer) => {
  const pack = stages.find((one) => one.id === counts_as), at = stages.find((one) => one.id === stage) ?? pack; if (at === undefined) return undefined;
  const shown = stages.filter((one) => one.hide !== true || one === at), tells = at.tells ?? pack?.tells, last = shown.filter((one) => one.tells).at(-1)?.tells;
  return { n: shown.indexOf(at) + 1, of: shown.length, tells: (offer === 'shut' && pack?.by_hand === false) || (offer === 'open' && tells === last) ? undefined : tells };
};

/** So long can a question be. The page lets nobody type more, so nothing of it is cut off unseen. */
const QUESTION = 500;
/** What is kept of something that waits for the owner: what the page shows of it. */
const KEEPS = { answer: ({ offer, yes, chosen }) => ({ offer, yes, chosen }), change: ({ do: what, when }) => ({ do: what, when }), ask: () => ({}) };

/** A shop full of people on one network has one address. Give each real link its own turns, with a higher limit for the whole shop.
 *  What is refused on one count takes nothing from the other. */
const limits = (each, together, now) => {
  const one = makeLimit(each, now), all = makeLimit(together, now);
  return (who, link) => { if (link === undefined) return all(who); if (!one(link)) return false; if (all(who)) return true; one.back(link); return false; };
};
const local = (req) => /^(::1$|127\.|::ffff:127\.)/.test(req.socket.remoteAddress ?? '');
/** A page under Recued's path has no origin of its own in the browser. Only a proxy on this computer can say it came that way. */
const fromPath = (req) => local(req) && req.headers.origin === 'null' && [undefined, 'cross-site'].includes(req.headers['sec-fetch-site']) && /^\/reception\/[a-z][a-z0-9-]{0,39}$/.test(req.headers['x-forwarded-prefix']);

export const makeCustomer = ({ documentReview, confirmDevice, operations, shop, door, pictures, scans, secrets, config, files, waiting, now = Date.now }) => {
  /** What each link showed last, so its pictures need no further question to Recued. */
  const opened = new Map();
  const calls = limits(60, 600, now), pictureCalls = limits(400, 4000, now), guesses = makeLimit(60, now), changes = makeLimit(20, now, 3_600_000);
  /** Behind a proxy on this computer every request comes from here, and the proxy says who really asked. */
  const from = (req) => { const near = req.socket.remoteAddress ?? ''; const named = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim(); return oneOf(local(req) && named ? named : near); };
  const may = (req) => calls(from(req));

  /** A refusal is in the shop's words too, and looks like the rest of the shop. */
  const refusal = (why, { words, look } = shop.plain('offer')) => ({ ok: false, why, words, look });
  /** What is the shop's own to put right, such as a key turned off, is only "not now" to a customer. */
  const told = (outcome) => (outcome.asked ? { ok: false, asked: true } : outcome.why === 'out' || outcome.why === 'off' ? { ok: false, why: 'refused' } : outcome);
  /** A layout with the one screen of this kind, if this page's key can run it, or why not. */
  const screenIn = async (id, block) => {
    const read = await shop.who(config.page_key), whole = shop.layouts().get(id).layout;
    if (!read.ok) return { why: read.why === 'out' ? 'refused' : read.why, layout: whole };
    const layout = layoutFor(whole, read.person.tools), screen = layout.screens.find((one) => one.block === block);
    return screen === undefined ? { why: 'refused', layout } : { id, layout, screen, tools: read.person.tools };
  };
  const waits = makeWaits({ file: waiting, follow: (ref) => door.follow(config.page_key, ref, OPENED), over: (of, one) => { if (of === 'book' || of === 'change') book.changed(one.layout); shop.refresh(); } });
  const service = servicePages({ shop, door, pictures, secrets, config, files, screenIn, from, calls, guesses, now });
  const albums = customerAlbums({ shop, door, pictures, scans, secrets, config, files, screenIn, from, calls, guesses, now });
  const book = makeBook({ shop, door, secrets, config, files, screenIn, refusal, told, from, may, waits, now });
  const pageOf = async (link, id) => ({ ...await screenIn(id, 'offer'), link, hash: hashOf(link) });
  const read = (page, recipe, args = {}) => door.run(config.page_key, page.tools.get(recipe), { ...args, link: page.hash }, OPENED);

  const show = async (page) => {
    let said; for (const of of ['book', 'change', 'answer', 'ask']) said ??= await waits.settle(of, page.hash);
    const waited = waits.get('book', page.hash)?.ref; let got = await read(page, page.screen.from);
    // The owner said yes while this was being read, and another look has heard of it: now the booking is there.
    if (!got.ok && got.why === 'said' && waited !== undefined && waits.get('book', page.hash)?.ref === undefined) got = await read(page, page.screen.from);
    const { name, words, look } = page.layout, asked = waits.get('book', page.hash), change = waits.get('change', page.hash);
    const reply = (offer, more) => ({ ok: true, layout: { name, words, look }, offer, said, ...more, asks: page.screen.asks !== undefined && QUESTION, moves: page.screen.changes !== undefined && page.screen.times !== undefined, books: book.here(), signs: page.tools.get(page.screen.runs)?.fields.name !== undefined });
    // A booking the owner has yet to allow is not in Recued. The page shows what was asked for, and later that it came to nothing.
    if (!got.ok && got.why === 'said' && asked !== undefined) {
      const { ref, when, shop: at = name, phone } = asked, open = ref !== undefined;
      return reply({ title: makeSay(words)('calendar_title', { shop: at }), shop: at, phone, offer: null, lines: [], visit: null, booking: { state: open ? 'asked' : 'cancelled', open, when } }, open ? { waits: { do: 'book' } } : {});
    }
    if (!got.ok) return refusal(got.why === 'said' ? 'link' : told(got).why ?? 'refused', page.layout);
    // It is there, whatever is known of the run that made it.
    if (said?.of === 'book' && !said.done) { waits.told('book', page.hash); said = undefined; }
    if (opened.size > 2000) opened.delete(opened.keys().next().value);
    const { visit, papers: given, ...rest } = got.answer ?? {}, papers = (given ?? []).map((one) => ({ ...one, name: papersIn(page.layout)[one.of] ?? '' }));
    opened.set(page.hash, { at: now(), layout: page.id, pictures: new Set((rest.shown?.pictures ?? []).map((p) => p.id)), pages: new Map(papers.flatMap(({ name: heading, number, files = [] }) => files.map((one) => [one.id, [heading, number].filter(Boolean).join(' ')]))) });
    const { stage, counts_as, ...about } = visit ?? {}, { offer, yes, chosen } = waits.get('answer', page.hash) ?? {}, held = offer !== undefined && offer === rest.offer ? { yes, chosen } : undefined;
    const offered = !rest.state || rest.state === 'accepted' ? undefined : rest.state === 'sent' && !rest.over && !rest.changing && held === undefined ? 'open' : 'shut';
    return reply({ ...rest, ...(papers.length > 0 ? { papers } : {}), ...(visit ? { visit: { ...about, way: wayOf(page.layout, { stage, counts_as }, offered) } } : {}) }, { held, waits: change && { do: change.do, when: change.when } });
  };

  /** What the page behind a link can send: the recipe it runs, and exactly what goes to it. */
  const SENDS = {
    answer: ({ runs }, body) => [runs, { offer: String(body.offer ?? ''), yes: body.yes === true, chosen: Array.isArray(body.chosen) ? body.chosen.map(String).slice(0, 200) : [], total: String(body.total ?? '0'), name: String(body.name ?? '').slice(0, 200) }],
    ask: ({ asks }, body) => [asks, { offer: String(body.offer ?? ''), question: String(body.question ?? '') }],
    // `was` is the time their page showed: the shop may have moved it since.
    change: ({ changes: recipe }, body) => [recipe, { do: body.do === 'cancel' ? 'cancel' : 'move', ...Object.fromEntries(['when', 'was'].filter((name) => typeof body[name] === 'string').map((name) => [name, body[name].slice(0, 40)])) }],
  };

  /** Runs the recipe for what a customer sent, unless the same waits already. */
  const send = async (res, page, what, recipe, args) => {
    // The same version was answered already, or the booking changed, and that waits for the owner: they are not asked a second time. Another question is another one.
    const before = what === 'ask' ? undefined : waits.get(what, page.hash); let said;
    if (before !== undefined && before.offer === args.offer) {
      said = await waits.settle(what, page.hash);
      if (waits.get(what, page.hash) !== undefined) return json(res, 200, { ok: false, asked: true }, PRIVATE);
    }
    // From here on the page is about what is sent now, and not about the one before.
    waits.told(what, page.hash);
    if (said !== undefined && what === 'answer') { const { done, why, say } = said; return json(res, 200, { ok: true, answer: { done, why, say } }, PRIVATE); }
    const outcome = await untilSettled(() => door.run(config.page_key, page.tools.get(recipe), { ...args, link: page.hash }, TAP));
    if (outcome.asked) waits.put(what, page.hash, { ...KEEPS[what](args), ref: outcome.ref, layout: page.id });
    if (what === 'change') book.changed(page.id);
    if (outcome.ok) shop.refresh();
    json(res, 200, told(outcome), PRIVATE);
  };

  return async (req, res, url) => {
    const [, area, link, what, id, size] = url.pathname.split('/');
    if (req.method === 'POST' && !fromOwnPage(req) && !fromPath(req)) throw new Refused(403, { why: 'page' });
    if (url.pathname === '/review' && documentReview) {
      if (req.method === 'GET' || req.method === 'HEAD') {
        res.setHeader('x-robots-tag', PRIVATE['x-robots-tag']);
        return files.send(req, res, '/document-review.html');
      }
      if (req.method === 'POST') {
        if (!may(req)) throw new Refused(429, { why: 'busy' });
        const body = await jsonOf(req, 10000);
        let result;
        try { result = documentReview(body); } catch { /* No internal storage details on a customer page. */ }
        return json(res, result ? 200 : 404, result || { ok: false, why: 'link' }, PRIVATE);
      }
    }
    if (url.pathname === '/confirm-device' && req.method === 'POST' && confirmDevice) {
      if (!calls(from(req), 'confirm-device')) throw new Refused(429, { why: 'busy' });
      return json(res, 200, confirmDevice(await jsonOf(req, 2048)), PRIVATE);
    }
    if (area === 'wait' && operations && req.method === 'GET' && link && !what) {
      if (!calls(from(req), link)) throw new Refused(429, { why: 'busy' });
      const info = await operations.waiting(link);
      if (!info) throw new Refused(404, { why: 'gone' });
      const escape = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      res.writeHead(200, { ...PRIVATE, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
        'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'" });
      res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
        <meta http-equiv="refresh" content="15"><title>Your place</title>
        <link rel="stylesheet" href="../shell.css"><body class="live-status">
        <main>${info.busy ? 'Reconnecting…' : `Your number<h1>${escape(info.number)}</h1><h2>${escape(info.stage)} ${escape(info.where)}</h2>
        ${info.ahead == null ? '' : '<p>' + info.ahead + ' ahead of you</p>' + (info.minutes ? 'About ' + info.minutes + ' min remaining' : 'Waiting for more timing data')}`}
        <p><small>Updates every 15 seconds. Stay nearby. Times can change.</small></p></main></body></html>`);
      return;
    }
    if (area === 'service') return service(req, res, link, what);
    if (area === 'join' || area === 'gallery') return albums(req, res, url.pathname.split('/').slice(1));
    if (area === 'book' && what === undefined) { await book.route(req, res, link); return; }
    if (area === '' && req.method === 'GET' && book.here()) { res.writeHead(302, { location: 'book' }); res.end(); return; }
    if (area !== 'q') {
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new Refused(404, { why: 'page' });
      if (files.send(req, res, url.pathname)) return;
      throw new Refused(404, { why: 'page' });
    }
    if (what === undefined && req.method === 'GET') { res.setHeader('x-robots-tag', PRIVATE['x-robots-tag']); files.send(req, res, '/customer.html'); return; }

    // Nothing is kept for a guessed link, and no question about it reaches Recued.
    const who = from(req), layout = secrets.layoutOf(link, [...shop.layouts().keys()]);
    if (layout === undefined) throw guesses(who) ? new Refused(404, refusal('link')) : new Refused(429, refusal('busy'));
    if (what === 'p' && isId(id) && req.method === 'GET') {
      if (!pictureCalls(who, link)) throw new Refused(429, { ok: false, why: 'busy' });
      let seen = opened.get(hashOf(link));
      // The shop may have taken a page of a paper back a moment ago.
      if (seen === undefined || now() - seen.at > (seen.pages.has(id) ? 15_000 : 600_000)) { const page = await pageOf(link, layout); if (page.why || !(await show(page)).ok) throw new Refused(404, { why: 'link' }); seen = opened.get(page.hash); }
      // A customer sees only the pictures in the version they were sent, and the papers that are theirs.
      if (!seen?.pictures.has(id) && !seen?.pages.has(id)) throw new Refused(404, { why: 'gone' });
      const file = size === 'small' ? await pictures.small(seen.layout, id) : await pictures.find(seen.layout, id);
      if (file === null) throw new Refused(404, { why: 'gone' });
      return sendFile(req, res, file, { ...PRIVATE, ...(file.type === 'application/pdf' && seen.pages.get(id) ? named(`${seen.pages.get(id)}.pdf`) : {}) });
    }

    if (!calls(who, link)) throw new Refused(429, refusal('busy'));
    const page = await pageOf(link, layout);
    if (page.why) return json(res, 200, refusal(page.why, page.layout), PRIVATE);
    if (what === 'offer' && req.method === 'GET') {
      // What is said once was said when the reply is out, and not when the phone went to sleep meanwhile.
      const shown = await show(page); if (shown.said !== undefined) res.once('finish', () => waits.told(shown.said.of, page.hash));
      return json(res, 200, shown, PRIVATE);
    }
    if (what === 'times' && req.method === 'GET' && page.screen.times) {
      // Not the ones everybody is shown: what this customer has booked themselves counts as free here.
      const got = await read(page, page.screen.times); return json(res, 200, got.ok ? { ok: true, times: forAnybody(got.answer ?? {}) } : told(got), PRIVATE);
    }
    if (what === 'booking.ics' && req.method === 'GET') {
      const got = await read(page, page.screen.from), booking = got.answer?.booking; if (!Number.isFinite(booking?.starts_at) || !booking.open) throw new Refused(404, { why: 'gone' });
      const file = calendarOf({ id: `${page.hash.slice(0, 32)}@recued-workshop`, starts_at: booking.starts_at, title: makeSay(page.layout.words)('calendar_title', { shop: got.answer.shop || page.layout.name }), url: config.customer_url && `${config.customer_url.replace(/\/+$/, '')}/q/${link}`, now: now() });
      res.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'inline; filename="booking.ics"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...PRIVATE }); res.end(file); return;
    }
    if (req.method !== 'POST' || !Object.hasOwn(SENDS, what)) throw new Refused(404, { why: 'page' });
    const [recipe, args] = SENDS[what](page.screen, await jsonOf(req, 50_000));
    if (recipe === undefined) throw new Refused(404, { why: 'page' });
    if (args.question?.length > QUESTION) throw new Refused(400, { why: 'page' });
    if (what === 'change' && !changes(page.hash)) throw new Refused(429, refusal('enough', page.layout));
    return waits.inTurn(page.hash, () => send(res, page, what, recipe, args));
  };
};
