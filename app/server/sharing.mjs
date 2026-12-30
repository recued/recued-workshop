/** The owner sees the grants Workshop actually uses. No second permission
 * store, no customer queries, and no client-selected recipe or contract. */
import { businessRecord } from './company.mjs';
import { extraPacks } from './kits.mjs';
import { OwnerError } from './owner.mjs';
import { hashOf } from './secrets.mjs';

const refuse = message => { throw new OwnerError('said', message); };
const changed = () => refuse('Sharing or staff access changed. Refresh and review the current settings.');
const digest = data => hashOf(JSON.stringify(data));

// Compare only these grants, including unexpected grants outside the role.
// Paginate locally. Never return a contract identifier or permission list.
async function checkGrants(owner, kit, config, extra, { on, partial }, offset = 0) {
  const people = config.people ?? [];
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= Math.max(1, people.length)) changed();
  const limit = Math.min(people.length, offset + 24);
  const keys = extra.recipes.map(name => 'recipe.' + kit.publisher + '/' + name);
  const requires = (extra.work?.requires ?? []).map(name => 'recipe.' + kit.publisher + '/' + name);
  const issues = [];
  const compare = async p => {
    const role = kit.jobs.find(j => j.id === p.job)?.name ?? 'Unknown role';
    const expected = extra.jobs.includes(p.job);
    let reason;
    try {
      const { grants } = await owner.call('contract.grant.read', { contract_id: p.contract_id }, 6);
      const allowed = new Set(grants.filter(g => g.granted === true).map(g => g.entry_key));
      const found = keys.filter(key => allowed.has(key)).length;
      if (expected && partial) reason = 'unfinished';
      else if (expected && on) {
        if (found !== keys.length) reason = 'missing';
        else if (!requires.every(key => allowed.has(key))) reason = 'role';
      } else if (found) reason = expected ? 'remaining' : 'custom';
    } catch { reason = 'unknown'; }
    if (reason) return { name: p.name, role, reason };
  };
  for (let i = offset; i < limit; i += 4) {
    const rows = await Promise.all(people.slice(i, Math.min(limit, i + 4)).map(compare));
    issues.push(...rows.filter(Boolean));
  }
  return { issues, checked: limit, total: people.length };
}

export function makeSharing({ kits, settings, siteOf, list, company }) {
  const bindings = kits.flatMap(kit => {
    const choices = kit.extras.filter(e => e.sharing).map(extra => ({ kit, extra, ...extra.sharing }));
    if (kit.training) choices.push({ kit, record: businessRecord });
    return choices;
  });

  function snapshot(current) {
    const profile = company.profile();
    const apps = list(current).map(({ id, name, state, current }) => ({ id, name, state, current }));
    const rules = bindings.map(({ kit, extra, record, peer, guidance }) => {
      const app = kit.id, site = siteOf(app), config = site?.settings.current;
      const ready = !!site?.app && config?.industry === app && config.recued === settings.current.recued && !site.setup.busy();
      const jobs = kit.jobs.filter(job => extra ? extra.jobs.includes(job.id) : job.as === 'phone');
      const people = ready ? config.people ?? [] : [];
      const roles = jobs.map(job => ({ name: job.name, count: people.filter(p => p.job === job.id).length }));
      const partial = !!(extra && ready && config.halfway?.includes(extra.recipe));
      const on = extra ? !!(ready && !partial && config.extras?.includes(extra.recipe)) : !!profile?.share.includes(app);
      const rule = { app, record, roles, ready, on, partial, peer, guidance,
        ...(extra ? { summary: !!extra.work, ...extraPacks(kit, extra) } : { local: true }) };
      // Bind the review to the installation, exact recipients and settings.
      // A replacement account with the same role and name still needs review.
      rule.version = digest([rule, ready && config.secret, people.map(p => [p.contract_id, p.name, p.job]),
        extra ? [extra.recipes, extra.jobs, config?.extras, config?.halfway] : profile]);
      return rule;
    });
    return { apps, rules, hasProfile: !!profile };
  }

  return async (current, body, owner) => {
    const read = () => snapshot(current);
    if (body.action === 'read') return read();
    const { action, app, record, on } = body;
    const matches = rule => rule.app === app && rule.record.id === record;
    const binding = bindings.find(b => b.kit.id === app && b.record.id === record);
    if (!binding || !['check', 'set'].includes(action)) throw new OwnerError('other');
    const { kit, extra } = binding;
    const review = () => {
      const rule = read().rules.find(matches);
      if (rule.version !== body.version) changed();
      return rule;
    };
    if (action === 'set' && (typeof on !== 'boolean' || body.confirmed !== true)) changed();
    const site = siteOf(app);
    if (!extra) {
      const rule = review();
      if (action !== 'set' || (!rule.ready && (on || !rule.on))) changed();
      company.shareCard(app, on);
      return read();
    }
    const apply = async () => {
      const rule = review();
      if (!rule.ready) refuse('Reopen the app before changing or checking its permissions.');
      const line = await owner();
      review();
      if (action === 'check') {
        const check = await checkGrants(line, kit, site.settings.current, extra, rule, body.offset);
        review();
        return { check };
      }
      await site.setup.changeExtra(line, extra, on);
      return read();
    };
    if (!site) changed();
    return current === app ? apply() : site.setup.hold(apply);
  };
}
