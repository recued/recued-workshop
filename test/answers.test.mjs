/** What the customers' pages do when an answer comes late, or never: a booking is made once, and nobody is shown something older than they had. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { makeBooker, makeTurns } from '../app/page/answers.js';

describe('two looks at the same time', () => {
  it('⛔ the one that began first and came in last is not shown over the newer one', () => {
    const turns = makeTurns(), first = turns(), second = turns(); assert.equal(second(), true); assert.equal(first(), false); const third = turns(); assert.equal(third(), true);
  });
  it('one that never came in holds up none of the others', () => { const turns = makeTurns(), first = turns(); turns(); assert.equal(first(), true); assert.equal(turns()(), true); });
});

describe('a booking', () => {
  /** An app that books by tap, as the real one does, and a network that loses what it is told to. `kept` is the tab's history: it outlives the page. */
  const world = () => {
    const made = new Map(), sent = [], opened = [], kept = { state: null, replaceState: (state) => { kept.state = structuredClone(state); } }; let taps = 0, lose = () => false;
    const answer = (path, { tap, args }) => { if (path === 'sent') return { ok: true, ...(made.has(tap) ? { url: `/q/${tap}` } : {}) }; if (args.no) return { ok: true, answer: { done: false, why: 'full' } }; if (!made.has(tap)) made.set(tap, args); return { ok: true, answer: { done: true }, url: `/q/${tap}` }; };
    const ask = async (path, body) => { sent.push([path || 'book', body.tap]); if (lose(path, 'going')) return { ok: false, why: 'offline' }; const got = answer(path, body); return lose(path, 'coming') ? { ok: false, why: 'offline' } : got; };
    return { made, sent, opened, kept, lose: (when) => { lose = when; }, page: () => makeBooker({ ask, open: (url) => opened.push(url), newTap: () => `tap-${taps += 1}`, kept }) };
  };
  const none = () => false, coming = (_path, way) => way === 'coming';

  it('goes to its own page once it is made, and the next one from this page is another', async () => {
    const one = world(), page = one.page(); assert.equal(await page.found(), false); assert.deepEqual(one.sent, [], 'a page nobody sent anything from has nothing to look up');
    await page.send({ car: 'A' }); await page.send({ car: 'B' }); assert.deepEqual(one.opened, ['/q/tap-1', '/q/tap-2']); assert.equal(one.made.size, 2); assert.equal(one.kept.state, null);
  });
  it('⛔ whose answer was lost: a page that was loaded anew goes to it, and it is made once', async () => {
    const one = world(); one.lose(coming); assert.equal((await one.page().send({ car: 'A' })).why, 'offline'); assert.deepEqual(one.opened, []);
    const again = one.page(); assert.equal(await again.found(), false, 'still no network'); one.lose(none); assert.equal(await one.page().found(), true); assert.deepEqual(one.opened, ['/q/tap-1']); assert.equal(one.made.size, 1); assert.equal(one.kept.state, null);
  });
  it('⛔ whose answer was lost, and the button is pressed once more: it is made once, also from a page that was loaded anew', async () => {
    for (const anew of [false, true]) {
      const one = world(), page = one.page(); one.lose(coming); await page.send({ car: 'A' }); one.lose(none); const did = await (anew ? one.page() : page).send({ car: 'A' });
      assert.equal(did.ok, true); assert.equal(one.made.size, 1, `anew: ${anew}`); assert.deepEqual(one.opened, ['/q/tap-1']);
    }
  });
  it('that never reached the shop is sent again with the same tap', async () => {
    const one = world(); one.lose((_path, way) => way === 'going'); await one.page().send({ car: 'A' }); one.lose(none); const page = one.page(); assert.equal(await page.found(), false); await page.send({ car: 'A' });
    assert.deepEqual(one.sent.map(([path]) => path), ['book', 'sent', 'sent', 'book']); assert.deepEqual([...new Set(one.sent.map(([, tap]) => tap))], ['tap-1']); assert.equal(one.made.size, 1);
  });
  it('that was refused leaves nothing to look up', async () => { const one = world(), did = await one.page().send({ no: true }); assert.equal(did.answer.why, 'full'); assert.equal(one.kept.state, null); assert.equal(await one.page().found(), false); assert.equal(one.sent.length, 1); });
});
