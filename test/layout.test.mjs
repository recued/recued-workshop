/** Layouts: a shop's changes on top of a pack's layout, what an update of the pack leaves alone, what a key may see of it, and
 *  what a person or an AI is told about a layout that cannot be used. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { layoutFor, layoutProblems, mergeLayout, ranFrom, recipesOf } from '../app/server/layout.mjs';
import { sample } from '../app/server/sample.mjs';
import { BY_APP, helpOf } from '../app/page/fields.js';
import { boardOf, fits, isPaper, ofThing, pageBefore, papersIn } from '../app/page/screens.js';
import { WORDS } from '../app/page/words.js';
import { PUBLISHER, layoutOf, layouts, named, recipe } from './helpers/packs.mjs';
import { written } from './helpers/write-words.mjs';

const PACK = layoutOf('auto-repair');
const copy = (value) => structuredClone(value);
const MINE = { words: { thing: 'bike' }, look: { accent: '#1c7c54' }, stages: [{ id: 'received', name: 'In the yard' }, { id: 'washing', name: 'Washing', after: 'approved' }],
  checklists: { inspection: { rename: { 'Front pads': 'Brake pads, front' }, hide: ['Leaks'], add: [{ group: 'Brakes', points: ['Lever travel'] }] } } };
const pointsOf = (layout) => layout.checklists.inspection.flatMap((group) => group.points);

describe('a shop’s changes', () => {
  it('⛔ a word, a colour, a stage and a point stay as the shop made them when the pack brings something new', () => {
    const next = copy(PACK);
    next.words.thing = 'vehicle'; next.look.accent = '#aa0000'; next.stages.splice(1, 0, { id: 'parked', name: 'Parked' }); next.stages[0].name = 'Just in';
    next.checklists.inspection[0].points.push('Brake hoses'); next.screens.push({ id: 'loans', name: 'Loan cars', block: 'board', from: 'see-loan-cars' });
    const layout = mergeLayout(next, MINE);
    assert.equal(layout.words.thing, 'bike'); assert.equal(layout.look.accent, '#1c7c54');
    assert.deepEqual(layout.stages.map((stage) => stage.name), ['In the yard', 'Parked', 'Ready to quote', 'With the driver', 'Go ahead', 'Washing', 'Ready to collect']);
    const points = pointsOf(layout);
    assert.equal(points.find((one) => one.point === 'Front pads').label, 'Brake pads, front');
    assert.ok(!points.some((one) => one.point === 'Leaks')); assert.ok(points.some((one) => one.point === 'Lever travel'));
    // And what is new is there.
    assert.ok(points.some((one) => one.point === 'Brake hoses')); assert.ok(layout.screens.some((screen) => screen.id === 'loans'));
  });
  it('a point is stored under the pack’s name, whatever it is called on the screen', () => assert.deepEqual(pointsOf(mergeLayout(PACK, MINE))[0], { point: 'Front pads', label: 'Brake pads, front' }));
  it('two stages of the shop’s own behind the same one keep their order', () => {
    const stages = mergeLayout(PACK, { stages: [{ id: 'washing', name: 'Washing', after: 'approved' }, { id: 'testing', name: 'Test drive', after: 'approved' }] }).stages.map((stage) => stage.id);
    assert.deepEqual(stages.slice(stages.indexOf('approved')), ['approved', 'washing', 'testing', 'ready']);
  });
  it('a screen can be renamed, changed in one part, or left out', () => {
    const layout = mergeLayout(PACK, { screens: [{ id: 'cars', name: 'The yard' }, { id: 'receive', hide: true }] });
    assert.equal(layout.screens[0].name, 'The yard'); assert.equal(layout.screens[0].from, 'see-cars'); assert.ok(!layout.screens.some((screen) => screen.id === 'receive'));
  });
  it('how long pictures are kept is the shop’s; which recipes keep them is not', () => assert.deepEqual(mergeLayout(PACK, { pictures: { keep_video_days: 30, runs: 'something-else' } }).pictures, { ...PACK.pictures, keep_video_days: 30 }));
});

describe('what a key may see', () => {
  const toolsOf = (names) => new Map(names.map((name) => [name, { fields: {}, required: [] }]));
  it('only the screens it can run, and in them only the buttons it can press', () => {
    const mechanic = layoutFor(mergeLayout(PACK, {}), toolsOf(['see-cars', 'see-car', 'save-check', 'move-car']));
    assert.deepEqual(mechanic.screens.map((screen) => screen.id), ['cars', 'car', 'inspect']);
    assert.deepEqual(mechanic.screens[1].actions.map((action) => action.name), ['Inspect', 'Move on', 'Move to another stage']);
    assert.equal(mechanic.pictures, null); assert.equal(mechanic.screens[1].answers, undefined);
  });
  it('a card opens nothing for a key that cannot see one thing', () => assert.equal(layoutFor(mergeLayout(PACK, {}), toolsOf(['see-cars'])).screens[0].opens, undefined));
  it('nothing at all for a key with nothing', () => assert.deepEqual(layoutFor(mergeLayout(PACK, {}), toolsOf([])).screens, []));
});

describe('what people run from the things of a board', () => {
  const of = (id) => { const layout = mergeLayout(PACK, {}); return ranFrom(layout, layout.screens.find((screen) => screen.id === id)); };
  it('is on the screen it opens, on the form that leads there, and on what a button opens', () => {
    const cars = of('cars'); for (const recipe of ['move-car', 'receive-car', 'save-check', 'save-line', 'send-quotation', 'record-answer']) assert.ok(cars.has(recipe), recipe);
    const bookings = of('bookings'); for (const recipe of ['book-car', 'change-booking', 'end-booking', 'receive-booked-car']) assert.ok(bookings.has(recipe), recipe);
    const contact = of('contact'); for (const recipe of ['note-contact', 'email-message', 'email-invoice']) assert.ok(contact.has(recipe), recipe);
  });
  it('⛔ and nothing of other things, so a long checklist does not have every board read again at each point', () => {
    for (const [board, recipe] of [['bookings', 'save-check'], ['bookings', 'move-car'], ['bookings', 'note-contact'], ['contact', 'save-check'], ['contact', 'change-booking'], ['contact', 'add-car-picture'], ['cars', 'note-contact']]) assert.ok(!of(board).has(recipe), `${board}: ${recipe}`);
  });
  it('is nothing where a board opens nothing', () => { const layout = mergeLayout(PACK, {}); assert.equal(ranFrom(layout, { block: 'board', from: 'see-cars' }).size, 0); });
});

describe('a form about one thing', () => {
  const layout = mergeLayout(PACK, {}), form = layout.screens.find((screen) => screen.id === 'own-invoice'), keyed = (...names) => layoutFor(layout, new Map(names.map((name) => [name, { fields: {}, required: [] }]))).screens.map((screen) => screen.id);
  it('has no tab, belongs to the board of its page, and leads back there', () => {
    assert.deepEqual(layout.screens.filter(ofThing).map((screen) => screen.id).sort(), ['booking', 'car', 'inspect', 'message', 'own-invoice', 'quotation']); assert.ok(!ofThing(layout.screens.find((screen) => screen.id === 'receive')));
    assert.equal(pageBefore(layout, form).id, 'car'); assert.equal(boardOf(layout, form).id, 'cars');
  });
  it('⛔ is not there at all for a key that cannot read the thing: without that it would be a form for something new', () => { assert.deepEqual(keyed('save-own-invoice'), []); assert.deepEqual(keyed('save-own-invoice', 'see-car'), ['car', 'own-invoice']); });
  it('⛔ a message opened from the page is none of its screens: it stays with its own board', () => { const message = layout.screens.find((screen) => screen.id === 'message'); assert.equal(pageBefore(layout, message), undefined); assert.equal(boardOf(layout, message).id, 'contact'); assert.ok(ranFrom(layout, layout.screens.find((screen) => screen.id === 'cars')).has('save-own-invoice')); });
});

describe('a button that waits for something', () => {
  const thing = { stage: 'ready', counts_as: 'ready', facts: [{ name: 'number', value: '2041' }, { name: 'total', value: '' }], has: { page: true, copy: false } }, shown = (button, more) => fits({ runs: 'x', ...button }, { ...thing, ...more });
  it('comes once it is there, or goes with it: a detail with something in it, or what the thing has', () => {
    assert.deepEqual(['number', 'total', 'page', 'copy', 'other'].map((once) => shown({ once })), [true, false, true, false, false]); assert.deepEqual(['number', 'total', 'page', 'copy', 'other'].map((until) => shown({ until })), [false, true, false, true, true]);
  });
  it('⛔ and still not on a thing that is over, unless it is for one', () => { assert.deepEqual([shown({ once: 'page' }, { closed: true }), shown({ once: 'page', closed: true }, { closed: true }), shown({ once: 'page', closed: true }, { closed: true, cancelled: true })], [false, true, false]); });
  it('⛔ every one of the repair shop’s waits for something its page really says', () => { for (const { from, actions = [] } of PACK.screens) for (const { once, until } of actions) for (const name of [once, until].filter(Boolean)) assert.ok(recipe(from).steps.some((step) => (step.id === 'facts' && step.array.some((fact) => fact.name === name)) || (step.id === 'thing' && JSON.stringify(step).includes(`"${name}":"{{step.`))), name); });
});

describe('papers', () => {
  const named = (heading) => mergeLayout(PACK, { pictures: { keep_video_days: 30, papers: { invoice: heading, contract: 'Contract' } } });
  it('get the heading of the shop’s, and no others than the pack has', () => { assert.deepEqual(papersIn(mergeLayout(PACK, {})), { invoice: 'Invoice' }); assert.deepEqual(named('Factura').pictures.papers, { invoice: 'Factura' }); assert.equal(named('Factura').pictures.runs, PACK.pictures.runs); });
  it('⛔ are told from other pictures for whoever may take none', () => { const mine = layoutFor(named('Factura'), new Map([['see-car', { fields: {}, required: [] }]])); assert.equal(mine.pictures, null); assert.ok(isPaper(mine, { of: 'invoice' })); assert.deepEqual(['reception', '', undefined, 'constructor'].map((of) => isPaper(mine, { of })), [false, false, false, false]); });
});

describe('what stands below a field', () => {
  it('⛔ whatever a recipe says of a field that a phone asks for is shown there, so none of it is too long for that', () => {
    const actionsIn = (value) => (value === null || typeof value !== 'object' ? [] : [...(typeof value.runs === 'string' && named(value.runs).startsWith(`${PUBLISHER}/`) ? [value] : []), ...Object.values(value).flatMap(actionsIn)]); let seen = 0;
    const lost = layouts().flatMap((layout) => actionsIn(layout.screens).flatMap(({ runs, fields }) => { const { variables } = recipe(runs); return (Array.isArray(fields) ? fields : Object.keys(variables)).filter((name) => {
      const own = layout.fields?.[name], { help } = variables[name] ?? {}; if (!help || BY_APP.has(name) || own?.choices || own?.times) return false; seen += 1; return helpOf(typeof own === 'object' ? own : {}, { description: help }) === undefined; }).map((name) => `${runs}: ${name}`); }));
    assert.deepEqual(lost, []); assert.ok(seen > 8, `only ${seen} were looked at`);
  });
});

describe('what is wrong with a layout, in words', () => {
  const problems = (changes, more = {}) => layoutProblems(changes, { pack: PACK, strict: true, ...more }).join('\n');
  it('the pack’s own layout and the shop’s changes have nothing wrong with them', () => { assert.equal(layoutProblems(PACK, { strict: true }).join(), ''); assert.equal(problems(MINE), ''); });
  it('the example in LAYOUT.md is good as it stands', () => { const { text } = written(), example = JSON.parse(/## Changes to a pack’s layout[\s\S]*?```json\n([\s\S]*?)```|## Changes to a pack's layout[\s\S]*?```json\n([\s\S]*?)```/.exec(text).slice(1).find(Boolean)); assert.equal(problems(example), ''); });
  it('a stage of the shop’s own has to say what it comes after', () => assert.match(problems({ stages: [{ id: 'washing', name: 'Washing' }] }), /which of these it comes after: received, inspected, quoted, approved, ready/));
  it('two colours that cannot be read on each other', () => assert.match(problems({ look: { colors: { light: { background: '#ffffff', text: '#cccccc' } } } }), /cannot be read on/));
  it('a word the app never says, and one that lost the value it needs', () => { assert.match(problems({ words: { thingy: 'x' } }), /the app never says/); assert.match(problems({ words: { was_first: 'Too late' } }), /has to keep \{who\}/); });
  it('a recipe nobody here has', () => assert.match(problems({ screens: [{ id: 'cars', from: 'see-boats' }] }, { recipes: recipesOf(mergeLayout(PACK, {})) }), /names the recipe "see-boats", which nobody who opened this app can run/));
  it('a block the app does not have, and a screen that opens nothing', () => assert.match(problems({ screens: [{ id: 'map', name: 'Map', block: 'map' }, { id: 'cars', opens: 'boat' }] }), /opens "boat", and there is no screen with that id[\s\S]*The screen "Map" uses the block "map"/));
  it('a slip is told to whoever writes a draft', () => { const all = problems({ stage: [], screens: [{ id: 'cars', opnes: 'car' }], checklists: { inspection: { hide: ['Oil leaks'] } } }); assert.match(all, /"stage", which means nothing there/); assert.match(all, /"opnes", which means nothing/); assert.match(all, /has no "Oil leaks"/); });
  it('⛔ and yet never stops what is already published: a point the pack no longer has does no harm', () => assert.deepEqual(layoutProblems({ checklists: { inspection: { hide: ['Gone'], rename: { Gone: 'Lost' } } } }, { pack: PACK }), []));
  it('⛔ a page where anybody can book, a board with steps of its own, and a link in words of the shop’s', () => {
    const on = (id, change) => problems({ screens: [{ id, ...change }] }); assert.equal(on('bookings', { every: 60, stages: PACK.screens.find((screen) => screen.id === 'bookings').stages.map((stage) => ({ ...stage, name: `${stage.name}!` })) }), '');
    assert.match(on('bookings', { stages: [{ id: 'asked', name: 'Asked for' }] }), /The button "It did not come" is for the stage "today", which is not there/);
    assert.match(on('booking-page', { groups: undefined }), /groups/); assert.match(on('bookings', { every: 0 }), /"every" has to be a number of seconds, from 1 to 3600/); assert.match(on('bookings', { every: 'often' }), /"every"/);
    assert.match(on('booking', { link: 'See you soon!' }), /with \{link\} in them/); assert.match(on('booking', { actions: [{ name: 'Wave' }] }), /The button "Wave" has to say what it "runs", what it "opens", or both/);
    assert.match(on('booking', { actions: [{ name: 'In', runs: 'receive-booked-car', opens: 'yard' }] }), /opens "yard"/);
  });
  it('⛔ a button that is there until something is known, and for a thing that is over: known by a fact its page has', () => {
    const on = (more) => problems({ screens: [{ id: 'car', actions: [{ name: 'Bill it', runs: 'see-car', ...more }] }] }); assert.equal(on({ until: 'invoice', closed: true }), ''); for (const until of ['', 7, null]) assert.match(on({ until }), /The button "Bill it": "until" has to be the name of a fact/, String(until)); assert.match(on({ closed: 'yes' }), /The button "Bill it": "closed" has to be true, or left out/);
    for (const { from, actions = [] } of PACK.screens) for (const { until } of actions) if (until !== undefined) assert.ok(recipe(from).steps.some((step) => step.id === 'facts' && step.array.some((fact) => fact.name === until)), until);
  });
  it('⛔ a button about something else, a small one, and a paper', () => {
    const on = (more) => problems({ screens: [{ id: 'car', actions: [{ name: 'Send it', ...more }] }] }); assert.equal(on({ opens: 'message', about: 'invoice.{id}', once: 'own_invoice', quiet: ['see-car'] }), '');
    for (const more of [{ opens: 'message', about: 'invoice' }, { opens: 'message', about: 7 }, { runs: 'see-car', opens: 'message', about: 'invoice.{id}' }, { runs: 'see-car', about: 'invoice.{id}' }]) assert.match(on(more), /"about" has to be the id of what it opens, with \{id\} in it/, JSON.stringify(more));
    for (const quiet of ['yes', [7], {}]) assert.match(on({ runs: 'see-car', quiet }), /"quiet" has to be true, or a list of recipes/); assert.match(on({ runs: 'see-car', once: '' }), /"once" has to be the name of a fact/);
    const papers = (value) => problems({ pictures: { papers: value } }); assert.equal(papers({ invoice: 'Factura' }), ''); assert.match(papers({ contract: 'Contract' }), /names "contract", which the pack does not have. It has: invoice/); assert.match(papers({ invoice: ' ' }), /what each paper is called/); assert.match(papers('Factura'), /pictures\.papers has to be an object/);
    assert.match(problems({ screens: [{ id: 'cars', opens: 'receive' }] }), /opens "Receive a car", which does not show one thing. It has to be a page, a checklist, lines, a message, or a form/);
  });
  it('⛔ a shop that put its own buttons on a page is not told that a new form of the pack has none', () => assert.equal(problems({ screens: [{ id: 'car', actions: [{ name: 'Look', runs: 'see-car' }] }] }), ''));
  it('⛔ a button that runs something and then opens another screen stays for whoever cannot see that one', () => {
    const [button] = layoutFor(mergeLayout(PACK, {}), new Map(['see-bookings', 'see-booking', 'receive-booked-car'].map((name) => [name, { fields: {}, required: [] }]))).screens.find((screen) => screen.id === 'booking').actions; assert.deepEqual([button.runs, button.opens], ['receive-booked-car', undefined]);
  });
  it('says it of nonsense too, instead of failing', () => { for (const raw of [null, 7, 'text', [], { screens: {} }, { stages: 'all' }, { checklists: { inspection: null } }, { layout: 1, screens: [null] }, { layout: 1, screens: [{}] }, { screens: [{ id: 'cars', actions: 'none' }] }, { fields: { plate: 7 } }, { look: 7 }, { words: [] }, { look: { colors: { light: 'white' } } }, { screens: [{ id: 'cars', card: { lines: 'car' } }] }]) assert.ok(layoutProblems(raw, { pack: PACK, strict: true }).length > 0, JSON.stringify(raw)); });
});

describe('the list of words', () => {
  it('LAYOUT.md has every word the app says, as it says it', () => { const { text, now } = written(); assert.equal(text, now, 'run: node test/helpers/write-words.mjs'); });
  it('⛔ every word is used, and none is missing', () => {
    const files = readdirSync(new URL('../app/page', import.meta.url), { recursive: true }).map(String).filter((name) => name.endsWith('.js') && name !== 'words.js'); assert.ok(files.includes(join('blocks', 'offer.js')));
    // The server names a reason by its word, such as a picture that cannot be read, writes the file for a customer's calendar, and tells Recued why it gets no file.
    const code = [...files.map((name) => `../app/page/${name}`), '../app/server/pictures.mjs', '../app/server/customer.mjs', '../app/server/staff.mjs'].map((name) => readFileSync(new URL(name, import.meta.url), 'utf8')).join('\n');
    const said = new Set([...code.matchAll(/(?:say|words|makeSay\([\w.]*\))\(\s*'([a-z_]+)'/g)].map((found) => found[1]));
    assert.deepEqual([...said].filter((name) => !Object.hasOwn(WORDS, name)), []);
    // Words whose name is put together, such as `state_` and a line's state.
    const made = [...code.matchAll(/`([a-z]+_)\$\{/g)].map((found) => found[1]);
    const unused = Object.keys(WORDS).filter((name) => !said.has(name) && !new RegExp(`['"]${name}['"]`).test(code) && !made.some((start) => name.startsWith(start)));
    assert.deepEqual(unused.filter((name) => !['lang', 'thing', 'things', 'customer', 'offer'].includes(name)), []);
  });
});

describe('a draft’s made-up data', () => {
  it('fills every screen, for an industry nobody here has recipes for yet', () => {
    const layout = mergeLayout(PACK, {}), { answers, tools } = sample(layout);
    for (const screen of layout.screens) { if (screen.from) assert.ok(answers[screen.from], screen.id); if (screen.runs) assert.ok(tools[screen.runs], screen.id); }
    assert.deepEqual(Object.keys(tools['receive-car'].fields), ['plate', 'car', 'mileage', 'customer_name', 'customer_phone', 'customer_email', 'wrong', 'promised_on', 'deposit']);
  });
});
