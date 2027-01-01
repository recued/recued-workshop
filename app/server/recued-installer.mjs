/** A fresh per-account Recued. Only this machine decides the release, location
 * and commands. An existing program or database belongs to its owner. */
import { execFile } from 'node:child_process';
import { lstatSync, realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, statfs, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { DEFAULTS } from './config.mjs';
import { nobodyAt } from './network.mjs';
import { findRecued, answering } from './recued.mjs';
import { stageRelease } from './recued-release.mjs';

const runFile = promisify(execFile);
const port = Number(new URL(DEFAULTS.recued).port);
const entry = (path) => lstatSync(path, { throwIfNoEntry: false });
const versionOf = value => typeof value === 'string' && /^\d{1,5}(?:\.\d{1,5}){2,3}$/.test(value) ? value : undefined;
const portOf = value => Number.isInteger(value) && value > 0 && value <= 65535 ? value : undefined;

// Recued records its running version and actual port next to the database.
// A leftover file on its own is no evidence that the server is running.
const instance = async file => {
  try {
    const info = entry(file);
    if (!info?.isFile() || info.size > 8192) return;
    const { pid, bind_port, boot_at, version } = JSON.parse(await readFile(file, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 0 || !portOf(bind_port) || !Number.isFinite(boot_at)) return;
    process.kill(pid, 0); // Check existence without sending a signal.
    return { pid, port: bind_port, boot: boot_at, version: versionOf(version) };
  } catch { return undefined; }
};
const fail = (reason) => { throw new Error(reason); };
const issues = new Set(['existing', 'space', 'integrity', 'download', 'port', 'test', 'place', 'start']);

export const makeRecuedInstaller = ({
  platform = process.platform, arch = process.arch, home = homedir(), env = process.env, uid = process.getuid?.(),
  stage = stageRelease, run = runFile, move = rename, free = nobodyAt, ready = answering,
  find = () => findRecued({ home, env, windows: platform === 'win32' }),
} = {}) => {
  const windows = platform === 'win32', mac = platform === 'darwin';
  const system = windows ? 'windows' : mac ? 'macos' : platform;
  const local = join(home, '.local');
  const data = windows ? env.LOCALAPPDATA || '' : mac ? join(home, 'Library', 'Application Support')
    : env.XDG_DATA_HOME && isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : join(local, 'share');
  const folder = windows ? join(data, 'recued', 'bin') : join(local, 'lib', 'recued');
  const db = join(data, 'recued', 'recued-server.db');
  const config = windows ? join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'Recued', 'config.toml')
    : mac ? join(data, 'Recued', 'config.toml') : join(env.XDG_CONFIG_HOME || join(home, '.config'), 'recued', 'config.toml');
  const name = windows ? 'recued.exe' : 'recued', executable = join(folder, name);
  const marker = '.workshop-managed', link = join(local, 'bin', name);
  const supported = ['win32', 'darwin', 'linux'].includes(platform) && ['x64', 'arm64'].includes(arch) && uid !== 0 &&
    isAbsolute(home) && isAbsolute(data) && !env.DB_PATH && !env.RECUED_PREFIX && !env.RECUED_BINDIR &&
    !env.RECUED_CONFIG && [env.PORT, env.RECUED_BOOTSTRAP_BIND_PORT].every((value) => !value || value === String(port));
  const managed = () => {
    try {
      if (!supported || !entry(folder)?.isDirectory() || !entry(join(folder, marker))?.isFile() || !entry(executable)?.isFile()) return false;
      const command = find();
      return !command || realpathSync(command) === realpathSync(executable);
    } catch { return false; }
  };
  const empty = () => {
    try { return supported && !find() && !entry(folder) && !entry(db) && !entry(config) && (windows || !entry(link)); }
    catch { return false; }
  };
  let state = { step: 'idle', running: false }, job, cancel;
  const status = () => {
    const ours = managed(), available = ours || empty();
    return { ...state, cancellable: !!cancel && !cancel.signal.aborted, managed: ours, available, existing: supported && !available };
  };
  // No "pair" (replaces a code) or "status" (can look up a public IP).
  // Only return the display fields, never paths or command output.
  const inspect = async () => {
    const command = find();
    const database = env.DB_PATH || (platform === 'linux' && uid === 0 ? '/var/lib/recued/recued-server.db' : db);
    const lock = join(dirname(database), 'recued-server.lock');
    const local = isAbsolute(database) && await instance(lock);
    const usual = portOf(Number(env.PORT || env.RECUED_BOOTSTRAP_BIND_PORT)) ?? port;
    const address = 'http://127.0.0.1:' + (local?.port ?? usual);
    const installedVersion = async () => {
      if (!command || !isAbsolute(command)) return;
      try {
        const { stdout } = await run(command, ['--version'], { env, windowsHide: true, timeout: 3500, maxBuffer: 4096 });
        return versionOf(stdout.trim());
      } catch { return undefined; }
    };
    const known = isAbsolute(database) && entry(database)?.isFile();
    const [installed, ok] = await Promise.all([installedVersion(), (local || known) && ready(address)]);
    const current = local && await instance(lock);
    const same = current && current.pid === local.pid && current.boot === local.boot && current.port === local.port;
    const condition = same ? (ok ? 'running' : 'unreachable') : local ? 'changed' : known && !ok ? 'inactive' : 'unknown';
    return { state: condition, address, installed, version: condition === 'running' ? current.version : undefined };
  };
  const fresh = async () => {
    if (!await free(port)) fail('port');
    if (!empty()) fail('existing');
  };
  const execute = (cwd, args) => run(join(cwd, name), args, { cwd, env, windowsHide: true, timeout: 60_000 });
  const install = async (signal) => {
    await fresh();
    const parent = dirname(folder);
    await mkdir(parent, { recursive: true, mode: 0o700 });
    const disk = await statfs(parent);
    if (disk.bavail * disk.bsize < 512 * 1024 ** 2) fail('space');
    const temp = await mkdtemp(join(parent, '.recued-'));
    let published = false;
    try {
      const version = await stage(temp, system + '-' + arch, { signal, progress: (fields) => Object.assign(state, fields) });
      signal.throwIfAborted();
      Object.assign(state, { step: 'test', version });
      const { stdout } = await execute(temp, ['--version']);
      if (stdout.split(/\r?\n/)[0].trim() !== version) fail('integrity');
      await execute(temp, ['self-test']);
      await writeFile(join(temp, marker), 'Workshop\n', { flag: 'wx', mode: 0o600 });
      for (let pause = 50; !published; pause *= 2) {
        // Recheck after the download. Another installer may have finished first.
        await fresh();
        signal.throwIfAborted();
        cancel = null;
        try {
          await move(temp, folder);
          published = true;
        } catch {
          // A Windows with an ARM chip translates an x64 program when it runs, and holds it: its folder could not move for up to 4.3 seconds.
          // A virus scanner can do the same on any Windows.
          if (!windows || pause > 6400) fail('place');
          await wait(pause);
        }
      }
      if (!windows) {
        // A shortcut is optional. Never replace a command or edit a shell profile.
        await mkdir(dirname(link), { recursive: true }).then(() => symlink(executable, link)).catch(() => {});
      }
    } finally {
      // What went wrong before counts, also when something holds these files still.
      if (!published) await rm(temp, { recursive: true, force: true, maxRetries: 9 }).catch(() => {});
    }
  };
  const ensureRunning = async () => {
    if (!managed()) return false;
    if (await free(port)) await execute(folder, ['start', '--require-enrolled']);
    const until = Date.now() + 30_000;
    do {
      if (await ready(DEFAULTS.recued)) return true;
      await wait(500);
    } while (Date.now() < until);
    fail('start');
  };
  const start = () => {
    if (state.running || !status().available) return false;
    const controller = new AbortController();
    cancel = controller;
    state = { running: true, step: 'prepare' };
    job = (async () => {
      try {
        if (!managed()) await install(controller.signal);
        controller.signal.throwIfAborted();
        cancel = null;
        state.step = 'start';
        if (!await ensureRunning()) fail('start');
        state.step = 'ready';
      } catch (error) {
        if (controller.signal.aborted) state = { step: 'cancelled' };
        else {
          const fallback = ['test', 'start', 'prepare', 'verify'].includes(state.step) ? state.step : 'download';
          const issue = error.code === 'ENOSPC' ? 'space' : issues.has(error.message) ? error.message : fallback;
          state = { step: 'failed', issue };
        }
      } finally { cancel = null; state.running = false; }
    })();
    return true;
  };
  const stop = async () => { cancel?.abort(); await job; };
  return { start, status, inspect, managed, ensureRunning, stop, cancel: () => cancel?.abort() };
};
