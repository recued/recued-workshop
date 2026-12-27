/** Photos and videos, as ordinary files in the shop's own folder. A phone sends each in pieces, so nothing is ever whole in
 *  memory there or here. This computer makes a photo smaller, makes the small preview, and takes out where it was taken.
 *  A paper can be a PDF, which is kept as it came. */
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import sharp from 'sharp';
import { LARGEST_PDF } from '../page/screens.js';

/** A picture's id comes from the phone and becomes a file name, so it may hold nothing that means something in a path. */
export const isId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{7,63}$/.test(id);
export const MAX_PART = 1_500_000, MAX_PARTS = 1200;
const LARGEST_PHOTO = 40_000_000;
const TYPES = { jpg: 'image/jpeg', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', pdf: 'application/pdf' }, KINDS = { jpg: 'photo', pdf: 'pdf' };
const DAY = 86_400_000;
sharp.cache(false); sharp.concurrency(1);

/** On the disk itself, and not only on its way there: the phone deletes its own copy once it hears that a picture is kept, and then the power
 *  may go. Windows opens no folder for this, and keeps its list of files by itself. */
const settled = async (path, as = 'r+') => { const one = await open(path, as); try { await one.sync(); } finally { await one.close(); } };

/** So much of a file says what it is. A PDF may have something else before its own first words, up to here. */
const HEAD = 1024;
/** What a file is, by its first bytes: never by its name or by what the phone calls it. */
const kindOf = (head) => {
  if (head[0] === 0xff && head[1] === 0xd8) return { kind: 'photo' };
  if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { kind: 'photo' };
  if (head.subarray(0, 4).toString('latin1') === 'RIFF' && head.subarray(8, 12).toString('latin1') === 'WEBP') return { kind: 'photo' };
  if (head.readUInt32BE(0) === 0x1a45dfa3) return { kind: 'video', ext: 'webm' };
  if (head.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = head.subarray(8, 12).toString('latin1');
    if (/^(heic|heix|hevc|mif1|msf1|avif)$/.test(brand)) return { kind: 'unreadable' };
    return { kind: 'video', ext: brand === 'qt  ' ? 'mov' : 'mp4' };
  }
  if (head.includes('%PDF-')) return { kind: 'pdf', ext: 'pdf' };
  return { kind: 'unknown' };
};

/** Phones write the place a video was taken into its `udta` and `meta` boxes. Named `free`, a box is skipped by every player,
 *  and nothing else in the file moves. A box says its length first, so only a few bytes of the file are read. */
export const forgetPlace = async (path) => {
  const file = await open(path, 'r+');
  try {
    const { size } = await file.stat(), head = Buffer.alloc(16);
    const walk = async (from, to, depth) => {
      for (let at = from; at + 8 <= to;) {
        await file.read(head, 0, 16, at);
        let length = head.readUInt32BE(0), start = 8;
        const name = head.subarray(4, 8).toString('latin1');
        if (length === 1) { length = Number(head.readBigUInt64BE(8)); start = 16; } else if (length === 0) length = to - at;
        if (length < start || at + length > to) return;
        if (depth > 0 && (name === 'udta' || name === 'meta')) await file.write(Buffer.from('free'), 0, 4, at + 4);
        else if ((depth === 0 && name === 'moov') || (depth === 1 && name === 'trak')) await walk(at + start, at + length, depth + 1);
        at += length;
      }
    };
    await walk(0, size, 0);
  } finally { await file.close(); }
};

export const makePictures = ({ folder, now = Date.now }) => {
  const arriving = join(folder, '.arriving');
  const partsOf = (id) => join(arriving, id);
  const at = (layout, name) => join(folder, layout, name);
  /** One photo at a time: opened, a large one takes 50 MB of this computer's memory. */
  let last = Promise.resolve();
  const inTurn = (task) => { const next = last.then(task, task); last = next.catch(() => undefined); return next; };
  const fingerprint = async (path) => { const hash = createHash('sha256'); for await (const bytes of createReadStream(path)) hash.update(bytes); return hash.digest('hex'); };
  const exists = (path) => stat(path).then((s) => (s.isFile() ? s : null), () => null);

  /** A photo made to fit 2000 by 2000, upright, with nothing in it but the picture, and its small preview. */
  const writePhoto = async (from, to, small, full) => {
    const photo = sharp(from, { limitInputPixels: 120_000_000 }).rotate();
    // Leave the camera original with the photographer. Keep a full-size, upright JPEG
    // without EXIF for delivery. The local detector only needs a smaller working copy.
    if (full) await photo.clone().jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(full);
    await photo.clone().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toFile(to);
    await sharp(to).resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 72 }).toFile(small);
  };
  const keepPhoto = (...args) => inTurn(() => writePhoto(...args));

  const find = async (layout, id) => {
    for (const ext of Object.keys(TYPES)) { const path = at(layout, `${id}.${ext}`), found = await exists(path); if (found) return { path, ext, type: TYPES[ext], bytes: found.size, name: `${layout}/${id}.${ext}` }; }
    return null;
  };
  const remove = async (layout, id) => { for (const ext of [...Object.keys(TYPES), 'small.jpg']) await rm(at(layout, `${id}.${ext}`), { force: true }); };

  return {
    find,
    remove,
    // Album previews live outside the folder a scanner reads. Decode and re-encode everything,
    // including a reference supplied by a customer. Never leave its original in the album.
    albumPhoto: (dir, id, bytes, { delivery = false, checkedJpeg = false, inlinePreview = false } = {}) => inTurn(async () => {
      const preview = inlinePreview ? dir : `${dir}-previews`, existing = await find(dir, id);
      const full = `${dir}-full`;
      if (existing) return { fresh: false, fingerprint: await fingerprint((delivery && await find(full, id))?.path ?? existing.path) };
      if (bytes.length < 12 || kindOf(bytes.subarray(0, HEAD)).kind !== 'photo') return null;
      for (const path of [dir, preview, '.arriving', ...(delivery ? [full] : [])]) await mkdir(join(folder, path), { recursive: true, mode: 0o700 });
      const temp = partsOf(randomUUID()), small = `${temp}.small`, large = `${temp}.full`;
      try {
        try {
          // A library reference has already been decoded, stripped and checked.
          // Preserve those exact pixels for each event that uses it.
          if (checkedJpeg) {
            await writeFile(temp, bytes, { mode: 0o600 });
            await sharp(bytes).resize({ width: 240, height: 240, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 76 }).toFile(small);
          } else await writePhoto(bytes, temp, small, delivery ? large : undefined);
        } catch { return null; }
        await settled(temp);
        if (delivery) await settled(large);
        const print = await fingerprint(delivery ? large : temp);
        if (delivery) await rename(large, at(full, `${id}.jpg`));
        await rename(small, at(preview, `${id}.small.jpg`));
        await rename(temp, at(dir, `${id}.jpg`));
        return { fresh: true, fingerprint: print };
      } finally { await Promise.all([temp, small, large].map((path) => rm(path, { force: true }))); }
    }),
    removeAlbumPhoto: (dir, id) => inTurn(async () => { await remove(dir, id); await remove(`${dir}-previews`, id); await remove(`${dir}-full`, id); }),
    small: async (layout, id) => { const path = at(layout, `${id}.small.jpg`), found = await exists(path); return found && { path, type: TYPES.jpg, bytes: found.size }; },
    /** One piece of a picture. The same piece again takes the place of the first, so a phone may send it twice. */
    part: async (id, number, bytes) => {
      await mkdir(partsOf(id), { recursive: true, mode: 0o700 });
      const path = join(partsOf(id), String(number)), next = `${path}.new`;
      await writeFile(next, bytes); await rename(next, path);
    },
    /** All its pieces are here: put them together and keep the result. What cannot be kept is refused with a reason. `parts` is
     *  `null` when the phone cannot say how many there are, because it closed the page while it was filming: then it is as many
     *  as came. `paper`: it may be a PDF. `fresh` says this call made the file, so only then may a refusal by Recued take it away again. */
    keep: async (layout, id, parts, { paper = false } = {}) => {
      const done = await find(layout, id);
      if (done) return { ok: true, name: done.name, bytes: done.bytes, kind: KINDS[done.ext] ?? 'video', fingerprint: await fingerprint(done.path) };
      if (parts === null) { parts = 0; while (await exists(join(partsOf(id), String(parts)))) parts += 1; if (parts === 0) return { ok: false, reason: 'picture_empty' }; }
      const pieces = Array.from({ length: parts }, (_, n) => join(partsOf(id), String(n)));
      const missing = []; for (const [n, piece] of pieces.entries()) if (!(await exists(piece))) missing.push(n);
      if (missing.length > 0) return { ok: false, missing };
      const whole = join(partsOf(id), 'whole');
      for (const [n, piece] of pieces.entries()) await pipeline(createReadStream(piece), createWriteStream(whole, { flags: n === 0 ? 'w' : 'a' }));
      const head = Buffer.alloc(HEAD), file = await open(whole, 'r'); await file.read(head, 0, HEAD, 0); await file.close();
      const what = kindOf(head), { size } = await stat(whole);
      await mkdir(join(folder, layout), { recursive: true, mode: 0o700 });
      const give = async (reason) => { await rm(partsOf(id), { recursive: true, force: true }); return { ok: false, reason }; };
      if (what.kind === 'unreadable') return give('picture_format');
      if (what.kind === 'unknown' || (what.kind === 'pdf' && !paper)) return give('picture_unknown');
      if (what.kind === 'pdf' && size > LARGEST_PDF) return give('picture_pdf_large');
      if (what.kind === 'photo') {
        if (size > LARGEST_PHOTO) return give('picture_large');
        // Under another name until it is whole: a photo half written must never be found.
        const ready = join(partsOf(id), 'photo'), small = join(partsOf(id), 'small');
        try { await keepPhoto(whole, ready, small); } catch { return give('picture_unknown'); }
        await settled(ready); await rename(small, at(layout, `${id}.small.jpg`)); await rename(ready, at(layout, `${id}.jpg`));
      } else {
        if (['mp4', 'mov'].includes(what.ext)) await forgetPlace(whole);
        const still = join(partsOf(id), 'still');
        if (await exists(still)) await inTurn(() => sharp(still).rotate().resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 72 }).toFile(at(layout, `${id}.small.jpg`))).catch(() => undefined);
        await settled(whole); await rename(whole, at(layout, `${id}.${what.ext}`));
      }
      await settled(join(folder, layout), 'r').catch(() => undefined);
      await rm(partsOf(id), { recursive: true, force: true });
      const kept = await find(layout, id);
      return { ok: true, fresh: true, name: kept.name, bytes: kept.bytes, kind: what.kind, fingerprint: await fingerprint(kept.path) };
    },
    /** Pieces a phone never finished sending, after two weeks. */
    tidy: async () => {
      for (const id of await readdir(arriving).catch(() => [])) { const found = await stat(partsOf(id)).catch(() => null); if (found && now() - found.mtimeMs > 14 * DAY) await rm(partsOf(id), { recursive: true, force: true }); }
    },
  };
};

/** What a file is called where it is kept outside this app, in any letters. The signs that some computer does not take in a name are left out. */
export const named = (name) => ({ 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}` });
/** Sends a file, whole or the part that was asked for: a phone plays a video only from a server that can send parts. */
export const sendFile = async (req, res, { path, type, bytes }, headers = {}) => {
  const asked = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let from = 0, to = bytes - 1;
  if (asked && (asked[1] !== '' || asked[2] !== '')) {
    if (asked[1] === '') from = Math.max(0, bytes - Number(asked[2])); else { from = Number(asked[1]); if (asked[2] !== '') to = Math.min(to, Number(asked[2])); }
    if (from > to) { res.writeHead(416, { 'content-range': `bytes */${bytes}` }); res.end(); return; }
  }
  res.writeHead(asked ? 206 : 200, { 'content-type': type, 'content-length': to - from + 1, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=86400',
    ...(asked ? { 'content-range': `bytes ${from}-${to}/${bytes}` } : {}), ...headers });
  if (req.method === 'HEAD' || bytes === 0) { res.end(); return; }
  await pipeline(createReadStream(path, { start: from, end: to }), res).catch(() => res.destroy());
};
