/** What the setup page does in Recued, as its owner: puts an industry's packs there, and makes a contract and a key for each screen and
 *  person. Whoever pressed the button has read what each key may do, so Recued is told "Always" for exactly that, and the first tap of
 *  the day waits for nobody. */
import { APP, OF_ONE_KEY, ofService } from './door.mjs';
import { OwnerError } from './owner.mjs';

const MINUTES = 60;
// The owner selects these contract names in another pack's sharing screen.
export const contractName = (kit, name) => kit.shortlist ? kit.name + ' · ' + name : name;
const refused = (why, say, pack, wants) => { throw new OwnerError(why, say, pack, wants); };

/** Recued learned to take "Always" ahead of the first run after 26.12.14. An older one does not know the call at all. */
export const newEnough = async (owner) => {
  await owner.call('collection.contract.allowAhead', { contract_id: 'none', recipes: [] }).catch((error) => { if (error.why === 'unknown_method') refused('old'); if (error.why === 'silent') throw error; });
};

/** Lets a contract run these recipes. What Recued would ask about the first time is answered "Always", because the owner has just agreed to it.
 *  Only for these: another recipe of the contract may ask because the owner wants it to. */
export const letRun = async (owner, contract_id, { recipes, also = [], publisher }) => {
  for (const entry_key of [...recipes.map((id) => `recipe.${publisher}/${id}`), ...also]) await owner.call('contract.grant.write', { contract_id, entry_key, granted: true });
  const { recipes: ahead } = await owner.call('collection.contract.approvalsAhead', { contract_id }), agreed = ahead.filter(({ recipe_id }) => recipes.includes(recipe_id));
  if (agreed.length > 0) await owner.call('collection.contract.allowAhead', { contract_id, recipes: agreed.map(({ recipe_id, review_id }) => ({ recipe_id, review_id })) });
};
/** Takes it back. */
export const stopRun = async (owner, contract_id, { recipes, also = [], publisher }) => { for (const entry_key of [...recipes.map((id) => `recipe.${publisher}/${id}`), ...also]) await owner.call('contract.grant.write', { contract_id, entry_key, granted: null }); };
/** A contract with these recipes and nothing else, and its one key. `also`: additional grants, with normal approvals. `made` is told
 *  of the contract the moment it is there. Whoever asks for one turns it off again when something goes wrong after that. */
export const makeKey = async (owner, { name, recipes, also, publisher }, made) => {
  const { contract_id } = await owner.call('collection.contract.mintContract', { display_name: name, scope: {}, key_authority: 'contract' }); await made(contract_id, name);
  await letRun(owner, contract_id, { recipes, also, publisher });
  // The key comes last, so there is none to hand out before everything is in place.
  return { contract_id, key: await issue(owner, { contract_id, name }) };
};
const issue = async (owner, { contract_id, name }) => (await owner.call('chat.inbound_token.issue', { label: name, contract_id, grants: {}, concurrency_tier: OF_ONE_KEY, chat_mode: null })).bearer_plaintext;
/** Recued shows a key once. For another phone, or a lost one, the old key goes and the same contract gets a new one. Which key it has is looked
 *  up: an earlier try may have made one that nobody was told of, and a contract takes no second. */
export const newKey = async (owner, { contract_id, name }) => {
  const { tokens } = await owner.call('chat.inbound_token.list');
  for (const { token_id } of tokens.filter((one) => one.contract_id === contract_id)) await owner.call('chat.inbound_token.delete', { token_id });
  return issue(owner, { contract_id, name });
};
/** Whatever is done to a contract that somebody already ended in Recued is done. */
export const unlessEnded = (error) => { if (error.why !== 'not_found') throw error; };
export const turnOff = (owner, contract_id) => owner.call('collection.contract.revokeContract', { contract_id, reason: 'Turned off in the shop app’s setup' }).catch(unlessEnded);

/** What each pack may do with its own records: read, add and change them. Recued lets no run go further, the owner's own included, and
 *  a pack that only comes along with another gets "Read only" unless it is named. None of the app's recipes deletes anything. */
const MAY = { access: 'write' };
/** The industry's pack, and before it the ones it needs. A name on the marketplace belongs to whoever took it first, so all of them are looked at
 *  before any is installed: who made it, and which version it is. Then Recued is told to install exactly what was looked at.
 *  Ours are installed again when they are there: that is how Recued lets a pack do more than it could. A pack of somebody else's that is there
 *  stays as the owner has it, unless it is older than the `oldest` that will do. */
export const resolvePacks = async (owner, { pack, brings }) => {
  const { installed_versions = [] } = await owner.call('packs.list', undefined, 2 * MINUTES), there = new Map(installed_versions.map((one) => [one.slug, one])), all = [...brings, pack];
  const byWhom = ({ name, publisher }, found) => { if (found.publisher !== publisher) refused('other_pack', name); };
  // The app and our packs belong together: a recipe that is newer than the app may ask for what the app does not send.
  const newer = ({ version }, found) => { if (version !== undefined && found.version > version) refused('app_older'); };
  const older = ({ version, oldest = version }, found) => found.version < oldest;
  for (const one of all) {
    const found = there.get(one.slug);
    if (!found) {
      if (one.missing) refused('said', one.missing);
      continue;
    }
    byWhom(one, found); newer(one, found);
    // Only a declared upgrade of our own pack may replace an older install.
    // The available manifest still has to be the version this app expects.
    if (older(one, found) && !(one.ours && one.upgradeFrom === found.version)) refused('pack_older', one.name);
  }
  const seen = [];
  for (const one of all.filter(({ slug, ours }) => ours || !there.has(slug))) {
    const { manifest, manifest_review_hash, failure } = await owner.call('packs.resolveBySlug', { slug: one.slug }, 2 * MINUTES);
    if (manifest === null && failure.code !== 'unresolved') refused('pack', failure.message);
    if (manifest === null || older(one, manifest)) refused('unpublished', one.name);
    byWhom(one, manifest); newer(one, manifest);
    seen.push({ name: one.name, signsIn: JSON.stringify(manifest).includes('"required_scopes"'), slug: one.slug, granted_permissions: one.needs, install_scope: MAY, expected_manifest_hash: manifest_review_hash });
  }
  return seen;
};
/** What the service behind a pack has to allow, such as reading contacts in HubSpot. Recued installs the pack only with the owner's yes to exactly that, so they
 *  read it first: `agreed` is what the page showed them. What the pack has there already, they said yes to before. */
const consentTo = async (owner, { name, slug }, service = name, agreed = []) => {
  const { vendor_permissions: review } = await owner.call('packs.install_preview', { slug }, 2 * MINUTES); if (review === undefined) return {};
  if (!review.resolved) refused('pack', `What ${service} has to allow could not be checked just now. Try again in a moment.`);
  const wants = [...new Set(review.changes.flatMap(({ required_scopes, previous_scopes = [] }) => required_scopes.filter((one) => !previous_scopes.includes(one))))];
  if (wants.some((one) => !agreed.includes(one))) refused('allow', service, name, wants);
  // The service itself is asked when the owner connects it in Recued, before or after this.
  return { vendor_permission_consent: { fingerprint: review.fingerprint, reconnect_later: true } };
};
export const putPacks = async (owner, kit, { reviewed, service, agreed } = {}) => {
  const seen = await resolvePacks(owner, kit);
  if (reviewed && JSON.stringify(seen) !== JSON.stringify(reviewed)) {
    refused('said', 'The available packs changed. Go back and review the installation again.');
  }
  for (const { name, signsIn, ...what } of seen) { const yes = signsIn ? await consentTo(owner, { name, slug: what.slug }, service, agreed) : {}, { result } = await owner.call('packs.installBySlug', { ...what, ...yes }, 5 * MINUTES); if (result?.ok !== true) refused('pack', result?.failure?.message); }
};

/** For an extra whose recipe has Recued fetch files from this app: the connection for that, which nobody has to type in there. `at` are the addresses where it may
 *  find the app, and `check` is the recipe that asks whether it does. The first one that works stays. One of that name that leads elsewhere is not this app's to change. */
const letIn = async (owner, { at, token }, check) => {
  const { connections } = await owner.call('collection.connection.list', { kind: 'api' }), there = connections.find(({ name }) => name === APP);
  if (there !== undefined && !at.includes(there.base_url)) refused('other_connection', there.base_url);
  for (const base_url of at) {
    await owner.call('collection.connection.enroll', { name: APP, kind: 'api', display_name: 'The shop app', config: { base_url }, auth: { type: 'bearer', token }, if_name_taken: 'replace' });
    if ((await owner.call('execute', { recipe_id: check, config: {}, trigger_source: 'manual' }, 2 * MINUTES)).success === true) return;
  }
  await letOut(owner); refused('app_unreached', at.at(-1));
};
export const letOut = (owner) => owner.call('collection.connection.delete', { kind: 'api', name: APP }).catch(unlessEnded);

/** What an extra needs in Recued before anybody may use it: its packs, and the connection it works through. Which one that is, the owner says there. Only when
 *  they have exactly one, and never said that this pack may use it, is it put on the pack's list here: they have just asked for that. `here`: where Recued finds
 *  this app, and what it shows there. `agreed`: what the owner read that the service has to allow. */
export const prepare = async (owner, kit, { packs, connection, ask, fetches, requiresPack }, here, agreed) => {
  if (requiresPack) {
    const { slug, publisher, oldest, message } = requiresPack;
    const { installed_versions = [] } = await owner.call('packs.list');
    if (!installed_versions.some(p => p.slug === slug && p.publisher === publisher && p.version >= oldest)) refused('said', message);
  }
  if (packs !== undefined) await putPacks(owner, packs, { service: connection?.service, agreed });
  if (fetches !== undefined) await letIn(owner, here, fetches);
  if (connection === undefined) return;
  const { pack: pack_slug, slot: name } = connection, { slots } = await owner.call('packs.connections.list', { pack_slug }), slot = slots.find((one) => one.slot === name);
  const { connections = [], candidates = [] } = slot ?? {}, ready = connections.filter(({ enrolled }) => enrolled);
  if (!ready.some(({ is_default }) => is_default)) {
    if (ready.length > 0 || candidates.length !== 1) refused(ready.length + candidates.length === 0 ? 'not_connected' : 'which_connection', connection.service, connection.name);
    await owner.call('packs.connections.add', { pack_slug, slot: name, connection_name: candidates[0].connection_name });
  }
  // One that is there may not be let in any more. What the form offers to choose from is read there, so that says it.
  if (ask?.known) await runAsOwner(owner, kit, ask.known.recipe, {}, connection);
};

const savedIn = (kit, { publisher = kit.publisher, pack = kit.pack.slug, entity, id }) => ({ owner: { publisher, pack_slug: pack }, entity, id });
/** A record of the shop's as it is saved now, or null. */
export const savedNow = async (owner, kit, saved) => (await owner.call('records.get', savedIn(kit, saved))).record;
/** All of a kind, as they are saved now. */
export const savedList = async (owner, kit, { publisher = kit.publisher, pack = kit.pack.slug, entity, filters, sort }) => (await owner.call('records.search', { owner: { publisher, pack_slug: pack }, entity, limit: 200, ...(filters ? { filters: filters() } : {}), ...(sort ? { sort } : {}) })).records;
/** Runs a recipe as the owner does in Recued. What it refuses, it says in its own words, but for these: a pack that may only read, and a service that does not
 *  let this Recued in, or does not answer. `connection`: what that one is called, and the pack that signs in there. */
export const runAsOwner = async (owner, kit, recipe_id, config, { service, name } = {}) => {
  const run = await owner.call('execute', { recipe_id, config, trigger_source: 'manual' }).catch((error) => { if (/^(?:connection_not_set_up|no_connection_profile)$/.test(error.why)) refused('not_connected', service, name); throw error; }); if (run.success === true) return run;
  const said = run.errors?.[0]?.message, pack = /^'[\w-]+\.([\w-]+)\..*\(operation_not_granted\)$/.exec(said)?.[1], theirs = ofService(run.errors?.[0]);
  if (pack !== undefined) refused('level', [kit.pack, ...kit.brings, ...kit.extras.flatMap(({ packs }) => (packs ? [packs.pack, ...packs.brings] : []))].find(({ slug }) => slug === pack)?.name ?? pack);
  return theirs === null || theirs.why === 'said' ? refused('said', theirs?.say ?? said) : refused(theirs.why === 'account' ? 'account' : 'no_answer', service, name);
};

/** All of it, one step after the other. `step` is told which one, so the page can show how far it is, and `made` of every contract. When something
 *  goes wrong, those are turned off again: nobody has their keys. The packs stay, and do nothing by themselves. */
export const install = async (owner, kit, step, made, reviewed) => {
  const key = (name, recipes) => makeKey(owner, { name, recipes, publisher: kit.publisher }, made), keys = {};
  step('recued'); await newEnough(owner);
  step('packs'); await putPacks(owner, kit, { reviewed });
  step('screens'); keys.screens = await key(`${kit.name}: screens`, kit.keys.screens);
  if (kit.keys.customers.length > 0) { step('customers'); keys.customers = await key(`${kit.name}: customers’ page`, kit.keys.customers); }
  step('you');
  const { recipes, also } = kit.jobs[0];
  keys.you = await makeKey(owner, { name: contractName(kit, 'Owner'), recipes, also, publisher: kit.publisher }, made);
  for (const { recipe, saved, values } of kit.first) { step('first'); if (await savedNow(owner, kit, saved) === null) await runAsOwner(owner, kit, recipe, values); }
  return keys;
};
