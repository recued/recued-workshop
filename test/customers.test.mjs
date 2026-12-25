/** A minute's worth of people at one address, without a socket or a clock. Stop at the first question to Recued. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { makeCustomer } from '../app/server/customer.mjs';
import { Refused } from '../app/server/http.mjs';
import { makeSecrets } from '../app/server/secrets.mjs';

const atWork = () => {
  let time = 0, asked = 0;
  const layouts = new Map([['one', { layout: { screens: [{ block: 'book' }] } }]]), shop = { layouts: () => layouts, plain: () => ({}), who: async () => { asked += 1; return { ok: false, why: 'silent' }; } };
  const secrets = makeSecrets('shop'), route = makeCustomer({ shop, secrets, config: {}, now: () => time }), link = (i) => secrets.linkFor('one', String(i));
  const ask = async (path, { who = '1', method = 'GET', near = '127.0.0.1', headers } = {}) => {
    const req = { method, socket: { remoteAddress: near }, headers: { 'x-forwarded-for': `192.0.2.${who}`, ...headers } }; let status;
    try { await route(req, { writeHead: (code) => { status = code; }, end: () => {} }, { pathname: path }); return status; }
    catch (error) { if (!(error instanceof Refused)) throw error; return error.status; }
  };
  return { link, ask, asked: () => asked, minute: () => { time += 60_000; } };
};

it('only the customers’ page under a path from this computer can send from a browser with no origin', async () => {
  const { ask } = atWork(), headers = { origin: 'null', 'sec-fetch-site': 'cross-site', 'x-forwarded-prefix': '/reception/shop-2' };
  const post = (change, near) => ask('/book', { method: 'POST', near, headers: { ...headers, ...change } });
  assert.equal(await post(), 200); assert.equal(await post({}, '::1'), 200); assert.equal(await post({}, '192.0.2.3'), 403);
  assert.equal(await post({ 'sec-fetch-site': undefined }), 200); assert.equal(await post({ 'sec-fetch-site': 'same-origin' }), 403);
  for (const change of [{ origin: 'https://elsewhere.example' }, { 'x-forwarded-prefix': undefined }, { 'x-forwarded-prefix': '/somewhere' }, { 'x-forwarded-prefix': '/reception/shop/extra' }]) assert.equal(await post(change), 403);
});

it('guesses share one count for an address, even for pictures, and take no turns from real links', async () => {
  const { ask, link, asked, minute } = atWork();
  for (let i = 0; i < 60; i += 1) assert.equal(await ask(`/q/guess-${i}/${i % 2 ? 'offer' : 'p/picture-1'}`), 404);
  assert.equal(await ask('/q/another/offer'), 429); assert.equal(await ask('/q/another/p/picture-1'), 429); assert.equal(await ask('/q/another/offer', { who: '2' }), 404); assert.equal(asked(), 0);
  assert.equal(await ask(`/q/${link(1)}/offer`), 200); assert.equal(await ask('/book/times'), 200); minute(); assert.equal(await ask('/q/another/offer'), 404);
});

it('one link from many addresses, many links and the booking page from one address, with pictures counted apart', async () => {
  const { ask, link, minute } = atWork(), page = (i) => `/q/${link(i)}`, look = (i) => `${page(i)}/offer`, picture = (i) => `${page(i)}/p/picture-1`;
  for (let i = 0; i < 100; i += 1) assert.equal(await ask(look(i)), 200);
  for (let i = 1; i < 60; i += 1) assert.equal(await ask(look(0)), 200);
  assert.equal(await ask(`${page(0)}/answer`, { method: 'POST', who: '2' }), 429); assert.equal(await ask(look(0)), 429);
  for (let i = 159; i < 599; i += 1) assert.equal(await ask(look(i)), 200);
  assert.equal(await ask('/book/times'), 200); assert.equal(await ask('/book/times'), 429); assert.equal(await ask(look(600)), 429);
  for (let i = 0; i < 60; i += 1) assert.equal(await ask(look(600), { who: '2' }), 200);
  // Each picture is missing, so a look that got through comes back with 404.
  for (let i = 0; i < 4000; i += 1) {
    if (i === 400) { assert.equal(await ask(picture(0)), 429); assert.equal(await ask(picture(0), { who: '2' }), 429); }
    assert.equal(await ask(picture(Math.floor(i / 400))), 404);
  }
  assert.equal(await ask(picture(10)), 429); assert.equal(await ask(picture(10), { who: '2' }), 404);
  minute(); assert.equal(await ask(look(0)), 200); assert.equal(await ask(picture(0)), 404);
});
