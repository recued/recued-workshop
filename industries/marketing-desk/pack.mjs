/** The companion supplies a screen only. All finds and decisions stay in Recued. */
import { readFileSync } from 'node:fs';
import { object, pack, recipe, RECUED, SHOP } from '../../shared/parts.mjs';

const slug = 'marketing-desk';
const source = 'marketing-audience-growth';
const layout = JSON.parse(readFileSync(new URL('./layout.json', import.meta.url), 'utf8'));

export const recipes = [recipe({
  id: slug + '-layout', pack: slug, name: 'Marketing Desk layout', tags: ['shop', 'layout', 'marketing'],
  description: 'Give Workshop the morning review screen for shared campaigns. The layout contains no campaign data or keys.',
  depends_on: [RECUED + '.' + source, SHOP], chat_exposed: false,
  steps: [object('answer', layout)], output: [{ type: 'json', source: 'step.answer' }],
})];

export const manifest = pack({
  slug, name: 'Marketing Desk', version: 1,
  description: 'Use Marketing Desk in Recued Workshop to compare related public questions from a shared campaign. Choose a lead to keep the group or pass on a single find. Marketing & Audience Growth keeps the campaign and all decisions in Recued.',
  tags: ['shop', 'marketing', 'staff', 'workflow'],
  dependencies: [{ type: 'pack', slug: source, min_version: 5 }, { type: 'pack', slug: 'shop-app', min_version: 1 }],
  recipes: recipes.map(r => ({ recipe_id: r.recipe_id, version: r.version, visible: false })),
});
