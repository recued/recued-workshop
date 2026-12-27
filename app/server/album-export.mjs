/** One short-lived download per preview. Both requests need the same organiser
 *  and the current delivery list. Stream the full-size, metadata-stripped copies. */
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { Refused } from './http.mjs';
import { isId, named } from './pictures.mjs';

const stale = () => { throw new Refused(409, { ok: false, why: 'changed', say: 'This selection changed. Preview the guest’s approved photos again.' }); };
export const approvedFiles = (desk, { id, seen, selection, verified }) => {
  const guest = desk.people.find((p) => p.id === id);
  if (verified !== true || !guest || !isId(id) || guest.seen !== seen) stale();
  const shots = desk.pictures.filter((s) => s.state === 'approved' && s.blocked === false && s.recipients?.split('|').includes(id));
  if (!shots.length || shots.some((s) => !isId(s.id)) || shots.map((s) => `${s.id}-r${s.seen}`).join(',') !== selection) stale();
  return { guest, shots };
};

export const makeExports = ({ pictures, now = Date.now }) => {
  const pending = new Map();
  const prepare = (who, dir, desk, options) => {
    const { shots } = approvedFiles(desk, options);
    const download = randomUUID();
    for (const [key, item] of pending) if (item.until <= now()) pending.delete(key);
    if (pending.size >= 64) pending.delete(pending.keys().next().value);
    const { id, seen, selection, verified } = options;
    pending.set(download, { who, dir, until: now() + 120_000, options: { id, seen, selection, verified } });
    return { ok: true, download, count: shots.length };
  };
  const stream = async (res, who, dir, desk, key) => {
    const item = pending.get(key);
    if (!item || item.until <= now() || item.who !== who || item.dir !== dir) stale();
    pending.delete(key);
    const { guest, shots } = approvedFiles(desk, item.options);
    const files = [];
    for (const shot of shots) {
      const file = await pictures.find(dir + '-full', shot.id) ?? await pictures.find(dir, shot.id);
      if (file?.type !== 'image/jpeg') stale();
      files.push(file.path);
    }
    const label = [...guest.name.trim().replace(/[^\p{L}\p{N} _-]+/gu, ' ')].slice(0, 60).join('').trim();
    const title = 'Photos - ' + (label || 'Guest') + ' - ' + guest.id.slice(-6);
    const archive = new yazl.ZipFile();
    archive.on('error', (error) => archive.outputStream.destroy(error));
    res.writeHead(200, { 'content-type': 'application/zip', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
      'content-disposition': named(title + '.zip')['content-disposition'].replace('inline', 'attachment') });
    const finished = pipeline(archive.outputStream, res).catch(() => res.destroy());
    files.forEach((path, index) => archive.addFile(path, `Photos/Photo-${String(index + 1).padStart(4, '0')}.jpg`, { compress: false }));
    archive.end();
    await finished;
  };
  return { prepare, stream };
};
