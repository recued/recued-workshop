/** The app starts by itself: as soon as somebody signs in to this account of the computer, and without a window. Every kind of computer keeps a
 *  list of what it starts then, one for each account. The app puts itself on it and takes itself off, and needs no more for that than the account
 *  may do anyway.
 *
 *  A program that was started with another home than the account's, as a test is, or with `sudo`, touches no list at all. */
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'node:util';
import { writePrivately } from './config.mjs';
import { isThisComputer } from './http.mjs';

const MAIN = join(dirname(fileURLToPath(import.meta.url)), 'main.mjs');
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const real = (path) => { try { return realpathSync(path); } catch { return undefined; } };

/** Homebrew and snap give each version of Node.js a folder of its own, and clear the old ones away. Beside them is a link that leads to the one in use. */
export const lastingNode = (node = process.execPath) => [node.replace(/\/Cellar\/([^/]+)\/[^/]+\//, '/opt/$1/'), node.replace(/^\/snap\/([^/]+)\/\d+\//, '/snap/$1/current/')]
  .find((path) => path !== node && existsSync(path) && real(path) === real(node)) ?? node;

/** Where a command says nothing itself. What Node.js has to say of one is mostly the whole command again. */
const inWords = ({ killed, code, message }) => (killed ? 'It took too long.' : typeof code === 'number' ? `It ended with ${code}.` : message);
/** A command of the computer's own: whether it did as it was told, and what it said. */
export const runs = (command, args, ms = 15_000) => new Promise((done) => { execFile(command, args, { timeout: ms, windowsHide: true }, (error, out = '', said = '') => done({ ok: !error, said: said.trim() || out.trim() || (error ? inWords(error) : '') })); });
/** A program of its own, that goes on when this one ends, and has no window. */
const begins = ([program, ...args]) => { const child = spawn(program, args, { detached: true, stdio: 'ignore', windowsHide: true }); child.once('error', () => undefined); child.unref(); return child.pid !== undefined; };

const place = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text, { mode: 0o644 }); };
/** What the computer did not take, in its own words. */
const taken = ({ ok, said }) => { if (!ok) throw new Error(said); };

const xml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** In the Mac app, a Mac then calls what it starts by the app's name, and not “node”. */
export const MAC_APP = 'com.recued.workshop';
const onMac = ({ home, uid, mark, command, run }) => {
  const label = `${MAC_APP}${mark}`, entry = join(home, 'Library', 'LaunchAgents', `${label}.plist`), session = `gui/${uid}`;
  return {
    entry, can: async () => true,
    // One that breaks off is started again, and one that ends as it should is not. Without a type the computer would hold it back, and people wait for what it answers.
    write: async () => place(entry, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
	<key>Label</key><string>${xml(label)}</string>
	<key>ProgramArguments</key><array>
${command.map((one) => `		<string>${xml(one)}</string>\n`).join('')}	</array>
	<key>RunAtLoad</key><true/>
	<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
	<key>ProcessType</key><string>Interactive</string>
${command[0].includes('.app/Contents/MacOS/') ? `	<key>AssociatedBundleIdentifiers</key><string>${MAC_APP}</string>
` : ''}</dict></plist>
`),
    drop: async (idle) => { rmSync(entry, { force: true }); if (idle) await run('launchctl', ['bootout', `${session}/${label}`]); },
    // It reads the entry anew only once the old one is off, which takes a moment. One that somebody had turned off for good has to be allowed again first.
    now: async () => {
      await run('launchctl', ['bootout', `${session}/${label}`]);
      for (const pause of [0, 300, 700, 1500, 3000]) { await wait(pause); if ((await run('launchctl', ['bootstrap', session, entry])).ok) return true; await run('launchctl', ['enable', `${session}/${label}`]); }
      return false;
    },
  };
};

/** In its own files, Linux reads `%` and `$` as the start of something else. */
const inUnit = (text) => `"${text.replace(/[\\"]/g, '\\$&').replace(/%/g, '%%').replace(/\$/g, '$$$$')}"`;
const onLinux = ({ home, env, mark, command, run }) => {
  const unit = `recued-workshop${mark}.service`, entry = join(env.XDG_CONFIG_HOME || join(home, '.config'), 'systemd', 'user', unit), tell = (...args) => run('systemctl', ['--user', ...args]);
  return {
    entry, can: async () => (await tell('show-environment')).ok,
    write: async () => { place(entry, `[Unit]\nDescription=Recued Workshop\n\n[Service]\nExecStart=${command.map(inUnit).join(' ')}\nRestart=on-failure\nRestartSec=10\n\n[Install]\nWantedBy=default.target\n`); taken(await tell('daemon-reload')); taken(await tell('enable', unit)); },
    drop: async () => { await tell('disable', unit); rmSync(entry, { force: true }); await tell('daemon-reload'); },
    now: async () => (await tell('restart', unit)).ok,
  };
};

/** Windows starts what lies in one folder, and gives a program like this one a window. So what lies there only starts the app without one, and is over. */
const inShell = (text) => `'${text.replace(/['‘’‚‛]/g, '$&$&')}'`, inLink = (text) => `"${text.replace(/(\\*)"/g, '$1$1\\"').replace(/\\+$/, '$&$&')}"`;
const onWindows = ({ env, mark, command, run, begin }) => {
  const entry = join(env.APPDATA ?? '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', `Recued Workshop${mark}.lnk`), shell = join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), [node, main, ...more] = command;
  return {
    entry, can: async () => Boolean(env.APPDATA),
    write: async () => {
      mkdirSync(dirname(entry), { recursive: true });
      const does = `$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; try { $one=(New-Object -ComObject WScript.Shell).CreateShortcut(${inShell(entry)}); $one.TargetPath=${inShell(node)}; $one.Arguments=${inShell([main, '--unseen', ...more].map(inLink).join(' '))}; $one.WorkingDirectory=${inShell(dirname(main))}; $one.WindowStyle=7; $one.Save() } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }`;
      // The first of these after a start can take a slow computer most of a minute.
      taken(await run(shell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(does, 'utf16le').toString('base64')], 90_000));
    },
    drop: async () => rmSync(entry, { force: true }), now: async () => begin(command),
    // Nothing there looks after what it has started. So one that breaks off leaves another in its place, as the last thing it does.
    again: () => begin([...command, '--again']),
  };
};
const LISTS = { darwin: onMac, linux: onLinux, win32: onWindows };

/** Settings that were given to the program it was put on the list from. What the computer starts is given nothing but its command, so they stand in that. */
const GIVEN = ['WORKSHOP_CONFIG', 'WORKSHOP_ADDRESS'];
export const takeGiven = (args, env = process.env) => { for (const arg of args) { const at = arg.indexOf('='); if (GIVEN.includes(arg.slice(0, at))) env[arg.slice(0, at)] = arg.slice(at + 1); } };
/** Folders of an account that a Mac opens to a program without a window only after it has asked. */
const ASKED_FOR = ['Desktop', 'Documents', 'Downloads', join('Library', 'Mobile Documents'), join('Library', 'CloudStorage')];

/** `folder`: where the settings are. `by_itself`: whether this very program was started by the computer. */
export const makeStarter = ({ folder, by_itself = false, platform = process.platform, home = homedir(), account = userInfo().homedir, env = process.env, uid = process.getuid?.(), node = lastingNode(), main = MAIN, run = runs, begin = begins }) => {
  // An app with settings of its own has an entry of its own.
  const mark = resolve(folder) === resolve(home, '.recued-workshop') ? '' : `-${createHash('sha256').update(resolve(folder)).digest('hex').slice(0, 8)}`;
  const command = [node, main, '--by-itself', ...GIVEN.filter((name) => env[name]).map((name) => `${name}=${name === 'WORKSHOP_CONFIG' ? resolve(env[name]) : env[name]}`)];
  const list = real(home) === undefined || real(home) !== real(account) ? undefined : LISTS[platform]?.({ home, env, uid, mark, command, run, begin }), sign = join(folder, 'by-itself.txt');
  /** The one that the computer starts leaves a sign that it has come. */
  const came = () => writePrivately(sign, `${new Date().toISOString()}\n`), has = () => existsSync(sign);
  /** Starts it the way the computer does when somebody signs in, and says whether it came. The entry is written `anew`: this app, or its Node.js, may
   *  have moved. For one whose window is being closed there is no time for that, and it was written when that one started. */
  const start = async (seconds = 25, anew = true) => { if (anew) await list.write(); rmSync(sign, { force: true }); if (!(await list.now())) return false; for (const until = Date.now() + seconds * 1000; !has() && Date.now() < until;) await wait(50); return has(); };
  let can;
  return {
    /** Whether this computer has such a list, and it is this account's. */
    can: () => { can ??= list === undefined ? Promise.resolve(false) : list.can(); return can; },
    isOn: () => list !== undefined && existsSync(list.entry), has, came, start,
    /** Puts it on the list, and tries at once whether the computer really starts it. One that was started by it is the proof itself. */
    on: async () => { if (!by_itself) return start(); await list.write(); came(); return true; },
    /** What runs goes on. It is not started any more. */
    off: async () => { await list.drop(!by_itself); rmSync(sign, { force: true }); },
    unseen: () => begin(command), again: () => { if (by_itself) list?.again?.(); },
    /** What a Mac says about a program without a window, and asks where it does: about the folder the app is in, and about what it speaks to in the shop's network, which is a
     *  Recued on another computer or the `router`. */
    asks: (recued, router = false) => (platform !== 'darwin' ? [] : ['background', ...(ASKED_FOR.some((name) => main.startsWith(join(home, name) + sep)) || main.startsWith('/Volumes/') ? ['folder'] : []), ...(recued !== undefined && !isThisComputer(new URL(recued).hostname) ? ['network'] : []), ...(router ? ['router'] : [])]),
  };
};

/** Where it writes what it would say in a window: a file that only its owner can read. There are never more than two of them, the one before with a `.1` at
 *  its end. A full disk does not end the app. */
export const makeLog = (file, { most = 1_000_000, now = () => new Date() } = {}) => {
  let size = existsSync(file) ? statSync(file).size : 0;
  return (...all) => {
    const said = format(...all), line = `${/^\d{4}-\d\d-\d\dT/.test(said) ? '' : `${now().toISOString()} `}${said}\n`;
    try {
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
      if (size > 0 && size + Buffer.byteLength(line) > most) { renameSync(file, `${file}.1`); size = 0; }
      appendFileSync(file, line, { mode: 0o600 }); size += Buffer.byteLength(line);
    } catch { /* as above */ }
  };
};
