/** A single owner-authorised folder is bound to one explicitly selected event.
 * The watch survives browser closure and restart. A replaced drive or a new
 * permission always needs a fresh selection. No staff key or photo bytes here. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { importPhoto } from './albums.mjs';
import { examples } from './album-matches.mjs';
import { writePrivately } from './config.mjs';
import { isId } from './pictures.mjs';
import { hashOf } from './secrets.mjs';
import { ruleRunner } from './rule-runner.mjs';
import { OWN } from './door.mjs';

export function makeBackgroundImport({ kit, folder, config, shop, door, pictures, matches, secrets, scans, operations, log = () => {} }) {
  const name = kit.layout, recipes = kit.operations.camera;
  const file = join(folder, 'watch-' + hashOf(JSON.stringify([name, config.secret, config.recued])).slice(0, 24) + '.json');
  const stopped = 'Check the attached drive and Recued access, then restart the watch.';
  let state = {}, watch, batch, scanning = false;
  try { if (existsSync(file)) state = JSON.parse(readFileSync(file, 'utf8')); } catch { state = { issue: stopped }; }
  const write = (next) => { writePrivately(file, JSON.stringify(next)); state = next; };
  const active = () => !!config.import_key && !!state.contract && state.contract === config.contracts?.imports && !!state.on;
  const running = (album) => active() && (!album || album === state.album);
  const allowScan = () => config.extras?.includes(recipes.scan) && !config.halfway?.includes(recipes.scan);
  const directory = () => join(name, state.album, 'photos');
  const reset = () => {
    if (watch) watch.camera.stop(watch.key, watch.dir, watch.owner);
    watch = batch = undefined; scanning = false;
  };
  const halt = (issue = '') => {
    reset();
    write({ ...state, on: false, issue });
  };
  const access = async (album, scan, start = false) => {
    const token = config.import_key, contract = config.contracts?.imports;
    if (!token || !contract || !isId(album) || matches.blocked(name, album)) throw new Error();
    const result = await door.tools(token, OWN);
    const needed = [recipes.read, recipes.identify, recipes.add, ...scan ? [recipes.scan, recipes.save] : []];
    if (!result.ok || !needed.every((k) => result.tools.has(k)) || (scan && !allowScan())) throw new Error();
    const valid = () => token === config.import_key && contract === config.contracts?.imports && !runner.stopped() && (start || running(album)) &&
      (!scan || allowScan()) && !matches.blocked(name, album);
    const call = async (recipe, args) => {
      if (!valid() || !needed.includes(recipe)) throw new Error();
      const reply = await door.run(token, result.tools.get(recipe), args, OWN);
      if (!valid()) throw new Error();
      return reply;
    };
    const desk = await call(recipes.read, { album });
    if (!desk.ok || !Array.isArray(desk.answer?.pictures)) throw new Error();
    if (start || !watch) {
      const setup = await call(recipes.identify, { name: 'Workshop background imports' });
      if (!setup.ok || setup.answer?.id !== contract) throw new Error();
    }
    return { call, desk: desk.answer, contract, valid };
  };
  const check = async () => {
    const { album, home, contract: owner } = state, dir = directory(), camera = scans.camera;
    if (!camera || (await camera.identity()).home !== home || matches.blocked(name, album) || (state.scan && !allowScan())) return halt(stopped);
    const progress = scans.status(dir, owner);
    if (['scanning', 'saving'].includes(progress.stage)) return;
    if (scanning) {
      scanning = false;
      if (progress.stage !== 'complete') return halt('Could not confirm the local scan. Review the event before restarting.');
      write({ ...state, pending: false, scanned: Date.now() });
    }
    if (!watch || watch.camera !== camera) {
      reset();
      const info = await camera.list(dir, owner, 'start');
      watch = { dir, owner, camera, key: info.watch };
      return;
    }
    if (!batch) {
      const info = await camera.list(dir, owner, watch.key);
      if (info.count) batch = { ...info, index: 0, snapshot: camera.snapshot(info.camera, dir, owner) };
    }
    if (!batch && !state.pending) return;
    const { call, desk, valid } = await access(album, state.scan);
    if (batch) {
      // Bound each pass so a stop request does not wait for a whole drive.
      for (let n = 0; n < 5 && batch.index < batch.count; n++) {
        if (!valid() || camera !== scans.camera || (await camera.identity()).home !== home) throw new Error();
        const local = await camera.read(batch.snapshot, String(batch.index));
        // Keep the pending scan across a crash between a successful write
        // in Recued and the local receipt. A replay can be a duplicate.
        const pending = state.pending;
        if (state.scan && !pending) write({ ...state, pending: true });
        const result = await importPhoto({ name, album, secrets, pictures, bytes: local.bytes, local, send: (args) => call(recipes.add, args) });
        if (!result.ok || !result.answer?.done) throw new Error();
        const fresh = !result.answer.already;
        batch.index++;
        if (fresh) {
          await operations.changed({ id: owner, staff: { name: 'Workshop' } }, recipes.add, { album, tap: result.answer.id }, result);
          shop.touched(name, album);
        }
        write({ ...state, added: state.added + Number(fresh), pending: state.scan && (pending || fresh), checked: Date.now() });
      }
      if (batch.index === batch.count) batch = null;
      return;
    }
    const prior = await matches.read(name, album, desk.scan);
    if (desk.scan && !prior) throw new Error();
    const plan = await call(recipes.scan, { album });
    if (!plan.ok || plan.answer.seen !== desk.seen) throw new Error();
    const anchors = examples(prior, desk), people = [...new Set([...plan.answer.people, ...Object.keys(anchors)])];
    if (!plan.answer.photos.length || !people.length) {
      write({ ...state, pending: false, issue: !people.length ? 'No event references yet. Scan from People after check-in.' : '' });
      return;
    }
    const instance = state.instance;
    const job = scans.start({ dir, known: join(name, album, 'people'), owner, plan: { ...plan.answer, people, anchors, group: false },
      save: async (result) => {
        if (!valid() || instance !== state.instance || camera !== scans.camera || (await camera.identity()).home !== home) throw new Error();
        const scan = matches.store(name, album, { ...result, anchors });
        const reply = await call(recipes.save, { album, id: album, tap: randomUUID(), seen: desk.seen, scan });
        if (reply.ok && reply.answer?.done) {
          await matches.drop(name, album, desk.scan).catch(() => {});
          shop.touched(name, album);
        } else if (['said', 'no', 'off'].includes(reply.why)) await matches.drop(name, album, scan).catch(() => {});
        return reply;
      },
    });
    if (!job.ok) return halt(job.say || stopped);
    scanning = true;
  };
  const runner = ruleRunner({ interval: 6000, active, check, failed: () => {
    if (!runner.stopped()) { try { halt(stopped); } catch { state.on = false; log('Check background import storage.'); } }
  } });
  const handle = (album, body, canScan) => runner.exclusive(async () => {
    const camera = scans.camera, enabled = !!config.import_key;
    if (body.action === 'stop') {
      if (!running(album) || body.instance !== state.instance) throw new Error();
      halt();
    }
    const info = camera && await camera.identity().catch(() => null);
    if (body.action === 'start') {
      if (active() || !info || !enabled || info.home !== body.home || body.confirmed !== true ||
          (body.scan !== undefined && typeof body.scan !== 'boolean') ||
          (body.scan && (!canScan || !allowScan() || body.consent !== true))) throw new Error();
      const { contract } = await access(album, !!body.scan, true);
      reset();
      write({ ...info, album, instance: randomUUID(), contract, on: true, scan: !!body.scan, added: 0, pending: false, started: Date.now() });
      runner.wake();
    }
    return { ok: true, enabled, attached: info, running: running(album), other: active() && state.album !== album,
      canScan: !!(canScan && allowScan()), ...(album === state.album && { instance: state.instance, added: state.added, issue: state.issue,
        scanning, scan: state.scan, scanned: state.scanned, checked: state.checked }) };
  }).catch(() => ({ ok: false, why: 'said', say: stopped }));
  return { ...runner, running, handle };
}
