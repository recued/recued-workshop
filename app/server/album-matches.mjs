/** Scan details stay beside this Workshop's settings. Recued arbitrates revisions
 *  and holds the id of the winning snapshot. Never store face encodings. */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { lstat, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { writePrivately } from './config.mjs';
import { isId } from './pictures.mjs';
import { Refused } from './http.mjs';

const fail = (say) => { throw new Refused(400, { ok: false, why: 'scan', say }); };
const valid = (layout, album) => /^[a-z][a-z0-9-]*$/.test(layout) && isId(album);
const parse = (value) => { try { return JSON.parse(value); } catch { return null; } };
const record = (dir, id) => join(dir, id + '.json');
const inFolder = async (base, ...parts) => {
  try {
    let dir = base;
    for (const part of parts) {
      dir = join(dir, part);
      if (!(await lstat(dir)).isDirectory()) throw new Error('Expected a Workshop folder');
    }
    return await readdir(dir, { withFileTypes: true });
  } catch (err) { if (err.code === 'ENOENT') return []; throw err; }
};

export const makeMatchStore = ({ folder, root, now = Date.now }) => {
  const area = join(folder, 'photo-matches'), file = join(area, 'cleanup.json');
  // A scan may still be running when the organiser withdraws a guest. Redact
  // both the completed snapshots and any result arriving later in this process.
  const withdrawn = new Map();
  const redact = (layout, album, data) => {
    const ids = withdrawn.get(layout + '/' + album);
    if (!ids || !data) return data;
    const keep = (id) => !ids.has(id);
    for (const id of ids) if (data.anchors) delete data.anchors[id];
    for (const [key, guests] of Object.entries(data.matches ?? {})) data.matches[key] = guests.filter(keep);
    if (data.excluded) data.excluded = data.excluded.filter(keep);
    const unknown = new Set(data.unknown);
    for (const [key, faces] of Object.entries(data.regions ?? {})) {
      for (const face of faces) {
        if (!face.people.some((id) => ids.has(id))) continue;
        face.people = face.people.filter(keep);
        face.check = true;
        delete face.group;
        if (!face.people.length) unknown.add(key);
      }
    }
    data.unknown = [...unknown];
    return data;
  };
  const withdraw = async (layout, album, id) => {
    if (!valid(layout, album) || !isId(id)) return;
    const key = layout + '/' + album;
    if (!withdrawn.has(key)) withdrawn.set(key, new Set());
    withdrawn.get(key).add(id);
    for (const entry of await inFolder(area, layout, album)) {
      if (!entry.isFile() || !isId(/^([a-z0-9-]+)\.json$/.exec(entry.name)?.[1])) continue;
      const path = join(area, layout, album, entry.name);
      // Do not recreate a file concurrently retired by a successful newer scan.
      if (!existsSync(path)) continue;
      const data = parse(readFileSync(path, 'utf8'));
      if (data) writePrivately(path, JSON.stringify(redact(layout, album, data)));
    }
  };
  const plans = new Map((existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []).map((plan) => [plan.layout + '/' + plan.album, plan]));
  const update = (key, plan) => {
    const next = new Map(plans);
    if (plan) next.set(key, plan); else next.delete(key);
    writePrivately(file, JSON.stringify([...next.values()]));
    if (plan) plans.set(key, plan); else plans.delete(key);
  };
  const status = (layout, album) => {
    const plan = plans.get(layout + '/' + album);
    return plan && { due: plan.due, expired: plan.due <= now(), done: plan.done };
  };
  const blocked = (layout, album) => status(layout, album)?.expired;
  const allowed = (layout, album) => {
    if (!valid(layout, album) || blocked(layout, album)) fail('Matching has ended for this event.');
  };
  const schedule = (layout, album, days) => {
    allowed(layout, album);
    if (![null, 0, 1, 7, 30, 90].includes(days)) fail('Choose a cleanup date.');
    update(layout + '/' + album, days === null ? null : { layout, album, due: now() + days * 86_400_000 });
  };
  // Only Workshop's reference JPEGs and scan files. Leave delivery photos,
  // camera originals, unrecognised files and other events completely alone.
  let cleaning;
  const sweep = async () => {
    const errors = [];
    for (const [key, plan] of plans) {
      const { album, layout, due, done } = plan;
      if (done || due > now() || !valid(layout, album)) continue;
      try {
        for (const [base, parts, pattern] of [
          [root, [layout, album, 'people'], /^([a-z0-9-]+)\.jpg$/],
          [root, [layout, album, 'people-previews'], /^([a-z0-9-]+)\.small\.jpg$/],
          [area, [layout, album], /^([a-z0-9-]+)\.json$/],
        ]) {
          for (const entry of await inFolder(base, ...parts)) {
            if (entry.isFile() && isId(pattern.exec(entry.name)?.[1])) await rm(join(base, ...parts, entry.name), { force: true });
          }
        }
        withdrawn.delete(key);
        update(key, { ...plan, done: true });
      } catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, 'Photo cleanup needs another try.');
  };
  const tidy = () => cleaning ??= sweep().finally(() => { cleaning = undefined; });
  const store = (layout, album, data) => {
    allowed(layout, album);
    const local = randomUUID();
    writePrivately(record(join(area, layout, album), local), JSON.stringify(redact(layout, album, data)));
    return JSON.stringify({ local });
  };
  const read = async (layout, album, value) => {
    if (!valid(layout, album) || blocked(layout, album)) return null;
    const scan = parse(value);
    if (!scan?.local) return scan; // Previous Workshop versions kept the result in Recued.
    if (!isId(scan.local)) return null;
    return redact(layout, album, parse(await readFile(record(join(area, layout, album), scan.local), 'utf8').catch(() => '')));
  };
  const drop = async (layout, album, marker) => {
    const id = parse(marker)?.local;
    if (valid(layout, album) && isId(id)) await rm(record(join(area, layout, album), id), { force: true });
  };
  const fill = async (layout, album, answer) => {
    if (!valid(layout, album) || !Array.isArray(answer?.people) || !Array.isArray(answer?.pictures)) return;
    answer.cleanup = status(layout, album);
    if (answer.cleanup?.expired) {
      for (const p of answer.people) p.reference = false;
      delete answer.scan;
    } else if (answer.scan) {
      const saved = await read(layout, album, answer.scan);
      if (saved) answer.scan = JSON.stringify(saved);
      else { delete answer.scan; answer.missingScan = true; }
    }
  };
  return { schedule, status, blocked, tidy, read, store, fill, drop, withdraw };
};

export const examples = (saved, desk) => {
  const shots = new Set(desk.pictures.filter((s) => !s.blocked && s.state !== 'held').map((s) => s.id));
  const guests = new Set(desk.people.filter((p) => !p.reference).map((p) => p.id));
  return Object.fromEntries(Object.entries(saved?.anchors ?? {}).filter(([id, ref]) =>
    guests.has(id) && shots.has(ref.photo) && Array.isArray(ref.box) && ref.box.length === 4));
};

// Derive the face and the group from the last completed scan, never from client coordinates.
export const identify = (saved, desk, { id, photo, index, seen, consent, forget }) => {
  if (!saved?.regions || desk.seen !== seen) fail('The scan changed. Refresh the event and try again.');
  const guest = desk.people.find((p) => p.id === id);
  if (!guest || guest.reference || !isId(id)) fail('Choose a registered guest without a selfie.');
  const anchors = examples(saved, desk);
  const pending = new Set(desk.pictures.filter((s) => s.state === 'new' && !s.blocked).map((s) => s.id));
  if (forget === true) {
    if (!saved.anchors?.[id]) fail('This reference is no longer available.');
    delete anchors[id];
  } else {
    const face = saved.regions[photo]?.[index];
    if (consent !== true || !Number.isSafeInteger(index) || !pending.has(photo) || !Number.isSafeInteger(face?.group) || face.people.length || anchors[id]) {
      fail('Confirm permission and choose an unnamed face and a guest without a reference.');
    }
    anchors[id] = { photo, box: face.box };
    for (const [key, regions] of Object.entries(saved.regions)) {
      if (!pending.has(key)) continue;
      for (const region of regions) if (region.group === face.group && !region.people.length) {
        region.people = [id]; region.check = true;
      }
    }
  }
  saved.anchors = anchors;
  saved.unknown = [];
  for (const [key, regions] of Object.entries(saved.regions)) {
    if (forget) for (const region of regions) region.people = region.people.filter((one) => one !== id);
    saved.matches[key] = [...new Set(regions.flatMap((one) => one.people))];
    if (regions.some((one) => !one.people.length)) saved.unknown.push(key);
  }
  return saved;
};
