/** The owner attaches one export folder in setup or at startup.
 *  The browser can use positions in its snapshot, never paths. */
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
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
    const { size, mtimeMs, ino, ctimeMs } = await lstat(path);
    if (!size || size > 40_000_000) { skipped.count++; continue; }
    files.push({ path, size, mtimeMs, ino, ctimeMs });
  }
};

// The folder picker runs on the computer with the card. It receives no browser input.
export const pickCameraFolder = async () => {
  const picker = {
    darwin: ['/usr/bin/osascript', ['-e', 'POSIX path of (choose folder with prompt "Choose the folder of exported photos for Workshop")']],
    win32: [join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile', '-STA', '-Command', [
        'Add-Type -AssemblyName System.Windows.Forms',
        '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
        '$picker = New-Object System.Windows.Forms.FolderBrowserDialog',
        '$picker.Description = "Choose the folder of exported photos for Workshop"',
        'if ($picker.ShowDialog() -eq "OK") { [Console]::WriteLine($picker.SelectedPath) }',
      ].join('; ')]],
    linux: ['/usr/bin/zenity', ['--file-selection', '--directory', '--title=Choose exported photos for Workshop']],
  }[process.platform];
  if (!picker) throw new Error('picker');
  try {
    const { stdout } = await promisify(execFile)(...picker, { windowsHide: true, timeout: 120_000 });
    return stdout.replace(/\r?\n$/, '');
  } catch (error) {
    if (error.stderr?.includes('(-128)') || (process.platform === 'linux' && error.code === 1)) return '';
    throw error;
  }
};

export const checkCameraFolder = async (pictures, source) => {
  if (!isAbsolute(source)) refuse('Choose a folder on this computer.');
  const folder = await realpath(source).catch(stale);
  const store = await realpath(pictures).catch(() => resolve(pictures));
  if (dirname(folder) === folder || within(store, folder) || within(folder, store)) refuse('Choose a camera folder separate from the Workshop pictures folder.');
  const handle = await opendir(folder).catch(stale);
  await handle.close();
  return folder;
};

export const makeCameraFolder = (pictures, source = process.env.WORKSHOP_CAMERA_FOLDER, now = Date.now) => {
  if (!source) return null;
  const snapshots = new Map(), watches = new Map();
  const unchanged = (a, b) => a && a.size === b.size && a.mtimeMs === b.mtimeMs && a.ino === b.ino && a.ctimeMs === b.ctimeMs;
  const list = async (dir, owner, watch) => {
    const folder = await checkCameraFolder(pictures, source);
    let files = [];
    const skipped = { count: 0 };
    await collect(folder, files, skipped).catch(stale);
    if (watch) {
      const { dev, ino } = await lstat(folder).catch(stale);
      const home = JSON.stringify([folder, dev, ino]);
      const previous = watches.get(watch);
      if (watch === 'start') {
        const key = randomUUID();
        if (watches.size >= 8) watches.delete(watches.keys().next().value);
        watches.set(key, { dir, owner, home, at: now(), files: new Map(files.map((f) => [f.path, f])) });
        return { ok: true, watch: key, title: basename(folder), count: files.length, skipped: skipped.count };
      }
      if (!previous || previous.owner !== owner || previous.dir !== dir || previous.home !== home || now() - previous.at > 30 * 60_000) stale();
      const current = new Map();
      // A growing export can look like a JPEG. Require two observations at least two seconds apart.
      for (const file of files) {
        const old = previous.files.get(file.path);
        if (unchanged(old, file)) {
          file.since = old.since ?? previous.at;
          file.seen = old.seen;
          file.ready = !old.seen && now() - file.since >= 2000;
          if (file.ready) file.seen = true;
        }
        current.set(file.path, file);
      }
      previous.files = current; previous.at = now();
      files = files.filter((file) => file.ready);
      if (!files.length) return { ok: true, count: 0, skipped: skipped.count };
    }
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
      if (!stat.isFile() || !unchanged(file, stat)) stale();
      const bytes = await handle.readFile().catch(stale);
      if (bytes.length !== file.size || !unchanged(file, await handle.stat())) stale();
      return { bytes, add: (id) => batch.originals.set(id, { path: file.path, hash: hashOf(bytes) }) };
    } finally { await handle.close(); }
  };
  const stop = (key, dir, owner) => {
    const watch = watches.get(key);
    if (watch?.owner === owner && watch.dir === dir) watches.delete(key);
    return { ok: true };
  };
  const identity = async () => {
    const folder = await checkCameraFolder(pictures, source);
    const { dev, ino } = await lstat(folder).catch(stale);
    return { title: basename(folder), home: hashOf(JSON.stringify([folder, dev, ino])) };
  };
  return { list, snapshot, read, stop, identity };
};
