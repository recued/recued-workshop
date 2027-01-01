/** Fresh installs only. Use the stable release's signed inventory and its
 * embedded Minisign signatures. No shell, external verifier or install script.
 * The caller owns a new, private staging directory and removes it on failure. */
import { createHash, createPublicKey, verify } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import pkg from '../../package.json' with { type: 'json' };

// Same public release key as Recued's platform installers. This is independent
// of the OS code signing certificate used to distribute a desktop application.
const RELEASE_KEY = 'RWTil936tuWhcHNYDf4Ras3oygZ3YYRo1VNcslibSfACY9e6piKLxf8v';
const BASE = 'https://releases.recued.com';
export const MIN_SEQUENCE = 64; // The stable 27.1.1 release known to this Workshop.
const MB = 1024 * 1024;
const requireValid = (ok) => { if (!ok) throw new Error('integrity'); };
const decode = (text) => {
  requireValid(typeof text === 'string');
  const bytes = Buffer.from(text, 'base64');
  requireValid(bytes.toString('base64') === text);
  return bytes;
};

// Recued publishes prehashed (ED) Minisign signatures. The second signature
// authenticates the exact filename and version, or the manifest sequence.
const checkSignature = (publicKey, signature, digest) => {
  const key = decode(publicKey);
  requireValid(key.length === 42 && key.toString('latin1', 0, 2) === 'Ed' && typeof signature === 'string');
  const lines = signature.trimEnd().split(/\r?\n/);
  requireValid(lines.length === 4 && lines[0].startsWith('untrusted comment: ') && lines[2].startsWith('trusted comment: '));
  const packet = decode(lines[1]), note = lines[2].slice('trusted comment: '.length), proof = decode(lines[3]);
  requireValid(packet.length === 74 && packet.toString('latin1', 0, 2) === 'ED' && proof.length === 64 &&
    packet.subarray(2, 10).equals(key.subarray(2, 10)));
  const signer = createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: key.subarray(10).toString('base64url') } });
  const sig = packet.subarray(10);
  requireValid(verify(null, digest, signer, sig) && verify(null, Buffer.concat([sig, Buffer.from(note)]), signer, proof));
  return note;
};

const parse = (bytes) => {
  try { return JSON.parse(bytes.toString('utf8')); } catch { throw new Error('integrity'); }
};
const unpack = async (folder, path, version) => {
  const bundle = parse(await readFile(path));
  requireValid(bundle?.schema === 1 && bundle.version === version && Array.isArray(bundle.files) && bundle.files.length <= 10000);
  const files = new Set();
  for (const entry of bundle.files) {
    const name = entry?.path;
    requireValid(typeof name === 'string' && name.length <= 512 && name.split('/').every((part) =>
      /^[A-Za-z0-9_.@+-]+$/.test(part) && !part.endsWith('.') && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)));
    const data = decode(entry.base64);
    requireValid(!files.has(name.toLowerCase()) && entry.sha256 === createHash('sha256').update(data).digest('hex'));
    files.add(name.toLowerCase());
    const dest = join(folder, 'webclient', name);
    await mkdir(dirname(dest), { recursive: true, mode: 0o700 });
    await writeFile(dest, data, { flag: 'wx', mode: 0o600 });
  }
  requireValid(files.has('webclient-bundle-manifest.json') && files.has('index.html'));
  await unlink(path);
};

export const stageRelease = async (folder, target, { get = fetch, now = Date.now, publicKey = RELEASE_KEY,
  progress = () => {}, signal = new AbortController().signal } = {}) => {
  const download = async (url, limit, file, step) => {
    const timed = AbortSignal.any([signal, AbortSignal.timeout(file ? 600_000 : 30_000)]);
    const response = await get(url, { redirect: 'error', signal: timed, headers: { 'user-agent': 'recued-workshop/' + pkg.version } });
    if (response.status !== 200 || !response.body) throw new Error('download');
    const size = Number(response.headers.get('content-length')) || 0;
    if (size > limit) { await response.body.cancel(); throw new Error('integrity'); }
    let received = 0;
    const hash = createHash('sha256'), digest = createHash('blake2b512');
    async function* chunks() {
      for await (const chunk of response.body) {
        received += chunk.length;
        requireValid(received <= limit);
        hash.update(chunk); digest.update(chunk);
        if (file) progress({ step, received, size });
        yield chunk;
      }
      requireValid(received > 0);
    }
    if (!file) {
      const body = [];
      for await (const bytes of chunks()) body.push(bytes);
      return Buffer.concat(body);
    }
    await pipeline(chunks(), createWriteStream(file, { flags: 'wx', mode: 0o600 }), { signal: timed });
    return { hash: hash.digest('hex'), digest: digest.digest() };
  };
  progress({ step: 'manifest' });
  const url = BASE + '/stable/manifest.json';
  const bytes = await download(url, MB);
  const signature = await download(url + '.minisig', 4096);
  const note = checkSignature(publicKey, signature.toString('utf8'), createHash('blake2b512').update(bytes).digest());
  const manifest = parse(bytes), stable = manifest?.channels?.stable, version = stable?.version;
  requireValid(manifest?.schema_version === 1 && Number.isSafeInteger(manifest.sequence) && manifest.sequence >= MIN_SEQUENCE &&
    note === 'recued release manifest seq ' + manifest.sequence && Number.isSafeInteger(manifest.min_launcher_version) &&
    manifest.min_launcher_version >= 0 && manifest.min_launcher_version <= 2 && typeof manifest.expires_at === 'string' && Date.parse(manifest.expires_at) > now() &&
    typeof version === 'string' && /^\d{2}\.\d{1,2}\.\d{1,2}(?:\.\d+)?$/.test(version));
  const [year, month, day] = version.split('.').map(Number);
  requireValid(month >= 1 && month <= 12 && day >= 1 && day <= 31 && year * 10000 + month * 100 + day >= 261228);
  const exe = target.startsWith('windows-') ? 'recued.exe' : 'recued';
  const parts = [
    [target, exe === 'recued.exe' ? 'recued-' + target + '.exe' : 'recued-' + target, exe, 512, 'server'],
    ['lib-' + target, 'better_sqlite3-' + target + '.node', 'lib/better_sqlite3.node', 64, 'database'],
    ['webclient', 'webclient-' + version + '.bundle.json', 'webclient.json', 128, 'webclient'],
  ];
  await mkdir(join(folder, 'lib'), { mode: 0o700 });
  for (const [key, name, output, limit, step] of parts) {
    const item = stable.artifacts?.[key], dest = join(folder, output);
    requireValid(item?.url === BASE + '/artifacts/' + manifest.sequence + '/' + name && typeof item.sig === 'string');
    progress({ version, step, received: 0, size: 0 });
    const result = await download(item.url, limit * MB, dest, step);
    const type = step === 'webclient' ? 'webclient' : 'binary';
    requireValid(item.sha256 === result.hash && checkSignature(publicKey, item.sig, result.digest) === 'recued ' + type + ' ' + name + ' v' + version);
  }
  progress({ step: 'verify', received: 0, size: 0 });
  await unpack(folder, join(folder, 'webclient.json'), version);
  await writeFile(join(folder, '.release-sequence'), String(manifest.sequence) + '\n', { flag: 'wx', mode: 0o600 });
  signal.throwIfAborted();
  await chmod(join(folder, exe), 0o700);
  return version;
};
