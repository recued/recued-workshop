/** Customers can book, sign up or follow a personal link to an offer or gallery. The address selects the page. */
import { servicePage } from './blocks/service-page.js';
import { makeBooker, makeTurns } from './answers.js';
import { gallery, signup } from './blocks/signup.js';
import { book } from './blocks/book.js';
import { offer } from './blocks/offer.js';
import { newTap } from './fields.js';
import { makeFormat } from './format.js';
import { makeSteady } from './steady.js';
import { button, h, logo, wear } from './ui.js';
import { makeSay } from './words.js';

const steady = makeSteady(), root = document.querySelector('#app'), here = location.pathname.replace(/\/+$/, ''), base = new URL('.', import.meta.url).pathname.replace(/\/$/, ''), books = here === `${base}/book`;
const ask = async (path, body, at = here) => {
  try {
    const reply = await fetch(path === '' ? at : `${at}/${path}`, { signal: AbortSignal.timeout(60_000), ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    if (reply.status === 502 || reply.status === 503) return { ok: false, why: 'offline' };
    return await reply.json();
  } catch { return { ok: false, why: 'offline' }; }
};
const NOT_NOW = new Set(['offline', 'silent', 'paused', 'busy', 'refused', 'app', 'moved']);
/** The time was free when the page was opened. */
const GONE = new Set(['full', 'closed', 'time', 'until', 'past', 'soon', 'late']);

let say = makeSay(), block = null, read = 0, timer = 0, worn = '', waiting = false;
/** Nothing to show: a wrong link says so, and anything else is worth another try. */
const alone = (why) => {
  const wrong = !NOT_NOW.has(why); document.title = say(wrong ? 'offer_bad_link' : 'offer_later');
  root.replaceChildren(h('main', { class: 'alone' }, h('h1', {}, say(wrong ? 'offer_bad_link' : 'offer_later')), wrong ? h('p', {}, say('offer_bad_link_help')) : button(say('try_again'), () => void load(), { kind: 'main' })));
  block = null;
};
/** A refusal in words: too much of it already, the shop's own reason, or that its computer is not there now. */
const reason = (got, enough = 'book_enough') => (got.why === 'enough' ? say(enough) : got.say ?? say(NOT_NOW.has(got.why) ? 'offer_later' : 'problem_app'));

/** The shop's own words and look, which a refusal brings too. */
const dress = ({ words, look }) => { const wearing = JSON.stringify([words, look]); if (wearing !== worn) { worn = wearing; say = makeSay(words); wear(look, say); block = null; } };
const show = (look, shop, title) => {
  root.replaceChildren(h('header', { class: 'top customer-top' }, logo(look), h('p', { class: 'shop-name' }, shop)), h('main', { class: 'pane offer-pane' }, block.el));
  document.title = title;
};
/** What a booking or a change to one came to. The time may be gone, or what it was for, or the shop was `first`: it has moved the booking since the page
 *  was drawn. That is said in the shop's language and not in its recipe's. */
const settled = (did, enough) => {
  if (did.asked) return { done: true, held: true };
  const { done, why, say: told } = did.answer ?? {}; if (did.ok && done !== false) return { done: true };
  if (why === 'first') return { done: false, first: true, say: say('booking_first') };
  if (GONE.has(why) || why === 'service') return { done: false, gone: true, say: say(why === 'service' ? 'book_no_more' : 'times_gone') };
  return { done: false, say: !did.ok ? reason(did, enough) : why === 'enough' ? say('book_enough') : told ?? say('booking_not_taken') };
};
/** What came of something that waited for the owner, where the page does not show that by itself. */
const cameOf = ({ of, do: what, done, ...rest }) => {
  if (of === 'answer') return [rest.say ?? say(done ? 'offer_thanks' : 'offer_not_taken'), done ? 'success' : 'warning'];
  if (of === 'ask') return !done && [rest.say ?? say('offer_not_asked'), 'warning'];
  return done ? what === 'move' && [say('booking_moved'), 'success'] : [settled({ ok: true, answer: { done, ...rest } }).say, 'warning'];
};

// Inside Recued the browser forgets history.state on a reload. The part after # survives, and stays out of requests for the page.
const kept = { read: () => /^#t=([0-9a-f]{24})$/.exec(location.hash)?.[1], write: (tap) => history.replaceState(null, '', tap ? `#t=${tap}` : location.pathname + location.search) };
const booker = makeBooker({ ask, open: (url) => location.assign(base + url), newTap, kept }), turns = makeTurns();
/** The free times now, or nothing when they cannot be read. They wait until no finger is on the page. */
const timesNow = async () => { const now = await ask('times'); await new Promise((free) => { steady(free); }); if (!now.ok) return null; read = Date.now(); return now.times; };
/** The first time, and when somebody comes back to it. A booking whose answer was lost is looked for before the times are: its own would be taken by now. */
const loadBook = async () => {
  if (await booker.found()) return;
  if (block?.again) { await block.again(); return; }
  const got = await ask('times'); read = Date.now(); if (!got.ok) { if (got.words) dress(got); alone(got.why); return; }
  const { name, look } = got.layout; dress(got.layout);
  block = book({ say, fmt: makeFormat(say), name, form: got, times: got.times, look: timesNow, send: async (args) => settled(await booker.send(args)) });
  show(look, got.times.shop || name, `${say('book_title')} · ${got.times.shop || name}`);
};

const loadVisit = async ({ keep_told = false } = {}) => {
  const newest = turns(), got = await ask('offer'); read = Date.now();
  if (!got.ok) {
    // It did not get through this time, or the app knows no more of what waits, or a newer look has found it. What is on the page stays, and it looks again.
    if (block !== null && (got.why !== 'link' || waiting || !newest())) { soon(); return; }
    if (got.words) dress(got); alone(got.why); return;
  }
  // An older look came in last. It knows nothing newer, but for what is told only once.
  const came = got.said && cameOf(got.said); if (!newest()) { if (came) steady(() => block?.tell(...came)); return; }
  waiting = got.waits?.do === 'book';
  const { name, look } = got.layout; dress(got.layout);
  if (block === null) {
    block = offer({
      say, fmt: makeFormat(say), name, asks: got.asks, signs: got.signs, src: (id) => `${here}/p/${id}`, calendar: `${here}/booking.ics`, again: got.books ? `${base}/book` : undefined,
      answer: async (given) => {
        const did = await ask('answer', given);
        // Held until the owner says yes: the answer is with the shop, and this page shows it once it counts. It looks right after it has said so, because nobody
        // waits for the customer any more, and the owner may have been quick.
        if (did.asked) { setTimeout(() => void loadVisit({ keep_told: true })); return { done: true, held: true, say: say('offer_held') }; }
        if (!did.ok) return { done: false, say: reason(did) };
        await loadVisit({ keep_told: true });
        return { done: did.answer?.done === true, say: did.answer?.say ?? (did.answer?.done === false ? say('offer_not_taken') : undefined) };
      },
      ask: async (given) => { const did = await ask('ask', given); if (did.asked) return { done: true, say: say('offer_asked') }; return did.ok ? { done: did.answer?.done === true, say: did.answer?.say } : { done: false, say: reason(did) }; },
      ...(got.moves ? {
        times: async () => { const now = await ask('times'); return now.ok ? now.times : null; },
        change: async (given) => { const did = settled(await ask('change', given), 'booking_enough'); if (did.done || did.first) await loadVisit({ keep_told: true }); if (did.held) soon(3000); return did; },
      } : {}),
    });
    show(look, got.offer.shop || got.offer.shown?.shop || name, got.offer.title || name);
  }
  const one = block;
  steady(() => { one.show(got.offer, { keep_told, held: got.held, waits: got.waits }); if (came) one.tell(...came); });
  if (got.held || got.waits || got.offer.changing) soon(); else if (!got.offer.closed) soon(120_000);
};
/** While something is under way at the shop, the page looks again by itself: soon when the shop is about to answer, else now and then. */
const soon = (wait = 10_000) => { clearTimeout(timer); timer = setTimeout(() => { if (document.hidden) soon(wait); else void loadVisit({ keep_told: true }); }, wait); };
const area = here.slice(base.length + 1).split('/')[0];
const loadPictures = async () => {
  const got = await ask('open');
  if (!got.ok) { alone(got.why); return; }
  dress(got);
  if (area === 'join' && block) return;
  block = area === 'join' ? signup(got, (values) => ask('submit', values), (values) => ask('check', values)) : gallery(got, here);
  show(got.look, got.title, got.title);
  read = Date.now();
};
let lastService = '';
const loadService = async (automatic = false) => {
  if (block?.editing?.()) return;
  const got = await ask('open');
  if (block?.editing?.()) return;
  if (automatic === true && block && (!got.ok && NOT_NOW.has(got.why))) return;
  if (!got.ok) { alone(got.why); return; }
  const current = JSON.stringify(got);
  if (automatic === true && block && lastService === current) return;
  lastService = current;
  dress({ words: {}, look: got.look });
  block = servicePage(got.visit, ask, () => loadService());
  show(got.look, got.name, got.visit.title);
  read = Date.now();
};
const load = area === 'service' ? loadService : area === 'join' || area === 'gallery' ? loadPictures : books ? loadBook : loadVisit;

wear({}, say);
/** Somebody comes back to the page after a while. Until it was read once, the first look is still under way. */
document.addEventListener('visibilitychange', () => {
  if (document.hidden || read === 0 || Date.now() - read < (books ? 60_000 : 20_000)) return;
  void load({ keep_told: true });
});
await load();
if (area === 'service') setInterval(() => {
  if (!document.hidden && block) void loadService(true);
}, 30000);
