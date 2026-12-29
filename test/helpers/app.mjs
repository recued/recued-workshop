/** The app on two free ports, with a stand-in for Recued behind it: a door that knows some keys and what each may run. It
 *  answers as Recued's door does, and it can be paused, silent or slow. */
import { mkdtempSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULTS } from '../../app/server/config.mjs';
import { startApp } from '../../app/server/main.mjs';
import { layoutOf } from './packs.mjs';

export const PACK = layoutOf('auto-repair');
export const ANNA = 'key-of-anna-0123456789', BOARD = 'key-of-the-board-0123456789', PAGE = 'key-of-the-page-0123456789';
const field = (type = 'string', more = {}) => ({ type, ...more });
export const TOOLS = {
  'save-check': { id: field(), check: field(), seen: field('number') },
  'set-up-shop-phone': { name: field() }, 'see-cars': {}, 'shop-layouts': {}, 'auto-repair-layout': {}, 'see-car': { id: field() }, 'save-line': { id: field(), what: field() }, 'move-car': { id: field(), stage: field(), seen: field('number') },
  'send-quotation': { id: field(), seen: field('number'), tap: field(), link: field(), pictures: field('array'), note: field() }, 'add-car-picture': { id: field(), picture: field(), file: field(), fingerprint: field(), kind: field(), of: field(), caption: field(), bytes: field('number'), seconds: field('number'), shown: field('boolean') },
  'see-my-visit': { link: field() }, 'answer-quotation': { link: field(), offer: field(), yes: field('boolean'), chosen: field('array'), total: field() }, 'ask-the-shop': { link: field(), question: field() },
  'see-free-times': { link: field() }, 'change-my-booking': { link: field(), do: field(), when: field(), was: field() }, 'see-bookings': {}, 'see-booking': { id: field() },
  'book-online': { tap: field(), link: field(), when: field(), service: field(), plate: field(), car: field(), customer_name: field(), customer_phone: field(), customer_email: field(), wrong: field() },
  'see-who-to-contact': {}, 'see-message': { id: field() }, 'note-contact': { id: field(), how: field() }, 'email-message': { id: field(), to: field(), subject: field(), body: field() },
  'change-car-picture': { id: field(), picture: field(), seen: field('number'), remove: field('boolean') }, 'save-own-invoice': { id: field(), seen: field('number'), invoice_total: field('number'), remove: field('boolean') },
  'book-car': { tap: field(), link: field(), when: field(), plate: field() }, 'receive-car': { tap: field(), link: field(), plate: field() },
};
/** What the page of a repair shop shows of the coming days, before the app leaves out what is nobody's business. */
export const FREE = { done: true, open: true, today: '2026-12-28', clock: '2026-12-28T09:15', days_before: 1, days_ahead: 30, note: 'Bring the service book.', confirms: false, currency: 'EUR', shop: 'Taller Rueda', phone: '+34 600 000 000',
  days: [{ day: '2026-12-28', away: 0, closed: false, why: null, times: ['08:30', '16:00'], full: [], left: 3 }, { day: '2026-12-29', away: 1, closed: false, why: null, times: ['08:30', '16:00'], full: ['08:30'], left: 2 }, { day: '2027-01-30', away: 33, closed: false, why: null, times: ['08:30'], full: [], left: 4 }],
  rows: [{ id: 'oil', name: 'Oil change', help: '', price: '89.0000', price_from: true, until: null, asks_first: false, full: [] }] };
export const makeRecued = () => {
  const recued = {
    state: 'ok', room: true, calls: [], rows: [{ id: 'v-1', stage: 'received', revision: 1, plate: '1234 KLM' }], layouts: [], offer: { offer: 'q-1', state: 'sent', title: 'A car', lines: [], total: '0', shown: { pictures: [{ id: 'picture-0001', kind: 'photo' }] } },
    keys: new Map([[ANNA, ['see-cars', 'see-car', 'save-line', 'move-car', 'send-quotation', 'add-car-picture']], [BOARD, ['see-cars', 'shop-layouts', 'auto-repair-layout']], [PAGE, ['see-my-visit', 'answer-quotation', 'ask-the-shop', 'see-free-times', 'book-online', 'change-my-booking']]]),
    /** What a recipe answers, unless a test says otherwise. */
    answers: { 'see-cars': () => ({ rows: recued.rows }), 'shop-layouts': () => ({ layouts: recued.layouts }), 'auto-repair-layout': () => PACK, 'see-my-visit': () => recued.offer, 'see-free-times': () => FREE },
  };
  const problem = (key) => (recued.state === 'silent' ? { ok: false, why: 'silent' } : !recued.keys.has(key) ? { ok: false, why: 'out' } : null);
  recued.door = {
    room: () => recued.room,
    tools: async (key) => problem(key) ?? { ok: true, tools: new Map(recued.state === 'paused' ? [] : recued.keys.get(key).map((name) => [name, { name: `p/${name}`, title: name, fields: TOOLS[name], required: [] }])) },
    run: async (key, tool, args, rank) => {
      const recipe = tool.name.slice(2), known = Object.fromEntries(Object.entries(args).filter(([name]) => Object.hasOwn(tool.fields, name)));
      recued.calls.push({ key, recipe, args: known, rank });
      if (problem(key)) return problem(key);
      if (recued.state === 'paused') return { ok: false, why: 'paused' };
      if (!recued.keys.get(key).includes(recipe)) return { ok: false, why: 'off' };
      const answer = recued.answers[recipe]; const got = answer ? await answer(known) : { done: true };
      return got?.outcome ?? { ok: true, answer: got };
    },
    follow: async (key, _ref) => problem(key) ?? (recued.state === 'paused' ? { ok: false, why: 'paused' } : { ok: false, why: 'gone' }),
  };
  return recued;
};

export const startWith = async (recued, { seconds = { board: 0.05, layouts: 0.1, keys: 0.1 }, folder = mkdtempSync(join(tmpdir(), 'shop-app-test-')), secret = randomBytes(32).toString('base64url'), staff_url, standIns } = {}) => {
  const lines = [], config = { ...DEFAULTS, recued: 'http://127.0.0.1:1', board_key: BOARD, page_key: PAGE, pictures: join(folder, 'pictures'), secret, staff_url: staff_url ?? 'http://localhost:1', customer_url: 'http://localhost:2', staff_listen: { host: '127.0.0.1', port: 0 }, customer_listen: { host: '127.0.0.1', port: 0 } };
  const app = await startApp(config, { log: (line) => lines.push(line), folder, seconds, door: recued.door, ...(standIns ? { standIns } : {}) });
  const staff = `http://127.0.0.1:${app.ports.staff}`, customer = `http://127.0.0.1:${app.ports.customer}`;
  /** As the page itself would ask: from its own address. */
  const ask = async (base, path, { method = 'GET', body, cookie, headers = {} } = {}) => {
    const raw = body instanceof Uint8Array, reply = await fetch(`${base}${path}`, { method, redirect: 'manual', headers: { ...(method === 'GET' ? {} : { origin: base, 'sec-fetch-site': 'same-origin', 'content-type': raw ? 'application/octet-stream' : 'application/json' }), ...(cookie ? { cookie } : {}), ...headers }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    const text = await reply.text(); let value = null; try { value = JSON.parse(text); } catch { /* not JSON */ }
    return { status: reply.status, headers: reply.headers, text, body: value };
  };
  const signIn = async (key = ANNA, as = 'phone') => (await ask(staff, '/api/in', { method: 'POST', body: { key, as } })).headers.get('set-cookie')?.split(';')[0];
  return { app, config, folder, lines, staff, customer, ask, signIn, stop: async ({ keep = false } = {}) => { await app.stop(); if (!keep) rmSync(folder, { recursive: true, force: true }); } };
};
/** The open line of one screen: what it was told, in order. */
export const listen = async (base, cookie, screen = '') => {
  const reply = await fetch(`${base}/api/live?screen=${screen}`, { headers: { cookie } }), told = [], reader = reply.body.getReader(); let text = '', open = true;
  void (async () => { for (;;) { const { done, value } = await reader.read().catch(() => ({ done: true })); if (done) { open = false; return; } text += Buffer.from(value).toString('utf8'); const parts = text.split('\n\n'); text = parts.pop(); for (const part of parts) { const event = /^event: (.*)$/m.exec(part)?.[1]; if (event) told.push({ event, data: JSON.parse(/^data: (.*)$/m.exec(part)[1]) }); } } })();
  return { told, isOpen: () => open, close: () => reader.cancel().catch(() => undefined) };
};
export const until = async (ready, what = 'it', ms = 4000) => { const end = Date.now() + ms; for (;;) { const got = await ready(); if (got) return got; if (Date.now() > end) throw new Error(`${what} never happened`); await new Promise((done) => setTimeout(done, 10)); } };
