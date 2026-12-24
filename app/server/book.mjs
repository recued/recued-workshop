/** The page where anybody books a time. What it shows names nobody. What it sends becomes something with an id and a link that only this app can
 *  make, so nobody can reach what is somebody else's. */
import { OPENED, TAP, untilSettled } from './door.mjs';
import { Refused, json, jsonOf, makeLimit } from './http.mjs';
import { hashOf } from './secrets.mjs';

const HOUR = 3_600_000;
/** How long one reading of the free times does for everybody. All visitors share one key, and Recued answers it 60 times a minute. */
const FRESH = 10_000;
const plainField = (field) => (typeof field === 'string' ? { label: field } : field ?? {});
const LETTERS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** What anybody may know of the free times: the days that can be booked here, and today only the times that are still to come. Nothing of them where
 *  customers do not book by themselves (`books: false`). */
export const forAnybody = ({ days = [], days_before = 0, days_ahead = Infinity, clock, books, today: _today, done: _done, ...rest }) => (books === false ? { ...rest, open: false, days: [], rows: [] } : {
  ...rest, days: days.filter((one) => one.away >= days_before && one.away <= days_ahead).map(({ away: _away, ...one }) => ({ ...one, times: (one.times ?? []).filter((time) => clock === undefined || `${one.day}T${time}` > clock) })),
});

/** The layout that takes bookings: the first one that does. */
export const bookedIn = (shop) => [...shop.layouts()].find(([, one]) => one.layout.screens.some((screen) => screen.block === 'book'));

export const makeBook = ({ shop, door, secrets, config, files, screenIn, refusal, told, from, may, waits, now }) => {
  const free = new Map(), tries = makeLimit(10, now), near = makeLimit(6, now, HOUR), all = makeLimit(60, now, HOUR);
  const layout = () => bookedIn(shop);

  const timesOf = async (page) => {
    const known = free.get(page.id); if (known !== undefined && now() - known.at < FRESH) return known.reading;
    const one = { at: now(), reading: door.run(config.page_key, page.tools.get(page.screen.from), {}, OPENED) }; free.set(page.id, one);
    const read = await one.reading; if (!read.ok && free.get(page.id) === one) free.delete(page.id);
    return read;
  };
  /** The form: which fields there are, what they are called here, and what the recipe says of each. */
  const formOf = ({ layout: { fields }, screen, tools }) => {
    const names = screen.groups.flatMap((group) => group.fields ?? []), takes = tools.get(screen.runs);
    return { groups: screen.groups, fields: Object.fromEntries(names.map((name) => [name, { ...plainField(fields[name]), ...plainField(screen.fields?.[name]) }])), tool: { fields: Object.fromEntries(names.filter((name) => Object.hasOwn(takes.fields, name)).map((name) => [name, takes.fields[name]])), required: takes.required } };
  };

  const book = async (req, res, page) => {
    const { tap, args: typed } = await jsonOf(req, 50_000), who = from(req);
    if (typeof tap !== 'string' || !/^[\w-]{16,64}$/.test(tap)) throw new Refused(400, { why: 'page' });
    if (!tries(who)) throw new Refused(429, refusal('busy', page.layout));
    const thing = secrets.thingFor(page.id, tap), link = secrets.linkFor(page.id, thing), hash = hashOf(link), url = `/q/${link}`;
    // Sent again while it waits for the owner: they are not asked a second time.
    await waits.settle('book', hash); if (waits.get('book', hash)?.ref !== undefined) { json(res, 200, { ok: false, asked: true, url }); return; }
    if (![near(who), all('all')].every(Boolean)) { near.back(who); all.back('all'); throw new Refused(429, refusal('enough', page.layout)); }
    const { fields, tool } = formOf(page), args = Object.fromEntries(Object.keys(tool.fields).flatMap((name) => { const value = typed?.[name]; return typeof value === 'string' ? [[name, value.slice(0, 2000)]] : typeof value === 'number' || typeof value === 'boolean' ? [[name, value]] : []; }));
    const outcome = await untilSettled(() => door.run(config.page_key, page.tools.get(page.screen.runs), { ...args, tap: thing, link: hash }, TAP)), done = outcome.ok && outcome.answer?.done !== false;
    // Only what was booked counts. One that got no answer may have been, and is sent again with the same tap.
    if (!done && !outcome.asked) { near.back(who); all.back('all'); }
    // Until then its link shows what was asked for, and whom to call.
    if (outcome.asked) { const { shop: name, phone } = (await timesOf(page)).answer ?? {}; waits.put('book', hash, { ref: outcome.ref, layout: page.id, when: args[Object.keys(fields).find((one) => fields[one].times)], shop: name, phone }); }
    if (outcome.ok) free.delete(page.id);
    if (done) shop.refresh();
    json(res, 200, { ...told(outcome), ...(done || outcome.asked ? { url } : {}) });
  };

  return {
    /** Something was moved or given back on another page, so the times are others now. */
    changed: (id) => { free.delete(id); },
    here: () => layout() !== undefined,
    route: async (req, res, what) => {
      const [id, one] = layout() ?? []; if (id === undefined) throw new Refused(404, { why: 'page' });
      // Whoever is sent this address in a message sees its name there before they open it.
      if (what === undefined && req.method !== 'POST') { files.send(req, res, '/customer.html', (html) => html.replace(/(?<=<title>)[^<]*/, one.layout.name.replace(/[&<>"]/g, (letter) => LETTERS[letter]))); return; }
      if (!may(req)) throw new Refused(429, refusal('busy', one.layout));
      const page = await screenIn(id, 'book'); if (page.why) { json(res, 200, refusal(page.why, page.layout)); return; }
      if (what === undefined) { await book(req, res, page); return; }
      if (what !== 'times' || req.method !== 'GET') throw new Refused(404, { why: 'page' });
      const read = await timesOf(page); if (!read.ok) { json(res, 200, refusal(told(read).why ?? 'refused', page.layout)); return; }
      const { name, words, look } = page.layout; json(res, 200, { ok: true, layout: { name, words, look }, ...formOf(page), times: forAnybody(read.answer ?? {}) });
    },
  };
};
