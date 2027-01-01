import { officePages, registerPages } from './register-pages.js';
import { openDocuments } from './document-staff.js';
import { openPrices } from './prices.js';
import { personalTraining } from './my-training.js';
/** The shell: signs a device in, keeps it up to date, and shows the screens its layout and its key allow. What is on them is
 *  in `blocks/`; which there are, and every word of the industry, comes from the layout. */
import { album } from './blocks/album.js';
import { board } from './blocks/board.js';
import { checklist } from './blocks/checklist.js';
import { draft } from './blocks/draft.js';
import { form } from './blocks/form.js';
import { lines } from './blocks/lines.js';
import { message } from './blocks/message.js';
import { number } from './blocks/number.js';
import { page } from './blocks/page.js';
import { register } from './blocks/register.js';
import { shortlist } from './blocks/shortlist.js';
import { newTap } from './fields.js';
import { makeFormat } from './format.js';
import { makeSender } from './send.js';
import { boardOf, isPaper, ofThing, pageBefore } from './screens.js';
import { makeSteady } from './steady.js';
import { canReopen, tag } from './background.js';
import { request } from './staff-request.js';
import { openStore, storageState } from './store.js';
import { makeThings, nameOf } from './things.js';
import { button, h, icon, logo, note, sheet, tick, timeOf, wear, working } from './ui.js';
import { makeSay } from './words.js';

const BLOCKS = { shortlist, register, album, board, checklist, form, lines, message, number, page };
const root = document.querySelector('#app'), wide = matchMedia('(min-width: 1000px)');
const remote = location.pathname.startsWith('/staff/');
const store = await openStore();
/** This page, among all that are open: what it changed itself it need not be told. */
const here = newTap();
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
/** What was changed elsewhere is drawn through these two. What the person did themselves is drawn at once. */
const steady = makeSteady(), again = (one) => steady(one.again);

const app = { me: null, store, boards: new Map(), state: null, online: true, waiting: { checks: [], pictures: [] }, asked: [], say: makeSay(), fmt: null, screens: [], at: { layout: null, screen: null, id: null, query: new URLSearchParams() } };
app.fmt = makeFormat(app.say);

/** What a refusal means, in the person's words. A recipe's own reason goes before any of the app's. */
app.reason = (why) => { const name = String(why).startsWith('picture_') ? why : `problem_${why}`; const text = app.say(name); return text === name ? app.say('problem_app') : text; };

const post = async (path, body, method = 'POST', more = {}) => {
  const result = await request(path, body, method, here, more);
  if (result.why === 'out') void signOut(result.lost === true);
  return result;
};
app.post = post;
app.openDocuments = options => openDocuments(app, options);
/** The same tap opens another app, and the phone may cut this call off. It is made again once the person is back: it is not done twice. */
const leaving = async (path, body) => {
  let reply = await post(path, body, 'POST', { keepalive: true });
  for (let tries = 0; reply.why === 'offline' && tries < 3; tries += 1) {
    if (document.hidden) await new Promise((back) => { document.addEventListener('visibilitychange', back, { once: true }); });
    await pause(1000); reply = await post(path, body);
  }
  return reply;
};

/* ── What waits on this phone ─────────────────────────────────────────────────────────────────────────────────────── */

app.waitingChanged = async () => {
  app.waiting = { checks: await store.all('checks'), pictures: (await store.all('pictures')).sort((a, b) => a.at - b.at) };
  banner(); app.screens.forEach(again);
};
/** What the shop's computer has just confirmed shows at once, without a reading. */
const sent = ({ kind, of, answer }) => {
  if (kind === 'check') { const { checklist, point, label, group } = of.args; things.lay(of.layout, of.thing, 'marks', { checklist, point, label, group, by: app.name, at: Date.now(), id: answer.id, revision: answer.revision, mine: true, mark: answer.mark ?? '', note: answer.note ?? '', reading: answer.reading ?? '' }); }
  else {
    things.lay(of.layout, of.thing, 'pictures', { id: of.id, kind: of.kind, of: of.of, caption: of.caption, seconds: of.seconds, shown: of.shown, by: app.name, at: Date.now(), revision: answer?.revision });
    // With a page of a paper there is more to do about the thing, and only Recued knows what.
    if (isPaper(app.me?.layouts.find((one) => one.id === of.layout)?.layout ?? {}, of)) things.soon(of.layout, of.thing);
  }
};
// App pages remain the fallback whenever the browser cannot schedule delivery.
app.defer = () => {
  if (!store.lasting || !navigator.serviceWorker || !navigator.locks || app.background === false) return;
  void navigator.serviceWorker.ready.then(async (reg) => {
    if (reg.scope === new URL('./', location.href).href) await reg.sync?.register(tag);
  }).catch(() => { app.background = false; });
};
app.sender = makeSender({ post, store, defer: app.defer, changed: () => void app.waitingChanged(), sent });

/* ── Taps ─────────────────────────────────────────────────────────────────────────────────────────────────────────── */

const asks = async (change) => { app.asked = change(app.asked); await store.put('kept', app.asked, 'asked').catch(() => undefined); banner(); };
/** The first time someone does something, the owner is asked. The app follows the answer, and so does a page opened later. */
const follow = async (one) => {
  for (let wait = 2500; ; wait = Math.min(15_000, wait * 1.3)) {
    await pause(wait);
    if (!app.asked.some((a) => a.ref === one.ref)) return { ok: false, why: 'out' };
    const reply = await post('/api/follow', { ref: one.ref });
    if (reply.asked || ['offline', 'silent', 'paused', 'busy', 'app'].includes(reply.why)) continue;
    // Recued started again and no longer knows this one. The same tap may be made again: it is not done twice.
    if (reply.why === 'gone') reply.why = 'silent';
    return reply;
  }
};
/** What was typed in a form is with Recued, so the form is free for the next one, wherever it is opened. */
const wentOut = async (form) => {
  if ((await store.get('kept', form.key))?.tap === form.tap) await store.remove('kept', form.key);
  for (const { shown } of app.screens) shown.wentOut?.(form);
};
/** A form was saved, now or by the owner's yes to an earlier page: the pictures taken before there was a thing belong to it. */
const formDone = async (form, answer) => {
  for (const one of (await store.all('pictures')).filter((p) => p.form === form.tap)) await store.put('pictures', { ...one, thing: answer.id, form: null });
  await wentOut(form); await app.waitingChanged(); app.sender.kick();
};
const settle = async (reply, what, form, asked) => {
  if (reply.asked) { const one = { ref: reply.ref, what, form }; await asks((all) => [...all, one]); note(app.say('asked_first')); if (form) await wentOut(form); asked?.(); return answered(one); }
  if (reply.ok && reply.answer?.done !== false) { if (form) await formDone(form, reply.answer); if (reply.answer?.say) note(reply.answer.say, 'success'); return { done: true, answer: reply.answer, url: reply.url }; }
  if (reply.ok) { await tellFirst(reply.answer); return { done: false, first: true, answer: reply.answer }; }
  if (reply.why !== 'out') note(reply.say ?? app.reason(reply.why), 'danger');
  return { done: false, why: reply.why, say: reply.say };
};
/** What the owner's answer came to. A form that was not saved after all waits, with what was typed in it, until the person can
 *  see it: they may be typing the next one. */
const answered = async (one) => {
  const reply = await follow(one), done = reply.ok && reply.answer?.done !== false;
  await asks((all) => all.flatMap((a) => (a.ref !== one.ref ? [a] : done || !one.form ? [] : [{ form: one.form }])));
  const did = await settle(reply, one.what, one.form); app.screens.forEach(again); return did;
};
app.cameBack = (key) => { const one = app.asked.find((a) => !a.ref && a.form.key === key); if (one) void asks((all) => all.filter((a) => a !== one)); return one?.form; };
/** Someone changed it since this screen was drawn: nothing was changed, and the person reads who was first. */
const tellFirst = (answer) => sheet(answer.who ? app.say('was_first', { who: answer.who }) : app.say('look_again'), (close) => h('div', {}, h('p', { class: 'lead' }, answer.what ?? answer.say), answer.at && h('p', { class: 'help' }, timeOf(app.fmt, answer.at)), h('div', { class: 'row end' }, button(app.say('look_again'), () => close(), { kind: 'main' }))));

/* ── Reading ──────────────────────────────────────────────────────────────────────────────────────────────────────── */

const things = makeThings({ store, read: (call) => post('/api/run', call), open: () => app.screens.map((one) => one.ctx.reads).filter(Boolean),
  changed: (name) => { banner(); app.screens.filter((one) => one.ctx.reads === name).forEach(again); } });

/* ── Where the person is ──────────────────────────────────────────────────────────────────────────────────────────── */

const hashOf = (layout, screen, id, query) => `#/${[layout, screen, ...(id ? [id] : [])].map(encodeURIComponent).join('/')}${query ? `?${new URLSearchParams(query)}` : ''}`;
let going = false;
app.go = (layout, screen, id, query, { replace = false } = {}) => { const hash = hashOf(layout, screen, id, query); if (replace) { history.replaceState(null, '', hash); route(); } else if (location.hash === hash) route(); else { going = true; location.hash = hash; } };
app.back = () => {
  // What was opened from something else, such as a message about it, leads back there.
  const [cameFrom, about] = (app.at.query.get('from') ?? '').split('/'); if (about && layoutNow()?.layout.screens.some((s) => s.id === cameFrom && ofThing(s))) { app.go(app.at.layout, cameFrom, about); return; }
  const { layout, screen: name, id } = app.at, one = layoutNow(), mine = tabs(one), screen = one?.layout.screens.find((s) => s.id === name), before = screen && id && pageBefore(one.layout, screen), board = screen && boardOf(one.layout, screen);
  if (before) app.go(layout, before.id, id); else app.go(layout, (mine.includes(board) ? board : mine[0])?.id ?? name);
};
const size = () => (app.me.as === 'wall' ? 'wall' : wide.matches ? 'desk' : 'phone');
const layoutNow = () => app.me.layouts.find((one) => one.id === app.at.layout) ?? app.me.layouts[0];
const onSize = (screen) => screen.on.includes(size());
// Prioritise only tabs already available to this role and device. An
// explicit link or a saved place still opens exactly where it points.
const tabs = (one) => (one?.layout.screens ?? []).filter((screen) => Object.hasOwn(BLOCKS, screen.block) && !ofThing(screen) && onSize(screen))
  .sort((a, b) => Number(!!b.guidance?.first) - Number(!!a.guidance?.first));

/** Where the person is, down to the point of a list. It lies beside what waits to be sent, because a browser that is closed from
 *  one moment to the next has written that down, and its quicker storage not yet. */
app.place = (hash) => void store.put('kept', hash, 'place').catch(() => undefined);

const parse = () => {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?'), [layout, screen, id] = path.split('/').map(decodeURIComponent);
  return { layout: layout || null, screen: screen || null, id: id || null, query: new URLSearchParams(query) };
};

/* ── Drawing the shell ────────────────────────────────────────────────────────────────────────────────────────────── */

const bannerEl = h('div', { class: 'banners', 'aria-live': 'polite' });
const banner = () => steady(drawBanner);
const training = personalTraining(app, banner, (lost) => signOut(lost));
app.checkStorage = async (ask = false) => {
  const state = await storageState(store, navigator.storage, ask);
  app.storage = { state, message: app.say(`storage_${state}`) };
  banner();
};
const drawBanner = () => {
  // How old the oldest part of this screen is: what this phone had in its memory may be older than the board beside it.
  const { say, fmt } = app, read = app.screens.map(({ ctx }) => (ctx.reads ? things.readAt(ctx.reads) : app.boards.get(ctx.screen.from)?.at)).filter(Boolean), behind = app.screens.some(({ ctx }) => ctx.reads && things.behind(ctx.reads));
  const state = !app.online ? ['offline', 'warning'] : app.state?.recued === 'paused' ? ['paused', 'warning'] : app.state?.recued === 'silent' ? ['silent', 'warning'] : app.state?.recued === 'board_key_off' || app.state?.recued === 'refused' ? ['board_off', 'danger'] : behind ? ['behind', 'quiet'] : null;
  const open = app.waiting.checks.filter((c) => c.state !== 'first').length + app.waiting.pictures.length;
  bannerEl.replaceChildren(...[
    state && h('p', { class: `banner ${state[1]}` }, icon(state[0] === 'behind' ? 'waiting' : 'warn'), h('span', {}, `${say(state[0])}${read.length > 0 ? ` ${say('seen_at', { time: fmt.moment(Math.min(...read)) })}` : ''}`)),
    training.banner(),
    ...app.asked.filter((one) => one.ref).map((one) => h('p', { class: 'banner info' }, icon('waiting'), h('span', {}, say('asked', { what: one.what })))),
    open > 0 && h('p', { class: 'banner quiet' }, icon('waiting'), h('span', {}, say('to_send', { count: open }))),
    app.me && (['low', 'unavailable'].includes(app.storage?.state) || (open && app.storage?.state === 'temporary')) &&
      h('p', { class: 'banner warning' }, icon('warn'), h('span', {}, app.storage.message)),
  ].filter(Boolean));
  document.body.classList.toggle('stale', state !== null && state[0] !== 'behind');
};

const contextOf = (layoutId, layout, screen, id, query) => {
  const ctx = {
    app, layoutId, layout, screen, id, query, say: app.say, fmt: app.fmt,
    can: (recipe) => recipe !== undefined && Object.hasOwn(app.me.tools, recipe), tool: (recipe) => app.me.tools[recipe],
    go: (target, thing = id, more) => app.go(layoutId, target, thing, more),
    board: (recipe) => app.boards.get(recipe) ?? null,
    waiting: () => ({ checks: app.waiting.checks.filter((c) => c.layout === layoutId && c.thing === id), pictures: app.waiting.pictures.filter((p) => p.layout === layoutId && p.thing === id) }),
    /** Runs a recipe, and answers once it is settled: done, someone else was first, or why not. */
    tap: async ({ recipe, args, what, form, asked, leaves = false }) => {
      const did = await settle(await (leaves ? leaving : post)('/api/run', { layout: layoutId, recipe, args }), what, form, asked);
      if (did.done) things.forget(layoutId, did.answer?.id); return did;
    },
    offer: async (does, args, what) => settle(await post('/api/offer', { layout: layoutId, screen: screen.id, does, args }), what),
    link: (thing) => post('/api/offer', { layout: layoutId, screen: screen.id, does: 'link', args: { id: thing } }),
    reload: () => things.again(layoutId, id),
    settle,
    /** Read a screen's data with this person's key, or return null when it cannot be read now. */
    look: async (recipe, args = id ? { id } : {}) => {
      const fields = app.me?.tools[recipe]?.fields;
      const read = (values) => post('/api/run', { layout: layoutId, recipe, args: values, reads: true });
      const pages = screen.block === 'register' && fields?.register_part && fields.register_cursor;
      const reply = !pages ? await read(args) : fields.register_prefix ? await officePages(read) :
        await registerPages((register_part, register_cursor) => read({ ...args, register_part, register_cursor }));
      return reply.ok ? reply.answer : null;
    },
  };
  if (ofThing(screen)) {
    ctx.reads = nameOf(layoutId, screen.from, id);
    ctx.thing = () => things.answer(ctx.reads);
    ctx.problem = () => things.problem(ctx.reads);
  }
  return ctx;
};
/** A screen is made once. While it stays, it is never taken out of the page, so what is typed in it and where it is scrolled
 *  to stay too. A board that is left rests, and comes back as it was. */
const resting = new Map();
const mount = (layoutId, layout, screen, id, query) => {
  const is = (one) => one.ctx.screen === screen && one.ctx.id === id && String(one.ctx.query) === String(query);
  const same = app.screens.find(is) ?? [...resting.values()].find(is);
  if (same) { resting.delete(screen); return same; }
  const ctx = contextOf(layoutId, layout, screen, id, query), shown = BLOCKS[screen.block](ctx), one = { ctx, shown, pane: h('main', { class: `pane ${screen.block}-pane` }, shown.el), scroll: 0 };
  // What comes in a moment later may be for a screen the person has left by then.
  one.again = () => { if (app.screens.includes(one)) shown.update?.(); }; ctx.again = () => again(one);
  if (ctx.reads) void things.ask(ctx.reads);
  return one;
};
const leaveAll = (stay) => {
  for (const one of app.screens) {
    if (stay.includes(one)) continue;
    one.scroll = one.pane.scrollTop;
    if (one.ctx.screen.block === 'board' && app.me?.layouts.some((l) => l.layout === one.ctx.layout)) resting.set(one.ctx.screen, one); else one.shown.leave?.();
  }
};

const panes = h('div', { class: 'panes' }), title = h('h1', {});
const tabIcon = { board: 'office', form: 'write', checklist: 'list', register: 'contact', shortlist: 'trend',
  album: 'camera', lines: 'waiting', message: 'paper', number: 'list', page: 'paper' };
let top = h('header', {}), nav = h('nav', {});
const put = (old, next) => { if (old.isConnected) old.replaceWith(next); return next; };
/** How much waits for somebody on a board, on its tab. */
const count = () => {
  for (const screen of layoutNow()?.layout.screens ?? []) {
    const el = screen.counts && nav.querySelector(`[data-screen="${CSS.escape(screen.id)}"] .count`); if (!el) continue;
    const many = (app.boards.get(screen.from)?.data?.rows ?? []).filter((row) => row[screen.counts] === true).length;
    el.textContent = String(many); el.hidden = many === 0;
  }
};
const draw = () => {
  // The preview of a draft stays until the person leaves it.
  if (app.at.layout === 'draft') return;
  const one = layoutNow(), { say } = app, mine = tabs(one), at = app.at;
  const usable = (s) => Object.hasOwn(BLOCKS, s.block) && (ofThing(s) ? at.id !== null : onSize(s));
  const screen = one?.layout.screens.find((s) => s.id === at.screen && usable(s)) ?? mine[0];
  if (screen === undefined) { alone(h('p', { class: 'lead' }, say('nothing_on'))); return; }
  const { layout, id: layoutId } = one, isOne = ofThing(screen), wall = size() === 'wall', none = new URLSearchParams();
  const board = boardOf(layout, screen), home = mine.includes(board) ? board : mine.find((s) => s.block === 'board'), beside = size() === 'desk' && screen !== home ? home : undefined;
  // One thing puts its own name on top as soon as it is known, which may be right now, and says nothing again while it stays the same.
  const last = app.screens.at(-1)?.ctx; if (last?.screen !== screen || last.id !== (isOne ? at.id : null)) title.textContent = screen.name;
  const shown = wall ? mine.map((s) => mount(layoutId, layout, s, null, none)) : [beside && mount(layoutId, layout, beside, null, none), mount(layoutId, layout, screen, isOne ? at.id : null, isOne ? at.query : none)].filter(Boolean);
  leaveAll(shown); app.screens = shown;
  document.body.dataset.size = size(); document.title = layout.name;

  const switcher = app.me.layouts.length > 1 && h('select', { class: 'switch', 'aria-label': say('choose'), onchange: (event) => app.go(event.target.value, '') }, app.me.layouts.map((l) => h('option', { value: l.id, selected: l.id === layoutId }, l.layout.name)));
  top = put(top, wall ? h('header', { class: 'top wall-top' }, logo(layout.look), h('p', { class: 'wall-name' }, layout.name), h('p', { class: 'wall-clock' }))
    : h('header', { class: 'top' }, isOne ? h('button', { type: 'button', class: 'button icon-only', 'aria-label': say('back'), onclick: () => app.back() }, icon('back')) : logo(layout.look), title, switcher, app.me.documents && button('Documents', () => app.openDocuments(), { kind: 'quiet documents-entry' }), app.me.pricing && button('Prices', () => openPrices(app), { kind: 'quiet' }), training.entry()));
  nav = put(nav, h('nav', { class: 'tabs', hidden: wall || mine.length < 2 },
    mine.map(s => h('a', { href: hashOf(layoutId, s.id), data: { screen: s.id },
      'aria-current': s === screen || (isOne && s === home) ? 'page' : undefined },
    icon(tabIcon[s.block] ?? 'office'), h('span', {}, s.name), s.counts && h('span', { class: 'count', hidden: true })))));
  count();
  panes.className = `panes${shown.length > 1 ? ' two' : ''}`;
  for (const pane of [...panes.children]) if (!shown.some((each) => each.pane === pane)) pane.remove();
  shown.forEach((each, i) => { each.pane.classList.toggle('side', beside !== undefined && i === 1); if (panes.children[i] !== each.pane) { panes.insertBefore(each.pane, panes.children[i] ?? null); each.pane.scrollTop = each.scroll; } });
  if (!panes.isConnected) root.replaceChildren(top, bannerEl, panes, nav);
  banner(); for (const each of shown) each.shown.update?.();
};
/** What this person may see was changed elsewhere. They may be signed out by the time their finger is up. */
const redraw = () => { if (app.me !== null) draw(); };
app.title = (text) => { if (text) title.textContent = text; };

const route = () => {
  app.at = parse();
  if (app.at.layout === 'draft') { dress(); leaveAll([]); app.screens = []; void draft(app, root, app.at.screen, BLOCKS); return; }
  const known = app.me.layouts.some((one) => one.id === app.at.layout);
  // A setup shortcut belongs to this visit alone. Keep the previous
  // working location in other tabs, and don't reopen a sheet on reload.
  if (known && (app.at.query.has('customize') || app.at.query.has('overview') || app.at.query.has('prospect'))) {
    const { layout, screen, id, query } = app.at;
    app.at.customize = query.get('customize');
    query.delete('customize');
    app.at.overview = query.get('overview');
    query.delete('overview');
    app.at.prospect = query.get('prospect');
    query.delete('prospect');
    history.replaceState(null, '', hashOf(layout, screen ?? '', id, query.size ? query : null));
  } else if (known) app.place(location.hash);
  dress(); draw();
};
/** The phone's Back button, or a swipe, closes what lies on top, as people expect, and leaves them where they are. */
const moved = ({ oldURL }) => {
  if (app.me === null || isCode()) return;
  const sheets = [...document.querySelectorAll('dialog[open]')], own = going; going = false;
  if (own || sheets.length === 0) { for (const one of sheets) one.close(); route(); return; }
  history.pushState(null, '', oldURL); if (sheets.at(-1).dispatchEvent(new Event('cancel', { cancelable: true }))) sheets.at(-1).close();
};

/* ── The open line ────────────────────────────────────────────────────────────────────────────────────────────────── */

let live = null, lost = 0;
const connect = () => {
  live?.close(); live = new EventSource(`./api/live?screen=${here}`);
  const on = (name, task) => live.addEventListener(name, (event) => task(JSON.parse(event.data)));
  live.onopen = () => { clearTimeout(lost); lost = 0; const was = app.online; app.online = true; banner(); app.sender.kick(); if (!was) void loadMe().then((ok) => { if (ok) { steady(redraw); training.greet(); } }); for (const one of app.screens) if (!was) { if (one.ctx.reads) void one.ctx.reload(); one.shown.refresh?.(); } };
  const accessChanged = () => { for (const { shown } of app.screens) shown.accessChanged?.(); };
  live.onerror = () => {
    lost ||= setTimeout(() => { app.online = false; banner(); accessChanged(); }, 4000);
    // The browser tries again by itself, except after an answer that was no open line: then ask why, and start over.
    if (live.readyState === EventSource.CLOSED) setTimeout(() => void loadMe().then(() => { if (app.me && live.readyState === EventSource.CLOSED) connect(); }), 3000);
  };
  on('shift', ({ scope, count }) => {
    app.shifts ??= new Map();
    app.shifts.set(scope, count);
    for (const el of document.querySelectorAll('[data-shift]')) {
      if (el.dataset.shift === scope) el.textContent = count ? ' · ' + count : '';
    }
  });
  on('state', (state) => { const before = app.state?.recued; app.state = state; banner();
    if (before !== state.recued && state.recued !== 'ok') accessChanged();
    if (state.recued === 'ok' && before && before !== 'ok') { training.greet(); app.sender.kick(); for (const one of app.screens) if (one.ctx.reads) void one.ctx.reload(); } });
  on('board', ({ recipe, data, at }) => {
    const before = app.boards.get(recipe)?.data?.rows; app.boards.set(recipe, { data, at }); banner(); count();
    for (const one of app.screens) {
      if (one.ctx.reads ? one.shown.follows === recipe : one.ctx.screen.from === recipe) again(one);
      if (!one.ctx.reads || !Array.isArray(data?.rows)) continue;
      // The thing that is open was changed by someone, or has just left the board: read it again.
      const row = data.rows.find((r) => r.id === one.ctx.id), left = row === undefined && Array.isArray(before) && before.some((r) => r.id === one.ctx.id);
      if (left || (row && one.ctx.thing()?.revision !== undefined && row.revision > one.ctx.thing().revision)) things.soon(one.ctx.layoutId, one.ctx.id);
    }
  });
  // A point or a picture of the open thing, from another phone: the board does not show those.
  on('thing', ({ layout, id }) => {
    things.soon(layout, id);
    for (const one of app.screens) if (one.ctx.layoutId === layout) one.shown.refresh?.();
  });
  on('fresh', ({ recipe, at }) => { const one = app.boards.get(recipe); if (one) one.at = at; });
  on('changed', () => { accessChanged(); void loadMe().then((ok) => ok && steady(redraw)); });
  on('out', () => void signOut());
};
// Without a line nothing goes out: until the page knows whose device this is, what waits on it may be someone else's.
const resume = () => {
  if (live === null || document.hidden) return;
  void app.checkStorage();
  app.sender.kick();
  if (live.readyState === EventSource.CLOSED) connect();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (app.waiting.checks.length || app.waiting.pictures.length)) app.defer();
  else resume();
});
addEventListener('pageshow', (event) => { if (event.persisted) resume(); });
addEventListener('online', () => { if (live) { app.sender.kick(); connect(); } });

/* ── In and out ───────────────────────────────────────────────────────────────────────────────────────────────────── */

const alone = (...children) => { leaveAll([]); app.screens = []; resting.clear(); root.replaceChildren(h('main', { class: 'alone' }, children)); };
/** Nothing of the shop stays on a device whose key is off, what waited on it included: that key can send nothing more. A browser
 *  that only `lost` its cookie shows nothing either, but it keeps what was not sent, for when the same person is back. */
const signOut = async (lost = false) => {
  training.reset();
  live?.close(); live = null; app.sender.stop(); app.me = null; app.boards.clear(); app.shifts?.clear(); things.clear(); app.asked = [];
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  // Nothing was drawn yet, so there are no words of the shop's yet either.
  if (remote) {
    alone(h('h1', {}, 'Remote access ended'), h('p', {}, 'Ask your organiser for a new remote code.'));
    await store.clear().catch(() => undefined);
    return;
  }
  if (look === '') await dressPlainly();
  const link = h('input', { type: 'text', autocomplete: 'off', 'aria-label': app.say('paste_link'), placeholder: app.say('paste_link') });
  const open = () => { const at = link.value.indexOf('#in='); if (at === -1) { link.focus(); return; } location.hash = link.value.slice(at); location.reload(); };
  alone(h('h1', {}, app.say('signed_out')), h('p', {}, app.say('signed_out_help')), link, button(app.say('start'), open, { kind: 'main' }));
  if (!lost) await store.clear().catch(() => undefined);
};

/** Where no layout is open, as before anybody is signed in, the app has the words and the look of the shop's first one. */
let plain = {};
const dressPlainly = async () => { const got = await post('/api/look', undefined, 'GET'); if (got.ok) plain = got; dress(); };
/** The words and the look of the layout that is open. Screens drawn in others are made anew. */
let look = '';
const dress = () => {
  const { words, look: own } = (app.me?.layouts.find((one) => one.id === parse().layout) ?? app.me?.layouts[0])?.layout ?? plain;
  // A preview wears the draft's look, whatever arrives meanwhile.
  const preview = parse().layout === 'draft', wearing = preview ? 'preview' : JSON.stringify([own, words]);
  if (wearing === look) return;
  look = wearing; app.say = makeSay(words); app.fmt = makeFormat(app.say); if (!preview) wear(own, app.say);
  leaveAll([]); app.screens = []; resting.clear();
};
const loadMe = async () => {
  const me = await post('/api/me', undefined, 'GET');
  if (!me.ok) {
    if (me.why === 'out') return false;
    // Without a connection the page opens with what it knew, so the work at hand goes on.
    if (app.me === null && (!remote || (me.why === 'offline' && await canReopen(store))))
      app.me = await store.get('kept', 'me').catch(() => null) ?? null;
    if (app.me === null) { if (me.why !== 'offline') await dressPlainly(); alone(h('p', { class: 'lead' }, app.reason(me.why)), button(app.say('try_again'), () => location.reload(), { kind: 'main' })); return false; }
    app.online = me.why !== 'offline';
  } else {
    // Someone signed in here with another key: this page is not theirs, so it begins again.
    if (app.me !== null && app.me.id !== me.id) { location.reload(); return false; }
    const before = await store.get('kept', 'me').catch(() => null);
    if (before && before.id !== me.id) {
      if (await store.get('kept', 'was') === undefined) await store.put('kept', await store.get('kept', 'name') ?? '', 'was');
      await store.remove('kept', 'name');
    }
    // The same layouts again: the screens that show them stay as they are.
    if (app.me !== null && JSON.stringify(app.me.layouts) === JSON.stringify(me.layouts)) me.layouts = app.me.layouts;
    app.me = me; app.state = me.state; await store.put('kept', me, 'me').catch(() => undefined);
    if (remote && before?.id === me.id) await rememberRemote();
  }
  if (app.me.layouts.length === 0) await dressPlainly(); else dress();
  return true;
};

const signIn = async (given) => {
  await dressPlainly();
  alone(h('p', { class: 'lead' }, app.say('signing_in')));
  const reply = await post('/api/in', { key: given.get('in'), as: given.get('as') ?? 'phone' });
  // It leaves the address. The browser may keep it in its history all the same: it only stands in for a key, and soon opens nothing.
  history.replaceState(null, '', location.pathname);
  if (!reply.ok) { alone(h('h1', {}, reply.why === 'key' ? app.say('bad_key') : app.reason(reply.why)), reply.why !== 'key' && button(app.say('try_again'), () => { location.hash = `in=${given.get('in')}&as=${given.get('as') ?? 'phone'}`; location.reload(); }, { kind: 'main' })); return false; }
  return true;
};
/** A person's name goes with the key, once. The list of people is Recued's; a wall screen is nobody. */
const nameThem = async (given) => {
  if (!app.me.setup || app.me.as === 'wall' || await store.get('kept', 'name').catch(() => null)) return;
  // The owner typed it when they made the code, so nobody is asked twice.
  if (given) { const did = await settle(await post('/api/run', { recipe: app.me.setup, args: { name: given } }), app.say('who_are_you')); if (did.done) { await store.put('kept', did.answer?.name ?? given, 'name').catch(() => undefined); return; } }
  await new Promise((done) => {
    const input = h('input', { type: 'text', autocomplete: 'given-name', maxlength: 60, id: 'your-name', value: given ?? '' });
    const go = button(app.say('start'), () => void working(go, async () => {
      if (input.value.trim() === '') { input.focus(); return; }
      const did = await settle(await post('/api/run', { recipe: app.me.setup, args: { name: input.value.trim() } }), app.say('who_are_you'));
      if (!did.done) return;
      await store.put('kept', did.answer?.name ?? input.value.trim(), 'name').catch(() => undefined); done();
    }), { kind: 'main' });
    alone(bannerEl, h('h1', {}, app.say('who_are_you')), h('div', { class: 'field' }, h('label', { for: 'your-name' }, app.say('your_name')), input, h('p', { class: 'help' }, app.say('name_help'))), go);
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') go.click(); }); input.focus();
  });
};

/** After another key: it is the same person's new one if the shop knows them by the same name, and then what waited here is still
 *  theirs. Otherwise all of it goes, before anything is sent or shown. */
const settleWhose = async () => {
  const was = await store.get('kept', 'was').catch(() => undefined); if (was === undefined) return;
  if (was === '' || was !== app.name) { await store.clear(); await store.put('kept', app.me, 'me'); if (app.name) await store.put('kept', app.name, 'name'); }
  else await store.remove('kept', 'was');
};

/** The code for a device, opened where this page is open already: it begins again, as the person that code is for. */
const isCode = () => location.hash.startsWith('#in=');
const rememberRemote = () => store.put('kept', { id: app.me.id, at: Date.now() }, 'remoteAccess').catch(() => undefined);
addEventListener('hashchange', () => { if (isCode()) location.reload(); });

const start = async () => {
  wear({}, app.say);
  const given = new URLSearchParams(location.hash.slice(1));
  if (!remote && given.has('in') && !(await signIn(given))) return;
  if (!(await loadMe())) return;
  await nameThem(given.get('name')); app.name = await store.get('kept', 'name').catch(() => null) ?? ''; await settleWhose();
  if (remote && app.online) await rememberRemote();
  app.asked = await store.get('kept', 'asked').catch(() => null) ?? [];
  for (const one of app.asked.filter((a) => a.ref)) void answered(one).then(() => { for (const shown of app.screens) if (shown.ctx.reads) void shown.ctx.reload(); });
  // Where the person was, if the phone closed the page.
  if (!location.hash.startsWith('#/')) { const place = await store.get('kept', 'place').catch(() => null) ?? ''; if (place.startsWith('#/')) history.replaceState(null, '', place); }
  await app.sender.recover(); await app.waitingChanged();
  route(); connect();
  training.greet();
  addEventListener('hashchange', moved); wide.addEventListener('change', draw);
  setInterval(() => tick(app.fmt), 15_000);
  setInterval(() => { const clock = document.querySelector('.wall-clock'); if (clock) clock.textContent = app.fmt.time(Date.now()); }, 1000);
  if ('serviceWorker' in navigator) {
    // A new build takes over as a whole. Nobody loses what they are typing: with a sheet open, the page waits for it.
    const had = navigator.serviceWorker.controller !== null;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; const go = () => (document.querySelector('dialog[open]') ? setTimeout(go, 1500) : location.reload()); go(); });
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data !== tag || !app.me) return;
      void app.waitingChanged();
      for (const { ctx, shown } of app.screens) {
        if (ctx.reads) void ctx.reload();
        shown.refresh?.();
      }
    });
    navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then((kept) => setInterval(() => void kept.update().catch(() => undefined), 3_600_000)).catch(() => undefined);
    void navigator.serviceWorker.ready.then(async (reg) => {
      if (reg.scope !== new URL('./', location.href).href) return;
      app.offlineReady = true;
      app.background = !!(reg.sync && navigator.locks && await reg.sync.getTags().catch(() => false));
      if (app.waiting.checks.length || app.waiting.pictures.length) app.defer();
    });
  }
  void app.checkStorage(true);
};
globalThis.shopApp = app;
await start();
