/** Only the organiser can open the library. Recued owns the roster and
 *  attendance records. This computer keeps only their stripped JPEGs. */
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { OPENED } from './door.mjs';
import { Refused, jsonOf } from './http.mjs';
import { isId, sendFile } from './pictures.mjs';
import { hashOf } from './secrets.mjs';
import { normalCode, validDetails } from '../page/blocks/roster.js';

const fail = (say) => { throw new Refused(400, { ok: false, why: 'profile', say }); };
const off = () => { throw new Refused(403, { ok: false, why: 'off' }); };
const checked = async (input, scans, screen, name) => {
  if (!screen.scans || !scans?.check) fail('Install and turn on local face matching to check headshots.');
  const source = typeof input.photo === 'string' && Buffer.from(input.photo, 'base64');
  if (!source || source[0] !== 0xff || source[1] !== 0xd8) return { quality: 'unreadable' };
  const jpeg = await sharp(source, { limitInputPixels: 4_000_000 }).rotate()
    .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90 }).toBuffer().catch(() => null);
  if (!jpeg) return { quality: 'unreadable' };
  const quality = await scans.check('library/' + name, jpeg);
  return quality === 'ready' ? { jpeg, quality, digest: hashOf(jpeg) } : { quality };
};

export const makeLibrary = ({ pictures, scans, matches, secrets, run, reply, after }) => {
  // Serialise local file handoffs, including repeated clicks in two windows.
  // Recued also checks record revisions and refused or repeated check-ins.
  let tail = Promise.resolve();
  const inTurn = (task) => {
    const result = tail.then(task);
    tail = result.catch(() => {});
    return result;
  };
  const waiting = new Set();
  // Only opaque retired IDs. Skip them in later batches, before face detection.
  // The write recipe independently rejects any existing ID, including retired ones.
  const removed = new Map();
  return async ({ req, res, person, screen, name, album, people, action, file }) => {
    const dir = join(name, '_profiles');
    const attendee = (id) => secrets.thingFor(name, `library/${album}/${id}`);
    const profileId = (code) => secrets.thingFor(name, 'profile/' + normalCode(code));
    const read = (recipe, input) => run(person, recipe, input, OPENED);
    if (action === 'library-picture' && req.method === 'GET') {
      if (!isId(file)) off();
      const photo = await pictures.small(dir + '-previews', file);
      if (!photo) throw new Refused(404, { why: 'gone' });
      return sendFile(req, res, photo, { 'cache-control': 'private, no-store' });
    }
    if (req.method !== 'POST') off();
    if (action === 'library-list') {
      const result = await read(screen.library, { album });
      if (!result.ok) return reply(res, result);
      const { profiles, guests, open } = result.answer;
      removed.set(name, new Set(result.answer.removed));
      const joined = new Map(guests.map((p) => [p.id, p.active ? 'joined' : 'withdrawn']));
      return reply(res, { ok: true, open: open && !matches?.blocked(name, album), check: Boolean(screen.scans && scans?.check),
        profiles: profiles.map((p) => ({ ...p, guest: attendee(p.id), state: joined.get(attendee(p.id)) })) });
    }
    if (action === 'library-roster' && screen.roster) return reply(res, await read(screen.roster, {}));
    const task = { 'library-add': screen.addsProfile, 'library-replace': screen.replacesProfile,
      'library-remove': screen.retiresProfile, 'library-enrol': screen.enrols }[action];
    if (!task && action !== 'library-check') off();
    const body = await jsonOf(req, 3_000_000);
    if (body.consent !== true) fail('Confirm permission first.');
    if (action === 'library-check') {
      if (removed.get(name)?.has(profileId(body.code))) return reply(res, { ok: true, quality: 'retired' });
      const { quality, digest } = await checked(body, scans, screen, name);
      return reply(res, { ok: true, quality, digest });
    }
    const adding = action === 'library-add', joining = action === 'library-enrol', removing = action === 'library-remove';
    const { code, email = '', name: title } = body;
    if (!joining && !removing && !validDetails({ code, email, name: title })) fail('Check the member ID, name and email address.');
    const id = adding ? profileId(code) : body.id;
    if (!isId(id) || (!adding && !Number.isSafeInteger(body.seen))) fail('Choose a current profile.');
    const guest = attendee(id);
    return inTurn(async () => {
      if (waiting.has(id)) fail('This profile is waiting for an answer. Refresh the library before trying again.');
      const args = { id, tap: joining ? guest : randomUUID(), consent: true, seen: adding ? 0 : body.seen };
      let previous, incoming;
      if (!adding) {
        const got = await read(screen.profile, { album, id, guest });
        if (!got.ok) return reply(res, got);
        previous = got.answer;
        if (!previous.active || previous.seen !== body.seen || !isId(previous.photo)) fail('This profile changed. Reopen the library.');
      }
      if (joining) {
        if (!previous.open) fail('Check-in has closed for this event.');
        if (!screen.scans || matches?.blocked(name, album)) fail('Matching is unavailable for this event.');
        if (previous.joined) fail('This person has already joined or withdrawn from this event.');
        const source = await pictures.find(dir, previous.photo);
        const bytes = source?.type === 'image/jpeg' && await readFile(source.path);
        if (!bytes || hashOf(bytes) !== previous.digest) fail('The library photo is missing or changed. Replace it before check-in.');
        const kept = await pictures.albumPhoto(people, guest, bytes, { checkedJpeg: true });
        if (!kept || kept.fingerprint !== previous.digest) fail('An earlier check-in is incomplete. Check this event before trying again.');
        if (kept.fresh) incoming = [people, guest];
        args.album = album;
      } else if (!removing) {
        const { jpeg, digest } = await checked(body, scans, screen, name);
        if (!jpeg || body.digest !== digest) fail('The headshot changed or did not pass. Check it again.');
        const photo = randomUUID();
        const kept = await pictures.albumPhoto(dir, photo, jpeg, { checkedJpeg: true });
        if (!kept) fail('Could not save this picture.');
        incoming = [dir, photo];
        Object.assign(args, { name: title, code, email, photo, digest });
      }
      const finish = async (outcome, owner) => {
        if (owner !== person.id) return;
        waiting.delete(id);
        if (outcome.ok && outcome.answer?.done) {
          if (removing) removed.get(name)?.add(id);
          if (!joining && previous) await pictures.removeAlbumPhoto(dir, previous.photo);
        } else if (incoming && ['no', 'off', 'said', 'moved', 'level'].includes(outcome.why)) {
          await pictures.removeAlbumPhoto(...incoming);
        }
      };
      const outcome = await run(person, task, args);
      if (outcome.asked) waiting.add(id);
      else await finish(outcome, person.id);
      after(req, outcome, name, album, task, undefined, finish);
      return reply(res, outcome);
    });
  };
};
