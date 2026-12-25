/** The thing on the screen: what this phone just sent never vanishes from it, and what others did arrives. */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { inMemory } from '../app/page/store.js';
import { makeThings, nameOf } from '../app/page/things.js';

const NAME = nameOf('l', 'see', 't'), mark = (point, revision, more = {}) => ({ checklist: 'c', point, mark: 'ok', revision, ...more });
const made = [], make = (read, more = {}) => { let time = 1000; const drawn = [], things = makeThings({ store: inMemory(), read, open: () => [NAME], changed: (name) => drawn.push(name), now: () => (time += 1), soon_ms: 5, ...more }); made.push(things); return { drawn, things }; };
const until = async (is) => { for (let i = 0; i < 1000 && !is(); i += 1) await new Promise((done) => setTimeout(done, 1)); assert.ok(is(), 'it did not come'); };
// What could not be read is tried again for as long as the thing is open.
afterEach(() => { for (const things of made.splice(0)) things.clear(); });

describe('what was just confirmed', () => {
  it('shows at once, and stays when a reading that began before it comes in', async () => {
    let answer; const { things } = make(() => new Promise((done) => { answer = done; }));
    const first = things.ask(NAME); answer({ ok: true, answer: { marks: [] } }); await first;
    const late = things.ask(NAME);
    things.lay('l', 't', 'marks', mark('a', 1, { mark: 'now' }));
    assert.deepEqual(things.answer(NAME).marks.map((m) => m.mark), ['now']);
    answer({ ok: true, answer: { marks: [] } }); await late;
    assert.deepEqual(things.answer(NAME).marks.map((m) => m.mark), ['now']);
  });
  it('gives way to a reading that began later, whatever that says', async () => {
    const { things } = make(async () => ({ ok: true, answer: { marks: [] } })); await things.ask(NAME);
    things.lay('l', 't', 'marks', mark('a', 1)); await things.again('l', 't');
    assert.deepEqual(things.answer(NAME).marks, []);
  });
  it('⛔ a thing changed from another screen is not shown again as it was before, and one that is on a screen stays', async () => {
    const open = [NAME], { things } = make(async () => ({ ok: true, answer: { revision: 1 } }), { open: () => open });
    await things.ask(NAME); things.forget('l', 't'); assert.equal(things.answer(NAME).revision, 1, 'it is on the screen');
    open.length = 0; things.forget('l', 'another'); things.forget('l', undefined); assert.equal(things.answer(NAME).revision, 1);
    things.forget('l', 't'); assert.equal(things.answer(NAME), null);
  });
  it('stays over a reading that began before it, also while another one follows', async () => {
    const waiting = [], { things } = make(() => new Promise((done) => waiting.push(done))), all = things.ask(NAME);
    things.lay('l', 't', 'marks', mark('a', 1, { mark: 'now' })); void things.again('l', 't');
    waiting[0]({ ok: true, answer: { marks: [] } }); await until(() => waiting.length === 2); assert.deepEqual(things.answer(NAME).marks.map((m) => m.mark), ['now']);
    waiting[1]({ ok: true, answer: { marks: [mark('a', 2, { mark: 'ok' })] } }); await all; assert.deepEqual(things.answer(NAME).marks.map((m) => m.mark), ['ok']);
  });
  it('never covers a newer mark of someone else', async () => {
    let answer; const { things } = make(() => new Promise((done) => { answer = done; })); const reading = things.ask(NAME);
    things.lay('l', 't', 'marks', mark('a', 1, { mark: 'ok' }));
    answer({ ok: true, answer: { marks: [mark('a', 2, { mark: 'now' })] } }); await reading;
    assert.equal(things.answer(NAME).marks[0].mark, 'now');
  });
});

describe('reading', () => {
  it('asks once more when something changed while a reading was under way', async () => {
    const waiting = []; const { things } = make(() => new Promise((done) => waiting.push(done)));
    const first = things.ask(NAME), after = things.again('l', 't');
    waiting[0]({ ok: true, answer: { n: 1 } }); while (waiting.length < 2) await new Promise((done) => setTimeout(done, 1));
    waiting[1]({ ok: true, answer: { n: 2 } }); await Promise.all([first, after]);
    assert.equal(things.answer(NAME).n, 2);
  });
  it('⛔ shows what came in while another reading follows: it does not stand still for as long as changes keep coming', async () => {
    const waiting = [], { things, drawn } = make(() => new Promise((done) => waiting.push(done))), all = things.ask(NAME);
    for (const n of [1, 2, 3]) {
      void things.again('l', 't'); const before = drawn.length; waiting.at(-1)({ ok: true, answer: { n } }); await until(() => waiting.length === n + 1);
      assert.equal(things.answer(NAME).n, n); assert.ok(drawn.length > before, 'the page is told');
    }
    waiting.at(-1)({ ok: true, answer: { n: 4 } }); await all; assert.equal(things.answer(NAME).n, 4); assert.equal(waiting.length, 4, 'and then it rests');
  });
  it('⛔ what comes in after signing out is kept nowhere on the device', async () => {
    let answer; const store = inMemory(), { things } = make(() => new Promise((done) => { answer = done; }), { store }), late = things.ask(NAME);
    things.clear(); await store.clear(); answer({ ok: true, answer: { title: '1234 KEY' } }); await late;
    assert.equal(await store.get('kept', 'thing'), undefined); assert.equal(things.answer(NAME), null);
  });
  it('many changes by others are one reading', async () => {
    let reads = 0; const { things } = make(async () => ({ ok: true, answer: { n: (reads += 1) } }));
    for (let i = 0; i < 20; i += 1) things.soon('l', 't');
    things.soon('l', 'another'); await new Promise((done) => setTimeout(done, 30));
    assert.equal(reads, 1);
  });
  it('without a connection it shows what it had, and says why', async () => {
    const store = inMemory(); await store.put('kept', { name: NAME, answer: { title: 'As it was' } }, 'thing');
    const { things } = make(async () => ({ ok: false, why: 'offline' }), { store }); await things.ask(NAME);
    assert.equal(things.answer(NAME).title, 'As it was'); assert.equal(things.problem(NAME).why, 'offline');
  });
  it('⛔ tells when what is shown was read, also of a thing the phone had in its memory', async () => {
    const store = inMemory(); let online = true; const first = make(async () => ({ ok: true, answer: { title: 'As it was' } }), { store }).things;
    await first.ask(NAME); const read = first.readAt(NAME); assert.ok(read > 1000); assert.equal(first.behind(NAME), false); await new Promise((done) => setTimeout(done, 5));
    // The phone closes the page, and later it is opened again without a connection.
    const { things } = make(async () => (online ? { ok: false, why: 'offline' } : null), { store, now: () => 9_999_999 }); assert.equal(things.readAt(NAME), 0); await things.ask(NAME);
    assert.equal(things.readAt(NAME), read); assert.equal(things.behind(NAME), true);
  });
  it('⛔ says that what is shown may be old while the newest is long on its way, and no longer once it came', async () => {
    const waiting = []; const { things, drawn } = make(() => new Promise((done) => waiting.push(done)), { slow_ms: 10 });
    const first = things.ask(NAME); waiting[0]({ ok: true, answer: { n: 1 } }); await first; const again = things.ask(NAME); assert.equal(things.behind(NAME), false);
    const before = drawn.length; await new Promise((done) => setTimeout(done, 30)); assert.equal(things.behind(NAME), true); assert.ok(drawn.length > before, 'the page is told');
    waiting[1]({ ok: true, answer: { n: 2 } }); await again; assert.equal(things.behind(NAME), false);
  });
  it('⛔ what could not be read is tried again by itself, but not what this key may not read, nor a thing nobody has open', async () => {
    let reads = 0, answer = { ok: false, why: 'busy' }; const { things } = make(async () => { reads += 1; return answer; }, { retry_ms: 5 });
    await things.ask(NAME); answer = { ok: true, answer: { n: 1 } }; await new Promise((done) => setTimeout(done, 40)); assert.equal(things.answer(NAME).n, 1); assert.equal(things.problem(NAME), null); assert.equal(reads, 2, 'and then it rests');
    answer = { ok: false, why: 'off' }; await things.ask(NAME); await new Promise((done) => setTimeout(done, 40)); assert.equal(reads, 3);
    let others = 0; const closed = make(async () => { others += 1; return { ok: false, why: 'busy' }; }, { retry_ms: 5, open: () => [] }).things; await closed.ask(NAME); await new Promise((done) => setTimeout(done, 40)); assert.equal(others, 1);
  });
});
