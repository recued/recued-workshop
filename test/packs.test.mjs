/** What the packs promise, read from their files. `npm run test:packs` tries them on a real Recued. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { leftOver, outOfDate, packFiles } from '../shared/build.mjs';
import { OLDEST_RECUED, RECUED_WITH_IMPORTS } from '../shared/parts.mjs';
import { recipesOf } from '../app/server/layout.mjs';
import { layouts, recipe, recipes } from './helpers/packs.mjs';

it('⛔ the files are what the source writes, and there are no others', () => {
  assert.deepEqual(outOfDate(), [], 'Run: npm run packs');
  assert.deepEqual(leftOver(), [], 'Run: npm run packs');
});

const FOR_PEOPLE = [...new Set([...layouts().flatMap((layout) => [...recipesOf(layout)]), 'set-up-shop-phone', 'shop-layouts'])];
it('⛔ every recipe a layout gives to a person refuses whoever has no key, before it reads anything', () => {
  assert.ok(FOR_PEOPLE.length > 25);
  for (const id of FOR_PEOPLE) assert.deepEqual([recipe(id).steps[0].fail_on, recipe(id).steps[0].op], ['{{context.caller.contract_id}} is_null', undefined], id);
});
it('⛔ Recued gives a key no recipe of more than 64 steps, and none that repeats a step', () => {
  for (const { recipe_id, steps } of recipes()) if (FOR_PEOPLE.includes(recipe_id)) assert.ok(steps.length <= 64 && !steps.some((step) => step.foreach), recipe_id);
});
it('⛔ every pack says which Recued it needs, so an older one refuses it at the install, and no recipe asks for another', () => {
  const imports = new Set(recipes().filter((one) => one.output.import).map((one) => one.recipe_id)); assert.ok(imports.size > 0);
  for (const [name, text] of packFiles()) {
    const one = JSON.parse(text); if (!name.endsWith('/pack.json')) { assert.equal(one.metadata.min_recued_version, undefined, name); continue; }
    assert.equal(one.min_recued_version, one.contents.some((item) => imports.has(item.slug)) ? RECUED_WITH_IMPORTS : OLDEST_RECUED, name);
  }
});
it('a pack says what it is for, in words that fit a card', () => {
  for (const [name, text] of packFiles()) { if (!name.endsWith('/pack.json')) continue; const { name: title, description } = JSON.parse(text); assert.ok(description.startsWith(`Use ${title} in Recued`) && description.length >= 80 && description.length <= 500 && !/[\r\n]/.test(description), name); }
});
it('and so does each recipe: Recued takes 80 to 360 characters', () => {
  for (const { recipe_id, metadata: { description } } of recipes()) assert.ok(description.length >= 80 && description.length <= 360, `${recipe_id}: ${description.length}`);
});

/** What an AI in Recued's chat searched for when an owner asked, as tried with a real one, and the recipe that knows. Recued ranks by the words
 *  in a recipe's id (3), its tags (2) and its description (1); an AI that asks for the first few sees nothing else. */
const SEARCHED = {
  'who to contact today reach out follow-up suggestions': ['list-who-to-contact'], 'customers to call today follow-up triage list': ['list-who-to-contact'], 'who should I call today follow-up calls suggestions': ['list-who-to-contact'],
  'shop daily priorities briefing what to do first today': ['your-shop-today'], 'bookings reservations tomorrow cancel booking': ['list-bookings'], 'vehicle car maintenance records': ['show-car-visit', 'list-cars-in-shop'],
  'price change pricing advice services': ['list-booking-services', 'save-booking-service'], 'shop closed days opening times settings': ['close-days', 'set-booking-times'], 'repair shop rates current hourly rate VAT': ['set-repair-shop-rates'],
};
it('an AI that looks for what the owner asked finds the owner’s recipe first, not the one for the shop app', () => {
  const ours = recipes().filter((one) => one.metadata.recipe_bundle === 'recued-workshop/auto-repair' && one.chat_exposed !== false);
  for (const [searched, wanted] of Object.entries(SEARCHED)) {
    const words = searched.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 1), has = (text, word) => text.toLowerCase().includes(word);
    const worth = ({ recipe_id, metadata: { tags, description } }) => words.reduce((sum, word) => sum + (has(recipe_id, word) ? 3 : 0) + (tags.some((tag) => has(tag, word)) ? 2 : 0) + (has(description, word) ? 1 : 0), 0);
    const best = Math.max(...ours.map(worth)), first = ours.filter((one) => worth(one) === best).map((one) => one.recipe_id); assert.ok(first.some((id) => wanted.includes(id)), `${searched}: ${first.join(', ')}`);
  }
});
