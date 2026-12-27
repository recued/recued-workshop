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
import { normalCode, validDetails, validEmployee } from '../page/blocks/roster.js';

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

export const makeLibrary = ({ pictures, scans, matches, secrets, run, reply, after, config }) => {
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
    if (action === 'library-directory' && screen.directory) {
      const { codes = [] } = await jsonOf(req, 2_000_000);
      if (!Array.isArray(codes) || codes.some((code) => typeof code !== 'string' || code.length > 100)) fail('Check the employee numbers.');
      const result = await read(screen.directory, {});
      if (!result.ok || result.answer?.done === false) return reply(res, result);
      const retired = new Set(result.answer.removed);
      removed.set(name, retired);
      const linked = new Set(config?.people?.map((person) => person.employee));
      const profiles = result.answer.profiles.map((p) => ({ ...p, linked: linked.has(p.id) }));
      return reply(res, { ok: true, profiles, retired: codes.filter((code) => retired.has(profileId(code))), check: Boolean(screen.scans && scans?.check) });
    }
    if (action === 'library-events' && screen.directory && screen.staffEvents) {
      const { id } = await jsonOf(req);
      if (!isId(id)) fail('Choose a current employee.');
      const got = await read(screen.profile, { id });
      if (!got.ok) return reply(res, got);
      if (!got.answer.active || !got.answer.since) fail('This employee is no longer listed.');
      const result = await read(screen.staffEvents, {});
      if (!result.ok || result.answer?.done === false) return reply(res, result);
      const { albums, guests } = result.answer;
      const linked = config?.people?.some((account) => account.employee === id) ?? false;
      const attending = new Map(guests.map((guest) => [guest.id, guest]));
      const events = albums.flatMap(({ id: event, title }) => {
        const guest = attending.get(secrets.thingFor(name, `library/${event}/${id}`));
        return guest?.album === event ? [{ ...guest, title }] : [];
      });
      return reply(res, { ok: true, events, linked, seen: got.answer.seen });
    }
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
      'library-remove': screen.retiresProfile, 'library-enrol': screen.enrols, 'library-hire': screen.addsStaff,
      'library-edit': screen.editsStaff, 'library-leave': screen.leavesStaff, 'library-return': screen.returnsStaff }[action];
    if (!task && action !== 'library-check') off();
    const body = await jsonOf(req, 3_000_000);
    if (body.consent !== true) fail('Confirm permission first.');
    if (action === 'library-check') {
      if (removed.get(name)?.has(profileId(body.code))) return reply(res, { ok: true, quality: 'retired' });
      const { quality, digest } = await checked(body, scans, screen, name);
      return reply(res, { ok: true, quality, digest });
    }
    const staff = ['library-hire', 'library-edit', 'library-leave', 'library-return'].includes(action);
    if (staff && !screen.directory) off();
    const leaving = action === 'library-leave', returning = action === 'library-return';
    const adding = action === 'library-add' || action === 'library-hire', joining = action === 'library-enrol', removing = action === 'library-remove';
    if (staff && !leaving && !validEmployee(body)) fail('Check the employee number, name, email, department and branch.');
    const { code, email = '', name: title } = body;
    if (!staff && !joining && !removing && !validDetails({ code, email, name: title })) fail('Check the member ID, name and email address.');
    const id = adding ? profileId(code) : body.id;
    if (!isId(id) || (!adding && !Number.isSafeInteger(body.seen))) fail('Choose a current profile.');
    const guest = attendee(id);
    return inTurn(async () => {
      if (waiting.has(id)) fail('This profile is waiting for an answer. Refresh the library before trying again.');
      const args = { id, tap: joining ? guest : randomUUID(), consent: true, seen: adding ? 0 : body.seen };
      let previous, incoming;
      if (!adding) {
        const got = await read(screen.profile, album ? { album, id, guest } : { id });
        if (!got.ok) return reply(res, got);
        previous = got.answer;
        if (!previous.active || previous.seen !== body.seen || (previous.photo && !isId(previous.photo))) fail('This profile changed. Reopen the library.');
        if (!removing && Boolean(previous.left) !== returning) fail('This employee’s status changed. Refresh the directory.');
        if ((leaving || returning) && !previous.since) fail('Choose an employee in the directory.');
        if (!removing && !leaving && !joining && previous.code && previous.code !== code) fail('Use the original employee number.');
      }
      if (staff) {
        if (!leaving) Object.assign(args, { code, name: title, email, department: body.department || '', branch: body.branch || '' });
      } else if (joining) {
        if (!isId(previous.photo)) fail('Add a checked headshot before check-in.');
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
          if ((removing || leaving || action === 'library-replace') && previous?.photo) await pictures.removeAlbumPhoto(dir, previous.photo);
        } else if (incoming && ['no', 'off', 'said', 'moved', 'level'].includes(outcome.why)) {
          await pictures.removeAlbumPhoto(...incoming);
        }
      };
      const outcome = await run(person, task, args);
      if (outcome.asked) waiting.add(id);
      else await finish(outcome, person.id);
      after(req, outcome, name, album || id, task, undefined, finish);
      return reply(res, outcome);
    });
  };
};
