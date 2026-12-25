/** Caddy, for a customers' page that has a name of its own: a program of The Caddy Authors (https://caddyserver.com), under the Apache License 2.0. It gets the certificate for
 *  that name from Let's Encrypt, so that nobody on the way can read what passes, and leads whoever comes to the name to the customers' door and nowhere else. It hears only this
 *  computer: the app itself takes customers in, and passes them on to it (`entrance.mjs`).
 *
 *  The app brings it when the owner wants it: from its makers, in the one version whose sums stand here, and nothing of it runs before they are right. It lies beside
 *  the settings with its license, writes nowhere else, and runs only as long as the app does (`beside.mjs`). */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gunzip, inflateRaw } from 'node:zlib';
import { lastingNode, makeLog } from './by-itself.mjs';
import { writePrivately } from './config.mjs';
import { makeEntrance } from './entrance.mjs';
import { freeFrom } from './network.mjs';
import { OwnerError } from './owner.mjs';

/** The version the app knows. For each kind of computer: the file its makers have for it, how long that is, and its SHA-256. Another version needs all of them anew. */
export const CADDY = {
  version: '2.11.9', from: 'https://github.com/caddyserver/caddy/releases/download', authority: 'https://acme-v02.api.letsencrypt.org/directory',
  files: {
    'darwin-arm64': ['mac_arm64.tar.gz', 17_162_425, 'd075afc620376679a77b453399bf7ada264cab3280b2833e4ed1372abc0c1c13'],
    'darwin-x64': ['mac_amd64.tar.gz', 18_468_908, '22af256a2cc45606f6bfa8786cd89130529331319665926f4e972234a658fb30'],
    'win32-arm64': ['windows_arm64.zip', 16_424_551, 'bdf5fa34e7f3646ee04f59634d66cbcbfa39516f08108d8661ff3ceb3913a0c7'],
    'win32-x64': ['windows_amd64.zip', 18_384_117, 'ad93112d335ee687100c4c9f11bced16ca590377976b7fe7883882b9e797e472'],
    'linux-arm': ['linux_armv7.tar.gz', 17_089_286, '8c191dd2688c30dbe19793a0a3f532ede64547c5a70a47eebf7d8ab43a4d7514'],
    'linux-arm64': ['linux_arm64.tar.gz', 16_342_262, '5e377cff994fc9362a6fcf695c53f226cfca3a3ef85bd3a3687cf252d6310165'],
    'linux-x64': ['linux_amd64.tar.gz', 18_020_988, '5b8cb7faf8726a2028ad96a66e54e6e81e8f361bc6175e5d22bbd997cc5177fb'],
  },
};
const BESIDE = join(dirname(fileURLToPath(import.meta.url)), 'beside.mjs'), VERSION = /^\d+(\.\d+)+$/;
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** What is in a `.tar.gz` or a `.zip`, by name. It reads only files whose sum was right, so only what its makers really pack. */
export const unpacked = async (bytes, name) => {
  const found = new Map();
  if (name.endsWith('.zip')) {
    // A zip has its list at the end, and in front of each file once more how long its name is there.
    for (let at = bytes.readUInt32LE(bytes.lastIndexOf('PK\x05\x06', undefined, 'latin1') + 16); bytes.readUInt32LE(at) === 0x02014b50;) {
      const kind = bytes.readUInt16LE(at + 10), size = bytes.readUInt32LE(at + 20), [called, extra, note] = [28, 30, 32].map((each) => bytes.readUInt16LE(at + each)), from = bytes.readUInt32LE(at + 42);
      const start = from + 30 + bytes.readUInt16LE(from + 26) + bytes.readUInt16LE(from + 28), packed = bytes.subarray(start, start + size);
      found.set(bytes.toString('utf8', at + 46, at + 46 + called), kind === 0 ? packed : await promisify(inflateRaw)(packed)); at += 46 + called + extra + note;
    }
    return found;
  }
  const all = await promisify(gunzip)(bytes);
  for (let at = 0; all[at] > 0;) {
    const size = Number.parseInt(all.toString('latin1', at + 124, at + 136), 8), start = at + 512;
    found.set(all.toString('utf8', at, at + 100).replace(/\0.*$/s, ''), all.subarray(start, start + size)); at = start + 512 * Math.ceil(size / 512);
  }
  return found;
};

/** Why Let's Encrypt gave no certificate. It tries the name from the internet first, so this is also why customers would not get in. */
const refusal = (said) => {
  const [, kind, says] = /urn:ietf:params:acme:error:(\w+) - (.*)$/s.exec(said) ?? []; if (kind === undefined) return new OwnerError('authority_silent', said);
  if (kind === 'connection' || /connect|timeout/i.test(says)) return new OwnerError('not_let_in', says);
  return new OwnerError({ dns: 'name_nowhere', unauthorized: 'other_there', tls: 'other_there', caa: 'name_forbids', rateLimited: 'too_often' }[kind] ?? 'no_certificate', says);
};

/** `folder`: where the settings are. `caddy`, `command`, `trusts`, `get`, `free` and `entrance` take the place of the real one, its authority, its makers and this computer's ports in a test. */
export const makeCaddy = ({ folder, caddy = CADDY, command, trusts, get = fetch, free = freeFrom, entrance = makeEntrance(), platform = process.platform, arch = process.arch, env = process.env, quiet = 30_000, steady = 60_000, pauses = [1000, 5000, 30_000, 60_000], log = () => {} }) => {
  const base = join(folder, 'caddy'), file = caddy.files[`${platform}-${arch}`], called = platform === 'win32' ? 'caddy.exe' : 'caddy', settings = join(base, 'caddy.json'), keep = makeLog(join(base, 'caddy.log'));
  const folderOf = (version) => join(base, version), licenseOf = (version) => join(folderOf(version), 'LICENSE'), isWhole = (version) => existsSync(licenseOf(version)) && existsSync(join(folderOf(version), called));
  const others = () => { try { return readdirSync(base).filter((name) => VERSION.test(name) && name !== caddy.version); } catch { return []; } };
  /** The one to run: the version the app knows, or the one before it until that is here. */
  const version = () => [caddy.version, ...others().sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))].find(isWhole);

  /** Brings it here, if it is not. `says` hears how much of it has come, from 0 to 1. What broke off goes on from where it was. */
  const bring = async (says = () => {}, signal) => {
    if (isWhole(caddy.version)) return; if (file === undefined) throw new OwnerError('no_caddy');
    const [name, size, sum] = file; let parts = [], have = 0;
    for (let i = 0; have < size; i += 1) {
      const silent = new AbortController(), late = setTimeout(() => silent.abort(new Error('Nothing more came.')), quiet);
      try {
        const reply = await get(`${caddy.from}/v${caddy.version}/caddy_${caddy.version}_${name}`, { headers: have > 0 ? { range: `bytes=${have}-` } : {}, signal: AbortSignal.any([silent.signal, ...(signal ? [signal] : [])]) });
        if (!reply.ok) throw new Error(`It answered ${reply.status}.`); if (reply.status !== 206) { parts = []; have = 0; }
        for await (const part of reply.body) { late.refresh(); parts.push(part); have += part.length; says(Math.min(1, have / size)); if (have > size) break; }
        if (have < size) throw new Error('It ended early.');
      } catch (error) { if (i === 3 || signal?.aborted) throw new OwnerError('caddy_fetch', error.cause?.message ?? error.message); await wait(pauses[0] * (i + 1)); } finally { clearTimeout(late); }
    }
    const packed = Buffer.concat(parts); if (createHash('sha256').update(packed).digest('hex') !== sum) throw new OwnerError('caddy_other');
    const files = await unpacked(packed, name), into = folderOf(caddy.version); rmSync(into, { recursive: true, force: true }); mkdirSync(into, { recursive: true, mode: 0o700 });
    // The license comes last: where it lies, all of it is there.
    writeFileSync(join(into, called), files.get(called), { mode: 0o755, flush: true }); writeFileSync(licenseOf(caddy.version), files.get('LICENSE'), { flush: true });
  };

  /** `name` leads to `port`. Customers are passed on to it at the port `at` of this computer, and so is the authority, which tries the name at the very port that customers come to. */
  const written = ({ name, port }, at) => ({
    admin: { disabled: true, config: { persist: false } }, logging: { logs: { default: { level: 'INFO', encoder: { format: 'json' } } } }, storage: { module: 'file_system', root: join(base, 'data') },
    apps: {
      http: { https_port: at, grace_period: '3s', servers: { customers: { listen: [`127.0.0.1:${at}`], protocols: ['h1', 'h2'], automatic_https: { disable_redirects: true }, listener_wrappers: [{ wrapper: 'proxy_protocol', timeout: '5s', allow: ['127.0.0.1/32'] }, { wrapper: 'tls' }],
        routes: [{ match: [{ host: [name] }], handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: `127.0.0.1:${port}` }] }], terminal: true }] } } },
      tls: { automation: { policies: [{ subjects: [name], issuers: [{ module: 'acme', ca: caddy.authority, challenges: { http: { disabled: true }, bind_host: '127.0.0.1' }, ...(trusts ? { trusted_roots_pem_files: [trusts] } : {}) }] }] } },
    },
  });

  /** Whether it is to run, and how often somebody has ended it. What it runs with, and the port it has. What runs, and what is wrong. */
  let wanted = false, turn = 0, its, inside, running = null, again, tries = 0, trouble, refused;
  const run = (over) => new Promise((up, fail) => {
    // It gets nothing of what the app was started with but what a program needs to run, and has no other place to write to.
    const around = Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR'].filter((name) => env[name]).map((name) => [name, env[name]])), began = Date.now();
    const child = spawn(lastingNode(), [BESIDE, ...(command ?? [join(folderOf(version()), called)]), 'run', '--config', settings], { env: { ...around, HOME: base, USERPROFILE: base, XDG_DATA_HOME: base, XDG_CONFIG_HOME: base }, stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    let last = ''; const one = { child, gone: new Promise((done) => { child.once('close', done); child.once('error', done); }) }; running = one; child.stdin.on('error', () => undefined); child.once('error', (error) => { last = error.message; });
    createInterface({ input: child.stderr }).on('line', (line) => {
      keep(line); let said; try { said = JSON.parse(line); } catch { last = line; return; }
      if (said.level === 'error' || said.level === 'fatal') last = said.error ?? said.msg; if (said.msg === 'serving initial configuration') { trouble = undefined; up(); }
      if (!/^tls\.(obtain|renew)$/.test(said.logger)) return;
      if (said.msg === 'could not get certificate from issuer') { refused = refusal(said.error); log(`Caddy got no certificate: ${said.error}`); } else if (/^certificate (obtained|renewed) successfully$/.test(said.msg)) refused = undefined;
    });
    void one.gone.then(() => { if (running === one) running = null; const why = new OwnerError('caddy_ended', last || undefined); fail(why); over(why, Date.now() - began > steady); });
  });
  const launch = async () => {
    const mine = turn, isOn = () => wanted && turn === mine;
    /** It did not come, or broke off. One that had run for a while is started again at once, and one that does not come at all less and less often. */
    const over = (why, ran = false) => {
      if (!isOn()) return; if (ran) tries = 0; trouble = why;
      // Where all of it is being ended at once, Caddy may go first, and then there is nothing to tell.
      again = setTimeout(() => { log(`${why.why === 'caddy_ended' ? 'Caddy ended, and is started again' : 'Nobody can come in, which is tried again'}: ${why.message}`); void launch().catch(() => undefined); }, pauses[Math.min(tries, pauses.length - 1)]); tries += 1;
    };
    // Only the app has to know this port, so each time it is one that is free.
    const at = await free(8990); if (!isOn()) throw new OwnerError('stopped'); inside = at;
    try { writePrivately(settings, `${JSON.stringify(written(its, at), null, 2)}\n`); await entrance.open({ ...its, to: () => inside }); } catch (error) { if (isOn()) await entrance.close(); over(error); throw error; }
    if (!isOn()) throw new OwnerError('stopped'); await run(over);
  };
  const stop = async () => {
    wanted = false; turn += 1; clearTimeout(again); trouble = undefined; refused = undefined; const one = running;
    const ended = async () => { if (one === null) return; let late; one.child.stdin.end(); await Promise.race([one.gone, new Promise((done) => { late = setTimeout(done, 8000); })]); clearTimeout(late); };
    // Who is being answered now still gets the rest, for as long as Caddy waits for that.
    await entrance.close(ended());
  };
  return {
    /** Whether its makers have one for this kind of computer, and what the page says about it. */
    can: file !== undefined, about: { version: caddy.version, size: file?.[1] }, isHere: () => version() !== undefined, isNewest: () => isWhole(caddy.version), bring, stop,
    /** Starts it, also in the place of one that runs. It takes customers in once this comes back. One that did not start is tried again until it is stopped. */
    start: async (one) => { const over = stop(), mine = turn; await over; if (turn !== mine) throw new OwnerError('stopped'); its = one; wanted = true; tries = 0; await launch(); },
    /** Waits until it has the certificate, as `has` finds out. Let's Encrypt takes only a few tries in an hour, so its first no is the last word, and the next try is the owner's. */
    certified: async (has, ms = 120_000) => { for (const until = Date.now() + ms; Date.now() < until; await wait(300)) { if (await has()) return; if (!wanted) throw new OwnerError('stopped'); if (refused) throw refused; if (trouble) throw trouble; } throw new OwnerError('certificate_late'); },
    /** What is wrong with it now, or nothing. */
    trouble: () => trouble ?? refused,
    /** Takes away the versions before this one. One that this computer still holds on to stays until the next time. */
    tidy: () => { for (const name of others()) try { rmSync(folderOf(name), { recursive: true, force: true }); } catch { /* as above */ } },
  };
};
