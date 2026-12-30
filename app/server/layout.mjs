/** What an industry gives the app: its words, look, stages, screens and checklists. The pack's layout comes first, the shop's own
 *  changes go on top of it, and a person sees only the screens their key can run. `LAYOUT.md` describes the format. */
import { lookProblems } from '../page/look.js';
import { ofThing, stagesOf, staysWith } from '../page/screens.js';
import { WORDS } from '../page/words.js';
import { validGuidance } from './guidance.mjs';

/** Each block: the recipes it cannot do without, the ones it can use, what else it has to say and what it may. */
export const BLOCKS = {
  shortlist: { needs: ['member'], uses: [], says: [], may: ['connection', 'requirement'] },
  register: { needs: ['from'], uses: ['creates', 'edits', 'adds', 'changes', 'settings', 'saves', 'history', 'merge', 'shareJob', 'opensJob', 'progress', 'notes', 'attach', 'download'], says: ['view'], may: [] },
  album: { needs: ['lists', 'from'], uses: ['creates', 'registers', 'changes', 'records', 'closes', 'reviews', 'dismisses', 'suggests', 'scans', 'savesScan', 'contacts', 'publishes', 'emails',
    'library', 'profile', 'addsProfile', 'replacesProfile', 'retiresProfile', 'enrols', 'roster', 'directory', 'addsStaff', 'editsStaff', 'leavesStaff', 'returnsStaff', 'staffEvents'], says: ['view'], may: [] },
  service: { needs: ['from', 'runs'], uses: [], says: [], may: [] },
  signup: { needs: ['from', 'runs'], uses: [], says: [], may: [] },
  gallery: { needs: ['from'], uses: [], says: [], may: [] },
  board: { needs: ['from'], uses: [], says: [], may: ['card', 'stages', 'every', 'counts', 'empty'] },
  number: { needs: ['from'], uses: [], says: [], may: [] },
  form: { needs: ['runs'], uses: [], says: [], may: ['from', 'groups', 'pictures', 'button', 'keeps'] },
  page: { needs: ['from'], uses: [], says: [], may: ['actions', 'answers', 'link'] },
  checklist: { needs: ['from', 'runs'], uses: [], says: ['checklist', 'marks'], may: ['pictures', 'then'] },
  lines: { needs: ['from', 'runs'], uses: ['words', 'taxes', 'sends', 'emails', 'records'], says: ['kinds'], may: ['follow', 'remove'] },
  message: { needs: ['from', 'runs'], uses: ['emails', 'carries'], says: [], may: [] },
  offer: { needs: ['from', 'runs'], uses: ['asks', 'changes', 'times'], says: [], may: [] },
  book: { needs: ['from', 'runs'], uses: [], says: ['groups'], may: ['fields'] },
};
/** The recipes one screen cannot do without. A form reads something only where it is about one thing. */
const needsOf = (screen) => [...BLOCKS[screen.block].needs, ...(screen.block === 'form' && ofThing(screen) ? ['from'] : []), ...(screen.block === 'album' && screen.view === 'review' ? ['reviews'] : [])];
/** These are the customers': nobody at the shop opens them. */
const OF_CUSTOMERS = ['service', 'offer', 'book', 'signup', 'gallery'];
/** What each part of a layout can say. Anything else is a slip, which a draft is told about. */
const CAN_SAY = {
  layout: ['layout', 'name', 'words', 'look', 'fields', 'stages', 'pictures', 'screens', 'checklists'], look: ['accent', 'colors', 'corners', 'font', 'spacing', 'logo'], stage: ['id', 'name', 'after', 'hide', 'by_hand', 'tells'],
  field: ['label', 'long', 'capitals', 'money', 'keyboard', 'help', 'options', 'choices', 'times', 'of', 'over'], pictures: ['runs', 'changes', 'papers', 'keep_video_days', 'keep_photo_days'], screen: ['id', 'name', 'block', 'on', 'hide', 'opens', 'guidance'],
  card: ['title', 'lines', 'alert', 'due', 'since'], group: ['name', 'fields', 'needs_one'], button: ['name', 'opens', 'about', 'runs', 'stage', 'stages', 'until', 'once', 'closed', 'main', 'fields', 'confirm', 'quiet', 'sets'], then: ['name', 'runs', 'stage', 'stages'], answers: ['runs', 'sets', 'name', 'title'],
  mark: ['value', 'name', 'tone'], kind: ['value', 'name', 'fields'], step: ['do', 'name', 'states', 'kinds'], points: ['group', 'points', 'point'], changes: ['rename', 'hide', 'add'],
};
const TONES = ['success', 'warning', 'danger', 'info'];
export const SIZES = ['phone', 'desk', 'wall', 'customer'];
const usualSizes = (screen) => (OF_CUSTOMERS.includes(screen.block) ? ['customer'] : screen.block === 'number' ? ['wall'] : ['phone', 'desk']);
const list = (value) => (Array.isArray(value) ? value : []);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** A layout of the shop's own, for an industry no pack has one for, against a set of changes to a pack's. */
export const isWhole = (value) => isObject(value) && value.layout === 1 && Array.isArray(value.screens);

/** The pack's stages with the shop's own put in where it wants them. Two that follow the same stage keep their order. */
const mergedStages = (packs, changes) => {
  const stages = packs.map((stage) => ({ ...stage, ...(changes.find((c) => c.id === stage.id) ?? {}) }));
  for (const added of changes.filter((c) => !packs.some((stage) => stage.id === c.id))) {
    let at = stages.findIndex((stage) => stage.id === added.after);
    while (at !== -1 && stages[at + 1]?.after === added.after) at += 1;
    stages.splice(at === -1 ? stages.length : at + 1, 0, { ...added, by_shop: true });
  }
  return stages;
};

/** A checklist's points, each with the name it is stored under and the one people read. A renamed point keeps its history. */
const mergedPoints = (groups, changes = {}) => {
  const seen = new Set(list(changes.hide)), rename = changes.rename ?? {};
  const merged = list(groups).map((group) => ({ group: rename[group.group] ?? group.group, id: group.group,
    points: list(group.points).filter((point) => !seen.has(point)).map((point) => ({ point, label: rename[point] ?? point })) }));
  for (const more of list(changes.add)) {
    const points = list(more.points ?? (more.point === undefined ? [] : [more.point])).map((point) => ({ point, label: rename[point] ?? point }));
    const into = merged.find((group) => group.id === more.group || group.group === more.group);
    if (into === undefined) merged.push({ group: more.group, id: more.group, points }); else into.points.push(...points);
  }
  return merged.filter((group) => group.points.length > 0);
};

/** Which recipes keep pictures, and which of them are papers, is the industry's; what those are called and how long pictures are kept is the shop's. */
const picturesFor = (pack, own) => ({ ...pack, ...Object.fromEntries(['keep_video_days', 'keep_photo_days'].filter((name) => isObject(own) && own[name] !== undefined).map((name) => [name, own[name]])),
  ...(isObject(pack.papers) ? { papers: Object.fromEntries(Object.entries(pack.papers).map(([of, heading]) => [of, own?.papers?.[of] ?? heading])) } : {}) });

/** One layout from the pack's and the shop's changes. The pack keeps what is its own: a change names what it changes by id,
 *  so an update of the pack brings what is new and the shop's words, colours, stages and points stay. */
export const mergeLayout = (pack, changes) => {
  const whole = isWhole(changes) ? changes : pack;
  if (!isObject(whole)) return null;
  const over = whole === changes || !isObject(changes) ? {} : changes;
  const screens = list(whole.screens).map((screen) => ({ ...screen, ...(list(over.screens).find((c) => c.id === screen.id) ?? {}) }))
    .concat(list(over.screens).filter((c) => !list(whole.screens).some((screen) => screen.id === c.id)));
  const checklists = Object.fromEntries([...new Set([...Object.keys(whole.checklists ?? {}), ...Object.keys(over.checklists ?? {})])]
    .map((name) => [name, mergedPoints(whole.checklists?.[name], over.checklists?.[name])]));
  return {
    layout: 1, name: over.name ?? whole.name, words: { ...whole.words, ...over.words },
    look: { ...whole.look, ...over.look, ...(whole.look?.colors || over.look?.colors ? { colors: { ...whole.look?.colors, ...over.look?.colors } } : {}) },
    fields: { ...whole.fields, ...over.fields }, stages: mergedStages(list(whole.stages), list(over.stages)),
    pictures: whole.pictures ? picturesFor(whole.pictures, over.pictures) : null,
    screens: screens.filter((screen) => screen.hide !== true).map((screen) => ({ ...screen, on: list(screen.on).length > 0 ? screen.on : usualSizes(screen) })), checklists,
  };
};

/** Every recipe a layout names, and where. */
const recipesIn = (layout) => {
  const found = [];
  const note = (recipe, where) => { if (recipe !== undefined) found.push({ recipe, where }); };
  for (const screen of layout.screens) {
    const block = BLOCKS[screen.block]; if (block === undefined) continue;
    for (const name of [...needsOf(screen), ...block.uses]) note(screen[name], `the screen "${screen.name}"`);
    for (const action of list(screen.actions)) note(action.runs, `the button "${action.name}"`);
    if (screen.then !== undefined) note(screen.then.runs, `the button "${screen.then.name}"`);
    if (screen.answers !== undefined) note(screen.answers.runs, `"answers" on the screen "${screen.name}"`);
  }
  for (const [name, field] of Object.entries(layout.fields)) if (isObject(field)) for (const part of ['choices', 'times']) note(field[part], `the field "${name}"`);
  if (layout.pictures) { note(layout.pictures.runs, 'pictures'); note(layout.pictures.changes, 'pictures'); }
  return found;
};

/** Whether every part has the shape it should have. Nothing else can be said of a layout that has not. */
const shapes = (raw) => {
  const wrong = [], whole = isWhole(raw);
  const object = (value, where) => { if (value === undefined || isObject(value)) return true; wrong.push(`${where} has to be an object, in braces.`); return false; };
  const listOf = (value, where, what = isObject, words = 'objects, each in braces') => { if (value === undefined || (Array.isArray(value) && value.every(what))) return true; wrong.push(`${where} has to be a list of ${words}.`); return false; };
  const text = (value) => typeof value === 'string';
  for (const part of ['words', 'look', 'fields', 'pictures', 'checklists']) object(raw[part], part);
  object(raw.pictures?.papers, 'pictures.papers');
  if (object(raw.look, 'look') && object(raw.look?.colors, 'look.colors')) for (const [theme, colours] of Object.entries(raw.look?.colors ?? {})) object(colours, `look.colors.${theme}`);
  listOf(raw.stages, 'stages');
  if (listOf(raw.screens, 'screens')) for (const screen of list(raw.screens)) {
    const where = `The screen "${screen.id}":`;
    for (const part of ['groups', 'actions', 'marks', 'kinds', 'follow', 'stages']) listOf(screen[part], `${where} "${part}"`);
    for (const part of ['card', 'then', 'answers', 'fields']) object(screen[part], `${where} "${part}"`);
    for (const part of ['on', 'keeps']) listOf(screen[part], `${where} "${part}"`, text, 'names');
    listOf(isObject(screen.card) ? screen.card.lines : undefined, `${where} "lines" of the card`, text, 'names');
    for (const one of [...list(screen.groups), ...list(screen.actions), ...list(screen.kinds), ...list(screen.follow), screen.then].filter(isObject)) for (const part of ['fields', 'stages', 'main', 'states', 'kinds']) listOf(one[part], `${where} "${part}" of "${one.name}"`, text, 'names');
  }
  if (isObject(raw.checklists)) for (const [name, value] of Object.entries(raw.checklists)) {
    if (whole) { if (listOf(value, `checklists.${name}`)) for (const group of list(value)) listOf(group.points, `checklists.${name}: "points" of "${group.group}"`, text, 'names'); continue; }
    if (!isObject(value)) { wrong.push(`checklists.${name} has to be an object with "rename", "hide" or "add".`); continue; }
    object(value.rename, `checklists.${name}.rename`); listOf(value.hide, `checklists.${name}.hide`, text, 'names'); listOf(value.add, `checklists.${name}.add`);
  }
  return [...new Set(wrong)];
};

/** Slips that do no harm and yet are not what was meant: a name nothing has, a point that is not there. */
const slips = (raw, layout, pack) => {
  const wrong = [];
  const only = (value, kind, where, more = []) => { if (isObject(value)) for (const name of Object.keys(value)) if (![...CAN_SAY[kind], ...more].includes(name)) wrong.push(`${where} says "${name}", which means nothing there. It can say: ${[...CAN_SAY[kind], ...more].join(', ')}.`); };
  only(raw, 'layout', 'The layout'); only(raw.look, 'look', 'look'); only(raw.pictures, 'pictures', 'pictures');
  for (const [name, field] of Object.entries(raw.fields ?? {})) only(field, 'field', `fields.${name}`);
  if (!isWhole(raw)) for (const of of Object.keys(raw.pictures?.papers ?? {})) if (!Object.hasOwn(pack?.pictures?.papers ?? {}, of)) wrong.push(`pictures.papers names "${of}", which the pack does not have. It has: ${Object.keys(pack?.pictures?.papers ?? {}).join(', ') || 'none'}.`);
  for (const stage of list(raw.stages)) { only(stage, 'stage', `The stage "${stage?.id}"`); if (stage?.after !== undefined && list(pack?.stages).some((one) => one.id === stage.id)) wrong.push(`The stage "${stage.id}" is not your own, so it stays where it is: leave "after" out.`); }
  for (const screen of list(raw.screens)) {
    const whole = layout.screens.find((one) => one.id === screen?.id) ?? screen, block = BLOCKS[whole?.block], where = `The screen "${whole?.name ?? whole?.id}"`; if (block === undefined) continue;
    only(screen, 'screen', where, [...block.needs, ...block.uses, ...block.says, ...block.may]); only(screen.card, 'card', `${where}: card`); only(screen.then, 'then', `${where}: then`); only(screen.answers, 'answers', `${where}: answers`);
    for (const [name, field] of Object.entries(screen.fields ?? {})) only(field, 'field', `${where}: fields.${name}`);
    for (const [part, kind] of [['groups', 'group'], ['actions', 'button'], ['marks', 'mark'], ['kinds', 'kind'], ['follow', 'step'], ['stages', 'stage']]) for (const one of list(screen[part])) only(one, kind, `${where}: ${part}`);
    for (const mark of list(screen.marks)) if (mark?.tone !== undefined && !TONES.includes(mark.tone)) wrong.push(`${where}: the mark "${mark.name}" has the tone "${mark.tone}". It can be ${TONES.join(', ')}.`);
  }
  if (!isWhole(raw)) for (const [name, change] of Object.entries(raw.checklists ?? {})) {
    only(change, 'changes', `checklists.${name}`);
    const groups = list(pack?.checklists?.[name]), known = [...groups.map((group) => group.group), ...groups.flatMap((group) => list(group.points))];
    for (const point of [...Object.keys(change?.rename ?? {}), ...list(change?.hide)]) if (!known.includes(point)) wrong.push(`The checklist "${name}" has no "${point}". It has: ${known.join(', ')}.`);
    for (const more of list(change?.add)) { only(more, 'points', `checklists.${name}: add`); if (typeof more?.group !== 'string' || list(more.points ?? [more.point]).some((point) => typeof point !== 'string')) wrong.push(`checklists.${name}: each entry of "add" needs a "group" and its "points", a list of names.`); }
  }
  return wrong;
};

/** What is wrong with a layout, in words for whoever wrote it, an AI included. Nothing here means the app can draw it.
 *  `recipes` are the ones known to be there; `pack` is the layout the changes go on, if there is one. `strict` is for a
 *  draft: it also tells of slips. What is published is not refused for one, since an update of the pack can take a point away. */
export const layoutProblems = (raw, { pack = null, recipes = null, strict = false } = {}) => {
  const wrong = [];
  if (!isObject(raw)) return ['This is not a layout: it has to be one JSON object.'];
  if (!isWhole(raw) && pack === null) return ['No pack here has a layout by this name, so this one has to be complete: "layout": 1, a name and its screens.'];
  const misshapen = shapes(raw); if (misshapen.length > 0) return misshapen;
  const layout = mergeLayout(pack, raw);
  if (typeof layout.name !== 'string' || layout.name.trim() === '') wrong.push('The layout has no name.');
  for (const [name, value] of Object.entries(raw.words ?? {})) {
    if (!Object.hasOwn(WORDS, name)) wrong.push(`words has "${name}", which the app never says. The words it does are in LAYOUT.md.`);
    else if (typeof value !== 'string' || value.trim() === '') wrong.push(`words.${name} is empty.`);
    else for (const slot of WORDS[name].match(/\{\w+\}/g) ?? []) if (!value.includes(slot) && !['{thing}', '{things}', '{customer}', '{offer}'].includes(slot)) wrong.push(`words.${name} has to keep ${slot}: the app puts a value there.`);
  }
  wrong.push(...lookProblems(layout.look));
  if (strict) wrong.push(...slips(raw, layout, pack));
  for (const name of ['keep_video_days', 'keep_photo_days']) { const days = layout.pictures?.[name]; if (days !== undefined && !(Number.isInteger(days) && days >= 0 && days <= 36_500)) wrong.push(`pictures.${name} has to be a number of days, or 0 to keep them for good.`); }

  for (const [of, heading] of Object.entries(layout.pictures?.papers ?? {})) if (!/^[a-z0-9][a-z0-9_-]*$/.test(of) || typeof heading !== 'string' || heading.trim() === '') wrong.push(`pictures.papers has to give what each paper is called, by a word of small letters, digits and hyphens. "${of}" is not so.`);

  for (const [name, field] of Object.entries(layout.fields)) if (typeof field !== 'string' && !(isObject(field) && (field.label === undefined || typeof field.label === 'string'))) wrong.push(`fields.${name} has to be the words for the field, or an object with a "label".`);

  for (const stages of [layout.stages, ...layout.screens.map((screen) => list(screen.stages))]) {
    const ids = new Set();
    for (const stage of stages) {
      if (typeof stage.id !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(stage.id)) { wrong.push(`A stage has the id "${stage.id}". Use small letters, digits and hyphens.`); continue; }
      if (ids.has(stage.id)) wrong.push(`Two stages have the id "${stage.id}".`);
      ids.add(stage.id);
      if (typeof stage.name !== 'string' || stage.name.trim() === '') wrong.push(`The stage "${stage.id}" has no name.`);
      if (stage.by_shop === true && !list(pack.stages).some((one) => one.id === stage.after)) wrong.push(`Your stage "${stage.name}" has to say which of these it comes after: ${list(pack.stages).map((s) => s.id).join(', ')}. It follows that one's rules.`);
    }
  }

  if (layout.screens.length === 0) wrong.push('The layout has no screens.');
  const screenIds = new Set(layout.screens.map((screen) => screen.id));
  const opens = (target, where) => {
    if (target === undefined) return;
    const screen = layout.screens.find((s) => s.id === target);
    if (screen === undefined) wrong.push(`${where} opens "${target}", and there is no screen with that id. There are: ${[...screenIds].join(', ')}.`);
    else if (!ofThing(screen)) wrong.push(`${where} opens "${screen.name}", which does not show one thing. It has to be a page, a checklist, lines, a message, or a form that says what it reads the thing "from".`);
  };
  if (screenIds.size < layout.screens.length) wrong.push('Two screens have the same id, or one has none.');
  if (layout.screens.filter(s => s.guidance?.first).length > 1) wrong.push('Choose just one starting screen.');
  for (const screen of layout.screens) {
    const where = `The screen "${screen.name ?? screen.id}"`, block = BLOCKS[screen.block];
    if (!validGuidance(screen, layout)) wrong.push(`${where} has invalid staff form or workflow settings.`);
    if (typeof screen.name !== 'string' || screen.name.trim() === '') wrong.push(`The screen "${screen.id}" has no name.`);
    if (block === undefined) { wrong.push(`${where} uses the block "${screen.block}", which the app does not have. It has: ${Object.keys(BLOCKS).join(', ')}.`); continue; }
    for (const name of [...block.needs, ...block.says]) if (screen[name] === undefined) wrong.push(`${where} is a ${screen.block} and has to say "${name}".`);
    for (const size of screen.on) if (!SIZES.includes(size)) wrong.push(`${where} is for "${size}". It can be for ${SIZES.join(', ')}.`);
    if (screen.block === 'register' && !['office', 'field'].includes(screen.view)) wrong.push(`${where} needs a view of office or field.`);
    if (screen.block === 'album' && screen.view === 'review' && !screen.reviews) wrong.push(`${where} needs a review recipe.`);
    if (screen.block === 'album' && !['people', 'review', 'share'].includes(screen.view)) wrong.push(`${where} needs a view of people, review or share.`);
    opens(screen.opens, where);
    if (screen.block === 'checklist' && screen.checklist !== undefined && layout.checklists[screen.checklist] === undefined) wrong.push(`${where} uses the checklist "${screen.checklist}", which the layout does not have.`);
    if (screen.block === 'checklist') for (const mark of list(screen.marks)) if (typeof mark.value !== 'string' || typeof mark.name !== 'string') wrong.push(`${where}: each mark needs a value and a name.`);
    if (screen.every !== undefined && !(Number.isInteger(screen.every) && screen.every >= 1 && screen.every <= 3600)) wrong.push(`${where}: "every" has to be a number of seconds, from 1 to 3600.`);
    if (screen.counts !== undefined && (typeof screen.counts !== 'string' || screen.counts === '')) wrong.push(`${where}: "counts" has to be the name of a field in its rows.`);
    if (screen.empty !== undefined && (typeof screen.empty !== 'string' || screen.empty.trim() === '')) wrong.push(`${where}: "empty" has to be the words for when there is nothing to do there.`);
    if (screen.link !== undefined && !(typeof screen.link === 'string' && screen.link.includes('{link}'))) wrong.push(`${where}: "link" has to be the words that go with the customer's link, with {link} in them.`);
    const ids = new Set(stagesOf(layout, screen).map((stage) => stage.id));
    for (const action of list(screen.actions)) {
      if (typeof action.name !== 'string') wrong.push(`${where} has a button without a name.`);
      if (action.opens === undefined && action.runs === undefined) wrong.push(`The button "${action.name}" has to say what it "runs", what it "opens", or both.`);
      opens(action.opens, `The button "${action.name}"`);
      if (action.stage !== undefined && action.stage !== 'next' && !ids.has(action.stage)) wrong.push(`The button "${action.name}" moves to "${action.stage}", which is not a stage.`);
      for (const part of ['until', 'once']) if (action[part] !== undefined && (typeof action[part] !== 'string' || action[part] === '')) wrong.push(`The button "${action.name}": "${part}" has to be the name of a fact.`);
      if (action.about !== undefined && !(typeof action.about === 'string' && action.about.includes('{id}') && action.opens !== undefined && action.runs === undefined)) wrong.push(`The button "${action.name}": "about" has to be the id of what it opens, with {id} in it for the id of the thing, and the button "opens" it and runs nothing.`);
      if (action.quiet !== undefined && typeof action.quiet !== 'boolean' && !(Array.isArray(action.quiet) && action.quiet.every((recipe) => typeof recipe === 'string'))) wrong.push(`The button "${action.name}": "quiet" has to be true, or a list of recipes.`);
      if (action.closed !== undefined && typeof action.closed !== 'boolean') wrong.push(`The button "${action.name}": "closed" has to be true, or left out.`);
      for (const stage of [...list(action.stages), ...list(action.main)]) if (!ids.has(stage)) wrong.push(`The button "${action.name}" is for the stage "${stage}", which is not there.`);
    }
    if (screen.block === 'lines') for (const kind of list(screen.kinds)) if (typeof kind.value !== 'string' || typeof kind.name !== 'string') wrong.push(`${where}: each kind needs a value and a name.`);
  }
  if (recipes !== null) for (const { recipe, where } of recipesIn(layout)) if (!recipes.has(recipe)) wrong.push(`${where[0].toUpperCase()}${where.slice(1)} names the recipe "${recipe}", which nobody who opened this app can run. Check its name. If somebody's key has it, open the app once on their phone; if not, turn it on for them in Recued.`);
  return [...new Set(wrong)];
};
/** What Recued keeps as text: `null` for nothing, `undefined` for what is not JSON. */
export const parsed = (text) => { if (typeof text !== 'string' || text.trim() === '') return null; try { return JSON.parse(text); } catch { return undefined; } };
/** What the shop published, on top of its pack's layout, or by itself for an industry no pack has one for. `wrong` says why it cannot
 *  be used, and then there is no `layout`. */
export const publishedLayout = (pack, text) => {
  const own = parsed(text), wrong = own === null ? [] : own === undefined ? ['The published changes are not JSON.'] : layoutProblems(own, { pack, recipes: null });
  return { wrong, layout: wrong.length === 0 ? mergeLayout(pack, own ?? {}) : null };
};
/** Every recipe a layout names. A draft may use what its pack's layout uses even before anyone has it. */
export const recipesOf = (layout) => new Set(layout === null ? [] : recipesIn(layout).map((found) => found.recipe));

/** The recipes people run from the things of a board: on the screen it opens, on the forms that lead there, and on what a button of the thing
 *  opens. What is changed with one of them shows on that board at once. */
export const ranFrom = (layout, board) => {
  if (board.opens === undefined) return new Set();
  const near = new Set([board.opens]);
  for (const one of layout.screens) {
    if (one.opens === board.opens && one.block !== 'board') near.add(one.id);
    if (one.id === board.opens) for (const action of list(one.actions)) if (staysWith(action)) near.add(action.opens);
  }
  return recipesOf({ screens: layout.screens.filter((one) => near.has(one.id)), fields: {}, pictures: null });
};

/** Which recipes the app's own two keys need for these layouts: one reads what the boards and the wall show, the other serves the
 *  customers' pages and nothing else. */
export const appNeeds = (layouts) => {
  const screensOf = (blocks) => layouts.flatMap((layout) => layout.screens.filter((screen) => blocks.includes(screen.block)));
  return {
    board: [...new Set(['shop-layouts', ...screensOf(['board', 'number']).map((screen) => screen.from)])],
    page: [...new Set(screensOf(OF_CUSTOMERS).flatMap((screen) => [...BLOCKS[screen.block].needs, ...BLOCKS[screen.block].uses].map((part) => screen[part]).filter(Boolean)))],
  };
};

/** The layout as one key may use it: the screens whose recipes it has, and in them only the buttons it can press. */
export const layoutFor = (layout, tools) => {
  const has = (recipe) => recipe !== undefined && tools.has(recipe);
  const allowed = layout.screens.filter((screen) => BLOCKS[screen.block] !== undefined && needsOf(screen).every((name) => has(screen[name])));
  const office = allowed.some((s) => s.block === 'register' && s.view === 'office');
  const open = allowed.filter((s) => !(office && s.block === 'register' && s.view === 'field'));
  const shown = new Set(open.map((screen) => screen.id));
  const screens = open.map((screen) => {
    const mine = { ...screen };
    for (const name of BLOCKS[screen.block].uses) if (!has(screen[name])) delete mine[name];
    if (mine.opens !== undefined && !shown.has(mine.opens)) delete mine.opens;
    // A button that runs something does so also for whoever cannot see the screen it opens afterwards.
    if (mine.actions !== undefined) mine.actions = list(screen.actions).filter((action) => (action.runs !== undefined ? has(action.runs) : shown.has(action.opens))).map((action) => (action.opens === undefined || shown.has(action.opens) ? action : { ...action, opens: undefined }));
    if (mine.then !== undefined && !has(mine.then.runs)) delete mine.then;
    if (mine.answers !== undefined && !has(mine.answers.runs)) delete mine.answers;
    return mine;
  });
  const upload = screens.find((screen) => screen.block === 'register')?.attach ?? layout.pictures?.runs;
  const pictures = layout.pictures && has(upload) ? { ...layout.pictures, runs: upload, ...(has(layout.pictures.changes) ? {} : { changes: undefined }) } : null;
  // Whoever may take no pictures still sees them, and which of them are papers.
  return { ...layout, screens, pictures, papers: layout.pictures?.papers ?? {} };
};
