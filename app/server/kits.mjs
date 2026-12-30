/** The industries this app can set up. Each is a folder in `industries/` with a `kit.mjs`: who it is for, who works there and what each
 *  may do, what it needs on its first day, and what the shop fills in and turns on later. The names of the recipes, the packs and the layout come
 *  from the files beside it, so the setup page can say all it will do before anyone agrees to it. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { appNeeds } from './layout.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
/** A pack as its folder has it: what it is called, and its recipes by id. */
const packIn = (home) => {
  const { slug, name, publisher, version, requires = [], dependencies = [] } = read(join(home, 'pack.json')), folder = join(home, 'recipes');
  return { slug, name, publisher, version, requires, dependencies, recipes: new Map(readdirSync(folder).filter((file) => file.endsWith('.json')).map((file) => { const recipe = read(join(folder, file)); return [recipe.recipe_id, recipe]; })) };
};
/** An add-on is a pack without its own app. Alongside the apps it can serve several, inside an app it serves just that one. */
const addonsIn = (home) => readdirSync(home, { withFileTypes: true })
  .filter((one) => one.isDirectory() && !existsSync(join(home, one.name, 'kit.mjs')) && existsSync(join(home, one.name, 'pack.json')))
  .map((one) => packIn(join(home, one.name)));
/** The recipe that hands a layout over has it in its first step. */
const layoutsIn = (recipes) => [...recipes].flatMap(([id, { steps }]) => { const value = steps[0].sources?.[0]; return value?.layout === 1 ? [{ id, layout: value }] : []; });

export const readKits = async (root = ROOT) => {
  const shared = packIn(join(root, 'shared')), common = addonsIn(join(root, 'industries')), kits = [];
  for (const { name: id } of readdirSync(join(root, 'industries'), { withFileTypes: true }).filter((one) => one.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const home = join(root, 'industries', id); if (!existsSync(join(home, 'kit.mjs'))) continue;
    const { default: kit } = await import(pathToFileURL(join(home, 'kit.mjs')).href), pack = packIn(home), [own] = layoutsIn(pack.recipes), needs = appNeeds([own.layout]);
    const addons = [...addonsIn(home), ...common], nameOf = (recipe) => [pack, shared, ...addons].map(({ recipes }) => recipes.get(recipe)).find(Boolean)?.metadata.name ?? recipe;
    const itself = { slug: pack.slug, name: pack.name, publisher: pack.publisher, version: pack.version, needs: pack.requires };
    /** What turning an extra on installs: its add-on, and of what that one needs only what is not there yet. Those stay as the owner has them. */
    const broughtBy = ({ pack: slug, brings = {}, upgradeFrom }) => {
      const addon = addons.find((one) => one.slug === slug); if (addon === undefined) return {};
      const target = { slug, name: addon.name, publisher: addon.publisher, version: addon.version, needs: addon.requires, ours: true };
      if (upgradeFrom) target.upgradeFrom = upgradeFrom;
      return { packs: { pack: target, brings: addon.dependencies.map((one) => (one.slug === pack.slug ? itself : { slug: one.slug, oldest: one.min_version, needs: [], ...brings[one.slug] })) } };
    };
    const extras = (kit.extras ?? []).map((extra) => ({ ...extra, ...broughtBy(extra), recipes: extra.requiresPack || extra.localOnly ? [] : [extra.recipe, ...(extra.with ?? [])] }));
    kits.push({
      id, pathWord: kit.pathWord ?? 'shop', name: kit.name, for: kit.for, publisher: pack.publisher, layout: own.id.slice(0, -'-layout'.length), nameOf,
      variablesOf: recipe => pack.recipes.get(recipe)?.variables,
      ...(kit.intro ? { intro: kit.intro, staffTools: kit.staffTools, start: kit.start } : {}),
      ...(kit.training && { training: kit.training }),
      ...(kit.prospects && { prospects: kit.prospects }),
      ...(kit.shortlist && { shortlist: kit.shortlist }),
      ...(kit.lineTaxes && { lineTaxes: kit.lineTaxes }),
      ...(kit.transfer && { transfer: kit.transfer }),
      ...(kit.templates && { templates: kit.templates }),
      ...(kit.guide ? { guide: kit.guide } : {}),
      ...(kit.operations && { operations: kit.operations }),
      ...(kit.migrations && { migrations: kit.migrations }),
      ...(kit.automations && { automations: kit.automations }),
      // What each pack is called, who makes it, and what it asks for beyond its own records. Of ours the version is known too.
      pack: { ...itself, ours: true, layout: own.layout },
      brings: pack.dependencies.map(({ slug }) => (slug === shared.slug ? { slug, name: shared.name, publisher: shared.publisher, version: shared.version, needs: shared.requires, ours: true } : { slug, needs: [], ...kit.brings?.[slug] })),
      // The app's own two keys: one reads what every screen shows, the other serves the customers' page and nothing else.
      keys: { screens: [...needs.board, own.id], customers: needs.page },
      jobs: kit.jobs.map((job) => ({ as: 'phone', ...job })), first: kit.first ?? [], starts: kit.starts ?? '', extras,
      // What an extra has to be told is asked on its own place on the page, once it is on.
      asks: [...(kit.asks ?? []), ...extras.filter((extra) => extra.ask).map(({ ask, recipe, pack: slug, connection }) => ({ ...ask, extra: recipe, connection, saved: { pack: slug, ...ask.saved } }))],
    });
  }
  return kits;
};

/** Pack names and mail access for the same review in setup and Manager. */
export function extraPacks(kit, { packs }) {
  if (!packs) return {};
  const brings = packs.brings.filter(({ slug, missing, ours }) => slug !== kit.pack.slug && (!missing || ours));
  return {
    packs: [packs.pack, ...brings].flatMap(({ name, along = [] }) => [name, ...along]),
    mails: brings.filter(({ needs }) => needs.includes('mail_send')).map(({ name }) => name),
  };
}

/** Public presentation hints, only on the matching industry’s own layout. */
export const toolsIn = (kits) => {
  const tools = new Map(kits.filter((kit) => kit.staffTools).map((kit) => [kit.layout, kit.staffTools]));
  return (id) => tools.get(id);
};
