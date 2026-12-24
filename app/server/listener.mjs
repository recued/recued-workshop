/** Whose program holds the other end of a connection to this same computer. While Recued is not running, a program in somebody else's account
 *  could wait at its address, and would be told what is meant for Recued alone: the owner's code, or a key of the app's. So a connection is
 *  made first, then the computer is asked who took it up, and only then anything goes over it. Who listened there a moment before does not say
 *  who has this one. Where the computer does not tell, nothing goes out either: that takes https, whose certificate says who answers. */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { isIPv4 } from 'node:net';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { Agent, buildConnector } from 'undici';

/** An address as the app uses it. A name for this computer may lead to another address of it than the one Recued has. */
export const exactly = (url) => url.replace(/^http:\/\/localhost(?=[:/]|$)/i, 'http://127.0.0.1');

/** What a command of the computer's own prints. Nothing, when it did not run. */
const run = (command, args) => new Promise((done) => { execFile(command, args, { timeout: 5000, windowsHide: true, maxBuffer: 16_000_000 }, (_error, out = '') => done(out)); });
export const ASKS = {
  darwin: (uid, port, ...whose) => run('/usr/sbin/lsof', ['-b', '-w', '-nP', '-a', '-u', String(uid), ...whose, `-iTCP:${port}`, '-Fpn']),
  win32: (command, ...args) => run(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', `${command}.exe`), args),
};
/** One end of a connection, written the same whoever tells of it: 127.0.0.1:80 or [::1]:80. */
const endOf = (address, port) => { const plain = address.replace(/^::ffff:(?=\d+\.)/i, ''); return `${isIPv4(plain) ? plain : new URL(`http://[${plain.replace(/%.*$/, '')}]`).hostname}:${port}`; };
const portOf = (end) => end.slice(end.lastIndexOf(':') + 1), addressOf = (end) => end.slice(0, end.lastIndexOf(':'));

/** Linux writes an address in groups of four bytes, each back to front. */
const fromHex = (end) => {
  const [address, port] = end.split(':'), bytes = address.match(/.{8}/g).flatMap((four) => four.match(/../g).reverse()), last = bytes.slice(-4).map((byte) => Number.parseInt(byte, 16)).join('.');
  return endOf(bytes.length === 4 || /^0{20}FFFF$/i.test(bytes.slice(0, 12).join('')) ? last : bytes.join('').match(/.{4}/g).join(':'), Number.parseInt(port, 16));
};
/** Linux tells of every account's connections, and which account took each one up. As long as nobody has, it has no file, and what stands there
 *  for the account says nothing. */
const onLinux = async ({ there, here, uid, tables = ['/proc/net/tcp', '/proc/net/tcp6'] }) => {
  const rows = (await Promise.all(tables.map((table) => readFile(table, 'utf8').catch(() => '')))).flatMap((text) => text.split('\n').slice(1)).map((row) => row.trim().split(/\s+/)).filter((row) => row.length > 9);
  const held = rows.find(([, at, to]) => fromHex(at) === there && fromHex(to) === here); if (held === undefined) return 'unknown';
  // Account 0 is the computer itself: whoever has that has all of this anyway.
  return held[9] === '0' ? 'not_yet' : [uid, 0].includes(Number(held[7])) ? 'ours' : 'stranger';
};

/** A Mac tells an account of its own programs only. `known` keeps which one Recued was: asking about that one alone is quicker. */
const onMac = async ({ there, here, uid, known, ask = ASKS.darwin }) => {
  const look = async (...whose) => { const all = new Map(); let pid; for (const line of (await ask(uid, portOf(there), ...whose)).split('\n')) if (line.startsWith('p')) pid = line.slice(1); else if (line.startsWith('n')) all.set(line.slice(1), pid); return all; };
  if (known.pid !== undefined && (await look('-p', known.pid)).has(`${there}->${here}`)) return 'ours';
  const all = await look(); known.pid = all.get(`${there}->${here}`); if (known.pid !== undefined) return 'ours';
  if (all.has(there) || all.has(`*:${portOf(there)}`)) return 'not_yet';
  // This app's own end is on the list, so the list can be believed.
  return all.has(`${here}->${there}`) ? 'stranger' : 'unknown';
};

/** Windows tells the number of the program that has a connection, and by that whether it is one of this account. The number of a program that ended
 *  goes to one that starts, and that could be one of these. */
const HELPERS = /^(netstat|tasklist|whoami|conhost)\.exe$/i;
const onWindows = async ({ there, here, known, name = () => userInfo().username, ask = ASKS.win32 }) => {
  const rows = (await ask('netstat', '-ano')).split('\n').map((row) => row.trim().split(/\s+/)).filter(([kind]) => kind === 'TCP'), held = rows.find(([, at, to]) => at === there && to === here);
  if (held === undefined) return rows.some(([, at, to]) => at === here && to === there) ? 'not_yet' : 'unknown';
  const pid = held.at(-1); if (pid === '0') return 'not_yet';
  // `whoami` knows what this account belongs to, where a variable may say something else, but prints other letters than a name can have.
  known.of ??= /^"?([^"\\]+)\\/.exec(await ask('whoami'))?.[1]; if (known.of === undefined || known.of.includes('\uFFFD')) return 'unknown';
  const said = await ask('tasklist', '/fi', `PID eq ${pid}`, '/fi', `USERNAME eq ${known.of}\\${name()}`, '/fo', 'csv', '/nh'), [, program, its] = /^"([^"]+)","(\d+)"/m.exec(said) ?? [];
  return said.trim() === '' ? 'unknown' : its === pid && !HELPERS.test(program) ? 'ours' : 'stranger';
};

const TELLS = { linux: onLinux, darwin: onMac, win32: onWindows }, PAUSES = [10, 20, 50, 100, 200, 400, 800, 1600, 3200];
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
/** Who has the other end: `ours` a program of this account, or on Linux the computer's own · `stranger` one of another account · `not_yet` nobody
 *  took it up for some seconds, or it is over · `unknown` the computer does not tell · `away` it leads to another computer. */
export const heldBy = async (socket, { platform = process.platform, uid = process.getuid?.(), known = {}, pauses = PAUSES, ...more } = {}) => {
  if (socket.remoteAddress === undefined || socket.localAddress === undefined) return 'not_yet';
  const there = endOf(socket.remoteAddress, socket.remotePort), here = endOf(socket.localAddress, socket.localPort);
  // Whatever leads to this computer itself comes from the same address of it, or from the one for home.
  if (addressOf(there) !== addressOf(here) && !there.startsWith('127.')) return 'away';
  // A Recued that is busy takes a connection up a little later.
  for (const pause of [0, ...pauses]) { if (pause > 0) await wait(pause); if (socket.destroyed) break; const held = await (TELLS[platform]?.({ there, here, uid, known, ...more }) ?? 'unknown'); if (held !== 'not_yet') return held; }
  return 'not_yet';
};

/** Nothing was sent, and why: `stranger`, `unknown` or `not_yet`, as above. */
export class Withheld extends Error { constructor(why, port) { super(`${why} at port ${port}`); this.why = why; this.port = port; } }
/** The way to Recued, for a call and for a line that stays open. Every connection is looked at before it is used. `opened` is told of each one that
 *  is: from then on something may have been sent. */
export const makeWay = ({ opened = () => {}, ...who } = {}) => {
  const connect = buildConnector({}), known = {};
  return new Agent({ connect: (to, done) => connect(to, (error, socket) => {
    if (error) { done(error, null); return; }
    const port = Number(to.port) || 80, held = to.protocol === 'https:' ? Promise.resolve('away') : heldBy(socket, { ...who, known }).catch(() => 'unknown');
    void held.then((by) => { if (by === 'ours' || by === 'away') { opened(); done(null, socket); } else { socket.destroy(); done(new Withheld(by, port), null); } });
  }) });
};
