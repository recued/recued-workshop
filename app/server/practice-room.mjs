/** A temporary listener with its own page, one guest and no setup routes.
 * Neither owner's credentials nor a live app instance enter this module. */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import QRCode from 'qrcode';
import { isHome, isInside } from './network.mjs';
import { json, jsonOf } from './http.mjs';
import { exercise } from '../../shared/sample/together.js';

const secret = () => randomBytes(24).toString('base64url');
const files = new Map([
  ['/', ['practice-room.html', 'text/html; charset=utf-8']],
  ['/guest.js', ['practice-guest.js', 'text/javascript']],
  ['/room.css', ['practice-room.css', 'text/css']],
  ['/portrait.jpg', ['practice-portrait.jpg', 'image/jpeg']],
]);
export async function practiceRoom({ host, now, id, trade, custom }) {
  const game = exercise(id, trade, custom);
  if (!game || (!isHome(host) && host !== '127.0.0.1')) return;
  const room = secret(), pass = secret(), issued = now();
  let guest, authority, ended = false, last = issued, clock;
  function stop() {
    if (ended) return;
    ended = true;
    clearInterval(clock);
    server.close();
    server.closeAllConnections();
  }
  const expired = () => ended || now() - issued >= 900000 || now() - last >= 45000;
  function update(side, { action, revision, choice }) {
    const conflict = action !== 'read' && !(action === 'move' && guest && game.move(side, revision, choice));
    return { view: game.view(side), joined: !!guest, conflict };
  }
  async function handle(req, res) {
    const deny = () => json(res, 403, { ended: true });
    if (expired() || !isInside(req) || req.headers.host !== authority ||
        req.headers.forwarded || req.headers['x-forwarded-for']) return deny();
    if (req.method === 'GET' && files.has(req.url)) {
      const [name, type] = files.get(req.url);
      const file = readFileSync(new URL('../page/' + name, import.meta.url));
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin',
        'content-security-policy': "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'" });
      return res.end(file);
    }
    if (req.method !== 'POST' || req.headers.origin !== 'http://' + authority ||
        !['/join', '/play'].includes(req.url)) return deny();
    const body = await jsonOf(req, 512);
    if (expired()) return deny();
    if (req.url === '/join') {
      if (guest || body.pass !== pass) return deny();
      guest = secret();
      return json(res, 200, { ...update('guest', { action: 'read' }), guest });
    }
    if (!guest || body.guest !== guest) return deny();
    return json(res, 200, update('guest', body));
  }
  const server = createServer({ requestTimeout: 5000, headersTimeout: 5000 }, (req, res) => {
    handle(req, res).catch(() => { if (!res.headersSent) json(res, 400, { ended: true }); else res.destroy(); });
  });
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, host, resolve));
    server.on('error', stop);
    authority = host + ':' + server.address().port;
    const link = 'http://' + authority + '/#' + pass;
    const qr = await QRCode.toDataURL(link, { margin: 3, width: 360 });
    clock = setInterval(() => { if (expired()) stop(); }, 1000);
    clock.unref();
    return { stop, invitation: { room, link, qr, ...update('host', { action: 'read' }) },
      host(input) {
        if (input.room !== room) return { ended: true };
        if (expired() || input.action === 'end') { stop(); return { ended: true }; }
        last = now();
        return update('host', input);
      } };
  } catch { stop(); }
}
