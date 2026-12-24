/** Writes test/fixtures/recued-answers.json: what a real Recued answers at its door, word for word, in every way a call can go.
 *  The app reads these answers in server/door.mjs, so run this again when Recued changes them:
 *
 *    node test/helpers/record-answers.mjs */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { WHO } from '../../app/server/door.mjs';
import { named } from './packs.mjs';
import { tap } from './person.mjs';
import { REPAIR_SHOP, startFloor } from './shop.mjs';

const floor = await startFloor(REPAIR_SHOP), answers = {}, wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
let id = 0;
const call = (name, args, key = floor.people.Anna.key) => say('tools/call', { name: name.startsWith('recued_') ? name : named(name), arguments: args }, key);
const say = async (method, params, key) => {
  const reply = await fetch(`${floor.recued}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: (id += 1), method, params }) });
  const text = await reply.text(), data = text.startsWith('{') ? text : text.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5)).at(-1);
  let body = null; try { body = JSON.parse(data); } catch { /* not JSON */ } return { status: reply.status, body };
};
const refOf = (answer) => answer.body.result.structuredContent.action_ref, follow = (ref, key) => call('recued_actionStatus', { action_ref: ref }, key);
const owner = async (option) => { for (let i = 0; i < 80; i += 1) { const { asks } = await floor.owner('notification.pending_asks'); if (asks.length > 0) { await floor.owner('notification.submitAnswer', { ask_id: asks[0].ask_id, option_id: option }); await wait(2500); return; } await wait(100); } throw new Error('the owner was asked nothing'); };
/** What Recued keeps of a customer's link: its fingerprint. */
const printOf = (secret) => createHash('sha256').update(secret).digest('hex'), SECRET = 'a'.repeat(43);
const car = (plate, secret = plate) => ({ tap: tap(), link: printOf(secret), plate, car: 'Seat Ibiza', customer_name: 'Lola Ruiz', customer_phone: '+34 600 111 222', wrong: 'Squeals.' });
try {
  await floor.always(false);
  let held = answers.held = await call('set-up-shop-phone', { name: 'Anna' }); answers.waiting = await follow(refOf(held)); await owner('run_once'); answers.done_later = await follow(refOf(held));
  held = await call('receive-car', car('1111 NO')); await owner('run_no'); answers.denied = await follow(refOf(held));
  held = await call('receive-car', { ...car('2222 BAD'), wrong: ' ', customer_name: '', customer_phone: '' }); await owner('run_always'); answers.refused_later = await follow(refOf(held));
  const made = answers.done = await call('receive-car', car('3333 YES', SECRET)), { id: thing } = made.body.result.structuredContent.output.render[0].data;
  answers.refused = await call('receive-car', { ...car('4444 BAD'), customer_name: '', customer_phone: '' });
  // This Recued has no AI model.
  const dora = await floor.member('Dora', ['set-up-shop-phone', 'put-in-customer-words']), asDora = (name, args) => call(name, args, dora.key);
  await call('save-line', { id: thing, tap: tap(), kind: 'part', what: 'Front pads', price: 80 }); await owner('run_always');
  await asDora('set-up-shop-phone', { name: 'Dora' }); await owner('run_once'); await asDora('put-in-customer-words', { id: thing }); await owner('run_always'); answers.no_ai = await asDora('put-in-customer-words', { id: thing });
  // "Email the quotation" is turned on, and "Your mail", which it needs, is not.
  const eva = await floor.member('Eva', ['set-up-shop-phone', 'see-car', 'send-quotation', 'email-quotation']), asEva = (name, args) => call(name, args, eva.key), url = `https://shop.example/q/${SECRET}`;
  await floor.always(true); await floor.ownerRuns('set-repair-shop-rates', { ...REPAIR_SHOP.runs[0][1], mailbox: 'taller' });
  const settled = async (name, args, key = eva.key) => { let one = await call(name, args, key); while (one.body.result.structuredContent?.awaiting_approval || one.body.result.structuredContent?.terminal === false) { await wait(300); one = await follow(refOf(one), key); } return one; };
  await settled('set-up-shop-phone', { name: 'Eva' }); const { revision, lines_revision } = (await asEva('see-car', { id: thing })).body.result.structuredContent.output.render[0].data;
  await settled('send-quotation', { id: thing, seen: revision, lines_seen: lines_revision, tap: tap(), link: printOf(SECRET) });
  const offer = (await asEva('see-car', { id: thing })).body.result.structuredContent.output.render[0].data.offers[0].id;
  answers.switch_off = await settled('email-quotation', { id: thing, tap: tap(), offer, secret: SECRET, url, to: 'lola@elsewhere.example', subject: 'Your quotation', body: url }); await floor.always(false);
  answers.unknown_ref = await follow('mcpact_00000000000000000000000000000000'); answers.not_turned_on = await call('see-car', { id: thing }, floor.people.Page.key); answers.key_off = await call('see-cars', {}, 'not-a-key');
  // What the customers' page may run, as this app asks for it, and as an AI app does.
  answers.list = await say('tools/list', WHO, floor.people.Page.key); answers.list_for_ai = await say('tools/list', {}, floor.people.Page.key);
  // The owner ended this person's contract. The list of recipes is empty then, and says nothing of it.
  const gus = await floor.member('Gus', ['see-cars']); await floor.owner('collection.contract.revokeContract', { contract_id: gus.contract_id, reason: 'They left' });
  answers.ended = await call('see-cars', {}, gus.key); answers.ended_list = await say('tools/list', {}, gus.key);
  await floor.owner('server.setPaused', { active: true }); answers.paused = await call('see-cars', {}); await floor.owner('server.setPaused', { active: false });
  // The pack itself is installed at “Read only”.
  const { result } = await floor.owner('packs.install', { manifest: JSON.parse(readFileSync(new URL('../../shared/pack.json', import.meta.url), 'utf8')), granted_permissions: ['install_bulk_pack'], install_scope: { access: 'read' } }); if (result.ok !== true) throw new Error(result.failure.message);
  const finn = await floor.member('Finn', ['set-up-shop-phone']); await floor.always(true); answers.read_only = await settled('set-up-shop-phone', { name: 'Finn' }, finn.key);
  writeFileSync(new URL('../fixtures/recued-answers.json', import.meta.url), `${JSON.stringify(answers, null, 1)}\n`); console.log(Object.keys(answers).join(', '));
} finally { await floor.stop(); }
