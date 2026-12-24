/** What the setup page does in Recued, as its owner: puts an industry's packs there, and makes a contract and a key for each screen and
 *  person. Whoever pressed the button has read what each key may do, so Recued is told "Always" for exactly that, and the first tap of
 *  the day waits for nobody. */
import { OwnerError } from './owner.mjs';

const MINUTES = 60;
const refused = (why, say) => { throw new OwnerError(why, say); };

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
/** A contract with these recipes and nothing else, and its one key. `also`: a switch one of them needs, such as the owner's mail. `made` is told
 *  of the contract the moment it is there. Whoever asks for one turns it off again when something goes wrong after that. */
export const makeKey = async (owner, { name, recipes, also, publisher }, made) => {
  const { contract_id } = await owner.call('collection.contract.mintContract', { display_name: name, scope: {}, key_authority: 'contract' }); await made(contract_id, name);
  await letRun(owner, contract_id, { recipes, also, publisher });
  // The key comes last, so there is none to hand out before everything is in place.
  return { contract_id, key: await issue(owner, { contract_id, name }) };
};
const issue = async (owner, { contract_id, name }) => (await owner.call('chat.inbound_token.issue', { label: name, contract_id, grants: {}, concurrency_tier: 5, chat_mode: null })).bearer_plaintext;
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
 *  stays as the owner has it. */
const putPacks = async (owner, { pack, brings }) => {
  const { installed_versions = [] } = await owner.call('packs.list', undefined, 2 * MINUTES), there = new Map(installed_versions.map((one) => [one.slug, one])), all = [...brings, pack];
  const byWhom = ({ name, publisher }, found) => { if (found.publisher !== publisher) refused('other_pack', name); };
  // The app and our packs belong together: a recipe that is newer than the app may ask for what the app does not send.
  const newer = ({ version }, found) => { if (version !== undefined && found.version > version) refused('app_older'); };
  for (const one of all) { const found = there.get(one.slug); if (found !== undefined) { byWhom(one, found); newer(one, found); if (found.version < one.version) refused('pack_older', one.name); } }
  const seen = [];
  for (const one of all.filter(({ slug, ours }) => ours || !there.has(slug))) {
    const { manifest, manifest_review_hash, failure } = await owner.call('packs.resolveBySlug', { slug: one.slug }, 2 * MINUTES);
    if (manifest === null && failure.code !== 'unresolved') refused('pack', failure.message);
    if (manifest === null || manifest.version < one.version) refused('unpublished', one.name);
    byWhom(one, manifest); newer(one, manifest); seen.push({ slug: one.slug, granted_permissions: one.needs, install_scope: MAY, expected_manifest_hash: manifest_review_hash });
  }
  for (const what of seen) { const { result } = await owner.call('packs.installBySlug', what, 5 * MINUTES); if (result?.ok !== true) refused('pack', result?.failure?.message); }
};

const savedIn = (kit, { publisher = kit.publisher, pack = kit.pack.slug, entity, id }) => ({ owner: { publisher, pack_slug: pack }, entity, id });
/** A record of the shop's as it is saved now, or null. */
export const savedNow = async (owner, kit, saved) => (await owner.call('records.get', savedIn(kit, saved))).record;
/** All of a kind, as they are saved now. */
export const savedList = async (owner, kit, { publisher = kit.publisher, pack = kit.pack.slug, entity, filters, sort }) => (await owner.call('records.search', { owner: { publisher, pack_slug: pack }, entity, limit: 200, ...(filters ? { filters: filters() } : {}), ...(sort ? { sort } : {}) })).records;
/** Runs a recipe as the owner does in Recued. What it refuses, it says in its own words, but for one thing: a pack that may only read. */
export const runAsOwner = async (owner, kit, recipe_id, config) => {
  const run = await owner.call('execute', { recipe_id, config, trigger_source: 'manual' }); if (run.success === true) return run;
  const said = run.errors?.[0]?.message, pack = /^'[\w-]+\.([\w-]+)\..*\(operation_not_granted\)$/.exec(said)?.[1];
  return pack === undefined ? refused('said', said) : refused('level', [kit.pack, ...kit.brings].find(({ slug }) => slug === pack)?.name ?? pack);
};

/** All of it, one step after the other. `step` is told which one, so the page can show how far it is, and `made` of every contract. When something
 *  goes wrong, those are turned off again: nobody has their keys. The packs stay, and do nothing by themselves. */
export const install = async (owner, kit, step, made) => {
  const key = (name, recipes) => makeKey(owner, { name, recipes, publisher: kit.publisher }, made), keys = {};
  step('recued'); await newEnough(owner);
  step('packs'); await putPacks(owner, kit);
  step('screens'); keys.screens = await key(`${kit.name}: screens`, kit.keys.screens);
  if (kit.keys.customers.length > 0) { step('customers'); keys.customers = await key(`${kit.name}: customers’ page`, kit.keys.customers); }
  step('you'); keys.you = await key('Owner', kit.jobs[0].recipes);
  for (const { recipe, saved, values } of kit.first) { step('first'); if (await savedNow(owner, kit, saved) === null) await runAsOwner(owner, kit, recipe, values); }
  return keys;
};
