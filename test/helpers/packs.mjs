/** This repository's packs, as they are built: who publishes them, and the layout each industry brings. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { HOMES, ROOT } from '../../shared/build.mjs';

const read = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
const RECIPES = new Map(HOMES.flatMap((home) => readdirSync(join(ROOT, home, 'recipes')).filter((name) => name.endsWith('.json')).map((name) => [name.slice(0, -'.json'.length), `${home}/recipes/${name}`])));
export const PUBLISHER = read('shared/pack.json').publisher;
/** A recipe as a key is given it and as the door names it. The ones that are not here are Recued's own. */
export const named = (id) => `${RECIPES.has(id) ? PUBLISHER : 'recued-core'}/${id}`;
export const recipe = (id) => read(RECIPES.get(id));
export const recipes = () => [...RECIPES.keys()].map(recipe);
const layoutIn = ({ steps }) => { const value = steps[0].sources?.[0]; return value?.layout === 1 ? value : undefined; };
export const layoutOf = (industry) => layoutIn(recipe(`${industry}-layout`));
export const layouts = () => recipes().map(layoutIn).filter(Boolean);
/** Each file, and its place among the packs and recipes Recued brings. */
export const PLACES = [...HOMES.map((home) => [join(ROOT, home, 'pack.json'), `community/packs/${read(`${home}/pack.json`).slug}.json`]), ...[...RECIPES].map(([id, path]) => [join(ROOT, path), `community/recipes/${id}.json`])];
