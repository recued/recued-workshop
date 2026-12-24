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
/** The recipe that hands a layout over has it in its first step. */
const layoutsIn = (recipes) => [...recipes].flatMap(([id, { steps }]) => { const value = steps[0].sources?.[0]; return value?.layout === 1 ? [{ id, layout: value }] : []; });

export const readKits = async (root = ROOT) => {
  const shared = packIn(join(root, 'shared')), kits = [];
  for (const { name: id } of readdirSync(join(root, 'industries'), { withFileTypes: true }).filter((one) => one.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const home = join(root, 'industries', id); if (!existsSync(join(home, 'kit.mjs'))) continue;
    const { default: kit } = await import(pathToFileURL(join(home, 'kit.mjs')).href), pack = packIn(home), [own] = layoutsIn(pack.recipes), needs = appNeeds([own.layout]);
    const nameOf = (recipe) => (pack.recipes.get(recipe) ?? shared.recipes.get(recipe))?.metadata.name ?? recipe;
    kits.push({
      id, name: kit.name, for: kit.for, publisher: pack.publisher, layout: own.id.slice(0, -'-layout'.length), nameOf,
      // What each pack is called, who makes it, and what it asks for beyond its own records. Of ours the version is known too.
      pack: { slug: pack.slug, name: pack.name, publisher: pack.publisher, version: pack.version, needs: pack.requires, ours: true, layout: own.layout },
      brings: pack.dependencies.map(({ slug }) => (slug === shared.slug ? { slug, name: shared.name, publisher: shared.publisher, version: shared.version, needs: shared.requires, ours: true } : { slug, needs: [], ...kit.brings?.[slug] })),
      // The app's own two keys: one reads what every screen shows, the other serves the customers' page and nothing else.
      keys: { screens: [...needs.board, own.id], customers: needs.page },
      jobs: kit.jobs.map((job) => ({ as: 'phone', ...job })), first: kit.first ?? [], starts: kit.starts ?? '', asks: kit.asks ?? [], extras: (kit.extras ?? []).map((extra) => ({ ...extra, recipes: [extra.recipe, ...(extra.with ?? [])] })),
    });
  }
  return kits;
};
