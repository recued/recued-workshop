/** Local setup only. One movable folder, with an authenticated index and
 * streamed, independently authenticated files. No caller supplies a path. */
import { createCipheriv, createDecipheriv, randomBytes, randomUUID, scrypt } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { DEFAULTS } from './config.mjs';
import { OwnerError } from './owner.mjs';
import { hashOf } from './secrets.mjs';

const derive = promisify(scrypt);
const deny = (say) => { throw new OwnerError('said', say); };
const ensure = (ok) => { if (!ok) deny('The backup is incomplete or cannot be opened. Check the passphrase and copy the entire folder.'); };
const privateDir = { mode: 0o700, recursive: true };
const exclusive = { mode: 0o600, flag: 'wx' };
const nameOf = /^\d{13}-[0-9a-f]{16}\.workshop$/;
const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const stat = async (path) => lstat(path).catch((e) => { if (e.code !== 'ENOENT') throw e; });
const journals = (config, kit) => {
  const id = (value) => hashOf(JSON.stringify([value, config.secret, config.recued]));
  return ['shifts-' + id(kit.id).slice(0, 24) + '.json', 'automations-' + id(kit.id).slice(0, 32) + '.json',
    'watch-' + id(kit.layout).slice(0, 24) + '.json'];
};
const permitted = (name, allowed) => allowed.includes(name) ||
  /^pictures\/(?:[a-zA-Z0-9_-]+\/){1,7}[a-z0-9-]+(?:\.small)?\.(jpg|mov|webm|mp4|pdf)$/.test(name) ||
  /^photo-matches\/(?:cleanup|[\w-]+\/[\w-]+\/[\w-]+)\.json$/.test(name);
const names = (config, kit) => [...journals(config, kit), 'logo.svg', 'logo.jpg', 'logo.png', 'waiting.json', 'left.json', 'pictures.txt'];
const pick = (config) => Object.fromEntries(['secret', 'industry', 'recued', 'board_key', 'page_key', 'contracts', 'people', 'team',
  'startPlan', 'photo_setup', 'extras', 'halfway'].filter((key) => Object.hasOwn(config, key)).map((key) => [key, config[key]]));
const cipher = (key, iv, name, tag) => {
  const stream = (tag ? createDecipheriv : createCipheriv)('aes-256-gcm', key, iv, { authTagLength: 16 });
  stream.setAAD(Buffer.from('workshop-1/' + name));
  if (tag) stream.setAuthTag(tag);
  return stream;
};
const keyOf = (password, salt) => derive(password, salt, 32, { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
const dataFile = (dir, i) => join(dir, i + '.dat');
const regular = async (path) => { const found = await lstat(path); ensure(found.isFile()); return found; };

async function inventory(folder, config, kit) {
  const allowed = names(config, kit), files = [];
  const visit = async (path, name, optional = false) => {
    const found = await stat(path);
    if (!found && optional) return;
    if (found?.isDirectory() && !allowed.includes(name)) {
      for (const child of (await readdir(path)).sort()) {
        if (child.startsWith('.') || child.endsWith('.new')) continue;
        await visit(join(path, child), name + '/' + child);
      }
    } else {
      if (!found?.isFile() || !permitted(name, allowed)) deny('Check the Workshop storage folders. Move unrelated files and shortcuts out before making a backup.');
      files.push({ name, path, size: found.size, modified: found.mtimeMs });
    }
  };
  for (const name of allowed) await visit(join(folder, name), name, true);
  await visit(join(folder, 'photo-matches'), 'photo-matches', true);
  if (config.pictures) await visit(config.pictures, 'pictures');
  return files;
}

async function create(folder, root, config, kit, password, at) {
  const name = at + '-' + randomBytes(8).toString('hex') + '.workshop';
  const salt = randomBytes(16), key = await keyOf(password, salt);
  const list = await inventory(folder, config, kit);
  const dir = await mkdtemp(join(root, '.writing-'));
  try {
    const files = [];
    for (const [i, entry] of list.entries()) {
      const iv = randomBytes(12), stream = cipher(key, iv, entry.name);
      await pipeline(createReadStream(entry.path), stream, createWriteStream(dataFile(dir, i), { flags: 'wx', mode: 0o600, flush: true }));
      files.push({ name: entry.name, size: entry.size, iv: iv.toString('hex'), tag: stream.getAuthTag().toString('hex') });
    }
    if (JSON.stringify(list) !== JSON.stringify(await inventory(folder, config, kit)))
      deny('The files changed during backup. Pause imports and staff updates, then try again.');
    const iv = randomBytes(12), stream = cipher(key, iv, 'index');
    const payload = stream.update(JSON.stringify({ version: 1, at, config: pick(config), files }));
    const end = stream.final();
    await writeFile(join(dir, 'index'), Buffer.concat([salt, iv, stream.getAuthTag(), payload, end]), { ...exclusive, flush: true });
    await rename(dir, join(root, name));
    return { file: name, count: files.length };
  } finally { key.fill(0); await rm(dir, { force: true, recursive: true }); }
}

async function inspect(root, name, password, kits, target, expected) {
  ensure(typeof name === 'string' && nameOf.test(name));
  const dir = join(root, name), path = join(dir, 'index');
  ensure((await lstat(dir)).isDirectory() && (await regular(path)).size <= 128 * 1024 * 1024);
  const bytes = await readFile(path), fingerprint = hashOf(bytes);
  if (target) ensure(expected === fingerprint);
  const key = await keyOf(password, bytes.subarray(0, 16));
  try {
    const stream = cipher(key, bytes.subarray(16, 28), 'index', bytes.subarray(28, 44));
    const { version, at, config, files } = JSON.parse(Buffer.concat([stream.update(bytes.subarray(44)), stream.final()]));
    const kit = kits.find((k) => k.id === config.industry);
    ensure(version === 1 && kit && at === Number(name.slice(0, 13)) && typeof config.secret === 'string' && config.secret.length >= 40 &&
      ['http:', 'https:'].includes(new URL(config.recued).protocol) && Array.isArray(files));
    const allowed = names(config, kit), seen = new Set();
    let size = 0;
    for (const [i, entry] of files.entries()) {
      const { name, iv, tag } = entry;
      ensure(typeof name === 'string' && permitted(name, allowed) && !seen.has(name.toLowerCase()));
      seen.add(name.toLowerCase());
      const from = dataFile(dir, i);
      ensure((await regular(from)).size === entry.size);
      size += entry.size;
      const decode = cipher(key, Buffer.from(iv, 'hex'), name, Buffer.from(tag, 'hex'));
      if (target) await mkdir(dirname(join(target, name)), privateDir);
      await pipeline(createReadStream(from), decode, target ? createWriteStream(join(target, name), { flags: 'wx', mode: 0o600, flush: true })
        : new Writable({ write(_chunk, _encoding, next) { next(); } }));
    }
    return { config: pick(config), files, summary: { fingerprint, at, app: kit.name, recued: new URL(config.recued).origin, size,
      count: files.length, people: config.people?.length || 0, media: files.filter((r) => r.name.startsWith('pictures/')).length } };
  } finally { key.fill(0); }
}

async function restore({ file, folder, settings, root, kits, ports, begin }, body, preview) {
  const fresh = !settings.current;
  if (!preview || preview.file !== body.file || preview.fingerprint !== body.confirmed || preview.fresh !== fresh)
    deny('Preview this backup again before restoring.');
  const target = await mkdtemp(join(folder, 'restored-')), created = [];
  try {
    const { config, files } = await inspect(root, body.file, body.password, kits, target, preview.fingerprint);
    const pictures = join(target, 'pictures');
    await mkdir(pictures, privateDir);
    const active = { ...DEFAULTS, ...config, pictures, staff_url: 'http://127.0.0.1:' + ports.staff,
      staff_listen: { host: '127.0.0.1', port: ports.staff }, customer_listen: { host: '127.0.0.1', port: ports.customer } };
    for (const { name } of files) {
      if (name === 'pictures.txt') {
        const lines = (await readFile(join(target, name), 'utf8')).split('\n').filter(Boolean);
        ensure(lines.every((line) => /^[\w-]+\/[a-z0-9-]+ [^\s]* (photo|video|paper)$/.test(line)));
      }
      if (!/^(shifts-|automations-|watch-)/.test(name)) continue;
      const path = join(target, name), value = await json(path);
      if (name.startsWith('watch-')) value.on = false;
      else for (const scope of name.startsWith('shifts-') ? Object.values(value) : [value]) {
        delete scope.passes;
        for (const rule of scope.rules) rule.on = false;
      }
      await writeFile(path, JSON.stringify(value), { flush: true });
    }
    const saved = join(target, 'config.json');
    await writeFile(saved, JSON.stringify(active, null, 2), { ...exclusive, flush: true });
    if (fresh) {
      // Only a blank setup may start the copy. Never replace local files.
      for (const name of [...new Set(files.map((entry) => entry.name.split('/')[0])), 'config.json']) {
        if (name === 'pictures') continue;
        const to = name === 'config.json' ? file : join(folder, name);
        if (await stat(to)) deny('Existing Workshop files were found. Use a new setup folder.');
        if (name === 'photo-matches') {
          await mkdir(to, { mode: 0o700 });
          created.push(to);
          for (const child of await readdir(join(target, name))) await rename(join(target, name, child), join(to, child));
        } else {
          await copyFile(join(target, name), to, constants.COPYFILE_EXCL);
          created.push(to);
          await rm(join(target, name));
        }
      }
      await begin(active);
    }
    return { installed: fresh, location: fresh ? file : saved };
  } catch (error) {
    for (const path of created.reverse()) await rm(path, { force: true, recursive: true });
    await rm(target, { force: true, recursive: true });
    throw error;
  }
}

export function maintenance(options) {
  const { settings, file, kits, now = Date.now, connected, attached } = options;
  const folder = dirname(file), root = join(folder, 'backups');
  const list = async () => {
    await mkdir(root, privateDir);
    ensure((await lstat(root)).isDirectory());
    return (await readdir(root, { withFileTypes: true })).filter((e) => e.isDirectory() && nameOf.test(e.name)).map((e) => e.name).sort().reverse();
  };
  return async (one, body) => {
    const config = settings.current, kit = kits.find((k) => k.id === config?.industry), at = now();
    try {
      const backups = await list();
      if (body.action === 'health') {
        const warnings = [];
        const recentBackup = backups.length > 0 && at - Number(backups[0].slice(0, 13)) <= 7 * 86400000;
        if (config && kit) {
          const { status, automation } = connected();
          if (status !== 'ok') warnings.push('Check the Recued connection and app access.');
          if (!recentBackup) warnings.push('Make a new Workshop backup. No recent copy was found here.');
          if (config.pictures && !(await stat(config.pictures))?.isDirectory()) warnings.push('Check access to the pictures folder.');
          if (kit.operations?.camera && (attached || config.camera_folder) && !(await stat(attached || config.camera_folder))?.isDirectory())
            warnings.push('Reconnect the attached import folder.');
          if (automation?.problem) warnings.push('The last automation check failed.');
          for (const name of journals(config, kit)) {
            const path = join(folder, name);
            if (!await stat(path)) continue;
            try {
              const book = await json(path);
              if (name.startsWith('watch-')) {
                if (book.issue || (book.on && (!config.import_key || book.contract !== config.contracts?.imports)))
                  warnings.push('Check background import access and the last scan.');
                if (book.pending) warnings.push('A background scan is unfinished.');
              } else {
                for (const scope of name.startsWith('shifts-') ? Object.values(book) : [book]) {
                  const active = scope.rules.filter((r) => r.on);
                  const checked = scope.checked || automation?.checked;
                  if (scope.issue || active.some((r) => r.error || r.issue || !config.automation_key || r.on !== config.contracts?.automation ||
                    Object.values(r.seen || {}).some((item) => item.issue && item.status !== 'done')))
                    warnings.push('Review automation access, failed rules and pending actions.');
                  if (active.length && (!checked || at - checked > 300000)) warnings.push('Active rules have no recent successful check.');
                }
              }
            } catch { warnings.push('A local work file could not be read. Check storage before restarting.'); }
          }
        }
        return { root, backups, recentBackup, warnings: [...new Set(warnings)] };
      }
      if (typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 512)
        deny('Choose a passphrase of 12 to 512 characters.');
      if (body.action === 'create' && kit) return await create(folder, root, config, kit, body.password, at);
      if (body.action === 'preview') {
        one.preview = null;
        const { summary } = await inspect(root, body.file, body.password, kits);
        one.preview = { file: body.file, fingerprint: summary.fingerprint, fresh: !config };
        return { summary };
      }
      if (body.action === 'restore') {
        const preview = one.preview;
        one.preview = null;
        return await restore({ ...options, folder, root }, body, preview);
      }
      deny('Choose an available backup action.');
    } catch (error) {
      if (error instanceof OwnerError) throw error;
      deny('Could not finish. Check the passphrase, free space and files, then try again.');
    }
  };
}
