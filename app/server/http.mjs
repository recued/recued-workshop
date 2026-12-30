/** The little HTTP both listeners share. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

export class Refused extends Error { constructor(status, body) { super(String(status)); this.status = status; this.body = body; } }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg' };
/** Nothing comes from anywhere but this app: no script, style, picture or call. */
const PAGE = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
  'permissions-policy': 'camera=(self), microphone=(self), geolocation=()', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
};

export const json = (res, status, value, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers });
  res.end(JSON.stringify(value));
};
export const bodyOf = async (req, limit) => {
  const pieces = []; let size = 0;
  for await (const piece of req) { size += piece.length; if (size > limit) throw new Refused(413, { why: 'large' }); pieces.push(piece); }
  return Buffer.concat(pieces);
};
export const jsonOf = async (req, limit = 200_000) => {
  if (!(req.headers['content-type'] ?? '').startsWith('application/json')) throw new Refused(415, { why: 'json' });
  try { const value = JSON.parse((await bodyOf(req, limit)).toString('utf8')); if (value !== null && typeof value === 'object') return value; } catch (error) { if (error instanceof Refused) throw error; }
  throw new Refused(400, { why: 'json' });
};
/** A change may come only from this app's own page. The cookie already stays home (SameSite=Strict); this is the second lock. */
export const fromOwnPage = (req) => {
  const site = req.headers['sec-fetch-site'], origin = req.headers.origin;
  if (site !== undefined && site !== 'same-origin') return false;
  if (origin === undefined) return true;
  try { return new URL(origin).host === (req.headers['x-forwarded-host'] ?? req.headers.host); } catch { return false; }
};
export const isThisComputer = (hostname) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
/** Whether the browser asked for this computer by its own address. A website can give its name that address, and then it is the name that is asked for. */
export const askedHere = (req) => { try { return isThisComputer(new URL(`http://${req.headers.host}`).hostname); } catch { return false; } };
export const directlyHere = req => askedHere(req) && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
  && !req.headers.forwarded && !req.headers['x-forwarded-for'];
/** Whether nobody on the way can read what the page sends: it is open on this computer, or came over https. */
export const isPrivate = (req) => { try { const { protocol, hostname } = new URL(req.headers.origin); return protocol === 'https:' || isThisComputer(hostname); } catch { return false; } };
export const cookieOf = (req, name) => (req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

const printOf = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 16);
/** The page's files, read once at the start. `build` names this set of them, so a phone knows when it has an older one. */
export const makeFiles = (folder, names, prepare = {}, sources = {}) => {
  const files = new Map(names.map((name) => {
    const source = readFileSync(sources[name] ?? join(folder, name)), bytes = prepare[name] ? Buffer.from(prepare[name](source.toString('utf8'))) : source;
    return [`/${name}`, { bytes, type: TYPES[extname(name)], print: printOf(bytes) }];
  }));
  const build = createHash('sha256').update([...files].map(([name, file]) => `${name} ${file.print}`).join('\n')).digest('hex').slice(0, 12);
  return {
    build, names: [...files.keys()],
    send: (req, res, name, change) => {
      const file = files.get(name); if (file === undefined) return false;
      const bytes = change ? Buffer.from(change(file.bytes.toString('utf8'))) : file.bytes;
      const etag = `"${change ? printOf(bytes) : file.print}"`, headers = { ...PAGE, 'content-type': file.type, 'cache-control': 'no-cache', etag };
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return true; }
      res.writeHead(200, { ...headers, 'content-length': bytes.length }); res.end(req.method === 'HEAD' ? undefined : bytes);
      return true;
    },
  };
};

/** Answers every request, and turns whatever goes wrong into an answer too: also what a route throws before its first wait, which would
 *  otherwise end the program. */
export const handler = (route, log) => (req, res) => {
  const url = new URL(req.url ?? '/', 'http://app');
  void (async () => route(req, res, url))().catch((error) => {
    if (error instanceof Refused) { if (!res.headersSent) json(res, error.status, error.body, error.status === 413 ? { connection: 'close' } : {}); return; }
    log(`${req.method} ${url.pathname.replace(/^\/q\/[^/]+/, '/q/…')}: ${error?.stack ?? error}`);
    if (!res.headersSent) json(res, 500, { why: 'app' }); else res.destroy();
  });
};

/** Who counts as one: an address, and of the newer kind the whole network it is in, since every home has more of those than could be counted. */
export const oneOf = (address) => {
  const plain = address.replace(/^::ffff:/i, '').replace(/%.*$/, ''); if (!plain.includes(':')) return plain;
  const [before, after] = plain.split('::').map((part) => (part === '' ? [] : part.split(':')));
  return (after === undefined ? before : [...before, ...Array.from({ length: Math.max(0, 8 - before.length - after.length) }, () => '0'), ...after]).slice(0, 4).map((part) => Number.parseInt(part, 16).toString(16)).join(':');
};
/** So many from one address in a minute, or in another time, and no more. `back` takes one off again that came to nothing. */
export const makeLimit = (most, now = Date.now, time = 60_000) => {
  const seen = new Map();
  const may = (who) => {
    const t = now(), one = seen.get(who);
    if (one === undefined || t - one.from >= time) { if (seen.size > 5000) for (const [k, v] of seen) if (t - v.from >= time) seen.delete(k); seen.set(who, { from: t, count: 1 }); return true; }
    one.count += 1; return one.count <= most;
  };
  may.back = (who) => { const one = seen.get(who); if (one !== undefined) one.count -= 1; };
  return may;
};
