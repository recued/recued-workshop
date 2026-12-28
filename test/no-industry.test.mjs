/** The app's code holds no word of any industry: an industry is data, in a pack. The words come from the packs' own layouts, so a new
 *  industry brings its words along, and from a list of what else such shops are called. Comments count too. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { layouts } from './helpers/packs.mjs';

const ROOT = join(import.meta.dirname, '..');
const filesIn = (folder) => readdirSync(join(ROOT, folder), { recursive: true }).map(String).filter((name) => /\.(m?js|html|css|svg|webmanifest)$/.test(name)).map((name) => join(folder, name));
const CODE = filesIn('app');
const read = (name) => readFileSync(join(ROOT, name), 'utf8');

/** A booking is no such word: like an offer, it is something the app itself has, for any shop whose customers come at a time. */
const LIST = ['car', 'cars', 'vehicle', 'garage', 'mechanic', 'driver', 'plate', 'mileage', 'brake', 'brakes', 'tyre', 'tyres', 'tire', 'tires', 'engine', 'repair', 'repairs', 'quotation', 'quote', 'estimate',
  'queue', 'queues', 'ticket', 'tickets', 'counter', 'visitor', 'patient', 'clinic', 'bike', 'bikes', 'bicycle', 'rider', 'tailor', 'alteration', 'barber', 'salon', 'restaurant', 'pet', 'grooming', 'appointment'];
/** What a layout calls its things, its stages and its points, apart from words any app has. */
const EVERYDAY = new Set(['item', 'items', 'customer', 'offer', 'number', 'numbers', 'name', 'time', 'day', 'today', 'now', 'next', 'back', 'done', 'ready', 'waiting', 'closed', 'open', 'phone', 'email', 'person', 'people', 'the', 'with', 'for', 'and', 'you', 'your', 'call', 'called', 'new', 'who', 'what', 'where']);
const wordsOf = (layout) => [layout.words?.thing, layout.words?.things, layout.words?.customer, layout.words?.offer].filter(Boolean).flatMap((text) => text.toLowerCase().split(/\s+/)).filter((word) => !EVERYDAY.has(word));
const recipesOf = (layout) => [...new Set(JSON.stringify(layout).match(/"(?:from|runs|asks|sends|emails|carries|records|changes|words|choices|times)":"([a-z0-9-]+)"/g)?.map((found) => found.split(':')[1].slice(1, -1)) ?? [])];

describe('no word of any industry in the app’s code', () => {
  const words = new Set([...LIST, ...layouts().flatMap(wordsOf)]);
  it('looks at every file, and would find one', () => {
    assert.ok(CODE.length > 30, `only ${CODE.length} files`);
    assert.ok(layouts().length >= 2);
    assert.match('the car', new RegExp(`(?<![a-z])(${[...words].join('|')})(?![a-z])`, 'i'));
  });
  for (const file of CODE) it(file, () => {
    // StorageManager.estimate() reports disk space on a phone.
    const code = read(file).replaceAll('storage.estimate()', 'storage()');
    const found = code.split('\n').flatMap((line, i) => [...line.matchAll(new RegExp(`(?<![a-z])(${[...words].join('|')})(?![a-z])`, 'gi'))].map((hit) => `${file}:${i + 1} ${hit[0]} … ${line.trim().slice(Math.max(0, hit.index - 60), hit.index + 60)}`));
    assert.deepEqual(found, []);
  });
  it('and no recipe of an industry by its name', () => {
    const recipes = new Set(layouts().flatMap(recipesOf));
    assert.deepEqual(CODE.flatMap((file) => [...recipes].filter((recipe) => read(file).includes(recipe)).map((recipe) => `${file}: ${recipe}`)), []);
  });
});
