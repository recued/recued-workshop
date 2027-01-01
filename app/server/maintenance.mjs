import { serviceMenu } from '../../shared/sample/menu.js';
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
import { DEFAULTS, writePrivately } from './config.mjs';
import { blueprint } from '../../shared/sample/blueprint.js';
import { documentBook } from './documents.mjs';
import { registerFile, retireReviews, verifyRegister } from './document-register.mjs';
import { pricingBook } from './pricing.mjs';
import { resultsBook } from './marketing-results.mjs';
import { companyOf } from './company.mjs';
import { workshop, makeUpdates } from './updates.mjs';
import { openingList } from './setup-progress.mjs';
import { OwnerError } from './owner.mjs';
import { hashOf } from './secrets.mjs';

const derive = promisify(scrypt);
const deny = (say) => { throw new OwnerError('said', say); };
const ensure = (ok) => { if (!ok) deny('The backup is incomplete or cannot be opened. Check the passphrase and copy the entire folder.'); };
const privateDir = { mode: 0o700, recursive: true };
const exclusive = { mode: 0o600, flag: 'wx' };
const nameOf = /^\d{13}-[0-9a-f]{16}\.workshop$/;
const DAY = 86400000;
const periods = [1, 7, 30];
const digest = (value) => hashOf(JSON.stringify(value));
const installation = (config) => digest([config.industry, config.recued, config.secret]);
const snapshot = (config, files) => digest([pick(config), files]);
const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const stat = async (path) => lstat(path).catch((e) => { if (e.code !== 'ENOENT') throw e; });
const journals = (config, kit) => {
  const id = (value) => hashOf(JSON.stringify([value, config.secret, config.recued]));
  return ['shifts-' + id(kit.id).slice(0, 24) + '.json', 'automations-' + id(kit.id).slice(0, 32) + '.json',
    'watch-' + id(kit.layout).slice(0, 24) + '.json'];
};

// Summarise the journals the workers already write. No titles, messages,
// assignments, record references, folder paths or receipts leave the app.
async function background(folder, config, kit, at, automation, warnings) {
  const state = { total: 0, enabled: 0, review: 0, pending: 0, failed: 0, problems: 0 };
  const paused = !!config.automation_paused;
  if (kit.operations?.camera) state.watch = { running: false };
  if (config.automation_key && automation?.problem && !paused) {
    state.problem = true;
    warnings.push('The last automation check failed.');
  }
  for (const name of journals(config, kit)) {
    const path = join(folder, name);
    if (!await stat(path)) continue;
    try {
      await regular(path);
      const book = await json(path);
      if (name.startsWith('watch-')) {
        const running = !!(book.on && config.import_key && book.contract && book.contract === config.contracts?.imports);
        const problem = !!(book.issue || (book.on && !running));
        if (problem) warnings.push('Check background import access and the last scan.');
        if (book.pending) warnings.push('A background scan is unfinished.');
        state.watch = { running, problem, pending: !!book.pending, scan: !!book.scan,
          added: Number.isSafeInteger(book.added) ? book.added : 0, checked: Number.isFinite(book.checked) ? book.checked : undefined };
        continue;
      }
      const shifts = name.startsWith('shifts-');
      for (const scope of shifts ? Object.values(book) : [book]) {
        state.total += scope.rules.length;
        const active = scope.rules.filter(r => r.on && config.automation_key && r.on === config.contracts?.automation);
        if (!active.length) continue;
        state.enabled += active.length;
        const checked = shifts ? scope.checked : automation?.checked;
        if (Number.isFinite(checked) && checked > 0 && checked <= at)
          state.checked = Math.min(state.checked ?? checked, checked);
        if (!paused && (!Number.isFinite(checked) || checked > at || at - checked > 300000)) state.stale = true;
        if (scope.issue) state.problem = true;
        for (const r of active) {
          if (r.error || r.issue) state.problems++;
          for (const item of Object.values(r.seen ?? {})) {
            if (item.status === 'review') state.review++;
            else if (item.status === 'failed') state.failed++;
            else if (item.issue && !['done', 'ignored'].includes(item.status)) state.pending++;
          }
        }
      }
    } catch {
      state.unavailable = true;
      warnings.push('A local work file could not be read. Check storage before restarting.');
    }
  }
  if (state.problem || state.problems || state.failed || state.pending)
    warnings.push('Review automation access, failed rules and pending actions.');
  if (state.stale) warnings.push('Active rules have no recent successful check.');
  return state;
}
const permitted = (name, allowed) => allowed.includes(name) ||
  /^pictures\/(?:[a-zA-Z0-9_-]+\/){1,7}[a-z0-9-]+(?:\.small)?\.(jpg|mov|webm|mp4|pdf)$/.test(name) ||
  /^photo-matches\/(?:cleanup|[\w-]+\/[\w-]+\/[\w-]+)\.json$/.test(name);
const names = (config, kit) => [...journals(config, kit), 'logo.svg', 'logo.jpg', 'logo.png', 'waiting.json', 'left.json', 'pictures.txt',
  ...(config.documentRegister ? [registerFile(config)] : [])];
const pick = (config) => Object.fromEntries(['secret', 'industry', 'recued', 'board_key', 'page_key', 'contracts', 'people', 'team',
  'startPlan', 'photo_setup', 'setupChecklist', 'installedAt', 'sampleForm', 'sampleMenu', 'extras', 'halfway', 'company', 'pricing', 'documents', 'documentRegister', 'marketingResults'].filter((key) => Object.hasOwn(config, key)).map((key) => [key, config[key]]));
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
      files.push({ name, path, size: found.size, modified: found.mtimeMs, changed: found.ctimeMs });
    }
  };
  const required = registerFile(config);
  for (const name of allowed) await visit(join(folder, name), name, name !== required);
  await visit(join(folder, 'photo-matches'), 'photo-matches', true);
  if (config.pictures) await visit(config.pictures, 'pictures');
  return files;
}

async function create(folder, root, config, kit, password, at) {
  verifyRegister(folder, config);
  const name = at + '-' + randomBytes(8).toString('hex') + '.workshop';
  const list = await inventory(folder, config, kit);
  const source = snapshot(config, list);
  const salt = randomBytes(16), key = await keyOf(password, salt);
  const dir = await mkdtemp(join(root, '.writing-'));
  try {
    const files = [];
    for (const [i, entry] of list.entries()) {
      const iv = randomBytes(12), stream = cipher(key, iv, entry.name);
      await pipeline(createReadStream(entry.path), stream, createWriteStream(dataFile(dir, i), { flags: 'wx', mode: 0o600, flush: true }));
      files.push({ name: entry.name, size: entry.size, iv: iv.toString('hex'), tag: stream.getAuthTag().toString('hex') });
    }
    if (source !== snapshot(config, await inventory(folder, config, kit)))
      deny('The files changed during backup. Pause imports and staff updates, then try again.');
    const iv = randomBytes(12), stream = cipher(key, iv, 'index');
    const payload = stream.update(JSON.stringify({ version: 1, workshop, source, at, config: pick(config), files }));
    const end = stream.final();
    await writeFile(join(dir, 'index'), Buffer.concat([salt, iv, stream.getAuthTag(), payload, end]), { ...exclusive, flush: true });
    await rename(dir, join(root, name));
    return { file: name, count: files.length };
  } finally { key.fill(0); await rm(dir, { force: true, recursive: true }); }
}

// Keep a receipt for an actual read of every encrypted file. A date on
// a folder, a failed check or a backup of another business never qualifies.
const stamp = async (dir, count) => {
  ensure((await lstat(dir)).isDirectory());
  const names = (await readdir(dir)).filter((name) => name === 'index' || /^\d+\.dat$/.test(name));
  ensure(names.length === count + 1);
  const stats = [];
  for (const name of names.sort()) {
    const file = await regular(join(dir, name));
    stats.push([name, file.size, file.mtimeMs, file.ctimeMs]);
  }
  return digest(stats);
};

async function inspect(root, name, password, kits, target, expected) {
  ensure(typeof name === 'string' && nameOf.test(name));
  const dir = join(root, name), path = join(dir, 'index');
  ensure((await lstat(dir)).isDirectory() && (await regular(path)).size <= 128 * 1024 * 1024);
  const bytes = await readFile(path), fingerprint = hashOf(bytes);
  if (target) ensure(expected === fingerprint);
  const key = await keyOf(password, bytes.subarray(0, 16));
  try {
    const stream = cipher(key, bytes.subarray(16, 28), 'index', bytes.subarray(28, 44));
    const { version, at, config, files, source, workshop } = JSON.parse(Buffer.concat([stream.update(bytes.subarray(44)), stream.final()]));
    const kit = kits.find((k) => k.id === config.industry);
    ensure(version === 1 && kit && at === Number(name.slice(0, 13)) && typeof config.secret === 'string' && config.secret.length >= 40 &&
      ['http:', 'https:'].includes(new URL(config.recued).protocol) && Array.isArray(files));
    // A different computer needs its own opening checks.
    if (config.installedAt !== undefined) ensure(Number.isSafeInteger(config.installedAt) && config.installedAt > 0);
    if (config.sampleMenu !== undefined) config.sampleMenu = serviceMenu(config.sampleMenu);
    if (config.sampleForm !== undefined) config.sampleForm = blueprint(config.sampleForm);
    if (config.setupChecklist) config.setupChecklist = openingList(kit, config.setupChecklist);
    if (config.documents !== undefined) config.documents = documentBook(config.documents);
    if (config.pricing !== undefined) config.pricing = pricingBook(config.pricing);
    if (config.marketingResults !== undefined) config.marketingResults = resultsBook(config.marketingResults);
    if (config.company !== undefined) config.company = companyOf(config.company);
    const before = await stamp(dir, files.length);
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
    if (config.documentRegister !== undefined) {
      ensure(seen.has(registerFile(config)));
      if (target) verifyRegister(target, config);
    } else ensure(!config.documents?.some(entry => entry.versions.some(v => v.issuers?.length)));
    ensure(before === await stamp(dir, files.length));
    return { config: pick(config), files, source, stamp: before, summary: { fingerprint, at, workshop, app: kit.name, recued: new URL(config.recued).origin, size,
      count: files.length, people: config.people?.length || 0, media: files.filter((r) => r.name.startsWith('pictures/')).length } };
  } finally { key.fill(0); }
}

async function restore({ file, folder, settings, root, kits, ports, begin, now = Date.now }, body, preview) {
  const fresh = !settings.current;
  if (!preview || preview.file !== body.file || preview.fingerprint !== body.confirmed || preview.fresh !== fresh || preview.until <= now())
    deny('Preview this backup again before restoring.');
  const target = await mkdtemp(join(folder, 'restored-')), created = [];
  try {
    const { config, files } = await inspect(root, body.file, body.password, kits, target, preview.fingerprint);
    if (config.marketingResults) config.marketingResults.enabled = false;
    // Numbers might have been issued on the original computer after this copy.
    if (config.documentRegister) {
      config.documentRegister.paused = true;
      retireReviews(target, config, now());
    }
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
  const history = join(folder, 'protection.json');
  const saved = async (config) => {
    const id = installation(config);
    const previous = await json(history).catch(() => null);
    if (previous?.id === id && periods.includes(previous.days)) return previous;
    return { id, days: 7 };
  };
  const record = (value) => writePrivately(history, JSON.stringify(value));
  const verify = async (name, password, config) => {
    const checked = await inspect(root, name, password, kits);
    const { source, stamp, summary } = checked;
    const same = !!config && installation(config) === installation(checked.config);
    if (same && summary.at <= now()) {
      const state = await saved(config);
      if (!state.copy || !nameOf.test(state.copy.file) || state.copy.at <= summary.at || state.copy.at > now() ||
        state.copy.stamp !== await stamp(join(root, state.copy.file), state.copy.count).catch(() => null)) {
        state.copy = { file: name, count: summary.count, source, stamp, at: summary.at, verified: now() };
        record(state);
      }
    }
    return { ...summary, same };
  };
  const protection = async (config, kit, compare = false) => {
    const { days, copy } = await saved(config), status = { days };
    if (!copy || !nameOf.test(copy.file) || copy.at !== Number(copy.file.slice(0, 13)) || copy.at > now()) return status;
    if (copy.stamp !== await stamp(join(root, copy.file), copy.count).catch(() => null)) return { days, changed: true };
    const due = copy.at + days * DAY;
    const result = { days, file: copy.file, at: copy.at, verified: copy.verified, due, recent: now() < due };
    if (compare && now() - copy.at < DAY && copy.source && copy.source === snapshot(config, await inventory(folder, config, kit)))
      result.ready = true;
    return result;
  };
  const updates = makeUpdates({ ...options, folder, protection, now });
  const list = async (reportOnly) => {
    // A dashboard only needs the status of the last checked backup.
    // Don't create or enumerate folders across apps to draw an overview.
    if (reportOnly) {
      const folder = await stat(root);
      if (folder) ensure(folder.isDirectory());
      return [];
    }
    await mkdir(root, privateDir);
    ensure((await lstat(root)).isDirectory());
    return (await readdir(root, { withFileTypes: true })).filter((e) => e.isDirectory() && nameOf.test(e.name)).map((e) => e.name).sort().reverse();
  };
  const run = async (one, body) => {
    const config = settings.current, kit = kits.find((k) => k.id === config?.industry), at = now();
    try {
      if (kit && body.action === 'summary') {
        const { copy, days } = await saved(config);
        return { due: !copy || copy.at > at || at - copy.at >= days * DAY ||
          !nameOf.test(copy.file) || !(await stat(join(root, copy.file)))?.isDirectory(), update: updates.status(config) };
      }
      if (kit && one === null && body.action === 'background')
        return background(folder, config, kit, at, connected().automation, []);
      const backups = await list(one === null && body.action === 'health');
      if (body.action === 'reminder' && kit) {
        if (!periods.includes(body.days)) deny('Choose a reminder interval.');
        record({ ...await saved(config), days: body.days });
        return {};
      }
      if (kit && ['review', 'apply', 'follow', 'close-update'].includes(body.action)) return await updates.run(one, body, config, kit);
      if (body.action === 'health') {
        const warnings = [];
        let rules;
        const backup = kit && await protection(config, kit);
        const recentBackup = backup?.recent === true;
        if (config && kit) {
          const { status, automation } = connected();
          if (status !== 'ok') warnings.push('Check the Recued connection and app access.');
          if (backup.changed) warnings.push('The checked backup changed or is missing. Preview it again or make a fresh copy.');
          else if (!recentBackup) warnings.push('Make a new Workshop backup. No recent copy has been verified here.');
          if (config.pictures && !(await stat(config.pictures))?.isDirectory()) warnings.push('Check access to the pictures folder.');
          if (kit.operations?.camera && (attached || config.camera_folder) && !(await stat(attached || config.camera_folder))?.isDirectory())
            warnings.push('Reconnect the attached import folder.');
          rules = await background(folder, config, kit, at, automation, warnings);
        }
        return { root, backups, recentBackup, backup, workshop,
          ...(one === null && body.overview && rules && { rules: { ...rules, paused: !!config.automation_paused } }),
          update: kit && updates.status(config), warnings: [...new Set(warnings)] };
      }
      if (typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 512)
        deny('Choose a passphrase of 12 to 512 characters.');
      if (body.action === 'create' && kit) {
        const created = await create(folder, root, config, kit, body.password, at);
        const summary = await verify(created.file, body.password, config);
        return { ...created, summary };
      }
      if (body.action === 'preview') {
        one.preview = null;
        const summary = await verify(body.file, body.password, config);
        one.preview = { file: body.file, fingerprint: summary.fingerprint, fresh: !config, until: now() + 15 * 60_000 };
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
  // The shared server can restart only after every app has checked its
  // current files. No passphrase, path or file contents cross between apps.
  run.currentCopy = async () => {
    const config = settings.current, kit = kits.find(k => k.id === config?.industry);
    if (!kit) return null;
    await list(true);
    const copy = await protection(config, kit, true);
    return copy.ready ? copy.file : null;
  };
  run.backupStatus = async (compare = false) => {
    const config = settings.current, kit = kits.find(k => k.id === config?.industry);
    await list(true);
    const copy = await protection(config, kit, compare);
    return { copy, pending: !!updates.status(config)?.pending };
  };
  return run;
}
