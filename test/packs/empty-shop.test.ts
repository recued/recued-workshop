/** The first day: nothing is in the shop yet, and every screen opens all the same. Each of these recipes is for people with a key,
 *  so the owner, who has none, is told so by its first step. */
import { afterAll, expect, it } from 'vitest';

import type { RecipeDefinition } from '@recued/contracts';

import { closeComposedServers } from '../helpers/composed-server.js';
import { shippedPack } from '../helpers/shipped-pack.js';
import { closeShopFloors, shopFloor } from '../helpers/shop-floor.js';

const PACKS = ['shop-app', 'auto-repair', 'queue-desk', 'queue-desk-staff', 'event-photos', 'customer-desk'].map(shippedPack);
type Step = { op?: string; fail_on?: unknown; fail_reason?: string };
const stepsOf = (recipe: RecipeDefinition) => (recipe as unknown as { steps: Step[] }).steps;
const forAKey = (recipe: RecipeDefinition): boolean => stepsOf(recipe)[0]?.fail_on === '{{context.caller.contract_id}} is_null';
const changesNothing = (recipe: RecipeDefinition): boolean => !stepsOf(recipe).some(({ op }) => /\.(create|update|batch|delete)$/u.test(op ?? ''));
const asksNothing = ({ variables = {} }: RecipeDefinition): boolean => Object.values(variables).every((one) => (one as { required?: boolean } | null)?.required === false || (one as { default?: unknown } | null)?.default !== undefined);
const LOOKS = PACKS.flatMap(({ recipes }) => recipes).filter((recipe) => forAKey(recipe) && changesNothing(recipe) && asksNothing(recipe));

afterAll(async () => { await closeShopFloors(); await closeComposedServers(); });

it('⛔ every screen that needs nothing first opens in an empty shop, and only for a key', async () => {
  const ids = LOOKS.map(({ recipe_id }) => recipe_id);
  expect(ids).toEqual(expect.arrayContaining(['see-cars', 'shop-layouts', 'see-waiting-line', 'now-calling', 'pick-waiting-line', 'pick-service-counter']));
  const shop = await shopFloor(PACKS), board = await shop.member('Board', ids);
  for (const recipe of LOOKS) {
    expect((await board.call(recipe.recipe_id)).errors, recipe.recipe_id).toEqual([]);
    expect(JSON.stringify((await shop.owner(recipe.recipe_id)).errors), recipe.recipe_id).toContain(stepsOf(recipe)[0]!.fail_reason);
  }
}, 240_000);
