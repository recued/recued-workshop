/** Workshop Manager on the installation computer. Enumerating apps is local.
 * Only an explicit check or access change uses the requesting owner's line.
 * Each app owns its keys, work journals, backup folder and verified receipt. */
import { dirname, join } from 'node:path';
import { OwnerError } from './owner.mjs';
import { hashOf, same } from './secrets.mjs';
import { serverBackup } from './updates.mjs';

const refuse = message => { throw new OwnerError('said', message); };
const changed = () => refuse('These settings changed. Refresh and review the app again.');
const version = (config, ...values) => hashOf(JSON.stringify([config.industry, config.recued, config.secret, ...values]));

function accessOf(kit, config, care) {
  const roles = [];
  if (kit.automations || kit.operations?.access) roles.push('automation');
  if (kit.operations?.camera) roles.push('imports');
  return roles.map(role => {
    const importing = role === 'imports';
    const key = config[importing ? 'import_key' : 'automation_key'], on = !!key;
    const paused = !importing && on && !!config.automation_paused;
    const recipes = care.recipes(importing);
    return { role, on, paused, recipes: recipes.map(kit.nameOf),
      version: version(config, role, key, paused, recipes, config.contracts?.[role]) };
  });
}

// Compare only the unattended contract for this purpose. Do not fetch
// record data, run a rule or send raw grants to the browser.
async function permission(owner, keys, kit, config, care, role) {
  const contract_id = config.contracts?.[role];
  if (!contract_id) return 'unknown';
  try {
    // Grants may outlive a key or its contract. A replacement key on
    // the same account does not make this app's saved key usable.
    const key = config[role === 'imports' ? 'import_key' : 'automation_key'];
    const { tokens } = await keys();
    const live = tokens.filter(t => t.contract_id === contract_id && t.revoked_at == null);
    if (!live.length) return 'inactive';
    if (live.some(t => !t.bearer_hash)) return 'unknown';
    if (!live.some(t => same(t.bearer_hash, hashOf(key)))) return 'inactive';
    const { contracts } = await owner.call('collection.contract.listContracts', { contract_id }, 8);
    if (!contracts.some(c => c.contract_id === contract_id && c.lifecycle_state === 'active')) return 'inactive';
    const { grants } = await owner.call('contract.grant.read', { contract_id }, 8);
    const expected = new Set(care.recipes(role === 'imports').map(id => 'recipe.' + kit.publisher + '/' + id));
    const found = grants.filter(g => g.granted === true).map(g => g.entry_key);
    if (found.some(key => !expected.has(key))) return 'extra';
    return [...expected].every(key => found.includes(key)) ? 'match' : 'missing';
  } catch { return 'unknown'; }
}

async function background(kit, config, care, owner, keys) {
  const access = accessOf(kit, config, care);
  const state = await care.maintain(null, { action: 'background' }).catch(() => ({ unavailable: true }));
  const schedules = [];
  for (const [index, ask] of kit.asks.entries()) {
    if (!ask.daily) continue;
    const live = owner && await care.schedule(owner, ask).catch(() => ({ state: 'unknown' }));
    schedules.push({ index, name: ask.name ?? kit.nameOf(ask.recipe), ...live });
  }
  if (owner) for (const item of access) {
    if (item.on) item.grants = await permission(owner, keys, kit, config, care, item.role);
  }
  return { access, state, schedules, alerts: !!kit.operations?.access, cleanup: care.pending() };
}

async function backups(config, care, compare) {
  const { copy, pending } = await care.maintain.backupStatus(compare);
  const { days, at, due, verified, recent, changed } = copy;
  return { days, at, due, verified, recent, changed, pending,
    ...(compare && { current: !!copy.ready }), version: version(config, 'backup', days, copy.file, changed) };
}

export function makeCare({ kits, settings, list, siteOf }) {
  const ready = (site, id) => site?.app && site.settings.current?.industry === id &&
    site.settings.current.recued === settings.current.recued && !site.setup.busy();
  return async (current, body, owner) => {
    const { action, app, confirmed } = body;
    if (action === 'records') {
      const line = await owner();
      const health = await line.call('server.archive.health.get', {}, 10).catch(() => null);
      return { records: serverBackup(health) };
    }
    if (action === 'automations' || action === 'backups') {
      const line = action === 'automations' && body.check === true ? await owner() : null;
      let listed;
      const keys = () => listed ??= line.call('chat.inbound_token.list', undefined, 8);
      const installed = list(current).filter(a => !['available', 'resume'].includes(a.state));
      const apps = await Promise.all(installed.map(async ({ id, name, state, first, current, port }) => {
        const item = { id, name, state, first, current, port };
        const site = siteOf(id);
        if (!ready(site, id)) return item;
        const kit = kits.find(k => k.id === id), config = site.settings.current;
        try {
          const report = action === 'automations' ? await background(kit, config, site.setup.care, line, keys) :
            await backups(config, site.setup.care, body.check === true);
          if (ready(site, id) && site.settings.current === config) item.report = report;
        } catch { /* Keep other apps available when one cannot be checked. */ }
        return item;
      }));
      return { apps };
    }
    if (confirmed !== true || !['pause', 'access', 'backup', 'reminder'].includes(action)) throw new OwnerError('other');
    const site = siteOf(app), kit = kits.find(k => k.id === app);
    if (!kit || !ready(site, app)) changed();
    const apply = async () => {
      if (!ready(site, app)) changed();
      const config = site.settings.current, { care } = site.setup;
      if (action === 'backup' || action === 'reminder') {
        if (body.version !== (await backups(config, care, false)).version) changed();
        if (action === 'reminder') return care.maintain(null, { action: 'reminder', days: body.days });
        const { file, summary } = await care.maintain(null, { action: 'create', password: body.password });
        if (!summary.same) changed();
        return { file, location: join(dirname(site.file), 'backups', file) };
      }
      const choice = accessOf(kit, config, care).find(r => r.role === body.role);
      if (!choice || choice.version !== body.version) changed();
      if (action === 'pause') {
        if (choice.role !== 'automation' || !choice.on || typeof body.paused !== 'boolean' || body.paused === choice.paused) changed();
        await care.pause(body.paused);
      } else {
        if (typeof body.on !== 'boolean' || choice.on === body.on) changed();
        if (body.on && care.pending()) refuse('Finish removing unused access in this app’s setup first.');
        const line = await owner();
        if (!ready(site, app) || !accessOf(kit, config, care).some(r => r.version === choice.version)) changed();
        await care.access(line, { on: body.on, importing: choice.role === 'imports' });
      }
      return {};
    };
    // The requester is already inside its own setup lock.
    return current === app ? apply() : site.setup.hold(apply);
  };
}
