/** Writes test/fixtures/recued-answers.json: what a real Recued answers at its door, word for word, in every way a call can go.
 *  The app reads these answers in server/door.mjs, so run this again when Recued changes them:
 *
 *    node test/helpers/record-answers.mjs */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { APP, WHO, outcomeOf } from '../../app/server/door.mjs';
import { QUICKBOOKS, connectionTo } from '../../industries/auto-repair/test/made-up-books.ts';
import { named } from './packs.mjs';
import { tap } from './person.mjs';
import { REPAIR_SHOP, startFloor } from './shop.mjs';

const floor = await startFloor({ ...REPAIR_SHOP, packs: [...REPAIR_SHOP.packs, 'email-outbox-pack', 'accounting-quickbooks', 'auto-repair-quickbooks', 'auto-repair-email'], books: 'quickbooks' }), answers = {}, wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
let id = 0;
const call = (name, args, key = floor.people.Anna.key) => say('tools/call', { name: name.startsWith('recued_') ? name : named(name), arguments: args }, key);
const say = async (method, params, key) => {
  const reply = await fetch(`${floor.recued}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: (id += 1), method, params }) });
  const text = await reply.text(), data = text.startsWith('{') ? text : text.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5)).at(-1);
  let body = null; try { body = JSON.parse(data); } catch { /* not JSON */ }
  // Recued lets nobody call this often. It did nothing with this one, and says when it will.
  if (reply.status === 429) { await wait(body.retry_after_ms + 50); return say(method, params, key); }
  return { status: reply.status, body };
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
  // Another service, the one the shop keeps its books in, that does not do what it is asked. Hugo makes the invoices.
  await floor.always(true); const hugo = await floor.member('Hugo', ['set-up-shop-phone', 'receive-car', 'save-line', 'send-quotation', 'record-answer', 'see-car', 'make-invoice-quickbooks']), asHugo = (name, args) => settled(name, args, hugo.key); await asHugo('set-up-shop-phone', { name: 'Hugo' });
  const dataOf = (answer) => { const { answer: data, ...why } = outcomeOf(answer); if (!data) throw new Error(JSON.stringify(why)); return data; }, whole = async (id) => dataOf(await asHugo('see-car', { id })), agreed = async (plate) => {
    const { id } = dataOf(await asHugo('receive-car', car(plate))); await asHugo('save-line', { id, tap: tap(), kind: 'work', what: 'Front pads', price: 80 }); const { revision, lines_revision } = await whole(id); await asHugo('send-quotation', { id, seen: revision, lines_seen: lines_revision, tap: tap(), link: printOf(plate) });
    const { offers: [{ id: offer }], lines } = await whole(id); await asHugo('record-answer', { id, offer, yes: true, chosen: lines.map((line) => line.id), total: '96.80', how: 'by phone' }); return id;
  };
  const [one, two] = [await agreed('5555 ONE'), await agreed('6666 TWO')], invoice = async (id) => asHugo('make-invoice-quickbooks', { id, seen: (await whole(id)).revision, bill_to: 'Lola Ruiz' });
  const connect = () => floor.owner('collection.connection.enroll', connectionTo('quickbooks', QUICKBOOKS));
  answers.service_unknown = await invoice(one); await connect(); await floor.ownerRuns('set-up-quickbooks-invoices', { work_item: 'Labour', tax_code: 'IVA 21%' });
  // Connected as before, its sign-in is one that has to be renewed before the next call goes out.
  await connect(); await floor.books({ away: true }); answers.service_away = await invoice(one); await floor.books({ away: false, ended: true }); answers.service_ended = await invoice(one); await floor.books({ ended: false });
  for (const [name, status] of [['service_locked', 401], ['service_busy', 429], ['service_down', 500]]) { await floor.books({ status }); answers[name] = await invoice(one); } await floor.books({ status: 0 });
  await floor.books({ refuse: 'The account period has closed.' }); answers.service_refused = await invoice(one); await floor.books({ lose: true }); answers.service_unsure = await invoice(two);
  // This app itself, from which Recued fetches a file for an email: first Recued has no way to it, and then nobody answers there. Ines sends it.
  const ines = await floor.member('Ines', ['set-up-shop-phone', 'receive-car', 'save-own-invoice', 'add-car-picture', 'email-invoice']), asInes = (name, args) => settled(name, args, ines.key), picture = tap(); for (const entry_key of ['data.mail', 'data.file']) await floor.owner('contract.grant.write', { contract_id: ines.contract_id, entry_key, granted: true });
  await asInes('set-up-shop-phone', { name: 'Ines' }); const { id: own, revision: seen } = dataOf(await asInes('receive-car', car('7777 OWN'))); dataOf(await asInes('save-own-invoice', { id: own, seen, invoice_total: 60 })); dataOf(await asInes('add-car-picture', { id: own, picture, file: `${picture}.pdf`, fingerprint: printOf('a page'), kind: 'pdf', of: 'invoice', bytes: 6 }));
  const mailed = () => asInes('email-invoice', { id: `invoice.${own}`, to: 'lola@elsewhere.example', subject: 'Your invoice', body: 'Here it is.' }); answers.app_unknown = await mailed();
  await floor.owner('collection.connection.enroll', { name: APP, kind: 'api', display_name: 'The shop app', config: { base_url: 'http://127.0.0.1:1' }, auth: { type: 'bearer', token: 'a-token' } }); answers.app_away = await mailed(); await floor.always(false);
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
