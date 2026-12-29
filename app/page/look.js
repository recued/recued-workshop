/** How a layout's look becomes colours, type and corners. The names are the ones MCP Apps uses, so a page made for one takes
 *  the same look here. Used by the page to draw, and by the server to refuse two colours that cannot be read on each other. */

const HEX = /^#[0-9a-f]{6}$/i;
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/** `a` with a share of `b` in it. */
export const mix = (a, b, share) => { const [x, y] = [parts(a), parts(b)]; return hexOf(x.map((v, i) => v + (y[i] - v) * share)); };
const light = (hex) => { const [r, g, b] = parts(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** How well one colour reads on another: 1 not at all, 21 black on white. Text needs 4.5, a button or a line 3. */
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/** The same colour, made darker or lighter only as far as it takes to read on `background`. */
const readableOn = (colour, background, wanted) => {
  const toward = light(background) > 0.4 ? '#000000' : '#ffffff';
  for (let share = 0; share <= 1; share += 0.04) { const next = mix(colour, toward, share); if (contrast(next, background) >= wanted) return next; }
  return toward;
};
const on = (colour) => (contrast('#ffffff', colour) >= contrast('#14171a', colour) ? '#ffffff' : '#14171a');

const BASE = {
  light: { background: '#ffffff', text: '#171a1e', info: '#1d5fae', danger: '#b3261e', success: '#1e7a3c', warning: '#8a5300' },
  dark: { background: '#191c20', text: '#eef0f2', info: '#8ab8f2', danger: '#f2a29b', success: '#85d19c', warning: '#f0be6b' },
};
export const ACCENT = '#33566b';
// Theme accents override the shared colour. On an explicit colour change
// keep the existing backgrounds and let variables() adjust contrast for each.
export const accentChoice = (base, accent) => {
  if (!base?.colors || base.accent === accent) return { accent };
  const colors = {};
  for (const [theme, palette] of Object.entries(base.colors)) {
    colors[theme] = { ...palette };
    delete colors[theme].accent;
  }
  return { accent, colors };
};
export const CORNERS = { square: [0, 0, 0], soft: [6, 10, 14], round: [10, 18, 26] };
export const FONTS = {
  system: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif',
  serif: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", Quicksand, system-ui, sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
};
export const SPACING = { tight: 0.85, normal: 1, roomy: 1.18 };

/** The CSS variables for one look, in light or dark. */
export const variables = (look = {}, theme = 'light') => {
  const base = BASE[theme], own = look.colors?.[theme] ?? {};
  const background = own.background ?? base.background, text = own.text ?? base.text, accent = own.accent ?? look.accent ?? ACCENT;
  const fill = contrast(accent, background) >= 3 ? accent : readableOn(accent, background, 3);
  const tone = (name) => { const colour = readableOn(base[name], background, 4.5); return { [`--color-text-${name}`]: colour, [`--color-border-${name}`]: mix(colour, background, 0.45), [`--color-background-${name}`]: mix(background, colour, 0.12) }; };
  const [xs, sm, md] = CORNERS[look.corners] ?? CORNERS.soft;
  return {
    '--color-background-primary': background, '--color-background-secondary': mix(background, text, 0.045), '--color-background-tertiary': mix(background, text, 0.09), '--color-background-inverse': text,
    '--color-text-primary': text, '--color-text-secondary': mix(text, background, 0.3), '--color-text-tertiary': mix(text, background, 0.4), '--color-text-inverse': background,
    '--color-border-primary': mix(background, text, 0.2), '--color-border-secondary': mix(background, text, 0.12), '--color-ring-primary': readableOn(accent, background, 3),
    ...tone('info'), ...tone('danger'), ...tone('success'), ...tone('warning'),
    '--accent': fill, '--accent-on': on(fill), '--accent-text': readableOn(accent, background, 4.5), '--accent-soft': mix(background, accent, 0.12),
    '--border-radius-sm': `${xs}px`, '--border-radius-md': `${sm}px`, '--border-radius-lg': `${md}px`,
    '--font-sans': FONTS[look.font] ?? FONTS.system, '--space': String(SPACING[look.spacing] ?? 1),
  };
};

/** What is wrong with a look, in words for the person who wrote it. */
export const lookProblems = (look = {}) => {
  const wrong = [];
  const oneOf = (name, choices) => { if (look[name] !== undefined && !Object.hasOwn(choices, look[name])) wrong.push(`look.${name} is "${look[name]}". It can be ${Object.keys(choices).join(', ')}.`); };
  oneOf('corners', CORNERS); oneOf('font', FONTS); oneOf('spacing', SPACING);
  const colour = (value, where) => { if (value === undefined || HEX.test(value)) return true; wrong.push(`${where} is "${value}". Write a colour as # and six digits, such as #0b5fa5.`); return false; };
  colour(look.accent, 'look.accent');
  for (const theme of Object.keys(look.colors ?? {})) {
    if (!Object.hasOwn(BASE, theme)) { wrong.push(`look.colors has "${theme}". It can have light and dark.`); continue; }
    const own = look.colors[theme];
    const readable = ['background', 'text', 'accent'].map((name) => colour(own[name], `look.colors.${theme}.${name}`)).every(Boolean);
    if (!readable) continue;
    const background = own.background ?? BASE[theme].background, text = own.text ?? BASE[theme].text;
    if (contrast(text, background) < 4.5) wrong.push(`In ${theme}, text in ${text} cannot be read on ${background}. Make one of them much darker or much lighter.`);
    if (own.accent !== undefined && contrast(own.accent, background) < 3) wrong.push(`In ${theme}, a button in ${own.accent} cannot be told from ${background}. Make one of them darker or lighter.`);
  }
  return wrong;
};
