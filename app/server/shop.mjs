/** What the app knows at this moment: the layouts, the board as it was last read, what each open phone's key may do, and the
 *  screens that are listening. One reader serves them all, so ten screens cost Recued no more than one. */
import { existsSync, readFileSync } from 'node:fs';
import { CHANGED, OPENED, OWN } from './door.mjs';
import { layoutFor, layoutProblems, mergeLayout, parsed, publishedLayout, ranFrom, recipesOf } from './layout.mjs';
import { writePrivately } from './config.mjs';
import { hashOf } from './secrets.mjs';

export const makeShop = ({ door, config, file, seconds = { board: 3, layouts: 30, keys: 45 }, now = Date.now, log = () => {} }) => {
  /** id → { layout, print }: what every screen is drawn from. */
  let layouts = new Map();
  /** id → { pack, print, wrong, draft, note }: what waits to be looked at, also of an industry that has no layout yet. */
  let drafts = new Map();
  /** recipe → { data, at, print } as the board's key last read it. */
  const boards = new Map();
  const state = { recued: 'starting', since: now() };
  const screens = new Set();
  let changes = 0;
  const people = new Map();
  let boardTools = new Map();

  // The last layouts that worked are kept in a file, so the app can open while Recued is away.
  if (file && existsSync(file)) try { layouts = new Map(JSON.parse(readFileSync(file, 'utf8'))); } catch { /* read again from Recued */ }

  const tell = (event, data, who = () => true) => { for (const screen of screens) if (who(screen)) screen.send(event, data); };
  const is = (recued) => { if (state.recued === recued) return; state.recued = recued; state.since = now(); tell('state', status()); };
  const status = () => ({ recued: state.recued, since: state.since, now: now() });

  const boardAccess = async () => {
    const mine = await door.tools(config.board_key, OWN);
    if (!mine.ok) return { ok: false, why: mine.why === 'out' ? 'board_key_off' : mine.why === 'busy' ? 'busy' : 'silent' };
    // While it is paused, Recued lists no recipes for any key. That is no reason to forget them, so ask it which it is.
    if (mine.tools.size === 0) return { ok: false, why: (await door.follow(config.board_key, 'none')).why === 'paused' ? 'paused' : 'refused' };
    return mine;
  };
  const readLayouts = async () => {
    const mine = await boardAccess();
    if (!mine.ok) { if (mine.why !== 'busy') is(mine.why); return; }
    boardTools = mine.tools;
    const next = new Map(), rows = mine.tools.has('shop-layouts') ? await door.run(config.board_key, mine.tools.get('shop-layouts'), {}, OWN) : { ok: true, answer: { layouts: [] } };
    if (!rows.ok) return;
    const changes = new Map((rows.answer?.layouts ?? []).map((row) => [row.id, row]));
    for (const [name, tool] of mine.tools) {
      if (!name.endsWith('-layout')) continue;
      const read = await door.run(config.board_key, tool, {}, OWN);
      if (!read.ok) return;
      next.set(name.slice(0, -'-layout'.length), read.answer);
    }
    const made = new Map(), waiting = new Map();
    for (const id of new Set([...next.keys(), ...changes.keys()])) {
      const pack = next.get(id) ?? null, row = changes.get(id), before = layouts.get(id);
      const print = hashOf(JSON.stringify([pack, row?.changes ?? null])), known = drafts.get(id)?.print === print;
      const broken = pack === null || known ? [] : layoutProblems(pack);
      if (broken.length > 0) { log(`The layout "${id}" cannot be used: ${broken.join(' ')}`); if (before) made.set(id, before); continue; }
      // Published and yet not usable: the last one that worked stays on every screen, and the preview page says what is wrong.
      const { wrong, layout: published } = publishedLayout(pack, row?.changes);
      if (wrong.length > 0 && !known) log(`The published changes to "${id}" cannot be used: ${wrong.join(' ')}`);
      waiting.set(id, { pack, print, wrong, draft: row?.draft ?? null, note: row?.note ?? null });
      // An industry that no pack has a layout for has none until its first one is published. Its draft can be looked at before.
      const layout = known && before ? before.layout : wrong.length === 0 ? published : before?.layout ?? mergeLayout(pack, {});
      if (layout !== null) made.set(id, { layout, print });
    }
    const changed = [...made].some(([id, one]) => layouts.get(id)?.print !== one.print) || made.size !== layouts.size;
    layouts = made; drafts = waiting;
    // With no board open, this reading is the only sign that Recued is there.
    if (state.recued === 'starting' || wanted().size === 0) is('ok');
    if (changed) { if (file) writePrivately(file, JSON.stringify([...layouts])); tell('changed', {}); }
  };
  /** Every recipe somebody here can run: the board's key and the people who are signed in. */
  const recipesKnown = () => new Set([...boardTools.keys(), ...[...people.values()].flatMap((p) => [...(p.tools?.keys() ?? [])])]);

  /** What a recipe asks for, as anyone here last saw it. */
  const toolOf = (recipe) => boardTools.get(recipe) ?? [...people.values()].map((p) => p.tools?.get(recipe)).find((tool) => tool !== undefined);

  /** The recipes that feed a board or a number, while a screen that shows them is open, each with how long one reading of it does. */
  const wanted = () => {
    const names = new Map();
    for (const screen of screens) for (const { layout } of layouts.values()) for (const one of layout.screens) {
      if ((one.block !== 'board' && one.block !== 'number') || !screen.person.tools?.has(one.from)) continue;
      names.set(one.from, Math.min(names.get(one.from) ?? Infinity, Math.max(seconds.board, one.every ?? 0) * 1000));
    }
    return names;
  };
  /** When each was asked for last. */
  const asked = new Map();
  /** Boards that change seldom, after a change to something else that may show on them too. They are read again within a few rounds. */
  const stale = new Set(), SOON = seconds.board * 3000;
  const isFrom = (recipe, ran) => [...layouts.values()].some(({ layout }) => layout.screens.some((one) => one.block === 'board' && one.from === recipe && ranFrom(layout, one).has(ran)));
  /** One reading of a board at a time. A change made while one is under way may have come too late for it, so another follows. */
  const reading = new Map();
  const readBoard = (recipe, rank = OWN) => {
    const under_way = reading.get(recipe);
    if (under_way) { under_way.again ||= rank === CHANGED; return under_way.done; }
    const turn = { again: false };
    turn.done = readOnce(recipe, rank).finally(() => { reading.delete(recipe); if (turn.again) void readBoard(recipe, CHANGED); });
    reading.set(recipe, turn);
    return turn.done;
  };
  const readOnce = async (recipe, rank) => {
    const tool = boardTools.get(recipe); if (tool === undefined) return;
    asked.set(recipe, now()); stale.delete(recipe);
    const read = await door.run(config.board_key, tool, {}, rank);
    if (read.why === 'busy') { asked.delete(recipe); return; }
    if (!read.ok) { is(read.why === 'paused' ? 'paused' : read.why === 'out' ? 'board_key_off' : read.why === 'said' || read.why === 'off' ? 'refused' : 'silent'); if (read.say) log(`The board: ${read.say}`); return; }
    is('ok');
    const print = hashOf(JSON.stringify(read.answer)), before = boards.get(recipe);
    boards.set(recipe, { data: read.answer, at: now(), print });
    if (before?.print !== print) tell('board', { recipe, data: read.answer, at: now() }, (screen) => screen.person.tools?.has(recipe));
    else tell('fresh', { recipe, at: now() }, (screen) => screen.person.tools?.has(recipe));
    // Only a successful read can serve as a current dashboard snapshot.
    return read.answer;
  };

  /** What a key may do now. Asked again once it is old, and by everyone at the same time only once. */
  const personOf = (key) => {
    const id = hashOf(key);
    if (!people.has(id)) people.set(id, { id, key, tools: null, at: 0, asking: null });
    return people.get(id);
  };
  /** Their key was turned off: every screen they have open is told and closed. */
  const out = (person) => { people.delete(person.id); for (const screen of [...screens]) if (screen.person === person) { screen.send('out', {}); screen.close(); } };
  const check = (person, rank = OWN) => {
    person.asking ??= door.tools(person.key, rank).then((read) => {
      person.asking = null;
      if (!read.ok) {
        if (read.why === 'out') out(person);
        return read;
      }
      // An empty list is what a paused Recued says about everyone: keep what was known.
      if (read.tools.size === 0 && person.tools !== null && state.recued !== 'ok') { person.at = now(); return { ok: true }; }
      const names = (tools) => [...(tools ?? new Map())].map(([name, tool]) => `${name} ${tool.name} ${Object.keys(tool.fields)}`).sort().join('\n');
      const changed = person.tools !== null && names(person.tools) !== names(read.tools);
      person.tools = read.tools; person.at = now();
      if (changed) tell('changed', {}, (screen) => screen.person === person);
      return { ok: true };
    });
    return person.asking;
  };

  const timers = [];
  const every = (time, task) => {
    let busy = false;
    timers.push(setInterval(() => { if (busy) return; busy = true; void task().catch((error) => log(String(error?.stack ?? error))).finally(() => { busy = false; }); }, time));
  };
  return {
    status,
    // A fresh permissions check without reloading layouts or running board recipes.
    checkAccess: async (layout) => {
      const mine = await boardAccess();
      if (!mine.ok) return mine.why;
      return mine.tools.has(layout + '-layout') ? 'ok' : 'refused';
    },
    layouts: () => layouts,
    /** The words and look of the first layout, or of the first one with a certain block: for a page that belongs to none. */
    plain: (block) => { const all = [...layouts.values()].map((one) => one.layout), { words, look } = all.find((one) => block === undefined || one.screens.some((screen) => screen.block === block)) ?? all[0] ?? {}; return { words, look }; },
    recipesKnown, toolOf,
    board: (recipe) => boards.get(recipe) ?? null,
    readLayouts,
    /** Reads the boards again now, after a change someone here made, so every screen has it at once. `ran` is the recipe that made it. A board
     *  that changes seldom waits a few seconds when that belongs to something else: a phone going down a long checklist would otherwise spend
     *  the calls that one key has on boards it does not touch. */
    refresh: (ran) => { for (const [recipe, lasts] of wanted()) if (ran === undefined || lasts <= seconds.board * 1000 || isFrom(recipe, ran)) void readBoard(recipe, CHANGED); else stale.add(recipe); },
    readBoard,
    /** The setup changed what somebody may do. Whoever has a screen open is asked about now, instead of within the next minute. */
    recheck: () => { for (const person of new Set([...screens].map((screen) => screen.person))) void check(person); },
    /** One thing was changed. Whoever has it open reads it again, except the screen that changed it and has the answer already. */
    shift: (data, allowed) => tell('shift', data, (screen) => screen.as !== 'wall' && allowed(screen.person)),
    changes: () => changes,
    touched: (layout, id, by) => { changes++; tell('thing', { layout, id }, (screen) => screen.id !== by && screen.person.tools !== null); },
    start: async () => {
      await readLayouts().catch((error) => log(String(error?.stack ?? error)));
      // One that is due before the next round is read in this one. While people ask a lot it is left for a later round: in line behind them
      // it would hold up the reading after a change, since there is one at a time.
      every(seconds.board * 1000, async () => { await Promise.all([...wanted()].filter(([recipe, lasts]) => now() - (asked.get(recipe) ?? 0) > (stale.has(recipe) ? Math.min(lasts, SOON) : lasts) - seconds.board * 1000).map(([recipe]) => (door.room() ? readBoard(recipe) : undefined))); });
      every(seconds.layouts * 1000, readLayouts);
      every(Math.min(5, seconds.keys) * 1000, async () => {
        const open = new Set([...screens].map((screen) => screen.person));
        await Promise.all([...open].filter((person) => now() - person.at > seconds.keys * 1000).map((person) => check(person)));
      });
    },
    stop: () => { for (const timer of timers) clearInterval(timer); for (const screen of [...screens]) screen.close(); },

    out,
    /** Who is behind a key, with what they may do. `null` when the key is off; a reason when Recued did not answer. */
    who: async (key, { newest = false, strict = false } = {}) => {
      const person = personOf(key);
      if (person.tools !== null && !newest && now() - person.at < 60_000) return { ok: true, person };
      const read = await check(person, OPENED);
      if (read.ok || (!strict && person.tools !== null && read.why !== 'out')) return { ok: true, person };
      return read;
    },
    /** The layouts this person can use, each with only what their key can do. */
    layoutsFor: (person) => [...layouts].map(([id, one]) => ({ id, layout: layoutFor(one.layout, person.tools) })).filter(({ layout }) => layout.screens.length > 0),
    listen: (screen) => {
      screens.add(screen);
      screen.send('state', status());
      for (const [recipe, lasts] of wanted()) {
        if (!screen.person.tools?.has(recipe)) continue;
        const board = boards.get(recipe);
        if (board) screen.send('board', { recipe, data: board.data, at: board.at });
        if (!board || now() - board.at > lasts) void readBoard(recipe, OPENED);
      }
      return () => screens.delete(screen);
    },
    listening: () => screens.size,
    /** What the drafts would look like, and what is wrong with one, before anyone publishes it. */
    drafts: () => [...drafts].flatMap(([id, { pack, wrong, draft, note }]) => {
      if (typeof draft !== 'string' || draft.trim() === '') return wrong.length > 0 ? [{ id, note, problems: wrong, published: true, layout: null }] : [];
      const raw = parsed(draft), named = pack === null ? [] : recipesOf(mergeLayout(pack, {}));
      const problems = raw === undefined || raw === null ? ['The draft is not JSON.'] : layoutProblems(raw, { pack, strict: true, recipes: new Set([...recipesKnown(), ...named]) });
      return [{ id, note, problems, layout: raw && problems.length === 0 ? mergeLayout(pack, raw) : null }];
    }),
  };
};
