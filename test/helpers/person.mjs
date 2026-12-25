/** Someone who works in the shop, through the app's own calls: for the parts of a day that a test is not about. */
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';

export const tap = () => randomBytes(12).toString('hex');
/** As much as a phone sends of a file at once. */
const PIECE = 1_000_000;
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

export const makePerson = async (shop, name, layout = 'auto-repair') => {
  const head = { origin: shop.staff, 'sec-fetch-site': 'same-origin' };
  const start = await fetch(`${shop.staff}/api/in`, { method: 'POST', headers: { ...head, 'content-type': 'application/json' }, body: JSON.stringify({ key: shop.floor.people[name].key, as: 'desk' }) });
  const cookie = start.headers.get('set-cookie').split(';')[0];
  const post = async (path, body, method = 'POST') => (await fetch(`${shop.staff}${path}`, { method, headers: { ...head, cookie, 'content-type': body instanceof Uint8Array ? 'application/octet-stream' : 'application/json' }, body: body instanceof Uint8Array ? body : JSON.stringify(body) })).json();
  /** The answer, once the owner has said yes to a first time. What was not done is an error, unless a test asks for it. */
  const settle = async (reply, { fine = false } = {}) => { while (reply.asked) { await pause(400); reply = await post('/api/follow', { ref: reply.ref }); } if (!fine && (!reply.ok || reply.answer?.done === false)) throw new Error(`${name}: ${JSON.stringify(reply)}`); return fine ? reply : reply.answer; };
  const one = {
    name, cookie, post,
    run: async (recipe, args, options) => settle(await post('/api/run', { layout, recipe, args }), options),
    see: async (id, recipe = 'see-car') => (await post('/api/run', { layout, recipe, args: { id }, reads: true })).answer,
    /** With the list of lines as it is now, unless a test has an older one. */
    offer: async (screen, does, given, options) => { const args = does === 'send' ? { lines_seen: (await one.see(given.id)).lines_revision, ...given } : given, reply = await post('/api/offer', { layout, screen, does, args }); const answer = await settle(reply, options); return does === 'link' ? reply : answer; },
    /** A photo that says what it shows, so a person who looks at the pictures can tell them apart. */
    picture: async (id, of, text, color = '#6b3a2a') => {
      const bytes = await sharp({ create: { width: 1200, height: 900, channels: 3, background: color } }).composite([{ input: Buffer.from(`<svg width="1200" height="900"><text x="60" y="470" font-size="90" font-family="Arial" fill="white">${text}</text></svg>`) }]).jpeg().toBuffer(); return one.file(id, of, bytes, text);
    },
    file: async (id, of, bytes, caption = '') => {
      const picture = tap(), parts = Math.ceil(bytes.length / PIECE); for (let n = 0; n < parts; n += 1) await post(`/api/picture/${picture}/${n}`, new Uint8Array(bytes.subarray(n * PIECE, (n + 1) * PIECE)), 'PUT');
      for (;;) { const reply = await post(`/api/picture/${picture}`, { layout, thing: id, parts, of, caption, shown: true }); if (reply.ok) return picture; if (!reply.asked) throw new Error(JSON.stringify(reply)); await pause(400); }
    },
  };
  if (shop.floor.plan?.people?.[name]?.includes('set-up-shop-phone') ?? true) await one.run('set-up-shop-phone', { name }, { fine: true });
  return one;
};
