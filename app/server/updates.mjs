/** Setup on the installation computer only. Recued owns its signed update,
 * restart and rollback. Workshop never receives the Recued recovery words. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pkg from '../../package.json' with { type: 'json' };
import { DEFAULTS, commands, writePrivately } from './config.mjs';
import { OwnerError } from './owner.mjs';
import { hashOf } from './secrets.mjs';

export const workshop = pkg.version;
const deny = (text) => { throw new OwnerError('said', text); };
const release = (value) => typeof value === 'string' && /^\d{1,5}(?:\.\d{1,5}){2,3}$/.test(value) ? value : undefined;
const compare = (available, current) => {
  const a = available.split('.').map(Number), b = current.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
};
const key = (config) => hashOf(JSON.stringify([config.industry, config.recued, config.secret]));
const pending = ['applying', 'restarting', 'waiting_for_restart', 'unknown'];
const refused = ['review-stale', 'deferred', 'busy', 'not-configured', 'not-available', 'not-applicable', 'major-blocked',
  'insufficient-storage', 'download-failed', 'verify-failed', 'stage-failed'];
const publicResult = (receipt) => {
  if (!receipt) return;
  const { status, from, to, at } = receipt;
  return { status, from, to, at, pending: pending.includes(status) || status === 'unreadable' };
};

// This is a notice, never an installation source. No remote URL, markdown,
// asset or executable from this response is handed to the browser.
export const workshopRelease = async (get) => {
  try {
    const res = await get('https://api.github.com/repos/recued/recued-workshop/releases/latest',
      { redirect: 'error', signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json', 'user-agent': 'recued-workshop/' + workshop } });
    if (!res.ok) throw new Error();
    const parts = [];
    let size = 0;
    for await (const chunk of res.body) {
      if ((size += chunk.length) > 1024 * 1024) throw new Error();
      parts.push(chunk);
    }
    const info = JSON.parse(Buffer.concat(parts));
    const latest = release(info.tag_name?.replace(/^v/, ''));
    if (!latest || info.draft !== false || info.prerelease !== false) throw new Error();
    const diff = compare(latest, workshop);
    return { latest, status: diff > 0 ? 'newer' : diff < 0 ? 'ahead' : 'same' };
  } catch { return { status: 'unknown' }; }
};

const read = async (owner, method, args) => {
  try { return await owner.call(method, args, 45); } catch { return null; }
};
const packStatus = (kit, packs) => [...kit.brings, kit.pack].map((part) => {
  const installed = Array.isArray(packs?.installed_versions) && packs.installed_versions;
  const found = installed && installed.find((p) => p?.slug === part.slug);
  const expected = part.version ?? part.oldest;
  const state = !installed ? 'unknown' : !found ? 'missing' :
    found.publisher !== part.publisher ? 'publisher' : !Number.isInteger(found.version) ? 'unknown' :
      found.version < expected ? 'older' : found.version > part.version ? 'newer' : 'ok';
  return { name: part.name, version: found?.version, expected, state };
});
export const serverBackup = (health) => {
  const state = (value) => ['waiting', 'current', 'due'].includes(value) ? value : 'unavailable';
  if (health?.monitoring !== 'active')
    return { monitoring: ['paused', 'not_configured'].includes(health?.monitoring) ? health.monitoring : 'unavailable' };
  return { monitoring: 'active', backup: state(health.backup?.state), recovery: state(health.recovery?.state) };
};
const details = async (owner, kit) => {
  const [check, packs, health] = await Promise.all([read(owner, 'update.check'), read(owner, 'packs.list'), read(owner, 'server.archive.health.get')]);
  const current = release(check?.current_version);
  const target = check?.status === 'update-available' && check.available;
  const version = release(target?.version);
  const status = ['update-available', 'up-to-date', 'launcher-outdated', 'not-configured', 'replay', 'bad-signature'].includes(check?.status)
    ? check.status : 'unknown';
  const rollback = check?.rollback?.status === 'recorded' ? release(check.rollback.version) : undefined;
  const info = { status, current, version, rollback, migration: target?.migration === true, major: target?.is_major === true,
    urgent: target?.below_min_supported === true, staged: target?.in_rollout_cohort === false,
    percent: Number.isInteger(target?.rollout_pct) ? target.rollout_pct : undefined,
    packs: packStatus(kit, packs), backup: serverBackup(health) };
  const identity = target?.release_identity;
  const eligible = current && version && compare(version, current) > 0 && typeof identity === 'string' && identity.length > 0 &&
    target.is_major === false && typeof target.migration === 'boolean' && typeof target.in_rollout_cohort === 'boolean' &&
    check.channel === 'stable' && !check.docker && info.packs.every((pack) => pack.state === 'ok');
  return { info, binding: eligible ? JSON.stringify([identity, info]) : null, identity };
};

export const makeUpdates = ({ folder, protection, now, ownerOf, installer, get = fetch, connected, apps }) => {
  const path = join(folder, 'recued-update.json');
  const managed = (config) => config.recued === DEFAULTS.recued && installer?.managed() === true;
  const receiptFor = (config) => {
    try {
      const value = JSON.parse(readFileSync(path, 'utf8'));
      if (value.business !== key(config) || typeof value.id !== 'string' || !release(value.to) || !release(value.from) ||
        ![...pending, ...refused, 'completed', 'reverted', 'closed_unresolved'].includes(value.status)) throw new Error();
      return value;
    } catch (error) { return error.code === 'ENOENT' ? null : { status: 'unreadable' }; }
  };
  const save = (value) => {
    try { writePrivately(path, JSON.stringify(value)); }
    catch { deny('Could not save the update status. Check disk space and check the result in Recued before trying again.'); }
    return { update: publicResult(value) };
  };
  const run = async (one, body, config, kit) => {
    const receipt = receiptFor(config), update = publicResult(receipt);
    if (body.action === 'review') {
      one.release = null;
      const owner = await ownerOf(one);
      const [available, target, copy] = await Promise.all([workshopRelease(get), details(owner, kit), protection(config, kit, true)]);
      const local = managed(config);
      const ready = local && target.binding && !update?.pending && connected().status === 'ok';
      const others = ready && apps ? await apps.copies() : null;
      if (ready && copy.ready && !others?.missing.length) one.release = { id: randomUUID(), binding: target.binding, file: copy.file, otherFiles: others?.files,
        business: key(config), until: now() + 15 * 60_000 };
      return { update, review: { workshop, available, desktop: commands.start === 'Open Workshop', windows: process.platform === 'win32',
        ...(apps?.id && { additional: true }), ...(others?.missing.length && { otherBackups: others.missing }),
        local, recued: target.info, backup: copy, needsBackup: !!ready && !copy.ready, confirmation: one.release?.id } };
    }
    if (body.action === 'follow' || body.action === 'close-update') {
      if (!update?.pending || !receipt?.id) return { update };
      const closing = body.action === 'close-update';
      const old = one.unresolved;
      one.unresolved = null;
      if (closing && (!old || old.id !== receipt.id || old.until <= now() || !managed(config) ||
        body.confirmation !== old.confirmation || body.confirmed !== true))
        deny('Check the update result again before closing it.');
      const owner = await ownerOf(one);
      // Only Recued may decide whether an unconfirmed update can be closed.
      // It checks for an active operation and resolves a late result first.
      const result = closing
        ? await owner.call('update.operation_close', { operation_id: receipt.id, expected_operation: 'update' }).catch(() => null)
        : await read(owner, 'update.operation_status', { operation_id: receipt.id, include_closed: true });
      if (!closing && result?.status === 'unknown' && managed(config)) {
        one.unresolved = { confirmation: randomUUID(), id: receipt.id, until: now() + 15 * 60_000 };
        return { update, uncertain: true, unresolved: one.unresolved.confirmation };
      }
      if (result?.status === 'refused') return { update, refused: true };
      if (result?.operation !== 'update' || !['completed', 'waiting_for_restart', 'reverted', 'closed_unresolved'].includes(result.status))
        return { update, uncertain: true };
      return save({ ...receipt, status: result.status });
    }
    const consent = one.release;
    one.release = null;
    if (body.action !== 'apply' || !consent || body.confirmation !== consent.id || consent.business !== key(config) ||
      consent.until <= now() || body.synced !== true || body.records !== true || !managed(config) || update?.pending)
      deny('Review the update again and confirm both backups and staff changes before restarting.');
    const owner = await ownerOf(one);
    const { info, binding, identity } = await details(owner, kit);
    if (!binding || binding !== consent.binding || (info.staged && body.rollout !== true))
      deny('The release or its checks changed. Review the update again.');
    const copy = await protection(config, kit, true);
    if (!copy.ready || copy.file !== consent.file) deny('The backup or your local work changed. Make a fresh backup and review the update again.');
    if (apps) {
      const others = await apps.copies();
      if (others.missing.length || others.files !== consent.otherFiles)
        deny('Another app or its backup changed. Check Workshop apps and review the update again.');
    }
    if (now() >= consent.until || !managed(config) || connected().status !== 'ok') deny('Reconnect to Recued and review the update again.');

    // Persist the caller's receipt BEFORE the only send. A lost reply or a
    // restart can then be reconciled without starting another update.
    const started = { business: key(config), id: randomUUID(), at: now(), status: 'unknown', from: info.current, to: info.version };
    save(started);
    let result;
    try {
      result = await owner.call('update.apply', { strict: true, expected_release_identity: identity, operation_id: started.id,
        ...(info.staged && { confirm_rollout: true }) });
    } catch { return { update: publicResult(started), uncertain: true }; }
    if (refused.includes(result?.status)) return save({ ...started, status: result.status });
    if (!['applying', 'restarting'].includes(result?.status)) return { update: publicResult(started), uncertain: true };
    const id = typeof result.operation_id === 'string' && result.operation_id ? result.operation_id : started.id;
    return save({ ...started, status: result.status, id });
  };
  return { run, status: (config) => publicResult(receiptFor(config)) };
};
