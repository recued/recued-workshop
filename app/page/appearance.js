/** Preview actual screen names and the same legible colours that staff see. */
import { ACCENT, accentChoice, variables } from './look.js';
import { button, h } from './ui.js';

export const lookPreview = (base, choice, theme = 'light') => {
  const style = { ...base, ...choice, ...accentChoice(base, choice.accent) };
  const preview = h('div', { class: 'appearance-preview', 'aria-label': 'Appearance preview' },
    h('strong', {}, choice.name || base.name),
    h('div', {}, base.screens.filter(Boolean).map((name) => h('span', {}, name))));
  for (const [key, value] of Object.entries(variables(style, theme))) preview.style.setProperty(key, value);
  return preview;
};

export const appearanceFields = (base, chosen, changed = () => {}, { styleOnly = false } = {}) => {
  const current = chosen ?? base;
  const prefix = styleOnly ? 'template-look-' : 'look-';
  const name = h('input', { id: prefix + 'name', type: 'text', maxlength: 60, autocomplete: 'off', value: current.name ?? base.name });
  const accent = h('input', { id: prefix + 'accent', type: 'color', value: current.accent ?? ACCENT });
  const select = (field, options) => h('select', { id: prefix + field }, Object.entries(options).map(([value, label]) =>
    h('option', { value, selected: value === current[field] }, label)));
  const font = select('font', { system: 'Standard', rounded: 'Rounded', serif: 'Serif', mono: 'Monospace' });
  const spacing = select('spacing', { normal: 'Standard', tight: 'Compact', roomy: 'Roomy' });
  const corners = select('corners', { soft: 'Soft', round: 'Round', square: 'Square' });
  const value = () => ({ name: name.value.trim() || base.name, accent: accent.value, font: font.value, corners: corners.value, spacing: spacing.value });
  const preview = h('div', {});
  let theme = 'light';
  const draw = () => preview.replaceChildren(lookPreview(base, value(), theme));
  const field = (title, input) => h('div', { class: 'field' }, h('label', { for: input.id }, title), input);
  const toggle = button('Dark preview', () => {
    theme = theme === 'light' ? 'dark' : 'light';
    toggle.lastChild.textContent = theme === 'light' ? 'Dark preview' : 'Light preview';
    draw();
  }, { kind: 'quiet' });
  const fields = h('div', { class: 'appearance-editor' },
    !styleOnly && field('The name at the top', name), field('The colour', accent),
    field('Text style', font), field('Spacing', spacing), field('Corners', corners));
  fields.addEventListener('input', () => { draw(); changed(value()); });
  draw();
  const useBrand = brand => { name.value = brand.name; accent.value = brand.accent; draw(); changed(value()); };
  return { fields: [fields, preview, h('div', { class: 'row end' }, toggle)], value, useBrand };
};
