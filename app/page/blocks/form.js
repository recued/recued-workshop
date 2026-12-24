/** What to fill in, with the camera. What is typed stays on the phone until it is saved, under one id for the tap, so a page
 *  that was closed opens with it, and a tap sent twice is done once. While the owner is asked, which can take hours, the form is
 *  free for the next one. What was sent comes back to it if the answer is no. */
import { makeFields, newTap } from '../fields.js';
import { strip, takePictures } from '../pictures.js';
import { button, group, h, note, working } from '../ui.js';

export const form = (ctx) => {
  const { app, say, layout, layoutId, screen } = ctx, tool = ctx.tool(screen.runs), key = `form|${layoutId}|${screen.id}`;
  const groups = screen.groups ?? [{ name: '', fields: undefined }];
  let tap = newTap(), typing = 0, opened = false;
  const keep = () => { clearTimeout(typing); void app.store.put('kept', { tap, typed: fields.typed() }, key).catch(() => undefined); };
  const fields = makeFields({ ...ctx, tool, names: screen.groups ? groups.flatMap((group) => group.fields) : undefined, onchange: () => { clearTimeout(typing); typing = setTimeout(keep, 250); } });
  const pictures = h('div', {}), empty = fields.typed(), again = fields.names.filter((name) => !(screen.keeps ?? []).includes(name));
  const mine = () => app.waiting.pictures.filter((p) => p.form === tap);
  /** Nothing was typed here since the last one went out. What the layout keeps for the next one does not count. */
  const untouched = () => { const typed = fields.typed(); return mine().length === 0 && again.every((name) => typed[name] === empty[name]); };
  const show = (one) => { tap = one.tap; fields.put(one.typed); keep(); update(); };
  /** What was sent from here is with Recued now. What was typed over it meanwhile is the next one's, and stays. */
  const wentOut = (sent) => {
    if (sent.tap !== tap) return;
    const same = JSON.stringify(fields.typed()) === JSON.stringify(sent.typed);
    show({ tap: newTap(), typed: same ? Object.fromEntries(again.map((name) => [name, empty[name]])) : {} });
  };
  const about = () => ({ layout: layoutId, thing: null, form: tap, of: typeof screen.pictures === 'string' ? screen.pictures : '' });
  const camera = screen.pictures && layout.pictures && button(say('picture_take'), async () => { keep(); await takePictures(app, { title: screen.name, about, count: async () => (await app.store.all('pictures')).filter((p) => p.form === tap).length }); await app.waitingChanged(); }, { icon: 'camera' });

  const send = async (free) => {
    const { args, problem } = fields.read(screen.groups); if (problem) { note(problem, 'danger'); return; }
    keep();
    const did = await ctx.tap({ recipe: screen.runs, args: { ...args, tap }, what: screen.name, form: { tap, key, typed: fields.typed() }, asked: free });
    if (did.done && el.isConnected && screen.opens && did.answer.id && untouched()) ctx.go(screen.opens, did.answer.id);
    // Another one took what was chosen, or this one did: what is free is read anew.
    if (did.done || did.first) fields.again();
  };
  const save = button(screen.button ?? say('save'), () => void working(save, () => new Promise((free) => { void send(free).finally(free); })), { kind: 'main large' });

  // Nothing can be typed until what was typed before is back in it, or that would go over the first letters.
  const el = h('form', { class: 'form', novalidate: true, inert: true, onsubmit: (event) => { event.preventDefault(); save.click(); } },
    groups.map((one) => group(one.name, fields.el(one.fields))),
    camera && group(say('pictures'), pictures, camera), h('div', { class: 'form-end' }, save));
  const hidden = () => { if (document.hidden) keep(); };
  document.addEventListener('visibilitychange', hidden);
  void app.store.get('kept', key).then((kept) => { if (kept) { tap = kept.tap; fields.put(kept.typed); } }).catch(() => undefined).finally(() => { opened = true; el.inert = false; update(); });
  const update = () => {
    const back = opened && untouched() && app.cameBack(key); if (back) { show(back); return; }
    pictures.replaceChildren(...[strip(ctx, [], mine())].filter(Boolean));
  };
  return { el, update, wentOut, leave: () => { keep(); document.removeEventListener('visibilitychange', hidden); } };
};
