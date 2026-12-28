/** A whole shop to try the app against: a throwaway Recued with this repository's packs and a key for each person, and the app in
 *  front of it. Nothing here touches a real server. */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { DEFAULTS } from '../../app/server/config.mjs';
import { startApp } from '../../app/server/main.mjs';
import { reception } from './reception.mjs';
import { RECUED, needRecued, runner } from './recued.mjs';

export const REPAIR_SHOP = {
  packs: ['shop-app', 'auto-repair'],
  runs: [['set-repair-shop-rates', { hourly_rate: 60, tax_percent: 21, prices: 'are before tax, and drivers see them with it', shop_name: 'Taller Rueda', shop_phone: '+34 600 000 000' }]],
  people: {
    Anna: ['set-up-shop-phone', 'see-cars', 'see-car', 'receive-car', 'save-line', 'set-car-tax', 'send-quotation', 'record-answer', 'move-car', 'correct-car', 'hand-over-car', 'cancel-visit', 'add-car-picture', 'change-car-picture', 'save-check',
      'see-free-times', 'see-bookings', 'see-booking', 'book-car', 'change-booking', 'notice-booking', 'end-booking', 'receive-booked-car', 'see-who-to-contact', 'see-message', 'note-contact'],
    Ben: ['set-up-shop-phone', 'see-cars', 'see-car', 'save-check', 'save-line', 'move-car', 'add-car-picture'],
    Board: ['see-cars', 'see-bookings', 'see-who-to-contact', 'shop-layouts', 'auto-repair-layout'],
    Page: ['see-my-visit', 'answer-quotation', 'ask-the-shop', 'see-free-times', 'book-online', 'change-my-booking'],
  },
};

export const startFloor = async (plan) => {
  needRecued();
  const child = spawn(process.execPath, ['--import', runner(), join(import.meta.dirname, 'floor.mjs'), JSON.stringify(plan)], { cwd: RECUED, stdio: ['pipe', 'pipe', 'inherit'] });
  const shop = JSON.parse(await new Promise((done, fail) => { createInterface({ input: child.stdout }).once('line', done); child.once('exit', () => fail(new Error('the shop did not start'))); }));
  const ask = async (body) => { const reply = await fetch(shop.control, { method: 'POST', headers: { connection: 'close' }, body: JSON.stringify(body) }), value = await reply.json(); if (reply.status !== 200) throw new Error(value.error); return value; };
  return {
    ...shop,
    /** Calls Recued as its owner. */
    owner: (method, params) => ask({ method, params }),
    ownerRuns: async (recipe_id, config = {}) => { const run = await ask({ method: 'execute', params: { recipe_id, config, trigger_source: 'manual' } }); if (run.success !== true) throw new Error(`${recipe_id}: ${JSON.stringify(run.errors ?? run).slice(0, 500)}`); return run.output.render.map((part) => part.data); },
    /** Whether the owner says "Always, for this recipe" to every question, or leaves them waiting. */
    always: (on) => ask({ always: on }),
    member: (name, recipes) => ask({ member: name, recipes }),
    /** What the page of a person's contract says would ask the owner the first time, and "Always" for all of it, before anyone has run any. */
    ahead: (name) => ask({ method: 'collection.contract.approvalsAhead', params: { contract_id: shop.people[name].contract_id } }).then(({ recipes }) => recipes),
    allowAhead: async (name) => {
      const params = { contract_id: shop.people[name].contract_id }, { recipes } = await ask({ method: 'collection.contract.approvalsAhead', params });
      if (recipes.length) await ask({ method: 'collection.contract.allowAhead', params: { ...params, recipes: recipes.map(({ recipe_id, review_id }) => ({ recipe_id, review_id })) } });
      return recipes.map((one) => one.question.recipe_name);
    },
    /** What the owner is being asked now, on their phone. */
    asks: () => ask({ method: 'notification.pending_asks' }).then(({ asks }) => asks),
    /** The owner answers the next question themselves: `run_no`, `run_once` or `run_always`. */
    answer: async (option_id) => {
      for (const end = Date.now() + 20_000; Date.now() < end; await new Promise((done) => { setTimeout(done, 200); })) { const { asks: [one] } = await ask({ method: 'notification.pending_asks' }); if (one) { await ask({ method: 'notification.submitAnswer', params: { ask_id: one.ask_id, option_id } }); return; } }
      throw new Error('the owner was asked nothing');
    },
    /** Releases a pack's next version and installs it, with these recipes in place of its own. */
    update: (slug, recipes) => ask({ update: slug, recipes }),
    restart: () => ask({ restart: true }),
    /** The owner's own first start of a Recued that nobody has opened, with its 24 words. */
    open: () => ask({ open: true }),
    /** What the shop has emailed, from the plan's `mailbox`. Nothing leaves this computer. */
    emails: () => ask({ emails: true }),
    /** The made-up service of the plan's `books`: what it was asked and what is in it, and, with `next`, what it does from now on. */
    books: (next = {}) => ask({ books: next }),
    stop: () => new Promise((done) => { child.once('exit', done); child.stdin.end(); }),
  };
};

/** The shop and the app together. `keys` names whose keys the board and the customer's page have. */
export const startShop = async (plan = REPAIR_SHOP, { keys = { board: 'Board', page: 'Page' }, industry, seconds, log = () => {} } = {}) => {
  const floor = await startFloor(plan), folder = mkdtempSync(join(tmpdir(), 'shop-app-'));
  const config = { ...DEFAULTS, ...(industry && { industry }), recued: floor.recued, board_key: floor.people[keys.board].key, page_key: floor.people[keys.page]?.key ?? '', pictures: join(folder, 'pictures'), secret: randomBytes(32).toString('base64url'),
    staff_url: 'http://localhost:1', customer_url: 'http://localhost:2', staff_listen: { host: '127.0.0.1', port: 0 }, customer_listen: { host: '127.0.0.1', port: 0 } };
  const app = await startApp(config, { log, folder, ...(seconds ? { seconds } : {}) });
  // Known only once it listens; the app reads them for every link it makes.
  const front = await reception(app.ports.customer); config.staff_url = `http://localhost:${app.ports.staff}`; config.customer_url = front.url;
  return { floor, app, config, folder, staff: config.staff_url, customer: config.customer_url, linkFor: (name, as = 'phone') => `${config.staff_url}/#in=${encodeURIComponent(floor.people[name].key)}&as=${as}`,
    stop: async () => { await front.stop(); await app.stop(); await floor.stop(); rmSync(folder, { recursive: true, force: true }); } };
};
