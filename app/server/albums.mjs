/** Album files have a separate namespace. An original and its preview never appear in the
 *  same folder. The only names that can become paths are ids assigned by the app. */
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { makeExports } from './album-export.mjs';
import { makeLibrary } from './album-library.mjs';
import { examples, identify } from './album-matches.mjs';
import { Refused, bodyOf, json, jsonOf, makeLimit } from './http.mjs';
import { isId, named, sendFile } from './pictures.mjs';
import { hashOf } from './secrets.mjs';
import { OPENED, TAP, untilSettled } from './door.mjs';

const refuse = (status = 404, why = 'link') => { throw new Refused(status, { ok: false, why }); };
const folder = (layout, album, part) => {
  if (!/^[a-z][a-z0-9-]*$/.test(layout) || !isId(album) || !['people', 'photos'].includes(part)) refuse();
  return join(layout, album, part);
};
const base = (config) => config.customer_url.replace(/\/+$/, '');
const released = (secrets, layout, id, tap) => secrets.linkFor(layout, `release/${id}/${tap}`);
const validEmail = (address) => typeof address === 'string' && address.length <= 254 && /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(address);
const albumScreen = (layout, part, recipe) => layout.screens.some((s) => s.block === 'album' && s[part] === recipe && recipe !== undefined);

/** Derived on this computer. Neither the destination page nor a folder comes from a phone. */
export const albumArgs = (config, secrets, layout, name, recipe, args) => {
  if (albumScreen(layout, 'creates', recipe)) {
    const source = join(config.pictures, folder(name, args.tap, 'photos'));
    return { ...args, link: hashOf(secrets.linkFor(name, args.tap)), source };
  }
  if (albumScreen(layout, 'publishes', recipe) || albumScreen(layout, 'emails', recipe)) {
    if (!base(config)) refuse(400, 'no_address');
    const emails = albumScreen(layout, 'emails', recipe), tap = emails ? args.release : args.tap;
    if (!isId(args.id) || !isId(tap)) refuse(400);
    const secret = released(secrets, name, args.id, tap);
    return emails ? { ...args, secret, url: `${base(config)}/gallery/${secret}` } : { ...args, link: hashOf(secret) };
  }
  if ((albumScreen(layout, 'contacts', recipe) || albumScreen(layout, 'registers', recipe)) && args.email && !validEmail(args.email)) refuse(400, 'email');
  return args;
};

const privateFile = async (req, res, pictures, layout, album, part, id, small, headers = {}) => {
  if (!isId(id)) refuse();
  const dir = folder(layout, album, part);
  const file = small ? await pictures.small(`${dir}-previews`, id) : await pictures.find(`${dir}-full`, id) ?? await pictures.find(dir, id);
  if (!file || file.type !== 'image/jpeg') refuse();
  return sendFile(req, res, file, { 'cache-control': 'private, no-store', ...headers });
};
export async function importPhoto({ name, album, secrets, pictures, bytes, local, suggestion, send }) {
  const dir = folder(name, album, 'photos');
  const tap = secrets.thingFor(name, album + '/' + hashOf(bytes));
  const kept = await pictures.albumPhoto(dir, tap, bytes, { delivery: true });
  if (!kept) refuse(400, 'picture');
  const result = await send({ album, tap, suggestion: isId(suggestion) ? suggestion : '', fingerprint: kept.fingerprint });
  if (kept.fresh && ['said', 'no', 'off'].includes(result.why)) await pictures.removeAlbumPhoto(dir, tap);
  if (local) local.add(tap);
  return result;
}
export const staffAlbum = (deps) => serveAlbums(deps, makeExports(deps), makeLibrary(deps));
const serveAlbums = ({ backgroundImport, config, pictures, scans, matches, secrets, layoutOf, run, reply, after }, exports, library) => async (req, res, url, person) => {
  const { layout: name, album, file, part, action, id, release, suggestion, camera, index } = Object.fromEntries(url.searchParams);
  const layout = layoutOf(person, name), screens = layout.screens.filter((s) => s.block === 'album');
  if (!screens.length) refuse(403, 'off');
  const delivery = screens.find((s) => s.view === 'share' && s.publishes);
  const organiser = screens.find((s) => s.creates && s.registers && s.closes);
  if (action?.startsWith('library-')) {
    if (!delivery || !organiser?.library || !organiser.profile) refuse(403, 'off');
    if (!album && (!organiser.directory || ['library-list', 'library-enrol'].includes(action))) refuse(403, 'off');
    const people = album ? folder(name, album, 'people') : undefined;
    return library({ req, res, person, screen: organiser, name, album, people, action, file });
  }
  const dir = folder(name, album, 'photos'), people = folder(name, album, 'people');
  if ((action === 'export' && req.method === 'POST') || (action === 'download' && req.method === 'GET')) {
    if (!delivery) refuse(403, 'off');
    const desk = await run(person, delivery.from, { album }, OPENED);
    if (!desk.ok) return reply(res, desk);
    if (action === 'export') return reply(res, exports.prepare(person.id, dir, desk.answer, await jsonOf(req, 600_000)));
    return exports.stream(res, person.id, dir, desk.answer, url.searchParams.get('key'));
  }
  if (part === 'people' && matches?.blocked(name, album)) refuse();
  if (req.method === 'GET') return privateFile(req, res, pictures, name, album, part, file, url.searchParams.has('small'));
  if (req.method !== 'POST') refuse();
  const has = (field) => screens.find((s) => s[field])?.[field];
  const screen = screens.find((s) => s.scans && s.savesScan && s.records);
  const fail = (say) => reply(res, { ok: false, why: 'scan', say });
  if (action === 'cleanup') {
    if (backgroundImport?.running(album)) return fail('Stop background imports before scheduling cleanup.');
    if (!organiser || !delivery || !matches) refuse(403, 'off');
    const { days, seen, confirmed } = await jsonOf(req);
    const got = await run(person, organiser.from, { album }, OPENED);
    if (!got.ok) return reply(res, got);
    if (got.answer.open !== false || confirmed !== true || got.answer.seen !== seen) return fail('Close check-in and refresh the event before setting cleanup.');
    if (['scanning', 'saving'].includes(scans.status(dir, person.id).stage)) return fail('Wait for the scan to finish first.');
    matches.schedule(name, album, days);
    await matches.tidy().catch(() => {});
    return reply(res, { ok: true, cleanup: matches.status(name, album) });
  }
  if (action === 'background') {
    if (!backgroundImport || !organiser || !delivery) refuse(403, 'off');
    return reply(res, await backgroundImport.handle(album, await jsonOf(req), !!screen));
  }
  const attached = screen?.creates && scans.camera;
  if ((camera || action === 'camera') && backgroundImport?.running()) return fail('Stop background imports before using this folder here.');
  if ((camera || action === 'camera') && !attached) refuse(403, 'off');
  const watch = url.searchParams.get('watch');
  if (action === 'stop-watch' && attached) return reply(res, attached.stop(watch, dir, person.id));
  if (action === 'camera') return reply(res, await attached.list(dir, person.id, watch));
  const batch = camera && attached.snapshot(camera, dir, person.id);
  if (['scan', 'group', 'identify', 'progress'].includes(action)) {
    if (!screen) refuse(403, 'off');
    if (action === 'progress') return reply(res, { ...scans.status(dir, person.id), attached: Boolean(attached), groupable: Boolean(organiser && scans.canGroup) });
    if (matches.blocked(name, album)) return fail('Scheduled cleanup ended matching for this event.');
    if (action !== 'scan' && !organiser) refuse(403, 'off');
    if (action === 'group' && (await jsonOf(req)).consent !== true) return fail('Confirm permission to group faces first.');
    const coverage = await run(person, screen.from, { album }, OPENED);
    if (!coverage.ok) return reply(res, coverage);
    const desk = coverage.answer, prior = await matches.read(name, album, desk.scan);
    if (desk.scan && !prior) return fail('The saved matches are missing. Restore Workshop’s photo-matches folder before scanning again.');
    const save = async (result) => {
      const scan = matches.store(name, album, result);
      const outcome = await run(person, screen.savesScan, { album, id: album, tap: randomUUID(), seen: desk.seen, scan });
      after(req, outcome, name, album, screen.savesScan);
      if (outcome.ok && outcome.answer?.done) await matches.drop(name, album, desk.scan).catch(() => {});
      else if (['said', 'no', 'off'].includes(outcome.why)) await matches.drop(name, album, scan).catch(() => {});
      return outcome;
    };
    if (action === 'identify') {
      const input = await jsonOf(req);
      if (['scanning', 'saving'].includes(scans.status(dir, person.id).stage)) return fail('Wait for the scan to finish first.');
      return reply(res, await save(identify(prior, desk, input)));
    }
    const plan = await run(person, screen.scans, { album }, OPENED);
    if (!plan.ok) return reply(res, plan);
    if (plan.answer.seen !== desk.seen) return fail('The event changed. Refresh and try again.');
    const anchors = examples(prior, desk);
    return reply(res, scans.start({ dir, known: people, owner: person.id, originals: batch?.originals,
      plan: { ...plan.answer, group: action === 'group', anchors, people: [...new Set([...plan.answer.people, ...Object.keys(anchors)])] },
      save: (result) => save({ ...result, anchors }) }));
  }
  if (action === 'add' && has('records')) {
    const local = batch ? await attached.read(batch, index) : null;
    const bytes = local?.bytes ?? await bodyOf(req, 40_000_000);
    const result = await importPhoto({ name, album, secrets, pictures, bytes, local, suggestion,
      send: (args) => run(person, has('records'), args) });
    after(req, result, name, album, has('records'));
    return reply(res, result);
  }
  if (action === 'folders' && has('creates') && has('suggests')) {
    if (matches?.blocked(name, album)) refuse(403, 'off');
    const paths = [dir, people].map((path) => join(config.pictures, path));
    await Promise.all(paths.map((path) => mkdir(path, { recursive: true, mode: 0o700 })));
    return json(res, 200, { ok: true, paths });
  }
  if (!base(config)) refuse(400, 'no_address');
  if (action === 'invite' && has('creates')) {
    const link = `${base(config)}/join/${secrets.linkFor(name, album)}`;
    return json(res, 200, { ok: true, url: link, svg: await QRCode.toString(link, { type: 'svg', margin: 2 }) });
  }
  if (action === 'link' && has('publishes') && isId(id) && isId(release)) {
    const secret = released(secrets, name, id, release);
    return json(res, 200, { ok: true, url: `${base(config)}/gallery/${secret}` });
  }
  refuse(403, 'off');
};

const PRIVATE = { 'x-robots-tag': 'noindex, nofollow' };
/** A shared signup code can only open a blank form. A separate personal link is checked
 *  against current approval on every file request, including the small version. */
export const customerAlbums = ({ shop, door, pictures, scans, secrets, config, files, screenIn, from, calls, guesses, now }) => {
  const uploads = makeLimit(100, now, 3_600_000), checks = makeLimit(60, now);
  return async (req, res, [area, token, action, file, size, ...rest]) => {
    const who = from(req), layout = secrets.layoutOf(token, [...shop.layouts().keys()]);
    if (!layout || rest.length) refuse(guesses(who) ? 404 : 429);
    const joinPage = area === 'join';
    if (!calls(who, token)) refuse(429, 'busy');
    if (action === undefined && req.method === 'GET') {
      res.setHeader('x-robots-tag', PRIVATE['x-robots-tag']);
      return files.send(req, res, '/customer.html');
    }
    const submit = req.method === 'POST' && joinPage && action === 'submit' && !file;
    const checking = req.method === 'POST' && joinPage && action === 'check' && !file;
    const image = req.method === 'GET' && !joinPage && action === 'p' && isId(file);
    if (!checking && !submit && !image && !(req.method === 'GET' && action === 'open' && !file)) refuse();
    const page = await screenIn(layout, joinPage ? 'signup' : 'gallery');
    if (page.why) refuse(503, 'refused');
    const link = hashOf(token), got = await door.run(config.page_key, page.tools.get(page.screen.from), { link }, OPENED);
    if (!got.ok) { if (got.why === 'said') refuse(); refuse(503, 'busy'); }
    const { id, album, title, pictures: visible } = got.answer ?? {};
    if (image) {
      if (!Array.isArray(visible) || !visible.some((one) => one.id === file)) refuse();
      return privateFile(req, res, pictures, layout, album, 'photos', file, size === 'small', { ...PRIVATE, ...named(`${title}-${file}.jpg`) });
    }
    const { fields, look } = page.layout;
    const selfieCheck = Boolean(joinPage && scans?.check && shop.layouts().get(layout).layout.screens.some((s) =>
      s.block === 'album' && s.scans && config.extras?.includes(s.scans)));
    if (!submit && !checking) return json(res, 200, { ok: true, title, look, ...(joinPage ? { selfieCheck, consent: fields.consent, welcome: fields.welcome } : { pictures: visible.map(({ id, caption }) => ({ id, caption })) }) }, PRIVATE);
    if (checking && !selfieCheck) refuse(400, 'off');
    if (!(checking ? checks : uploads)(who)) refuse(429, 'busy');
    const form = await jsonOf(req, 3_000_000);
    if (form.consent !== true || !isId(form.tap) || typeof form.photo !== 'string') refuse(400, 'form');
    if (submit && (!validEmail(form.email) || typeof form.name !== 'string' || !form.name.trim() || form.name.length > 100)) refuse(400, 'form');
    const bytes = Buffer.from(form.photo, 'base64'), dir = folder(layout, id, 'people');
    if (selfieCheck) {
      const quality = await scans.check(token, bytes);
      if (checking || quality !== 'ready') return json(res, 200, { ok: quality === 'ready', quality }, PRIVATE);
    }
    const tap = secrets.thingFor(layout, `${token}/${form.tap}/${hashOf(bytes)}`);
    const kept = await pictures.albumPhoto(dir, tap, bytes);
    if (!kept) refuse(400, 'picture');
    const result = await untilSettled(() => door.run(config.page_key, page.tools.get(page.screen.runs), { link, tap, consent: true, name: form.name.trim(), email: form.email }, TAP));
    if (!result.ok) {
      if (kept.fresh && ['said', 'no', 'off'].includes(result.why)) await pictures.removeAlbumPhoto(dir, tap);
      refuse(result.why === 'said' ? 400 : 503, 'refused');
    }
    shop.refresh();
    return json(res, 200, { ok: true }, PRIVATE);
  };
};

export const removeReference = (pictures, layout, album, id) => {
  if (isId(id)) return pictures.removeAlbumPhoto(folder(layout, album, 'people'), id);
};
