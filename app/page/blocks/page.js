/** One thing: what it needs, what can be done next, what was found, its pictures and its story. */
import { customerPanel } from './customers.js';
import { labelOf, makeFields, namesOf, newTap } from '../fields.js';
import { isDay, isDayTime, makeSums } from '../format.js';
import { strip, takePictures } from '../pictures.js';
import { fits, isPaper, papersIn, stagesOf } from '../screens.js';
import { share } from '../share.js';
import { button, h, icon, note, sheet, sure, working, timeOf } from '../ui.js';

/** The stage a thing goes to next, over any that is reached in another way, such as by an answer. */
const nextOf = (stages, stage) => { const at = stages.findIndex((s) => s.id === stage); return at === -1 ? undefined : stages.slice(at + 1).find((s) => s.by_hand !== false && s.hide !== true); };
export const toneOf = (layout, checklist, value) => layout.screens.find((s) => s.block === 'checklist' && s.checklist === checklist)?.marks?.find((mark) => mark.value === value) ?? { name: value, tone: 'quiet' };
export const kindOf = (layout, value) => layout.screens.find((s) => s.block === 'lines')?.kinds?.find((kind) => kind.value === value)?.name ?? value;

const factValue = (fmt, fact, thing) => {
  if (fact.name.includes('phone')) return h('a', { href: `tel:${String(fact.value).replace(/[^\d+]/g, '')}` }, fact.value);
  if (isDay(fact.value)) return h('span', { class: fmt.isLate(fact.value) && !thing.closed ? 'late' : '' }, fmt.day(fact.value));
  if (isDayTime(fact.value)) return fmt.at(fact.value);
  if (/^-?\d+\.\d{4}$/.test(fact.value)) return fmt.money(fact.value, thing.money?.currency);
  return typeof fact.value === 'number' ? fmt.number(fact.value) : String(fact.value);
};
/** What is known of a thing, without what is empty and what stands above it already. */
export const factList = ({ layout, fmt }, thing) => h('dl', { class: 'facts' }, (thing.facts ?? []).filter((fact) => fact.value !== null && fact.value !== '' && fact.value !== undefined && fact.value !== thing.text)
  .map((fact) => h('div', {}, h('dt', {}, labelOf(layout, fact.name, { description: fact.label })), h('dd', {}, factValue(fmt, fact, thing)))));

export const factsOf = (thing) => Object.fromEntries((thing.facts ?? []).map((fact) => [fact.name, fact.value]));
/** What a form about a thing starts with. */
export const firstValues = (thing) => ({ ...factsOf(thing), stage: thing.stage, ...thing.values });
/** While a thing is not here yet, or why it is not. */
export const notYet = ({ app, say, problem, reload }) => { const wrong = problem(); return [h('p', { class: 'empty' }, wrong ? wrong.say ?? app.reason(wrong.why) : say('wait')), ...(wrong ? [button(say('try_again'), () => void reload())] : [])]; };

export const page = (ctx) => {
  const { app, say, fmt, layout, layoutId, screen, id } = ctx, el = h('div', { class: 'thing' }), stages = stagesOf(layout, screen), nextStage = (stage) => nextOf(stages, stage);
  const section = (title, ...children) => (children.flat().filter(Boolean).length > 0 ? h('section', {}, h('h2', {}, title), children) : null);

  const run = async (action, thing, typed = {}) => {
    const tool = ctx.tool(action.runs), stage = action.stage === 'next' ? nextStage(thing.stage)?.id : action.stage;
    const own = { id, seen: thing.revision, tap: newTap(), ...(stage ? { stage } : {}), ...action.sets };
    const names = action.fields ?? namesOf(tool).filter((name) => !Object.hasOwn(own, name)), title = action.confirm ?? nameOf(action, thing);
    const go = async (args) => {
      const did = await ctx.tap({ recipe: action.runs, args: { ...args, ...own }, what: nameOf(action, thing) });
      // What it made can be a thing of another screen, and then the person goes on there.
      if (did.done && action.opens && did.answer?.id) ctx.go(action.opens, did.answer.id); else if (did.done || did.first) await ctx.reload(); return did;
    };
    if (names.length === 0) { if (!action.confirm || await sure(say, action.confirm, action.name)) await go({}); return; }
    const fields = makeFields({ ...ctx, tool, names, values: firstValues(thing), called: factsOf(thing) }); fields.put(typed);
    const did = await sheet(title, (close) => {
      const save = button(action.confirm ? action.name : say('save'), () => void working(save, async () => { const { args, problem } = fields.read(); if (problem) { note(problem, 'danger'); return; } const did = await go(args); if (did.done || did.first) close(did); }), { kind: 'main' });
      return h('form', { class: 'form', novalidate: true, onsubmit: (event) => { event.preventDefault(); save.click(); } }, fields.el(), h('div', { class: 'row end' }, button(say('cancel'), () => close()), save));
    });
    // Someone was first, and the person has read who. What they typed is not lost: the sheet opens again, on top of what the other did.
    const mine = fields.changed(), now = ctx.thing();
    if (did?.first && Object.keys(mine).length > 0 && now && fitsNow(action, now)) await run(action, now, mine);
  };
  const nameOf = (action, thing) => (action.stage === 'next' ? say('move_to', { stage: nextStage(thing.stage)?.name ?? '' }) : action.name);
  const fitsNow = (action, thing) => fits(action, thing, nextStage(thing.stage) !== undefined);
  /** What is opened about this thing, such as a message, has an id of its own, and leads back here. */
  const open = ({ opens, about }) => (about === undefined ? ctx.go(opens) : ctx.go(opens, about.replaceAll('{id}', id), { from: `${screen.id}/${id}` }));
  /** A shop that does something in another way as a rule still finds this one, among the small buttons. */
  const isQuiet = ({ quiet }) => (Array.isArray(quiet) ? quiet.some((recipe) => ctx.can(recipe)) : quiet === true);
  const actionButton = (action, thing, kind) => { const one = button(nameOf(action, thing), () => (action.runs ? void working(one, () => run(action, thing)) : open(action)), { kind }); return one; };

  const linkTo = (thing) => screen.link && button(say('offer_link'), () => void share(ctx, { text: (link) => screen.link.replaceAll('{shop}', layout.name).replaceAll('{link}', link), phone: firstValues(thing).customer_phone ?? '' }), { icon: 'share' });
  const draw = (thing) => {
    app.title(thing.title);
    const { checks, pictures } = ctx.waiting(), stage = stages.find((s) => s.id === thing.stage), actions = (screen.actions ?? []).filter((action) => fitsNow(action, thing));
    const now = (action) => (action.main ?? []).some((s) => s === thing.counts_as || s === thing.stage), loud = actions.filter((action) => !isQuiet(action)).sort((a, b) => Number(now(b)) - Number(now(a))), quiet = actions.filter(isQuiet), marks = (thing.marks ?? []).filter((mark) => mark.mark);
    const telling = marks.filter((mark) => toneOf(layout, mark.checklist, mark.mark).tone !== 'success' || mark.note), fine = marks.length - telling.length;
    const answers = screen.answers && ctx.can(screen.answers.runs) ? screen.answers : null;
    const picturesOf = (mark) => (thing.pictures ?? []).filter((p) => p.of === `${mark.checklist}/${mark.point}`), told = new Set(telling.flatMap(picturesOf).map((p) => p.id));
    const sums = makeSums({ say, fmt, currency: thing.money?.currency, tax: thing.money?.tax }), { amount } = sums, above = sums.above(thing.lines ?? []);
    el.replaceChildren(...[
      h('header', { class: 'thing-top' }, h('h2', { class: 'thing-title' }, thing.title), h('div', { class: 'row' }, stage && h('span', { class: 'chip accent' }, stage.name), thing.waiting && h('span', { class: 'chip warning' }, icon('waiting'), say('waiting_answer')), thing.agreed === true && h('span', { class: 'chip success' }, icon('check'), say('said_yes')), thing.agreed === false && !thing.waiting && h('span', { class: 'chip warning' }, icon('close'), say('said_no')), thing.closed && h('span', { class: 'chip' }, say(thing.cancelled ? 'visit_cancelled' : 'closed')))),
      thing.question && h('div', { class: 'asked' }, h('h3', {}, screen.answers?.title ?? say('question')), h('p', {}, thing.question), answers && actionButton({ name: say('answered'), ...answers, fields: [] }, thing, 'plain')),
      thing.text && h('p', { class: 'lead' }, thing.text),
      (loud.length > 0 || screen.link) && h('div', { class: 'actions' }, loud.map((action, i) => actionButton(action, thing, i === 0 ? 'main large' : 'large')), linkTo(thing)),
      customerPanel(ctx, thing.id, factsOf(thing)),
      section(say('facts'), factList(ctx, thing)),
      section(say('found'), telling.map((mark) => { const { name, tone } = toneOf(layout, mark.checklist, mark.mark); return h('div', { class: 'found' }, h('p', {}, h('span', { class: `chip ${tone}` }, name), h('strong', {}, mark.label ?? mark.point), mark.reading && h('span', { class: 'reading' }, mark.reading)), mark.note && h('p', { class: 'help' }, mark.note), strip(ctx, picturesOf(mark), [])); }), fine > 0 && h('p', { class: 'help' }, `${fine} × ${marks.filter((mark) => !telling.includes(mark)).map((mark) => toneOf(layout, mark.checklist, mark.mark).name)[0]}`)),
      section(layout.screens.find((s) => s.block === 'lines')?.name ?? say('total'), above.length > 0 && h('p', { class: 'help end' }, say('before_tax')), (thing.lines ?? []).length > 0 && h('ul', { class: 'lines short' }, thing.lines.map((line) => h('li', {}, h('span', {}, line.what), h('span', { class: `chip ${stateTone(line.state)}` }, say(`state_${line.state}`)), h('span', { class: 'amount' }, line.total === null ? say('no_price') : amount(line)))))),
      Object.entries(papersIn(layout)).map(([of, heading]) => section(heading, strip(ctx, (thing.pictures ?? []).filter((p) => p.of === of), pictures.filter((p) => p.of === of)))),
      section(say('pictures'), strip(ctx, (thing.pictures ?? []).filter((p) => !told.has(p.id) && !isPaper(layout, p)), pictures.filter((p) => !isPaper(layout, p))), layout.pictures && Array.isArray(thing.pictures) && !thing.closed && button(say('picture_take'), async () => { await takePictures(app, { title: thing.title, about: () => ({ layout: layoutId, thing: id, of: '' }), count: async () => (await app.store.all('pictures')).filter((p) => p.thing === id).length }); await app.waitingChanged(); }, { icon: 'camera' })),
      section(say('before'), (thing.before?.visits ?? []).map((visit) => h('p', {}, h('strong', {}, fmt.day(visit.at)), ` ${visit.wrong ?? ''}`)), (thing.before?.lines ?? []).filter((line) => ['declined', 'done'].includes(line.state)).map((line) => h('p', { class: 'help' }, `${say(line.state === 'declined' ? 'before_no' : 'before_done')}: ${line.what}${line.total ? `, ${amount(line)}` : ''} (${fmt.day(line.at)})`))),
      section(say('what_happened'), (thing.story ?? []).length > 0 && h('ol', { class: 'story' }, thing.story.map((one) => h('li', {}, h('p', {}, h('strong', {}, one.who), ` ${one.what}`), timeOf(fmt, one.at))))),
      quiet.length > 0 && h('section', { class: 'quiet-actions' }, h('h2', {}, say('more')), h('div', { class: 'row' }, quiet.map((action) => actionButton(action, thing, 'quiet')))),
      checks.length > 0 && h('p', { class: 'help' }, say('to_send', { count: checks.length })),
    ].flat().filter(Boolean));
  };
  let last = '';
  const update = () => {
    const thing = ctx.thing(), now = JSON.stringify([thing, ctx.waiting(), ctx.problem()?.why]);
    if (now === last) return; last = now;
    if (thing) draw(thing); else el.replaceChildren(...notYet(ctx));
  };
  update();
  return { el, update };
};
export const stateTone = (state) => ({ accepted: 'success', done: 'success', ordered: 'info', offered: 'warning', declined: 'quiet', returned: 'quiet', kept: 'quiet' }[state] ?? 'quiet');
