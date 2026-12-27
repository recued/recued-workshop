/** Run one local face_recognition job at a time. The CLI sees only ids in this event's
 *  snapshot, never a path from a browser. Only suggestions go back into Records. */
import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, link, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';
import { isId } from './pictures.mjs';
import { makeCameraFolder } from './camera-folder.mjs';
import { hashOf } from './secrets.mjs';
import { helper as script, makeFaceRuntime } from './face-runtime.mjs';
import { makeSelfieChecks } from './selfies.mjs';

const error = (say) => ({ ok: false, why: 'scan', say });
const setup = 'Open setup on the Workshop computer and install local matching. For manual installation, run npm run setup:faces and restart Workshop.';
const retry = 'The local scan did not finish. Check the pictures and use Check again in Workshop setup, then retry.';
const incomplete = 'The scanner missed files or returned unreadable results. No suggestions were replaced.';

/** The CLI reports a line per match, unknown face or photo without faces. If a reference
 *  has several faces the CLI chooses the first. Discard every suggestion for that reference. */
export const readMatches = (plan, progress) => {
  const people = new Set(plan.people), photos = new Set(plan.photos);
  const excluded = new Set(), blank = new Set(), unknown = new Set(), found = new Map();
  let invalid = false;
  return {
    line: (line) => {
      const text = line.trim().replaceAll('\\', '/');
      if (!text) return;
      const warning = /^WARNING: (?:No faces|More than one face) found in known\/([a-z0-9-]+)\.jpg\./.exec(text);
      if (warning && people.has(warning[1])) { excluded.add(warning[1]); return; }
      const row = /^photos\/([a-z0-9-]+)\.jpg,([^,]+),([^,]+)$/.exec(text);
      if (!row || !photos.has(row[1])) { invalid = true; return; }
      const [, id, person, distance] = row;
      if (!found.has(id)) { found.set(id, new Set()); progress?.(found.size); }
      if (person === 'unknown_person') unknown.add(id);
      else if (person === 'no_persons_found') blank.add(id);
      else if (people.has(person) && Number(distance) >= 0 && Number(distance) <= 0.45) found.get(id).add(person);
      else invalid = true;
    },
    finish: () => {
      if (invalid || found.size !== photos.size) throw new Error(incomplete);
      const matches = Object.fromEntries([...found].map(([id, ids]) => [id, [...ids].filter((key) => !excluded.has(key))]));
      return { matches, excluded: [...excluded], blank: [...blank], unknown: [...unknown] };
    },
  };
};

const stage = async (root, scratch, from, to, ids, signal, originals) => {
  await mkdir(join(scratch, to), { mode: 0o700 });
  for (const id of ids) {
    signal.throwIfAborted();
    if (!isId(id)) throw new Error(incomplete);
    const source = join(root, from, `${id}.jpg`), target = join(scratch, to, `${id}.jpg`);
    const original = originals?.get(id);
    if (original) {
      // A card can be unplugged or reused during import. Scan the exact camera bytes
      // that produced the registered delivery image, or stop before saving any matches.
      if (await realpath(original.path) !== original.path) throw new Error(incomplete);
      await copyFile(original.path, target, constants.COPYFILE_FICLONE);
      if (hashOf(await readFile(target)) !== original.hash) throw new Error(incomplete);
      continue;
    }
    // A hard link avoids duplicating a large batch. Some external drives require a copy.
    try { await link(source, target); } catch (cause) {
      if (!['EPERM', 'ENOTSUP', 'EXDEV', 'EACCES', 'ENOSYS', 'EINVAL'].includes(cause.code)) throw cause;
      await copyFile(source, target);
    }
  }
};

export const readLocations = (plan, progress) => {
  const people = new Set(plan.people), left = new Set(plan.photos);
  const matches = {}, regions = {}, excluded = [], blank = [], unknown = [];
  let invalid = false;
  return {
    line: (line) => {
      try {
        const row = JSON.parse(line);
        if (row.excluded && people.delete(row.excluded)) { excluded.push(row.excluded); return; }
        if (!left.delete(row.id) || !Array.isArray(row.faces)) throw new Error();
        const names = new Set();
        const groups = new Set();
        for (const { box, people: ids, check, group } of row.faces) {
          if (group !== undefined) {
            if (!plan.group || !Number.isSafeInteger(group) || group < 0 || groups.has(group) || ids.length) throw new Error();
            groups.add(group);
          }
          if (box.length !== 4 || !box.every((n) => Number.isFinite(n) && n >= 0 && n <= 1) || !box[2] || !box[3] ||
              box[0] + box[2] > 1.00002 || box[1] + box[3] > 1.00002 || !Array.isArray(ids) || typeof check !== 'boolean') throw new Error();
          for (const id of ids) { if (!people.has(id)) throw new Error(); names.add(id); }
        }
        if (!row.faces.length) blank.push(row.id);
        if (row.faces.some((one) => !one.people.length)) unknown.push(row.id);
        matches[row.id] = [...names];
        regions[row.id] = row.faces;
        progress?.(plan.photos.length - left.size);
      } catch { invalid = true; }
    },
    finish: () => {
      if (invalid || left.size) throw new Error(incomplete);
      return { matches, regions, excluded, blank, unknown };
    },
  };
};

const scan = async ({ root, command, python, dir, known, plan, progress, signal, originals }) => {
  // In case of a power loss the normal cleanup of interrupted arrivals also covers this folder.
  const temporary = join(root, '.arriving');
  await mkdir(temporary, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(temporary, 'scan-'));
  try {
    const examples = Object.values(plan.anchors ?? {});
    if (examples.length) {
      await stage(root, scratch, dir, 'examples', new Set(examples.map((ref) => ref.photo)), signal);
      await writeFile(join(scratch, 'examples.json'), JSON.stringify(plan.anchors), { mode: 0o600 });
    }
    await stage(root, scratch, known, 'known', plan.people.filter((id) => !Object.hasOwn(plan.anchors ?? {}, id)), signal);
    await stage(root, scratch, dir, 'photos', plan.photos, signal, originals);
    signal.throwIfAborted();
    const reader = python ? readLocations(plan, progress) : readMatches(plan, progress);
    // Same strictness and single-worker setting as Recued's standalone scanner.
    // Relative folder arguments also make paths containing commas unambiguous in stdout.
    const child = spawn(python || command, python ? ['-I', '-u', script, 'scan', ...(plan.group ? ['--group'] : [])] : ['--cpus', '1', '--tolerance', '0.45', '--show-distance', 'true', 'known', 'photos'],
      { cwd: scratch, windowsHide: true, signal: AbortSignal.any([signal, AbortSignal.timeout(3_600_000)]), stdio: ['ignore', 'pipe', 'ignore'] });
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    lines.on('line', reader.line);
    const code = await new Promise((resolve, reject) => {
      let failure;
      child.on('error', (cause) => { failure = cause; });
      child.once('close', (exit) => failure ? reject(failure) : resolve(exit));
    }).catch((cause) => { throw new Error(cause.code === 'ENOENT' ? setup : retry); });
    if (code !== 0) throw new Error(retry);
    return reader.finish();
  } finally { await rm(scratch, { recursive: true, force: true, maxRetries: 3 }); }
};

export const makeFaceScans = ({ root, command = process.env.WORKSHOP_FACE_RECOGNITION, runtime = makeFaceRuntime({ command }), cameraFolder = () => process.env.WORKSHOP_CAMERA_FOLDER } = {}) => {
  const jobs = new Map(), stop = new AbortController();
  let active, checker, scanner, source, camera;
  const checks = () => {
    const python = runtime.python();
    if (scanner !== python) {
      scanner = python;
      checker = python && makeSelfieChecks({ python, script, signal: stop.signal });
    }
    return checker;
  };
  const status = (dir, owner) => {
    const job = jobs.get(dir);
    if (!job) return { ok: true, stage: 'idle' };
    if (job.answer?.asked && job.owner === owner) { jobs.delete(dir); return job.answer; }
    return { ok: true, stage: job.stage, total: job.total, checked: job.checked, say: job.say };
  };
  const start = ({ dir, known, owner, plan, save, originals }) => {
    if (active || stop.signal.aborted) return error('A scan is already in progress. Wait for it to finish.');
    if (!runtime.python() && command && !isAbsolute(command)) return error(setup);
    if (!plan?.photos?.length) return error('Import photos first. Only pictures awaiting review are scanned.');
    if ((plan.group || Object.keys(plan.anchors ?? {}).length) && !runtime.python()) return error(setup);
    if (!plan.people?.length && !plan.group) return error('Ask guests to check in with a selfie first. You can also choose names by hand in Review.');
    const job = { stage: 'scanning', owner, total: plan.photos.length, checked: 0 };
    jobs.delete(dir);
    if (jobs.size >= 30) jobs.delete(jobs.keys().next().value);
    jobs.set(dir, job);
    const progress = (n) => { job.checked = n; };
    active = scan({ root, python: runtime.python(), command: runtime.command, dir, known, plan, progress, signal: stop.signal, originals })
      .then(async (result) => {
        stop.signal.throwIfAborted();
        job.stage = 'saving';
        const answer = await save(result);
        if (answer.asked) { job.answer = answer; job.stage = 'waiting'; return; }
        if (!answer.ok || !answer.answer?.done) throw new Error('save');
        job.stage = 'complete';
      })
      .catch((cause) => {
        job.say = job.stage === 'saving' ? 'Could not confirm that suggestions were saved. Refresh the event before scanning again.'
          : [setup, retry, incomplete].includes(cause.message) ? cause.message : retry;
        job.stage = 'failed';
      }).finally(() => { active = undefined; });
    return status(dir, owner);
  };
  return {
    start, status, get canGroup() { return Boolean(runtime.python()); }, get check() { return checks(); },
    get camera() {
      const selected = cameraFolder();
      if (source !== selected) { source = selected; camera = makeCameraFolder(root, source); }
      return camera;
    },
    stop: async () => { stop.abort(); await active; },
  };
};
