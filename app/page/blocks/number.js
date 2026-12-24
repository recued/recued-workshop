/** One big number for a wall. Its recipe answers with `number`, and can add `at` (where to go) and the numbers `before` it. */
import { h } from '../ui.js';

export const number = (ctx) => {
  const { say, screen } = ctx, el = h('div', { class: 'number', 'aria-live': 'polite' });
  let last = null;
  const update = () => {
    const now = ctx.board(screen.from)?.data ?? {}, text = String(now.number ?? '') || say('number_none'), key = `${text} ${now.at ?? ''}`;
    el.replaceChildren(...[h('p', { class: 'number-name' }, screen.name), h('p', { class: `number-big${last !== null && last !== key ? ' changed' : ''}` }, text), now.at && h('p', { class: 'number-at' }, String(now.at)), now.before?.length > 0 && h('p', { class: 'number-before' }, `${say('number_before')}: ${now.before.join(' · ')}`)].filter(Boolean));
    last = key;
  };
  return { el, update };
};
