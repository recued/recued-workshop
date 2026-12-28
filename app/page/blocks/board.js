/** Things by stage. It takes a table whose rows have an `id` and a `stage`, and whatever other fields the layout's `card` names.
 *  A list to go through on a phone, columns on a desk and on a wall. */
import { shiftButton } from './operations.js';
import { stagesOf } from '../screens.js';
import { h, icon, timeOf } from '../ui.js';

/** Select from the very same snapshot as the cards, before any search or stage filter. */
export const attention = (all, { flag, stage, due, except, oldest }, fmt) => {
  const matches = all.filter((row) => (!flag || row[flag] === true) && (!stage || row.stage === stage) &&
    (!due || (row.stage !== except && fmt.isLate(row[due]))));
  if (!oldest) return matches;
  return matches.filter((row) => Number(row[oldest]) > 0).sort((a, b) => a[oldest] - b[oldest]).slice(0, 1);
};

export const board = (ctx) => {
  const { say, fmt, screen, layout } = ctx, stages = stagesOf(layout, screen), card = screen.card ?? {}, wall = document.body.dataset.size === 'wall' || ctx.app.me?.as === 'wall';
  let only = null, find = '', seen = null;
  const chips = h('div', { class: 'chips', role: 'group' }), columns = h('div', { class: 'columns' });
  const search = h('input', { type: 'search', class: 'find', placeholder: say('find'), 'aria-label': say('find'), oninput: () => { find = search.value.trim().toLowerCase(); list(); } });
  const summary = !wall && ctx.app.me?.layouts?.find((one) => one.id === ctx.layoutId)?.summary;
  const metrics = summary && summary.from === screen.from && h('div', { class: 'board-metrics', role: 'group', 'aria-label': 'At a glance' });
  let selected = null;
  const shift = !wall && shiftButton(ctx, screen.id, '', (id) => ctx.go(screen.opens, id));
  const controls = shift ? h('div', { class: 'board-tools' }, search, shift) : search;
  const el = h('div', { class: 'board' }, !wall && h('div', { class: 'board-top' }, metrics, controls, chips), columns);
  const highlight = (all) => {
    if (!metrics) return;
    metrics.hidden = all === null;
    if (!all) return;
    metrics.replaceChildren(...summary.items.map((item) => {
      const found = attention(all, item, fmt);
      const value = item.oldest ? (found.length ? timeOf(fmt, found[0][item.oldest], 'elapsed') : '–') : String(found.length);
      return h('button', { type: 'button', 'aria-pressed': String(selected === item), onclick: () => {
        selected = selected === item ? null : item;
        only = null; search.value = find = ''; update();
      } }, h('strong', {}, value), item.name);
    }));
  };

  const rows = () => ctx.board(screen.from)?.data?.rows ?? null;
  const matches = (row) => find === '' || Object.values(row).some((value) => typeof value === 'string' && value.toLowerCase().includes(find));
  /** The stages in the layout's order. One the shop hides is shown while something is still in it, and so is one it took out. */
  const groups = (all) => {
    if (stages.length === 0) return [{ id: null, name: '', rows: all }];
    const known = new Set(stages.map((stage) => stage.id)), strays = [...new Set(all.map((row) => row.stage).filter((stage) => !known.has(stage)))];
    return [...stages, ...strays.map((id) => ({ id, name: String(id ?? '–'), hide: true }))].map((stage) => ({ ...stage, rows: all.filter((row) => row.stage === stage.id) })).filter((stage) => stage.hide !== true || stage.rows.length > 0);
  };
  const drawCard = (row, changed) => {
    const texts = [card.title, ...(card.lines ?? [])].filter(Boolean).map((name) => row[name]).filter((value) => value !== null && value !== undefined && value !== '');
    const due = card.due ? row[card.due] : null, alert = card.alert ? row[card.alert] : null, since = card.since ? row[card.since] : null;
    const inside = [h('strong', { class: 'card-title' }, texts[0] ?? say('thing')), texts.slice(1).map((text) => h('span', { class: 'card-line' }, String(text))),
      alert && h('span', { class: 'chip warning' }, icon('warn'), typeof alert === 'string' ? alert : say('question')),
      // Its stage may still be the one of things that wait for an answer.
      row.agreed === false && row.waiting !== true && h('span', { class: 'chip warning' }, icon('close'), say('said_no')),
      (due || since) && h('span', { class: 'card-foot' }, due && h('span', { class: fmt.isLate(due) ? 'late' : '' }, say(fmt.isLate(due) ? 'late' : 'due', { day: fmt.day(due) })), since && timeOf(fmt, since, 'since'))];
    const props = { class: `card${changed ? ' changed' : ''}`, data: { id: row.id } };
    return screen.opens && !wall ? h('button', { type: 'button', ...props, onclick: () => ctx.go(screen.opens, row.id) }, inside) : h('div', props, inside);
  };
  /** Beside the list stands what is open: its card says so. */
  let marked = null;
  const mark = () => {
    const open = ctx.app.at?.id ?? null;
    for (const one of columns.querySelectorAll('.card')) {
      if (one.dataset.id !== open) { one.removeAttribute('aria-current'); continue; }
      one.setAttribute('aria-current', 'true');
      // Its column can be out of sight. Once is enough: after that the list is where the person moved it to.
      if (marked !== open && el.isConnected) { one.scrollIntoView({ block: 'nearest', inline: 'nearest' }); marked = open; }
    }
    if (open === null) marked = null;
  };
  const list = () => {
    const all = rows(); if (all === null) { columns.replaceChildren(h('p', { class: 'empty' }, say('wait'))); return; }
    const subset = selected ? attention(all, selected, fmt) : all;
    const shown = groups(subset.filter(matches)), before = new Map([...columns.children].map((one) => [one.dataset.stage, one.querySelector('.cards')?.scrollTop ?? 0])), across = columns.scrollLeft;
    const fresh = (row) => seen !== null && seen.get(row.id) !== `${row.stage} ${row.revision}`;
    const wanted = shown.filter((stage) => only === null || stage.id === only);
    const column = (stage) => h('section', { class: `column${stage.rows.length === 0 ? ' none' : ''}`, data: { stage: String(stage.id) } },
      stage.name && h('h2', {}, stage.name, h('span', { class: 'count' }, String(stage.rows.length))), h('div', { class: 'cards' }, stage.rows.map((row) => drawCard(row, fresh(row)))));
    // A board of what is to be done says so when all of it is, above what was done.
    const some = wanted.some((stage) => stage.rows.length > 0), idle = all.length === 0 || (screen.empty !== undefined && screen.counts !== undefined && !all.some((row) => row[screen.counts] === true));
    const words = wall ? null : selected && !some ? (find ? say('not_found') : 'Nothing here right now.') : idle ? screen.empty ?? say('nothing_now') : !some && find !== '' ? say('not_found') : null;
    columns.replaceChildren(...(words ? [h('p', { class: 'empty' }, words)] : []), ...(words && !some ? [] : wanted.map(column)));
    for (const one of columns.children) { const cards = one.querySelector('.cards'); if (cards) cards.scrollTop = before.get(one.dataset.stage) ?? 0; }
    columns.scrollLeft = across;
    seen = new Map(all.map((row) => [row.id, `${row.stage} ${row.revision}`])); mark();
  };
  const drawChips = () => {
    const all = rows(); if (all === null || stages.length === 0) return;
    const shown = groups(all); if (only !== null && !shown.some((stage) => stage.id === only)) only = null;
    const chip = (id, name, count) => h('button', { type: 'button', class: 'chip-button', 'aria-pressed': String(!selected && only === id), onclick: () => { selected = null; only = id; update(); } }, name, h('span', { class: 'count' }, String(count)));
    chips.replaceChildren(chip(null, say('all'), all.length), ...shown.map((stage) => chip(stage.id, stage.name, stage.rows.length)));
  };
  let last;
  const update = () => { highlight(rows()); drawChips(); list(); last = ctx.board(screen.from); };
  return { el, update: () => { if (last !== ctx.board(screen.from) || last === null || last === undefined) update(); else mark(); } };
};
