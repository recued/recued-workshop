/** Only the office can issue a service URL. Rotating it changes the fingerprint in Recued. */
import { OPENED, TAP, untilSettled } from './door.mjs';
import { Refused, json, jsonOf, makeLimit } from './http.mjs';
import { hashOf } from './secrets.mjs';
import { priceLabel, reportOf } from '../page/blocks/visit.js';

const token = (secrets, layout, id, tap) => secrets.linkFor(layout, 'service/' + id + '/' + tap);
const invalid = () => { throw new Refused(400, { ok: false, why: 'invalid' }); };
export function shareArgs(config, secrets, layout, args) {
  const { id, tap, enabled, title, currency, priced, days } = args;
  if ((enabled && (!config.customer_url || !config.page_key)) || !/^[a-f0-9]{24}$/.test(tap) ||
      typeof title !== 'string' || !title.trim() || title.length > 240 || (priced && !/^[A-Z]{3}$/.test(currency)) ||
      ![1, 7, 30, 90].includes(days)) invalid();
  return { id, tap, enabled, title: title.trim(), priced, currency: priced ? currency : '', seen: args.seen, job_rev: args.job_rev,
    expires: Date.now() + days * 86400000, link: hashOf(token(secrets, layout, id, tap)) };
}
export function officeLinks(config, secrets, layout, answer, allowed) {
  answer.canShare = Boolean(allowed && config.customer_url && config.page_key);
  if (!allowed) { delete answer.links; return; }
  for (const entry of answer.links ?? []) {
    const key = token(secrets, layout, entry.id, entry.last_tap);
    if (answer.canShare && entry.enabled && entry.expires > Date.now() && hashOf(key) === entry.share)
      entry.url = config.customer_url.replace(/\/+$/, '') + '/service/' + key;
    delete entry.share;
  }
}

const clean = (text, max) => typeof text === 'string' && text.trim().length <= max ? text.trim() : '';
export function serviceMessage(job, body) {
  const name = clean(body.name, 100).replace(/[\r\n]/g, ' '), detail = clean(body.detail, 1000);
  if (!name) invalid();
  const open = job.stage !== 'Completed';
  const subject = job.title.replace(/[\r\n]/g, ' ');
  const by = ' · ' + name;
  switch (body.action) {
    case 'confirm':
      if (open && job.at) return 'Visit confirmed · ' + new Date(job.at).toISOString() + by;
      break;
    case 'approve': case 'decline':
      if (open && job.price != null) return (body.action === 'approve' ? 'Work approved' : 'Work declined') +
        ' · ' + subject + ' · ' + priceLabel(job) + by;
      break;
    case 'reschedule':
      if (open && detail) return 'Change of visit requested' + by + '\n' + detail;
      break;
    case 'another':
      if (detail) return 'Another visit requested' + by + '\n' + detail;
      break;
    case 'photo':
      if (body.photo) return 'Problem photo' + by + (detail ? '\n' + detail : '');
      break;
  }
  invalid();
}
const PRIVATE = { 'x-robots-tag': 'noindex, nofollow' };
export function servicePages({ shop, door, pictures, secrets, config, files, screenIn, from, calls, guesses, now }) {
  const uploads = makeLimit(10, now, 3600000);
  return async (req, res, link, what) => {
    if (!what && req.method === 'GET') {
      res.setHeader('x-robots-tag', PRIVATE['x-robots-tag']);
      return files.send(req, res, '/customer.html');
    }
    const who = from(req), layout = secrets.layoutOf(link, [...shop.layouts().keys()]);
    const fail = (why = 'link') => json(res, 200, { ok: false, why }, PRIVATE);
    if (!layout || !config.page_key || !config.customer_url) return fail(guesses(who) ? 'link' : 'busy');
    if (!calls(who, link)) return fail('busy');
    const page = await screenIn(layout, 'service');
    if (page.why) return fail(page.why);
    const hash = hashOf(link);
    const read = await door.run(config.page_key, page.tools.get(page.screen.from), { link: hash }, OPENED);
    if (!read.ok || !read.answer) return fail(read.why === 'said' ? 'link' : 'busy');
    const { title, stage, at, price, currency, report, revision, page: version } = read.answer;
    const visit = { title, stage, at, price, currency, report: reportOf(report), revision, page: version };
    if (req.method === 'GET' && what === 'open')
      return json(res, 200, { ok: true, visit, name: page.layout.name, look: page.layout.look }, PRIVATE);
    if (req.method !== 'POST' || what !== 'reply') return fail();
    const body = await jsonOf(req, 7_000_000);
    if (body.revision !== revision || body.page !== version) return fail('changed');
    if (!/^[a-f0-9]{24}$/.test(body.tap)) invalid();
    const message = serviceMessage(visit, body);
    const tap = secrets.thingFor(layout, 'reply/' + hash + '/' + body.tap);
    const values = { link: hash, tap, seen: revision, page: version, message };
    let stored;
    if (body.action === 'photo') {
      if (!uploads(hash)) return fail('busy');
      if (typeof body.photo !== 'string') invalid();
      const bytes = Buffer.from(body.photo, 'base64');
      if (!bytes.length || bytes.length > 5000000) invalid();
      values.picture = secrets.thingFor(layout, 'image/' + tap);
      stored = await pictures.albumPhoto(layout, values.picture, bytes, { inlinePreview: true });
      if (!stored) return fail('picture');
      values.fingerprint = stored.fingerprint;
    }
    const result = await untilSettled(() => door.run(config.page_key, page.tools.get(page.screen.runs), values, TAP));
    if (!result.ok) {
      if (stored?.fresh && ['said', 'off', 'no'].includes(result.why)) await pictures.remove(layout, values.picture);
      return fail(result.asked ? 'asked' : result.why === 'said' ? 'changed' : 'busy');
    }
    shop.touched(layout, 'service');
    return json(res, 200, { ok: true }, PRIVATE);
  };
}
