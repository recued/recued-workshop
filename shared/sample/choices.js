/** A tiny, inspectable bridge between an offline demo and local setup.
 * No access settings, records, links or arbitrary template fields. */
import { blueprint, exact } from './blueprint.js';
import { scenario } from './scenarios.js';

const format = 'workshop-style-1';
export function styleCard({ id, name, accent }) {
  return JSON.stringify({ format, app: id, name, accent }, null, 2);
}
export function readStyle(json, kits) {
  const invalid = () => { throw new Error('Choose the small Workshop style file saved from the demo. Business data is imported separately after setup.'); };
  if (typeof json !== 'string' || json.length > 4096) invalid();
  let data;
  try { data = JSON.parse(json); } catch { invalid(); }
  const extended = data?.format === 'workshop-plan-1';
  if (extended ? !exact(data, ['format', 'app', 'name', 'accent', 'profile', 'form']) :
    data?.format !== format || !exact(data, ['format', 'app', 'name', 'accent'])) invalid();
  if (
      !kits.some(kit => kit.id === data.app) || typeof data.name !== 'string' || !data.name.trim() ||
      data.name.length > 60 || /[\p{Cc}\p{Bidi_Control}]/u.test(data.name) ||
      typeof data.accent !== 'string' || !/^#[a-f0-9]{6}$/i.test(data.accent)) invalid();
  const style = { id: data.app, name: data.name.trim(), accent: data.accent };
  if (extended && data.profile !== null) {
    if (!exact(data.profile, ['trade', 'team', 'goal'])) invalid();
    const plan = scenario(data.profile);
    if (plan.id !== style.id) invalid();
    Object.assign(style, data.profile, { preset: plan.preset });
  }
  if (extended && data.form !== null) style.form = blueprint(data.form);
  return style;
}

export function planCard({ id, name, accent, form, trade, team, goal }) {
  return JSON.stringify({ format: 'workshop-plan-1', app: id, name, accent,
    profile: trade ? { trade, team, goal } : null, form: form ? blueprint(form) : null }, null, 2);
}
