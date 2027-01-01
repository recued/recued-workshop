import { it } from 'node:test';
import assert from 'node:assert/strict';
import { exercise } from '../shared/sample/together.js';
import { examples } from '../shared/sample/model.js';
import { start } from './helpers/setup.mjs';

it('shares a complete handoff in every business, keeping each turn with the right role', () => {
  for (const { id } of examples) {
    const game = exercise(id), sides = new Set();
    for (let n = 0; n < 9; n++) {
      const side = game.view('host').choices.length ? 'host' : 'guest';
      const v = game.view(side), other = side === 'host' ? 'guest' : 'host';
      sides.add(side);
      assert.equal(game.view(other).choices.length, 0);
      const first = v.choices[0].id;
      assert.equal(game.move(other, n, first), false);
      assert.equal(game.move(side, n, first), true);
      assert.equal(game.move(side, n, first), false);
      if (first === 'again') break;
    }
    assert.equal(sides.size, 2);
    assert.equal(game.view('host').text, exercise(id).view('host').text);
  }
});

it('limits a guest to one invitation, fixed actions, an active host and no setup routes', async t => {
  const app = await start({ address: async () => '127.0.0.1' });
  t.after(() => app.end());
  const owner = await app.open();
  const call = args => owner.ask('/practice-room', args);
  const begin = { action: 'start', id: 'customer-desk', trade: 'field' };
  assert.equal((await app.page().ask('/practice-room', begin)).ok, false);
  assert.equal((await owner.ask('/practice-room', begin, { forwarded: 'for=192.0.2.4' })).why, 'here');
  assert.equal((await call({ ...begin, trade: 'events' })).ended, true);
  const { room, link } = await call(begin);
  const { origin, hash } = new URL(link);
  assert.equal((await fetch(origin + '/api/setup')).status, 403);
  const post = (path, body, from = origin) => fetch(origin + path, {
    method: 'POST', headers: { origin: from, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const pass = { pass: hash.slice(1) };
  assert.equal((await post('/join', pass, 'https://example.org')).status, 403);
  const { guest, view } = await (await post('/join', pass)).json();
  assert.equal(view.business, 'Cedar Plumbing');
  assert.ok(guest && guest !== owner.token);
  assert.equal((await post('/join', pass)).status, 403);
  assert.equal((await post('/play', { guest: pass.pass, action: 'read' })).status, 403);
  const go = { action: 'move', revision: 0, choice: 'early' };
  assert.equal((await (await post('/play', { guest, ...go })).json()).conflict, true);
  assert.equal((await call({ room, ...go })).conflict, false);
  assert.equal((await call({ room, ...go })).conflict, true);
  assert.equal((await call({ room: 'old', action: 'end' })).ended, true);
  assert.equal((await call({ room, action: 'read' })).view.revision, 1);
  app.time += 46000;
  assert.equal((await post('/play', { guest, action: 'read' })).status, 403);
  assert.equal((await call({ room, action: 'read' })).ended, true);
  await assert.rejects(fetch(origin));
  const long = await call(begin);
  for (let n = 1; n < 30; n++) {
    app.time += 30000;
    assert.equal((await call({ room: long.room, action: 'read' })).joined, false);
  }
  app.time += 30000;
  assert.equal((await call({ room: long.room, action: 'read' })).ended, true);
  await assert.rejects(fetch(long.link));
  const again = await call(begin);
  await app.open();
  await assert.rejects(fetch(again.link));
  assert.equal(app.asked, 0);
});

it('does not fall back to a wildcard, a public interface or a disconnected network', async t => {
  const at = await start();
  t.after(() => at.end());
  const owner = await at.open();
  for (const host of [null, '0.0.0.0', '203.0.113.7']) {
    at.address = async () => host;
    assert.equal((await owner.ask('/practice-room', { action: 'start', id: 'queue-desk' })).ended, true);
  }
});

import { rehearsalChoice } from '../shared/sample/rehearsal.js';

it('limits a custom round to one reviewed service, recalculates the price and follows the selected workflow', () => {
  const id = 'customer-desk';
  const menu = { services: [{ name: 'Hidden', minutes: '20', price: '2' }, { name: 'Visible', minutes: '60', price: '120' }],
    mode: 'added', tax: '5', discount: '0', fee: '0' };
  for (const workflow of ['direct', 'review', 'follow']) {
    const form = { term: 'Client', name: 'Intake', service: 'Other', price: '1', question: 'How can we help?', workflow };
    const custom = rehearsalChoice({ name: 'Oak', menu, form, answers: ['Private'] }, id, 'field', '1');
    assert.doesNotMatch(JSON.stringify(custom), /Hidden|Private|Other/);
    const game = exercise(id, 'field', custom);
    assert.match(game.view('guest').text, /Total CA\$126.00/);
    assert.equal(game.move('guest', 0, 'start'), false);
    assert.ok(game.move('host', 0, 'start') && game.move('guest', 1, 'visit') && game.move('guest', 2, 'save'));
    assert.equal(game.view('host').choices[0].id, { direct: 'again', review: 'approve', follow: 'done' }[workflow]);
    for (const invalid of [{ ...custom, menu }, { ...custom, total: 0 }, { ...custom, form: { ...form, answer: 'Secret' } }])
      assert.equal(exercise(id, 'field', invalid), undefined);
  }
});
