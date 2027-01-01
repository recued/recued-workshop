/** Where Recued's source is: the tests run a real Recued from it, and check the packs with its own checks. Nothing in that folder
 *  is changed. Each run copies what it needs and puts the shop's packs into the copy, among the packs Recued brings. */
import { constants, cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { RECUED_WITH_IMPORTS } from '../../shared/parts.mjs';
import { PLACES } from './packs.mjs';

export const RECUED = resolve(process.env.RECUED_SOURCE ?? join(import.meta.dirname, '../../../recued-dev'));
export const needRecued = () => { if (!existsSync(join(RECUED, 'backend/server/src/bin.ts')) || !existsSync(join(RECUED, 'community/packs'))) throw new Error(`There is no Recued source at ${RECUED}. Say where it is in RECUED_SOURCE.`); };
/** The program that runs Recued from its source. It comes with Recued. */
export const runner = () => pathToFileURL(createRequire(join(RECUED, 'package.json')).resolve('tsx')).href;

/** Puts the shop's packs and their recipes into a copy of Recued. */
export const layPacks = (tree) => {
  for (const [from, to] of PLACES) {
    if (existsSync(join(tree, to))) throw new Error(`Recued already has ${to}.`);
    cpSync(from, join(tree, to));
  }
};
/** Until its next release, Recued's source goes by the version of the last one, on which the packs do not install. What they need is in it
 *  already, so a copy goes by the oldest version that takes all of them. */
export const nameNewer = (tree) => {
  const file = join(tree, 'backend/server/package.json'), own = JSON.parse(readFileSync(join(RECUED, 'backend/server/package.json'), 'utf8')), parts = (version) => version.split('.').map(Number);
  const [a, b] = [own.version, RECUED_WITH_IMPORTS].map(parts), older = a.map((n, i) => n - (b[i] ?? 0)).find((n) => n !== 0) < 0;
  mkdirSync(dirname(file), { recursive: true }); rmSync(file, { force: true }); writeFileSync(file, `${JSON.stringify(older ? { ...own, version: RECUED_WITH_IMPORTS } : own, null, 2)}\n`);
};
/** A Recued to run from: what a test may change is copied, and the rest is linked. Without `packs` it has none in its files, not even its
 *  own, as on a shop's computer: there every pack comes from the marketplace. */
export const layTree = (tree, { packs = true } = {}) => {
  for (const folder of ['backend/server/src', 'community']) cpSync(join(RECUED, folder), join(tree, folder), { recursive: true, mode: constants.COPYFILE_FICLONE, filter: (path) => !path.includes('__tests__') && (packs || !/community[\\/](packs|recipes)[\\/][^\\/]+\.json$/.test(path)) });
  for (const name of ['node_modules', 'packages', 'package.json', 'tsconfig.json', 'tsconfig.base.json', 'backend/server/node_modules', 'backend/server/tsconfig.json'])
    if (existsSync(join(RECUED, name))) { mkdirSync(dirname(join(tree, name)), { recursive: true }); symlinkSync(join(RECUED, name), join(tree, name)); }
  nameNewer(tree);
  if (packs) layPacks(tree);
};
