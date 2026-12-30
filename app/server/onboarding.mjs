/** The owner’s checklist and imports. They use the installed kit’s own forms
 *  and existing permissions. A staff row by itself never issues a key. */
import { createHash, randomUUID } from 'node:crypto';
import { normalCode as normal } from '../page/blocks/roster.js';
import { runAsOwner, savedNow, turnOff } from './install.mjs';
import { OwnerError } from './owner.mjs';

const stop = (message) => { throw new OwnerError('said', message); };
const changed = () => stop('This changed since you looked. Review it again.');
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const staffJob = (kit, value) => kit.jobs.find((j) => j.as === 'phone' && [normal(j.name), normal(j.id)].includes(normal(value)));
const current = (settings, code) => settings.team?.find((row) => normal(row.code) === normal(code));
const linked = (settings, code) => settings.people.find((p) => p.member && normal(p.member) === normal(code));

const employeeRow = (kit, settings) => ([code, name, role]) => {
  const job = staffJob(kit, role), old = current(settings, code);
  const keys = code ? [normal(code)] : [];
  if (!code || code.length > 100 || !name || name.length > 60 || !job) return { keys, error: 'Check the employee number, name and role.' };
  if (old?.left) return { keys, kind: 'conflict', error: 'Former staff. Review the return in Staff first.' };
  if (old?.name === name && old.job === job.id) return { keys, kind: 'same', error: 'Already on staff.' };
  if (linked(settings, code)) return { keys, kind: 'conflict', error: 'A code is linked. Review access before changing this person.' };
  return { keys, label: old ? `Update ${old.name} · ${staffJob(kit, old.job).name}` : 'Add to staff', version: old?.revision,
    kind: old ? 'update' : 'add', employee: { code: old?.code ?? code, name, job: job.id } };
};

/** Only the choices the kit actually offers, both at install and when revisiting setup. */
export const choices = (kit, plan) => {
  const { preset, options } = plan ?? {};
  if (!kit.intro?.presets.some((p) => p.id === preset) || !Array.isArray(options) ||
      options.some((id) => !kit.intro.options.some((o) => o.id === id))) throw new OwnerError('other');
  return { preset, options: [...new Set(options)] };
};

export const makeOnboarding = ({ kitNow, settings, shop, save, now, reaches, goes }) => {
  const kitOf = () => {
    const kit = kitNow();
    if (!kit?.start) throw new OwnerError('industry');
    return kit;
  };
  const source = (line, kit) => ({
    one: (item) => savedNow(line, kit, item),
    all: async ({ publisher = kit.publisher, pack = kit.pack.slug, entity }) => {
      const records = [], cursors = new Set(), ids = new Set();
      let cursor;
      do {
        const page = await line.call('records.search', { owner: { publisher, pack_slug: pack }, entity, limit: 200, ...(cursor && { cursor }) });
        for (const record of page.records) {
          if (!record.id || ids.has(record.id)) stop('The saved list changed while reading it. Compare again.');
          ids.add(record.id); records.push(record);
        }
        cursor = page.next_cursor;
        if (cursor !== undefined) {
          if (!cursor || !page.records.length || cursors.has(cursor)) stop('Could not check the whole list. Compare again.');
          if (cursors.size >= 49) stop('This list is too large to check here. Review it in Recued.');
          cursors.add(cursor);
        }
      } while (cursor);
      return records;
    },
  });
  const check = async ({ owner }) => {
    const kit = kitOf(), line = await owner(), config = settings.current;
    const plan = choices(kit, config.startPlan ?? { preset: kit.intro.presets[0].id, options: [] });
    // A stored role or even a live key alone does not prove the owner still
    // allows the action. Read only the accounts needed for the chosen plan.
    let live;
    const access = new Map();
    const can = async (recipe, job, required = 1) => {
      if (!live) {
        const { tokens } = await line.call('chat.inbound_token.list');
        live = new Set(tokens.filter((t) => t.revoked_at == null).map((t) => t.contract_id));
      }
      let count = 0;
      for (const person of config.people ?? []) {
        const { contract_id } = person;
        if ((job && person.job !== job) || !live.has(contract_id)) continue;
        if (!access.has(contract_id)) {
          const { grants } = await line.call('contract.grant.read', { contract_id }).catch((error) => {
            if (error.why === 'not_found') return { grants: [] };
            throw error;
          });
          access.set(contract_id, new Set(grants.filter((g) => g.granted).map((g) => g.entry_key)));
        }
        const grants = access.get(contract_id);
        const extra = kit.jobs.find(j => j.id === person.job)?.also ?? [];
        if (grants.has(`recipe.${kit.publisher}/${recipe}`) && extra.every(key => grants.has(key)) && ++count >= required) return true;
      }
      return false;
    };
    const tests = await kit.start.check({
      ...source(line, kit), plan, can, extras: (config.extras ?? []).filter((id) => !config.halfway?.includes(id)),
      customer: async () => !!config.customer_url && (await reaches(config.customer_url.replace(/\/+$/, ''), 'customer')) === 'yes',
    });
    const checks = tests.filter(Boolean).map(([name, ready, help, action]) => {
      const ask = kit.asks.find((one) => one.recipe === action);
      const fix = ask ? ask.name ?? kit.nameOf(action) : kit.extras.find((x) => x.recipe === action)?.name ??
        (action === 'address' ? 'A page for your customers' : 'People and screens');
      return { name, ready: !!ready, help, fix };
    });
    return { checks, running: goes() === 'ok' };
  };

  // Every write rebuilds one row from fresh saved values. The browser supplies
  // plain cells, never a recipe, record id, grant or list of settings to write.
  const review = async (owner, id, rows) => {
    const kit = kitOf(), spec = kit.intro.sheets.find((s) => s.id === id), team = id === 'team';
    if ((!spec && !team) || !Array.isArray(rows) || !rows.length || rows.length > 200 ||
        rows.some((row) => !Array.isArray(row) || row.length !== (team ? 3 : spec.columns.length) ||
          row.some((v) => typeof v !== 'string' || v.length > 200 || v.trim() !== v || /[\u0000-\u001f\u007f]/.test(v)))) stop('Check the headings and use 1 to 200 rows of short, plain text.');
    const line = team ? null : await owner();
    const prepare = team ? employeeRow(kit, settings.current) : await kit.start.prepare({ ...source(line, kit), id, normal, kit });
    const seen = new Set(), duplicate = new Set();
    const proposed = rows.map(prepare);
    for (const row of proposed) for (const key of row.keys ?? []) {
      if (seen.has(key)) duplicate.add(key);
      seen.add(key);
    }
    const results = proposed.map((row, i) => {
      if (row.keys?.some((k) => duplicate.has(k))) return { kind: 'duplicate', error: 'Repeated in this file. Check both rows.' };
      if (row.error) return { kind: row.kind ?? 'invalid', error: row.error };
      return { kind: row.kind ?? 'add', label: row.label, seen: digest([kit.id, id, rows[i], row]) };
    });
    return { line, kit, results, proposed };
  };
  const saveMember = (details) => {
    const old = current(settings.current, details.code);
    const row = { since: now(), ...old, ...details, revision: (old?.revision ?? 0) + 1 };
    save({ team: old ? settings.current.team.map((p) => p === old ? row : p) : [...(settings.current.team ?? []), row] });
  };
  const history = () => settings.current.imports ?? [];
  const remember = (entry) => save({ imports: [entry, ...history()].slice(0, 500) });
  const inspect = (line, kit, item) => {
    const owner = { publisher: item.publisher ?? kit.publisher, pack_slug: item.pack ?? kit.pack.slug };
    return line.call('records.get', { owner, entity: item.entity, id: item.id });
  };
  const apply = async ({ owner, body: { id, cells, seen, batch } }) => {
    const { line, kit, results: [result], proposed: [row] } = await review(owner, id, [cells]);
    if (result.error) stop(result.error);
    if (!seen || seen !== result.seen) changed();
    const entry = { key: randomUUID(), at: now(), type: id, batch: typeof batch === 'string' ? batch.slice(0, 48) : '', label: cells[0] };
    if (row.employee) {
      const prior = current(settings.current, row.employee.code);
      saveMember(row.employee);
      const member = current(settings.current, row.employee.code);
      remember({ ...entry, label: member.name, code: member.code, prior, revision: member.revision, version: digest(member) });
    } else {
      await runAsOwner(line, kit, row.recipe, row.values);
      shop()?.refresh();
      const receipt = row.receipt;
      if (receipt) {
        try {
          if (!receipt.id) receipt.id = (await source(line, kit).all(receipt)).find((r) => r.name === receipt.name)?.id;
          const got = await inspect(line, kit, receipt);
          if (got.record?.name === receipt.name && (receipt.expectedPrice == null || Number(got.record.price) === receipt.expectedPrice)) {
            Object.assign(entry, { receipt, version: digest(got.record), incarnation: got.verified_incarnation });
          }
        } catch { /* The write succeeded. Do not offer undo without a receipt. */ }
        remember(entry);
      }
    }
    return {};
  };

  const imports = () => ({ imports: history().map(({ key, batch, label, at, type, done, receipt, code }) =>
    ({ key, batch, label, at, type, done, canUndo: !done && !!(receipt || code) })) });
  const unchanged = (entry, member) => member && member.revision === entry.revision &&
    (!entry.version || entry.version === digest(member));
  // Only follow a receipt from our own history. A recheck never supplies
  // record addresses, runs a recipe, or makes a row eligible for undo.
  const recheck = async ({ owner, body }) => {
    const kit = kitOf(), first = history().find(r => r.key === body.key);
    if (!first) changed();
    const entries = first.batch ? history().filter(r => r.batch === first.batch && r.type === first.type) : [first];
    const line = entries.some(r => r.receipt && !r.done) && await owner();
    const rows = [];
    for (const entry of entries) {
      const { key, done, code, receipt } = entry;
      let status = 'unverified';
      if (done) status = 'undone';
      else if (code) {
        const member = current(settings.current, code);
        status = !member ? 'missing' : !unchanged(entry, member) ? 'changed' : entry.version ? 'verified' : 'unverified';
      } else if (receipt) {
        try {
          const got = await inspect(line, kit, receipt);
          status = !got.record ? 'missing' : entry.version === digest(got.record) && entry.incarnation === got.verified_incarnation ? 'verified' : 'changed';
        } catch { /* A read failure cannot establish that the record is missing. */ }
      }
      rows.push({ key, status });
    }
    return { rows };
  };
  const undo = async ({ owner, body }) => {
    const entry = history().find((r) => r.key === body.key);
    if (!entry || entry.done || body.confirmed !== true) changed();
    const kit = kitOf(), { receipt, code } = entry;
    if (code) {
      const member = current(settings.current, code);
      if (!unchanged(entry, member) || linked(settings.current, code)) changed();
      const rest = settings.current.team.filter((r) => r !== member);
      save({ team: entry.prior ? [...rest, { ...entry.prior, revision: member.revision + 1 }] : rest });
    } else {
      if (!receipt || !kit.start.undoImport) changed();
      const line = await owner(), got = await inspect(line, kit, receipt);
      if (!got.record || entry.version !== digest(got.record) || got.verified_incarnation !== entry.incarnation) changed();
      const message = await kit.start.undoImport({ ...source(line, kit), receipt,
        run: (recipe, args) => runAsOwner(line, kit, recipe, args),
        trash: () => {
          if (!entry.incarnation) stop('Update Recued to allow safe removal of unchanged settings.');
          return line.call('records.trash.move', { owner: { publisher: receipt.publisher, pack_slug: receipt.pack },
            entity: receipt.entity, id: receipt.id, expected_version: got.record._record.version,
            expected_revision: got.record._record.revision, expected_incarnation: entry.incarnation });
        } });
      if (message) stop(message);
      shop()?.refresh();
    }
    save({ imports: history().map((r) => r === entry ? { ...entry, done: true } : r) });
    return imports();
  };

  const memberOf = ({ code, revision }) => {
    kitOf();
    const member = current(settings.current, code);
    if (!member || member.revision !== revision) changed();
    return member;
  };
  const forNewKey = (who, name, job) => {
    const member = memberOf(who);
    if (member.left || member.name !== name || member.job !== job || linked(settings.current, member.code)) changed();
    return { member: member.code };
  };
  const staff = async ({ owner, hide, body }) => {
    const { action, contract_id, confirmed } = body, member = memberOf(body);
    const { people } = settings.current, account = linked(settings.current, member.code);
    if (confirmed !== true) throw new OwnerError('other');
    if (action === 'return' && member.left && !account) {
      saveMember({ code: member.code, left: undefined, since: now() });
    } else if (action === 'link' && !account && !member.left) {
      const person = people.find((p) => p.contract_id === contract_id);
      if (!person || person.member || person.job !== member.job) changed();
      save({ people: people.map((p) => p === person ? { ...p, member: member.code } : p) });
    } else if (action === 'unlink' && account && account.contract_id === contract_id) {
      save({ people: people.map((p) => p === account ? { ...p, member: undefined } : p) });
    } else if (action === 'leave' && !member.left && (account?.contract_id ?? null) === contract_id) {
      if (account) { await turnOff(await owner(), account.contract_id); hide(account.name); }
      const team = settings.current.team.map((p) => p === member ? { ...p, left: now(), revision: p.revision + 1 } : p);
      save({ team, people: people.filter((p) => p !== account) });
      if (account) shop()?.recheck();
    } else changed();
    return {};
  };
  return {
    forNewKey,
    api: {
      'POST /api/setup/start-plan': ({ body }) => { save({ startPlan: choices(kitOf(), body) }); return {}; },
      'POST /api/setup/start-check': check,
      'POST /api/setup/start-preview': async ({ owner, body }) => ({ rows: (await review(owner, body.id, body.rows)).results }),
      'POST /api/setup/start-save': apply,
      'POST /api/setup/start-imports': imports,
      'POST /api/setup/start-recheck': recheck,
      'POST /api/setup/start-undo': undo,
      'POST /api/setup/team': staff,
    },
  };
};
