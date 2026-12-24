/** Taking, choosing and showing pictures. Everywhere a small preview is shown, and one picture at a time is opened large. */
import { openCamera } from './camera.js';
import { newTap } from './fields.js';
import { isFull } from './store.js';
import { button, h, icon, note, sheet, showPicture, sure, working } from './ui.js';

const PIECE = 1_000_000;

/** One picture into the phone's storage: its pieces first, then the note that says it is whole. */
export const makeKeep = ({ store, sender, say }, about) => {
  const record = (more) => ({ id: newTap(), at: Date.now(), state: 'waiting', caption: '', shown: true, ...about(), ...more });
  const full = (error) => { note(say(isFull(error) ? 'phone_full' : 'picture_failed'), 'danger'); throw error; };
  return {
    photo: async (bytes, still) => {
      const one = record({ kind: 'photo', parts: 1, still });
      try { await store.put('pieces', bytes, [one.id, 0]); await store.put('pictures', one); } catch (error) { full(error); }
      sender.kick(); return one.id;
    },
    begin: async (still) => {
      const one = record({ kind: 'video', parts: null, state: 'recording', still });
      try { await store.put('pictures', one); await store.put('pieces', still, [one.id, 'still']); } catch (error) { full(error); }
      return one.id;
    },
    piece: async (id, n, bytes) => { try { await store.put('pieces', bytes, [id, n]); } catch (error) { full(error); } sender.kick(); },
    end: async (id, parts, seconds) => { await store.update('pictures', id, (one) => one && { ...one, state: 'waiting', parts, seconds }); sender.kick(); },
    /** A file from the phone goes as it is, in pieces of 1 MB: it is never opened here, and never whole in memory. */
    file: async (file) => {
      const parts = Math.max(1, Math.ceil(file.size / PIECE)), one = record({ kind: file.type.startsWith('video') ? 'video' : 'photo', parts, state: 'choosing', name: file.name });
      try {
        await store.put('pictures', one);
        for (let n = 0; n < parts; n += 1) await store.put('pieces', await file.slice(n * PIECE, (n + 1) * PIECE).arrayBuffer(), [one.id, n]);
        await store.put('pictures', { ...one, state: 'waiting' });
      } catch (error) { for (let n = 0; n < parts; n += 1) await store.remove('pieces', [one.id, n]).catch(() => undefined); await store.remove('pictures', one.id).catch(() => undefined); full(error); }
      sender.kick();
    },
  };
};

export const choosePictures = (keep, { camera = false } = {}) => new Promise((done) => {
  const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm', ...(camera ? { capture: 'environment' } : { multiple: true }), hidden: true });
  input.addEventListener('change', async () => { for (const file of [...input.files]) await keep.file(file).catch(() => undefined); input.remove(); done(); });
  input.addEventListener('cancel', () => { input.remove(); done(); });
  document.body.append(input); input.click();
});
export const takePictures = (app, { title, about, count }) => {
  const keep = makeKeep(app, about);
  // Over plain http a page is given no camera. The phone's own camera takes the picture then, and hands it over.
  if (!navigator.mediaDevices?.getUserMedia) return choosePictures(keep, { camera: true });
  return openCamera({ say: app.say, title, keep, count, choose: () => void choosePictures(keep) }).over;
};

/** A small preview from the phone's own copy, let go of as soon as it is drawn. */
const still = (one) => { if (!one.still) return h('span', { class: 'no-still' }, icon(one.kind === 'video' ? 'video' : 'picture')); const src = URL.createObjectURL(new Blob([one.still], { type: 'image/jpeg' })); return h('img', { src, alt: '', onload: () => URL.revokeObjectURL(src) }); };

/** What waits on the phone, then what the shop has. `pictures` are the thing's own; `waiting` this phone's. */
export const strip = (ctx, pictures, waiting) => {
  const { app, say, layoutId } = ctx;
  const open = (one, typed) => showPicture(say, { src: `/p/${layoutId}/${one.id}`, kind: one.kind, caption: one.caption }, change(one, typed));
  const small = (one) => {
    const src = `/p/${layoutId}/${one.id}`;
    const image = h('img', { src: `${src}/small`, alt: one.caption || '', loading: 'lazy', onerror: () => image.replaceWith(h('span', { class: 'no-still' }, icon(one.kind === 'video' ? 'video' : 'picture'))) });
    return h('button', { type: 'button', class: 'thumb', 'aria-label': one.caption || say(one.kind === 'video' ? 'video' : 'photo'), onclick: () => void open(one) }, image, one.kind === 'video' && h('span', { class: 'thumb-play' }, icon('play')), one.shown === false && h('span', { class: 'thumb-private' }, icon('close')));
  };
  /** What can be changed about one. Someone who was first does not cost a person what they typed: it opens again with it. */
  const change = (one, typed = {}) => {
    const recipe = ctx.layout.pictures?.changes; if (!recipe || !ctx.can(recipe)) return null;
    const was = { caption: one.caption ?? '', shown: one.shown !== false };
    const caption = h('input', { type: 'text', value: typed.caption ?? was.caption, 'aria-label': say('note') }), shown = h('input', { type: 'checkbox', checked: typed.shown ?? was.shown });
    const run = async (args) => {
      const did = await ctx.tap({ recipe, args: { id: ctx.id, picture: one.id, seen: one.revision, ...args }, what: say('pictures') });
      if (!did.done && !did.first) return;
      const mine = Object.fromEntries(Object.entries({ caption: caption.value.trim(), shown: shown.checked }).filter(([name, value]) => value !== was[name]));
      document.querySelector('dialog[open]')?.close(); await ctx.reload();
      const now = ctx.thing()?.pictures?.find((each) => each.id === one.id);
      if (did.first && now && !args.remove && Object.keys(mine).length > 0) void open(now, mine);
    };
    const save = button(say('save'), () => void working(save, () => run({ caption: caption.value.trim(), shown: shown.checked })), { kind: 'main' });
    const remove = button(say('remove'), async () => { if (await sure(say, say('remove'), say('remove'))) await working(remove, () => run({ remove: true })); }, { kind: 'quiet', icon: 'trash' });
    return h('div', { class: 'picture-change' }, h('label', { class: 'field' }, say('note'), caption), h('label', { class: 'field check' }, shown, h('span', {}, say('shown'))), h('div', { class: 'row end' }, remove, save));
  };
  const local = (one) => h('button', { type: 'button', class: `thumb waiting ${one.state}`, 'aria-label': say('picture_waiting'), onclick: () => void refused(one) }, still(one), h('span', { class: 'thumb-state' }, icon(one.state === 'refused' ? 'warn' : 'waiting')));
  const refused = async (one) => {
    if (one.state !== 'refused') { note(one.state === 'asked' ? say('asked', { what: say('pictures') }) : say('picture_waiting')); return; }
    // What the shop's computer refused after it had all of it is on neither any more.
    const again = one.gone !== true && !String(one.why).startsWith('picture_');
    const answer = await sheet(say('pictures'), (close) => h('div', {}, h('p', {}, one.say ?? app.reason(one.why)), h('div', { class: 'row end' }, button(say('remove'), () => close('remove'), { kind: 'quiet', icon: 'trash' }), again && button(say('try_again'), () => close('again'), { kind: 'main' }))));
    if (answer === 'remove') { for (const key of (await app.store.keys('pieces')).filter(([id]) => id === one.id)) await app.store.remove('pieces', key); await app.store.remove('pictures', one.id); app.waitingChanged(); }
    if (answer === 'again') { await app.store.put('pictures', { ...one, state: 'waiting' }); app.sender.kick(); }
  };
  if (pictures.length === 0 && waiting.length === 0) return null;
  return h('div', { class: 'strip' }, waiting.map(local), pictures.map(small));
};
