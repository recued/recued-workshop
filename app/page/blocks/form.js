/** What to fill in, with the camera. What is typed stays on the phone until it is saved, under one id for the tap, so a page
 *  that was closed opens with it, and a tap sent twice is done once. While the owner is asked, which can take hours, the form is
 *  free for the next one. What was sent comes back to it if the answer is no.
 *
 *  A form that reads a thing is about that one: it starts with what is known of it, and ends on its page. */
import { customerForm } from './customers.js';
import { referenceButton } from '../spreadsheet.js';
import { makeFields, newTap } from '../fields.js';
import { chooseFiles, strip, takePictures } from '../pictures.js';
import { isPaper, ofThing, papersIn } from '../screens.js';
import { button, group, h, note, working } from '../ui.js';
import { factsOf, firstValues, notYet } from './page.js';

/** `thing` is what the form is about, or null in one for something new. `anew` makes it again, from the thing as it is by then. */
const make = (ctx, thing = null, anew = undefined) => {
  const { app, say, layout, layoutId, screen } = ctx, tool = ctx.tool(screen.runs), key = ['form', layoutId, screen.id, ...(thing ? [thing.id] : [])].join('|');
  const groups = screen.groups ?? [{ name: '', fields: undefined }], of = typeof screen.pictures === 'string' ? screen.pictures : '', paper = isPaper(layout, { of });
  let tap = newTap(), writing = 0, opened = false, customer;
  const status = h('p', { class: 'help', role: 'status', hidden: true });
  const fields = makeFields({ ...ctx, tool, names: screen.groups ? groups.flatMap((group) => group.fields) : undefined, ...(thing ? { values: firstValues(thing), called: factsOf(thing) } : {}), onchange: name => { if (opened) { customer?.edited(name); keep(); } } });
  const pictures = h('div', {}), empty = fields.typed(), again = fields.names.filter((name) => !(screen.keeps ?? []).includes(name));
  const mine = () => app.waiting.pictures.filter((p) => p.form === tap);
  /** Only what the person changed, so the rest is as new as the thing. `always`: pictures are about to be taken, and they go by this tap. */
  const keep = ({ always = false } = {}) => {
    if (!opened || !app.me) return;
    const seq = ++writing, typed = fields.changed(), choice = customer?.choice(), nothing = !choice && !always && mine().length === 0 && Object.keys(typed).length === 0;
    const show = (ok) => {
      if (writing !== seq) return;
      status.hidden = nothing && ok;
      status.textContent = say(ok && app.store.lasting ? 'draft_saved' : 'draft_failed');
    };
    status.hidden = true;
    void (nothing ? app.store.remove('kept', key) : app.store.put('kept', { tap, typed, ...(choice && { choice }) }, key)).then(() => show(true), () => show(false));
  };
  /** Nothing was typed here since the last one went out. What the layout keeps for the next one does not count. */
  const untouched = () => { const typed = fields.changed(); return mine().length === 0 && again.every((name) => !Object.hasOwn(typed, name)); };
  const show = (one) => { tap = one.tap; fields.put(one.typed); customer?.restore(one.choice); keep(); update(); };
  /** What was sent from here is with Recued now. What was typed over it meanwhile is the next one's, and stays. */
  const wentOut = (sent) => {
    if (sent.tap !== tap) return;
    const same = JSON.stringify(fields.changed()) === JSON.stringify(sent.typed);
    show({ tap: newTap(), typed: same ? Object.fromEntries(again.map((name) => [name, empty[name]])) : {} });
  };

  /** Whether the customer may see the pages of a paper is asked before they go, because that is mostly what they are for. */
  const letSee = async () => { for (const one of mine()) await app.store.update('pictures', one.id, (row) => row && { ...row, shown: visible.checked }); await app.waitingChanged(); };
  const visible = h('input', { type: 'checkbox', checked: true, onchange: () => void letSee() });
  const about = () => ({ layout: layoutId, thing: null, form: tap, of, ...(paper ? { shown: visible.checked } : {}) }), count = async () => (await app.store.all('pictures')).filter((p) => p.form === tap).length;
  const adds = (name, sign, task) => button(say(name), async () => { keep({ always: true }); await task(app, { title: screen.name, about, count, paper }); await app.waitingChanged(); }, { icon: sign });
  const camera = screen.pictures && layout.pictures && group(paper ? papersIn(layout)[of] : say('pictures'), pictures, paper ? h('div', { class: 'row' }, adds('picture_take', 'camera', takePictures), adds('file_choose', 'paper', chooseFiles)) : adds('picture_take', 'camera', takePictures),
    paper && h('p', { class: 'help' }, say('paper_help')), paper && h('label', { class: 'field check' }, visible, h('span', {}, say('shown'))));

  const over = (id) => (screen.opens ? ctx.go(screen.opens, id) : app.back());
  const send = async (free) => {
    const { args, problem } = fields.read(screen.groups); if (problem) { note(problem, 'danger'); return; }
    if (screen.guidance?.confirm && !confirm('Are the details correct? Continue with “' + (screen.button ?? screen.name) + '”?')) return;
    keep();
    const choice = customer?.choice(), sent = tap;
    const did = await ctx.tap({ recipe: screen.runs, args: { ...args, ...(thing ? { id: thing.id, seen: thing.revision } : {}), tap }, what: screen.name, form: { tap, key, typed: fields.changed(), ...(choice && { choice }) },
      // The owner may take hours, and there is nothing more to do here about this one.
      asked: () => { free(); if (thing && el.isConnected) over(thing.id); } });
    if (did.done && choice && did.answer.id) await customer.saved(did.answer.id, choice, sent);
    if (did.done && el.isConnected && (thing || screen.opens) && did.answer.id && untouched()) { over(did.answer.id); return; }
    // Another one took what was chosen, or this one did: what is free is read anew. A thing that was changed is too.
    if (did.done || did.first) { if (!thing) fields.again(); else if (el.isConnected) await anew(); }
  };
  const save = button(screen.button ?? say('save'), () => void working(save, () => new Promise((free) => { void send(free).finally(free); })), { kind: 'main large' });

  // Nothing can be typed until what was typed before is back in it, or that would go over the first letters.
  const typed = groups.map((one) => group(one.name, fields.el(one.fields)));
  if (!thing) customer = customerForm(ctx, fields, () => { keep(); update(); });
  const el = h('form', { class: 'form', novalidate: true, inert: true, onsubmit: (event) => { event.preventDefault(); save.click(); } },
    customer?.el, !thing && referenceButton(ctx, fields, () => { customer?.edited(); keep(); update(); }),
    thing && h('h2', { class: 'thing-title' }, screen.name), paper ? [camera, typed] : [typed, camera], status, h('div', { class: 'form-end' }, save));
  const hidden = () => { if (document.hidden) keep(); };
  document.addEventListener('visibilitychange', hidden);
  void app.store.get('kept', key).then((kept) => { if (kept) { tap = kept.tap; fields.put(kept.typed); customer?.restore(kept.choice); visible.checked = mine().every((one) => one.shown !== false); } }).catch(() => undefined).finally(() => { opened = true; el.inert = false; update(); });
  const update = () => {
    const back = opened && untouched() && app.cameBack(key); if (back) { show(back); return; }
    const there = thing ? [(ctx.thing()?.pictures ?? []).filter((p) => p.of === of), ctx.waiting().pictures.filter((p) => p.of === of)] : [[], []];
    pictures.replaceChildren(...[strip(ctx, there[0], [...mine(), ...there[1]])].filter(Boolean));
  };
  return { el, thing, update, untouched, wentOut, leave: () => { keep(); document.removeEventListener('visibilitychange', hidden); } };
};

const aboutOne = (ctx) => {
  const el = h('div', {}); let one = null;
  // The one before leaves what was typed on the phone, and the next one finds it there.
  const build = () => { one?.leave(); one = make(ctx, ctx.thing(), async () => { await ctx.reload(); if (el.isConnected) build(); }); el.replaceChildren(one.el); };
  const update = () => {
    const thing = ctx.thing(); if (!thing) { el.replaceChildren(...notYet(ctx)); return; }
    ctx.app.title(thing.title);
    // Until something is typed, the form goes with the thing.
    if (one === null || (one.thing.revision !== thing.revision && one.untouched())) build(); else one.update();
  };
  update();
  return { el, update, wentOut: (sent) => one?.wentOut(sent), leave: () => one?.leave() };
};
export const form = (ctx) => (ofThing(ctx.screen) ? aboutOne(ctx) : make(ctx));
