/** Writes each pack and its recipes from the `pack.mjs` beside them: one source for the rules every staff recipe keeps, so none can be
 *  forgotten in one of them. Change a pack there, never in the JSON. A new folder in `industries/` is found by itself.
 *
 *    npm run packs              writes what changed
 *    npm run packs -- --check   writes nothing, and says what is out of date */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ROOT = join(import.meta.dirname, '..');
const foldersIn = (path) => readdirSync(join(ROOT, path), { withFileTypes: true }).filter((one) => one.isDirectory()).map((one) => `${path}/${one.name}`).sort();
/** The folders with a pack: the one every industry needs, one for each industry, and in there one for each add-on that a shop can turn on. */
export const HOMES = ['shared', ...foldersIn('industries').flatMap((industry) => [industry, ...foldersIn(industry).filter((path) => existsSync(join(ROOT, path, 'pack.mjs')))])];
const sources = await Promise.all(HOMES.map((home) => import(pathToFileURL(join(ROOT, home, 'pack.mjs')).href)));

/** Each file's text, by its path in this repository. */
export const packFiles = () => new Map(HOMES.flatMap((home, i) => [[`${home}/pack.json`, sources[i].manifest], ...sources[i].recipes.map((recipe) => [`${home}/recipes/${recipe.recipe_id}.json`, recipe])])
  .map(([path, value]) => [path, `${JSON.stringify(value, null, 2)}\n`]));
/** What the folders have that no source writes: a recipe that was renamed or dropped. */
export const leftOver = () => { const files = packFiles(); return HOMES.flatMap((home) => { const folder = `${home}/recipes`; return existsSync(join(ROOT, folder)) ? readdirSync(join(ROOT, folder)).filter((name) => name.endsWith('.json')).map((name) => `${folder}/${name}`) : []; }).filter((path) => !files.has(path)); };
export const outOfDate = () => [...packFiles()].filter(([path, text]) => { const file = join(ROOT, path); return !existsSync(file) || readFileSync(file, 'utf8') !== text; }).map(([path]) => path);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = packFiles(), stale = outOfDate(), left = leftOver();
  if (!process.argv.includes('--check')) {
    for (const path of stale) { mkdirSync(dirname(join(ROOT, path)), { recursive: true }); writeFileSync(join(ROOT, path), files.get(path)); }
    for (const path of left) rmSync(join(ROOT, path));
    console.log(`${stale.length} of ${files.size} files were written${left.length > 0 ? `, and ${left.length} that nothing writes any more were deleted` : ''}.`);
  } else if (stale.length + left.length === 0) console.log(`${files.size} files are up to date.`);
  else { console.error(`Out of date:\n${[...stale, ...left].join('\n')}\nRun: npm run packs`); process.exitCode = 1; }
}
