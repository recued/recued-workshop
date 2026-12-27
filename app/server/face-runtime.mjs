/** The owner can add the local scanner without a system Python or compiler.
 *  Downloads come only from the build's list. No path, URL or command comes from a browser. */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readFileSync, realpathSync } from 'node:fs';
import { mkdir, mkdtemp, rm, statfs } from 'node:fs/promises';
import { release } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { writePrivately } from './config.mjs';
import pins from './face-packages.json' with { type: 'json' };

const run = promisify(execFile);
const windows = process.platform === 'win32';
const archives = join(import.meta.dirname, '../../face-packages');
const venv = join(import.meta.dirname, '../../.venv-faces', windows ? 'Scripts/face_recognition.exe' : 'bin/face_recognition');
const native = `${process.platform}-${process.arch}`;
export const helper = join(import.meta.dirname, 'faces.py');

export const packagesFor = (target) => {
  const specific = pins[target === 'win32-arm64' ? 'win32-x64' : target];
  return specific && target !== 'common' && Array.isArray(specific) ? [...specific, ...pins.common] : [];
};

const existing = (command) => {
  const exe = command || (existsSync(venv) ? venv : (process.env.PATH || '').split(delimiter)
    .filter(isAbsolute).map((dir) => join(dir, windows ? 'face_recognition.exe' : 'face_recognition')).find(existsSync));
  if (!exe || !isAbsolute(exe) || !existsSync(exe)) return { command: command || 'face_recognition' };
  const bin = dirname(realpathSync(exe)), python = join(bin, windows ? 'python.exe' : 'python');
  return { command: exe, found: true, python: existsSync(join(bin, '../pyvenv.cfg')) && existsSync(python) ? python : undefined };
};

/** Check the length while streaming. No archive is opened until the complete set passes. */
export const fetchPackage = async (file, to, { get = fetch, offline = archives, signal, progress = () => {} } = {}) => {
  const source = join(offline, basename(file.url));
  let input;
  if (existsSync(source)) input = createReadStream(source);
  else {
    const response = await get(file.url, { signal });
    if (!response.ok || !response.body) throw new Error('download');
    input = response.body;
  }
  const hash = createHash('sha256');
  let size = 0;
  await pipeline(input, async function* (chunks) {
    for await (const chunk of chunks) {
      size += chunk.length;
      if (size > file.size) throw new Error('integrity');
      hash.update(chunk); progress(chunk.length);
      yield chunk;
    }
  }, createWriteStream(to, { flags: 'wx', mode: 0o600 }), { signal });
  if (size !== file.size || hash.digest('hex') !== file.sha256) throw new Error('integrity');
};

const probe = async (python, signal) => {
  const result = await run(python, ['-I', '-u', helper, 'test'], { windowsHide: true, signal, timeout: 60_000 });
  if (result.stdout.trim() !== 'ready') throw new Error('test');
};
const executable = (directory) => join(directory, 'python', windows ? 'python.exe' : 'bin/python3');
const tar = windows ? join(process.env.SystemRoot || 'C:\\Windows', 'System32/tar.exe') : '/usr/bin/tar';
const unpack = async (dir, [runtime, ...libraries], signal) => {
  const options = { windowsHide: true, timeout: 180_000, signal };
  await run(tar, ['-xzf', runtime, '-C', dir], options);
  await run(executable(dir), ['-I', '-S', join(import.meta.dirname, 'install-models.py'), ...libraries], options);
};

export const makeFaceRuntime = ({ folder, command = process.env.WORKSHOP_FACE_RECOGNITION, get, offline = archives, target = native } = {}) => {
  const system = existing(command), base = folder && join(folder, 'local-faces');
  // arm64 dlib wheels require macOS 14. Windows ARM uses the x64 runtime as a unit.
  const files = target === 'darwin-arm64' && Number.parseInt(release(), 10) < 23 ? [] : packagesFor(target);
  const total = files.reduce((n, file) => n + file.size, 0);
  const stamp = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 16);
  const pointer = base && join(base, `current-${stamp}`);
  let managed;
  try {
    const name = pointer && readFileSync(pointer, 'utf8');
    if (name && /^build-[a-zA-Z0-9]{6}$/.test(name) && existsSync(executable(join(base, name)))) managed = name;
  } catch { /* No previous installation. */ }
  const python = () => managed ? executable(join(base, managed)) : system.python;
  const controller = new AbortController();
  let task, result = python() ? 'untested' : system.found ? 'basic' : 'missing', stage, error, received = 0;
  const status = () => ({
    result, stage, error, total, received, supported: Boolean(base && files.length && existsSync(tar)),
    bundled: files.length > 0 && files.every((file) => existsSync(join(offline, basename(file.url)))),
    source: managed ? 'managed' : system.found ? 'existing' : undefined,
  });
  const start = (install) => {
    if (task || controller.signal.aborted || (install ? !status().supported : !python())) return status();
    error = undefined; received = 0;
    stage = install ? 'download' : 'test';
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15 * 60_000)]);
    task = (async () => {
      let dir, downloads;
      try {
        if (install) {
          await mkdir(base, { recursive: true, mode: 0o700 });
          const fs = await statfs(base);
          if (fs.bavail * fs.bsize < total + 600_000_000) throw new Error('space');
          downloads = await mkdtemp(join(base, 'incoming-'));
          const paths = files.map((file) => join(downloads, basename(file.url)));
          for (const [i, file] of files.entries()) {
            await fetchPackage(file, paths[i], { get, offline, signal, progress: (n) => { received += n; } });
          }
          stage = 'unpack';
          dir = await mkdtemp(join(base, 'build-'));
          await unpack(dir, paths, signal);
        }
        stage = 'test';
        await probe(dir ? executable(dir) : python(), signal);
        signal.throwIfAborted();
        if (dir) {
          // The running scanner switches only after a real test. Existing jobs keep their own interpreter.
          writePrivately(pointer, basename(dir));
          managed = basename(dir); dir = undefined;
        }
        result = 'ready';
      } catch (cause) {
        error = ['integrity', 'space'].includes(cause.message) ? cause.message : cause.code === 'ENOSPC' ? 'space' : stage;
        if (!install) result = 'broken';
      } finally {
        for (const path of [downloads, dir]) if (path) await rm(path, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
        stage = undefined; task = undefined;
      }
    })();
    return status();
  };
  return { status, start, python, command: system.command, stop: async () => { controller.abort(); await task; } };
};
