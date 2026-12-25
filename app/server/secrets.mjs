/** What the app keeps closed: a person's key in their phone's cookie, and the links customers open. */
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

export const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex');
/** Whether two texts are the same, in the same time whatever is in them. */
export const same = (a, b) => { const [one, other] = [Buffer.from(a), Buffer.from(b)]; return one.length === other.length && timingSafeEqual(one, other); };

export const makeSecrets = (secret) => {
  const purpose = (name) => Buffer.from(hkdfSync('sha256', secret, 'recued-workshop', name, 32));
  const cookies = purpose('cookie'), links = purpose('link'), checks = purpose('check'), things = purpose('thing');
  const mac = (key, text, length) => createHmac('sha256', key).update(text).digest('base64url').slice(0, length);
  return {
    /** The cookie holds the person's key closed: copied off the phone, it opens nothing at Recued's own door. */
    seal: (value) => {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', cookies, iv);
      const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
    },
    unseal: (text) => {
      try {
        const bytes = Buffer.from(text, 'base64url'), open = createDecipheriv('aes-256-gcm', cookies, bytes.subarray(0, 12));
        open.setAuthTag(bytes.subarray(12, 28));
        return JSON.parse(Buffer.concat([open.update(bytes.subarray(28)), open.final()]).toString('utf8'));
      } catch { return null; }
    },
    /** The secret in one customer's link: always the same for the same thing, so it can be shared again without being kept
     *  anywhere, and Recued is given only its hash. Its last part lets the app refuse a guessed link without asking Recued. */
    linkFor: (layout, thing) => { const long = mac(links, `${layout}\n${thing}`, 32); return `${long}${mac(checks, `${layout}\n${long}`, 11)}`; },
    /** The id of what a stranger makes on the page, out of the id their browser gave the tap. The same tap finds the same thing again, and nobody
     *  can name one that is somebody else's. */
    thingFor: (layout, tap) => createHmac('sha256', things).update(`${layout}\n${tap}`).digest('hex').slice(0, 24),
    /** What Recued shows when it comes for a file that goes out with an email. */
    forRecued: mac(purpose('recued'), 'files', 43),
    /** What a door of this app answers when it is asked whether it is there. */
    here: (door, n) => mac(purpose('here'), `${door}\n${n}`, 32),
    /** The layout a link belongs to, or nothing when this app never made it. */
    layoutOf: (link, layouts) => (typeof link === 'string' && /^[\w-]{43}$/.test(link) ? layouts.find((id) => same(mac(checks, `${id}\n${link.slice(0, 32)}`, 11), link.slice(32))) : undefined),
  };
};
