/** What waits on a phone and how it is sent, with the network cut at every moment that matters. The shop's computer here is a
 *  stand-in that behaves as the recipe does: it keeps one row for each point, and refuses a mark made on top of an older one. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { makeSender } from '../app/page/send.js';
import { inMemory } from '../app/page/store.js';

const settle = async (ready, what = 'it') => { for (let i = 0; i < 400; i += 1) { if (await ready()) return; await new Promise((done) => setTimeout(done, 5)); } assert.fail(`${what} never happened`); };

/** One point, as `save-check` keeps it. */
const makeRecued = () => {
  const rows = new Map(), held = new Map(), calls = [];
  const save = ({ args, by = 'Anna' }) => {
    const was = rows.get(args.point), values = { mark: args.mark, note: args.note, reading: args.reading };
    const already = was && ['mark', 'note', 'reading'].every((f) => was[f] === values[f]);
    if (was && !already && args.seen !== was.revision) return { ok: true, answer: { done: false, why: 'first', who: was.by, mark: was.mark, note: was.note, reading: was.reading, revision: was.revision } };
    if (!already) rows.set(args.point, { ...values, by, revision: (was?.revision ?? 0) + 1 });
    const now = rows.get(args.point); return { ok: true, answer: { done: true, already: already === true, id: `c-${args.point}`, ...now } };
  };
  return { rows, held, calls, save };
};
const wish = (point, args, more = {}) => ({ key: point, stamp: Math.random().toString(36), at: Date.now(), layout: 'l', thing: 't', runs: 'save-check', state: 'waiting', args: { id: 't', point, mark: '', note: '', reading: '', ...args }, ...more });
/** As the checklist does it: on top of what waits, keeping what is known about the last send. */
const mark = (store, point, change) => store.update('checks', point, (was) => wish(point, { ...was?.args, ...change }, { ...(was?.held ? { held: was.held } : {}), ...(was?.tried ? { tried: was.tried } : {}) }));

let store, recued, network, confirmed, sender;
beforeEach(() => {
  store = inMemory(); recued = makeRecued(); confirmed = [];
  network = { run: async (body) => recued.save(body), follow: async () => ({ ok: false, why: 'gone' }) };
  sender = makeSender({ store, changed: () => {}, sent: (one) => confirmed.push(one), post: (path, body) => { recued.calls.push([path, structuredClone(body)]); return path === '/api/follow' ? network.follow(body) : network.run(body); } });
});

describe('a point of a checklist', () => {
  for (const [why, when] of [['offline', 'without a network'], ['out', 'signed out by accident']]) it(`leaves the phone only once the shop’s computer has it: ${when}`, async () => {
    let there = false; network.run = async (body) => (there ? recued.save(body) : { ok: false, why });
    await mark(store, 'a', { mark: 'now', note: 'Worn' }); sender.kick();
    await settle(() => recued.calls.length > 0);
    assert.deepEqual((await store.all('checks')).map((one) => one.state), ['waiting']);
    there = true; sender.kick();
    await settle(async () => (await store.all('checks')).length === 0);
    assert.deepEqual({ ...recued.rows.get('a') }, { mark: 'now', note: 'Worn', reading: '', by: 'Anna', revision: 1 });
    assert.equal(confirmed.length, 1);
  });

  it('⛔ marked again while it was on its way: the last one wins, and nobody is told that they were first', async () => {
    let let_go; network.run = async (body) => { if (recued.calls.length === 1) await new Promise((done) => { let_go = done; }); return recued.save(body); };
    await mark(store, 'a', { mark: 'now' }); sender.kick();
    await settle(() => let_go !== undefined);
    await mark(store, 'a', { reading: '2 mm' }); await mark(store, 'a', { note: 'Worn on the left' }); sender.kick(); let_go();
    await settle(async () => (await store.all('checks')).length === 0);
    assert.deepEqual({ ...recued.rows.get('a') }, { mark: 'now', reading: '2 mm', note: 'Worn on the left', by: 'Anna', revision: 2 });
  });

  it('⛔ an answer lost on its way back does not make the phone’s own mark look like someone else’s', async () => {
    let lose = true; network.run = async (body) => { const answer = recued.save(body); if (lose) { lose = false; return { ok: false, why: 'offline' }; } return answer; };
    await mark(store, 'a', { mark: 'now' }); sender.kick();
    await settle(() => recued.rows.get('a')?.revision === 1);
    await mark(store, 'a', { mark: 'soon' }); sender.kick();
    await settle(async () => (await store.all('checks')).length === 0);
    assert.equal(recued.rows.get('a').mark, 'soon');
  });

  it('⛔ while the owner is asked about the first one, a newer mark waits behind it instead of racing it', async () => {
    let allowed = false;
    network.run = async (body) => { if (allowed) return recued.save(body); recued.held.set('ref-1', body); return { ok: false, asked: true, ref: 'ref-1' }; };
    network.follow = async ({ ref }) => (allowed ? recued.save(recued.held.get(ref)) : { ok: false, asked: true, ref });
    await mark(store, 'a', { mark: 'now' }); sender.kick();
    await settle(async () => (await store.get('checks', 'a')).state === 'asked');
    await mark(store, 'a', { note: 'Worn' }); sender.kick();
    await settle(() => recued.calls.length >= 2);
    assert.deepEqual(recued.calls.map(([path]) => path), ['/api/run', '/api/follow']);
    allowed = true; sender.kick();
    await settle(async () => (await store.all('checks')).length === 0);
    assert.deepEqual({ ...recued.rows.get('a') }, { mark: 'now', note: 'Worn', reading: '', by: 'Anna', revision: 2 });
  });

  it('⛔ twenty points are one question to the owner: the others wait for that answer, and another kind of work does not', async () => {
    let allowed = false, n = 0; const asked = () => recued.calls.filter(([path, body]) => path === '/api/run' && body.recipe === 'save-check').length;
    network.run = async (body) => { if (allowed || body.recipe === 'other') return recued.save(body); n += 1; recued.held.set(`ref-${n}`, body); return { ok: false, asked: true, ref: `ref-${n}` }; };
    network.follow = async ({ ref }) => (allowed ? recued.save(recued.held.get(ref)) : { ok: false, asked: true, ref });
    for (let i = 0; i < 20; i += 1) await store.put('checks', wish(`p${i}`, { mark: 'ok' }, { at: 1000 + i })); await store.put('checks', wish('b', { mark: 'ok' }, { at: 5000, runs: 'other' }));
    sender.kick(); await settle(() => recued.rows.has('b')); assert.equal(asked(), 1);
    // The one that is asked about is marked again, so it is no longer the oldest: still nothing else is asked.
    await mark(store, 'p0', { note: 'Worn' }); sender.kick(); await settle(() => recued.calls.some(([path]) => path === '/api/follow')); await new Promise((done) => setTimeout(done, 20)); assert.equal(asked(), 1);
    allowed = true; sender.kick(); await settle(async () => (await store.all('checks')).length === 0); assert.equal(recued.rows.size, 21); assert.equal(recued.rows.get('p0').note, 'Worn');
  });

  it('is sent anew when Recued no longer knows what it asked', async () => {
    await store.put('checks', { ...wish('a', { mark: 'ok' }), state: 'asked', held: { ref: 'ref-old', stamp: 'x' } }); sender.kick();
    await settle(async () => (await store.all('checks')).length === 0);
    assert.equal(recued.rows.get('a').mark, 'ok');
  });

  it('someone else was first: both marks stay until the person chooses', async () => {
    recued.save({ args: { point: 'a', mark: 'ok', note: '', reading: '' }, by: 'Ben' });
    await mark(store, 'a', { mark: 'now' }); sender.kick();
    await settle(async () => (await store.get('checks', 'a')).state === 'first');
    const kept = await store.get('checks', 'a');
    assert.equal(kept.other.who, 'Ben'); assert.equal(kept.args.mark, 'now'); assert.equal(recued.rows.get('a').mark, 'ok');
    await store.update('checks', 'a', (was) => wish('a', { ...was.args, seen: kept.other.revision })); sender.kick();
    await settle(async () => (await store.all('checks')).length === 0);
    assert.equal(recued.rows.get('a').mark, 'now');
  });

  it('a reason from the recipe stays on the phone with the mark', async () => {
    network.run = async () => ({ ok: false, why: 'said', say: 'This is finished.' });
    await mark(store, 'a', { mark: 'now' }); sender.kick();
    await settle(async () => (await store.get('checks', 'a')).state === 'refused');
    assert.equal((await store.get('checks', 'a')).say, 'This is finished.');
  });
});

describe('pictures', () => {
  const picture = async (id, parts, more = {}) => { for (let n = 0; n < parts; n += 1) await store.put('pieces', new Uint8Array([n]).buffer, [id, n]); await store.put('pictures', { id, at: Date.now(), state: 'waiting', kind: 'photo', layout: 'l', thing: 't', parts, of: 'x', caption: '', shown: true, ...more }); };
  const files = () => { const got = new Map(), whole = new Map(); return { got, whole, post: async (path, body) => { const [, , , id, n] = path.split('/'); if (n !== undefined) { got.set(id, [...(got.get(id) ?? []), n]); return { ok: true }; } const came = (got.get(id) ?? []).filter((one) => one !== 'still').length; if (body.parts === null && came === 0) return { ok: false, why: 'picture', reason: 'picture_empty' }; if (came < body.parts) return { ok: false, why: 'missing', missing: true }; whole.set(id, { ...body, came }); return { ok: true, answer: { done: true } }; } }; };

  it('⛔ goes on where it stopped: no piece twice, none left out', async () => {
    const shop = files(); let calls = 0;
    sender = makeSender({ store, changed: () => {}, sent: (one) => confirmed.push(one), post: async (path, body) => { calls += 1; return calls === 3 ? { ok: false, why: 'offline' } : shop.post(path, body); } });
    await picture('p', 4); sender.kick();
    await settle(() => calls === 3); await new Promise((done) => setTimeout(done, 20));
    assert.deepEqual(shop.got.get('p'), ['0', '1']); assert.equal((await store.keys('pieces')).length, 2);
    sender.kick(); await settle(() => shop.whole.has('p'));
    assert.deepEqual(shop.got.get('p'), ['0', '1', '2', '3']);
    await settle(async () => (await store.all('pictures')).length === 0); assert.equal((await store.keys('pieces')).length, 0);
  });

  it('⛔ ten pictures are one question to the owner', async () => {
    let allowed = false; const shop = files(), questions = new Set();
    sender = makeSender({ store, changed: () => {}, sent: () => {}, post: async (path, body) => { if (path.split('/').length > 4 || allowed) return shop.post(path, body); questions.add(path); return { ok: false, asked: true }; } });
    for (let i = 0; i < 10; i += 1) await picture(`p${i}`, 1, { at: 1000 + i });
    sender.kick(); await settle(async () => (await store.get('pictures', 'p0')).state === 'asked'); sender.kick(); await new Promise((done) => setTimeout(done, 30)); assert.deepEqual([...questions], ['/api/picture/p0']);
    allowed = true; sender.kick(); await settle(async () => (await store.all('pictures')).length === 0); assert.equal(shop.whole.size, 10);
  });

  it('waits for the thing it belongs to, when a form took it first', async () => {
    const shop = files(); sender = makeSender({ store, changed: () => {}, sent: () => {}, post: shop.post });
    await picture('p', 1, { thing: null, form: 'tap-1' }); sender.kick(); await new Promise((done) => setTimeout(done, 30));
    assert.equal(shop.whole.size, 0);
    await store.update('pictures', 'p', (one) => ({ ...one, thing: 't', form: null })); sender.kick();
    await settle(() => shop.whole.has('p'));
  });

  for (const [when, before] of [['with its last pieces still here', 0], ['with every piece already gone to the shop', 3]]) it(`⛔ a recording the phone cut off ${when} is a video up to its last piece`, async () => {
    const shop = files(); sender = makeSender({ store, changed: () => {}, sent: () => {}, post: shop.post });
    await picture('v', 3, { kind: 'video', state: 'recording', parts: null });
    // While it films, each piece leaves the phone as soon as it can.
    if (before > 0) { sender.kick(); await settle(async () => (await store.keys('pieces')).length === 0); assert.equal((await store.all('pictures')).length, 1); }
    await sender.recover(); sender.kick();
    await settle(() => shop.whole.has('v')); assert.equal(shop.whole.get('v').parts, null); assert.equal(shop.whole.get('v').came, 3);
    await settle(async () => (await store.all('pictures')).length === 0);
  });

  it('a recording cut off before its first second leaves nothing behind', async () => {
    const shop = files(); sender = makeSender({ store, changed: () => {}, sent: () => {}, post: shop.post });
    await picture('v', 0, { kind: 'video', state: 'recording', parts: null }); await store.put('pieces', new Uint8Array([1]).buffer, ['v', 'still']);
    await sender.recover(); sender.kick(); await settle(async () => (await store.all('pictures')).length === 0); assert.equal(shop.whole.size, 0);
  });

  it('⛔ one that was refused and let go of is not offered to send again, and one that is there is shown with its version', async () => {
    const reply = { no: { ok: false, why: 'no', gone: true }, off: { ok: false, why: 'off' }, yes: { ok: true, answer: { done: true, revision: 3 } } };
    sender = makeSender({ store, changed: () => {}, sent: (one) => confirmed.push(one), post: async (path) => (path.split('/').length > 4 ? { ok: true } : reply[path.split('/')[3]]) });
    for (const id of Object.keys(reply)) await picture(id, 1);
    sender.kick(); await settle(async () => (await store.all('pictures')).every((one) => one.state === 'refused') && (await store.all('pictures')).length === 2);
    assert.deepEqual((await store.all('pictures')).map((one) => [one.id, one.why, one.gone]).sort(), [['no', 'no', true], ['off', 'off', undefined]]); assert.deepEqual(confirmed.map((one) => [one.kind, one.of.id, one.answer.revision]), [['picture', 'yes', 3]]);
  });

  it('a file that was still being copied is let go, and never sent half', async () => {
    await picture('f', 2, { state: 'choosing', parts: 9 }); await sender.recover();
    assert.equal((await store.all('pictures')).length, 0); assert.equal((await store.keys('pieces')).length, 0);
  });
});
