/** Optional export folder attached to the Workshop computer. The operator sets exactly
 *  one directory at startup. The browser can use positions in its snapshot, never paths. */
import { randomUUID } from 'node:crypto';
import { lstat, open, opendir, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { Refused } from './http.mjs';
import { hashOf } from './secrets.mjs';

const refuse = (say) => { throw new Refused(400, { ok: false, why: 'camera', say }); };
const stale = () => refuse('The camera folder changed or was disconnected. Check the drive and choose the folder again.');
const within = (root, dir) => {
  const path = relative(root, dir);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
};
const collect = async (dir, files, skipped) => {
  const handle = await opendir(dir);
  for await (const file of handle) {
    if (file.name.startsWith('.') || file.isSymbolicLink()) continue;
    const path = join(dir, file.name);
    if (file.isDirectory()) { await collect(path, files, skipped); continue; }
    if (!file.isFile()) continue;
    if (!/\.(?:jpe?g|png|webp)$/i.test(file.name)) { skipped.count++; continue; }
    const { size, mtimeMs, ino } = await lstat(path);
    if (!size || size > 40_000_000) { skipped.count++; continue; }
    files.push({ path, size, mtimeMs, ino });
  }
};

export const makeCameraFolder = (pictures, source = process.env.WORKSHOP_CAMERA_FOLDER) => {
  if (!source) return null;
  const snapshots = new Map();
  const list = async (dir, owner) => {
    if (!isAbsolute(source)) refuse('Set WORKSHOP_CAMERA_FOLDER to an absolute path on the Workshop computer.');
    const folder = await realpath(source).catch(stale);
    const store = await realpath(pictures).catch(() => resolve(pictures));
    if (dirname(folder) === folder || within(store, folder) || within(folder, store)) refuse('Choose a camera folder separate from the Workshop pictures folder.');
    const files = [], skipped = { count: 0 };
    await collect(folder, files, skipped).catch(stale);
    const camera = randomUUID();
    if (snapshots.size >= 8) snapshots.delete(snapshots.keys().next().value);
    snapshots.set(camera, { files, dir, owner, originals: new Map(), at: Date.now() });
    return { ok: true, camera, title: basename(folder), count: files.length, skipped: skipped.count };
  };
  const snapshot = (camera, dir, owner) => {
    const batch = snapshots.get(camera);
    if (!batch || batch.dir !== dir || batch.owner !== owner || Date.now() - batch.at > 30 * 60_000) stale();
    batch.at = Date.now();
    return batch;
  };
  const read = async (batch, index) => {
    const file = batch.files[Number(index)];
    if (!file || String(Number(index)) !== index || await realpath(file.path).catch(stale) !== file.path) stale();
    const handle = await open(file.path, 'r').catch(stale);
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || file.size !== stat.size || file.mtimeMs !== stat.mtimeMs || file.ino !== stat.ino) stale();
      const bytes = await handle.readFile().catch(stale);
      if (bytes.length !== file.size) stale();
      return { bytes, add: (id) => batch.originals.set(id, { path: file.path, hash: hashOf(bytes) }) };
    } finally { await handle.close(); }
  };
  return { list, snapshot, read };
};
