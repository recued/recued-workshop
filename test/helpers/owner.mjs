/** A made-up Recued as its owner reaches it, for what the setup does there. It keeps what a real one would: contracts, what each may
 *  run, their keys, the packs and the shop's records. `test/shop/install.test.mjs` plays the same against a real one. */
import { createHash } from 'node:crypto';
import { OwnerError } from '../../app/server/owner.mjs';

/** `recipes`: what `recipe.get` finds, by id. `market`: the packs its marketplace has, each with its version, who made it, the ones it brings and what its service has to allow (`wants`; `unsure` when that cannot be checked).
 *  `packs`: the ones that are there, each with its version, who made it and what it may do with its records.
 *  `connections`: for a pack that signs in somewhere, `on` its list, `off` those of them that were deleted, the `chosen` one, and what is `free` to be put there.
 *  `leads`: connections by name, and where each leads. `names`: those it has on the internet, as it lists them. `way`: its public `port`, whether Reception is `open` there and why it cannot be (`failure`), whether it asks
 *  the router (`asks`) and what that `says`, one after the other, its address in the network (`lan`), and Reception's switch there (`inside`) and list of paths (`programs`). */
export const makeOwner = ({ recipes = new Map(), market = {}, packs = {}, records = {}, connections = {}, leads = {}, names = [], way = {}, old = false, phone } = {}) => {
  const contracts = new Map(), calls = [], lines = new Set(), devices = new Set(), schedules = [], dishes = []; let n = 0, paired = 0, failAt = null, goes = false, gone = false, left = 0;
  const live = (id) => { const one = contracts.get(id); if (one === undefined || one.off) throw new OwnerError('not_found', 'This contract is not there any more, or it has ended.'); return one; };
  const by = ({ publisher = 'recued-workshop' }) => publisher, printOf = (slug) => createHash('sha256').update(JSON.stringify([slug, market[slug]])).digest('hex');
  // As a real one does: whatever a pack needs of its service is a question at every install, also when the pack is there and nothing is new.
  const review = (slug) => {
    const { wants, unsure } = market[slug] ?? {}, changes = wants ? [{ pack_slug: slug, required_scopes: wants, ...(packs[slug] ? { previous_scopes: packs[slug].allowed ?? [] } : { previous_scopes: [] }) }] : [];
    return { fingerprint: createHash('sha256').update(JSON.stringify([slug, changes])).digest('hex'), resolved: !unsure, changes };
  };
  const programs = way.programs ?? [], portNow = () => ({ reception_public: way.open === true, public_port: { port: way.port ?? 443, listening: way.open === true && way.failure === undefined, ...(way.failure ? { failure: way.failure } : {}) } });
  const exposure = () => ({ state: { resolution: { reception: { lan: way.inside === true, public: way.open === true } } } });
  const does = {
    'collection.contract.allowAhead': ({ contract_id, recipes: which }) => {
      if (old) throw new OwnerError('unknown_method', 'Unknown method'); if (!Array.isArray(which) || which.length === 0) throw new OwnerError('bad_request', 'contract_id and the recipes read are required');
      const one = live(contract_id); for (const { recipe_id, review_id } of which) { if (review_id !== `read-${recipe_id}`) throw new OwnerError('conflict', 'It changed since it was read.'); one.always.add(recipe_id); } return { allowed: which.map((each) => each.recipe_id) };
    },
    'collection.contract.approvalsAhead': ({ contract_id }) => { const one = live(contract_id); return { name: one.name, recipes: [...one.may].map((entry) => entry.split('/').at(-1)).filter((id) => !one.always.has(id) && !id.startsWith('see-')).map((recipe_id) => ({ recipe_id, review_id: `read-${recipe_id}`, question: {} })) }; },
    'collection.contract.mintContract': ({ display_name }) => { const contract_id = `c${(n += 1)}`; contracts.set(contract_id, { contract_id, name: display_name, may: new Set(), always: new Set(), keys: new Map(), off: false }); return { contract_id }; },
    // Ending one a second time changes nothing.
    'collection.contract.revokeContract': ({ contract_id }) => { const one = contracts.get(contract_id); if (one === undefined) throw new OwnerError('not_found', 'No such contract'); one.off = true; one.keys.clear(); return { ok: true }; },
    'contract.grant.write': ({ contract_id, entry_key, granted }) => { live(contract_id).may[granted ? 'add' : 'delete'](entry_key); return { ok: true, granted }; },
    'contract.grant.read': ({ contract_id }) => ({ grants: [...live(contract_id).may].map((entry_key) => ({ entry_key, granted: true, set_at: 0 })) }),
    'collection.contract.listContracts': ({ contract_id } = {}) => ({ contracts: [...contracts.values()]
      .filter(c => !contract_id || c.contract_id === contract_id)
      .map(c => ({ contract_id: c.contract_id, lifecycle_state: c.off ? 'revoked' : 'active' })) }),
    'chat.inbound_token.list': () => ({ tokens: [...contracts.values()].flatMap(({ contract_id, name, keys }) =>
      [...keys].map(([token_id, key]) => ({ token_id, contract_id, label: name, revoked_at: null,
        bearer_hash: createHash('sha256').update(key).digest('hex') }))) }),
    'chat.inbound_token.issue': ({ contract_id, label }) => { const one = live(contract_id); if (one.keys.size > 0) throw new OwnerError('bad_request', 'This contract already has a key.'); const token_id = `t${(n += 1)}`, bearer_plaintext = `key-for-${label}-number-${n}`; one.keys.set(token_id, bearer_plaintext); return { record: { token_id }, bearer_plaintext }; },
    'chat.inbound_token.delete': ({ token_id }) => { let deleted = false; for (const one of contracts.values()) deleted = one.keys.delete(token_id) || deleted; return { deleted }; },
    'packs.list': () => ({ packs: [], installed_versions: Object.entries(packs).map(([slug, one]) => ({ slug, version: one.version, publisher: by(one) })) }),
    'packs.resolveBySlug': ({ slug }) => (market[slug] === undefined ? { manifest: null, failure: { code: 'unresolved', message: `packs.resolveBySlug: pack "${slug}" was not found on the marketplace` } } : { manifest: { slug, version: market[slug].version, publisher: by(market[slug]), ...(market[slug].wants ? { contents: [{ type: 'composition', composition: { ingredients: [{ operations: { read: { required_scopes: market[slug].wants } } }] } }] } : {}) }, manifest_review_hash: printOf(slug) }),
    'packs.install_preview': ({ slug }) => ({ vendor_permissions: review(slug) }),
    // As a real one does: only the pack that was looked at, and one that comes along unnamed may only read.
    'packs.installBySlug': ({ slug, install_scope, dependency_install_scopes = [], expected_manifest_hash, vendor_permission_consent: yes }) => {
      const no = (code, message) => ({ result: { ok: false, failure: { code, message } } }), { version, brings = [] } = market[slug] ?? {}; if (version === undefined) return no('unresolved', `${slug} is not on the marketplace`);
      if (expected_manifest_hash !== undefined && expected_manifest_hash !== printOf(slug)) return no('review_stale', `pack "${slug}" changed since it was reviewed`);
      const { changes, resolved, fingerprint } = review(slug);
      if ((changes.length > 0 || !resolved) && yes?.fingerprint !== fingerprint) return no('review_stale', 'Vendor permissions or saved connections changed. Refresh the permission review before installing.');
      if (changes.length > 0 && yes.reconnect_later !== true) return no('permission_denied', 'Review vendor permissions and choose whether to install and reconnect later.');
      const along = brings.filter((each) => packs[each] === undefined), wrong = dependency_install_scopes.find(({ pack_slug }) => !along.includes(pack_slug)); if (wrong !== undefined) return no('validator_rejected', `an Access choice names pack "${wrong.pack_slug}", which this install does not bring in`);
      for (const each of along) packs[each] = { version: market[each].version, publisher: by(market[each]), access: dependency_install_scopes.find(({ pack_slug }) => pack_slug === each)?.install_scope.access ?? 'read' };
      packs[slug] = { version, publisher: by(market[slug]), access: install_scope?.access ?? 'read', ...(market[slug].wants ? { allowed: market[slug].wants } : {}) }; return { result: { ok: true } };
    },
    // The one a run uses is the only one that is set up, or else the one its owner chose.
    'packs.connections.list': ({ pack_slug }) => {
      const { slot, on = [], off = [], chosen, free = [] } = (packs[pack_slug] && connections[pack_slug]) ?? {}, ready = on.filter((name) => !off.includes(name)), used = ready.length > 1 ? chosen : ready[0], named = (name) => ({ connection_name: name, display_name: name });
      return { pack_slug, slots: slot === undefined ? [] : [{ slot, catalogs: [slot], connections: on.map((name) => ({ ...named(name), enrolled: !off.includes(name), is_default: name === used })), candidates: free.map(named) }] };
    },
    'packs.connections.add': ({ pack_slug, slot, connection_name }) => {
      const one = connections[pack_slug]; if (one?.slot !== slot || !one.free?.includes(connection_name)) throw new OwnerError('bad_request', `packs.connections.add: '${connection_name}' is not a connection this pack can use for '${slot}'`);
      one.free = one.free.filter((name) => name !== connection_name); one.on = [...one.on ?? [], connection_name]; return does['packs.connections.list']({ pack_slug });
    },
    'collection.connection.list': () => ({ connections: Object.entries(leads).map(([name, { base_url }]) => ({ name, kind: 'api', display_name: name, base_url })) }),
    'collection.connection.enroll': ({ name, config: { base_url }, auth, if_name_taken }) => { if (leads[name] !== undefined && if_name_taken === 'refuse') throw new OwnerError('conflict', 'You already have a connection with this name.'); leads[name] = { base_url, auth }; return { connection: { name, base_url } }; },
    'collection.connection.delete': ({ name }) => { const deleted = leads[name] !== undefined; delete leads[name]; return { deleted }; },
    'collection.hostname.list': () => ({ hostnames: names }),
    'collection.hostname.get': ({ hostname }) => ({ hostname: names.find((each) => each.hostname === hostname) ?? null }),
    'reception.program.list': () => { if (old) throw new OwnerError('unknown_method'); return { programs, ...portNow() }; },
    'reception.program.set': ({ word, port, enabled }) => {
      let program = programs.find((one) => one.word === word);
      if (!program) { if (programs.length >= 20) throw new OwnerError('too_many'); program = { word, enabled: true }; programs.push(program); }
      Object.assign(program, { port, enabled: enabled ?? program.enabled }); return { program, ...portNow() };
    },
    'reception.program.remove': ({ word }) => { const i = programs.findIndex((one) => one.word === word); if (i >= 0) programs.splice(i, 1); return { removed: i >= 0 }; },
    'exposure.get': exposure,
    'exposure.set_path_resolution': ({ path, resolution }) => {
      if (path !== 'reception' || typeof resolution.lan !== 'boolean' || typeof resolution.public !== 'boolean') throw new OwnerError('bad_request');
      way.inside = resolution.lan; way.open = resolution.public; return exposure();
    },
    'network.local_urls': () => ({ urls: [{ url: 'http://localhost:7717', kind: 'loopback' }, ...(way.lan ? [{ url: `http://${way.lan}:7717`, kind: 'lan' }] : [])] }),
    'network.port_mapping': () => ({ enabled: way.asks === true, ...(way.asks ? { support: 'enabled', checked_at: Date.now(), ...((way.says?.length > 1 ? way.says.shift() : way.says?.[0]) ?? { outcome: 'mapped' }) } : { support: 'enabled', outcome: 'idle', checked_at: 1 }), ...(way.cgnat ? { cgnat: true } : {}) }),
    'server.setConfigField': ({ key, value }) => { if (key !== 'network.auto_port_mapping') throw new OwnerError('bad_request', `Unknown key ${key}`); way.asks = value; return { ok: true }; },
    'pair.revoke': ({ instance_id }) => { if (!devices.delete(instance_id)) throw new OwnerError('not_found', `instance_id ${instance_id} is not paired with this server`); return { ok: true }; },
    'recipe.get': ({ recipe_id }) => { const recipe = recipes.get(recipe_id); return { recipe: recipe === undefined ? null : { recipe_id, publisher_id: recipe.publisher_id, recipe } }; },
    'records.get': ({ owner, entity, id }) => ({ record: records[`${owner.pack_slug}/${entity}/${id}`] ?? null }),
    // In the order they were kept, and with the plain filters; one that compares is the real one's work.
    'records.search': ({ owner, entity, filters = {} }) => { const at = `${owner.pack_slug}/${entity}/`; return { records: Object.entries(records).filter(([key, record]) => key.startsWith(at) && Object.entries(filters).every(([name, wanted]) => typeof wanted === 'object' || record[name] === wanted)).map(([key, record]) => ({ id: key.slice(at.length), ...record })) }; },
    // A schedule belongs to its recipe as the owner has it there. Pausing that recipe, or starting it again, takes its schedules along.
    'schedules.list': ({ recipe_id }) => ({ schedules: schedules.filter((each) => each.recipe_id === recipe_id) }),
    'schedules.create': ({ recipe_id, publisher_id, ...more }) => { const dish_id = `the ${recipe_id} there is`, schedule = { schedule_id: `s${(n += 1)}`, recipe_id, publisher_id, dish_id, ...more }; if (!dishes.some((each) => each.dish_id === dish_id)) dishes.push({ dish_id, recipe_id, enabled: true }); schedules.push(schedule); return { schedule }; },
    'schedules.update': ({ schedule_id, ...more }) => { const schedule = schedules.find((each) => each.schedule_id === schedule_id); if (schedule === undefined) throw new OwnerError('not_found', 'Schedule not found'); return { schedule: Object.assign(schedule, more) }; },
    'notifications.describe': () => ({ rows: [], ...(phone === undefined ? {} : { reaches_phone: phone }) }),
    'dishes.list': ({ recipe_id }) => ({ dishes: dishes.filter((each) => each.recipe_id === recipe_id) }),
    'dishes.update': ({ dish_id, enabled }) => { const dish = dishes.find((each) => each.dish_id === dish_id); dish.enabled = enabled; for (const each of schedules) if (each.dish_id === dish_id) each.enabled = enabled; return { dish }; },
    execute: ({ recipe_id, config }) => one.onRun?.(recipe_id, config) ?? { success: true, errors: [], output: {} },
  };
  const callOver = (line) => async (method, args = {}) => {
    calls.push([method, args]); await one.before?.(method, args);
    if (calls.length === failAt) { if (goes) { gone = true; lines.clear(); } throw new OwnerError('silent'); }
    if (gone || (line !== null && !lines.has(line))) throw new OwnerError('silent');
    if (does[method] === undefined) throw new OwnerError('unknown_method', `Unknown method: ${method}`);
    const answer = structuredClone(does[method](args)); await one.after?.(method, args); return answer;
  };
  const one = {
    contracts, calls, records, packs, market, connections, leads, names, way, schedules, dishes, onRun: null, before: null, after: null, call: callOver(null),
    alive: () => [...contracts.values()].filter((each) => !each.off), named: (name) => [...contracts.values()].find((each) => each.name === name && !each.off),
    /** The n-th call from now does not get an answer. With `gone`, nothing does any more, and every line is cut, until it is `back`. */
    failOn: (nth, { gone: all = false } = {}) => { failAt = calls.length + nth; goes = all; }, back: () => { gone = false; },
    /** A line of its own, as pairing gives one. */
    line: () => { if (gone) throw new OwnerError('silent'); const line = {}, id = `device-${(paired += 1)}`; lines.add(line); devices.add(id);
      // A line that was cut cannot take its device off, and says that it did not.
      const call = callOver(line); return { id, call, open: () => lines.has(line), leave: async () => { const off = await call('pair.revoke', { instance_id: id }).then(() => true, () => false); lines.delete(line); if (off) left += 1; return off; } }; },
    /** It paired, and the line never opened: the device is there all the same. */
    half: () => { const id = `device-${(paired += 1)}`; devices.add(id); return id; },
    lines: () => lines.size, left: () => left, devices: () => [...devices],
  };
  return one;
};
