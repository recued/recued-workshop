/** Reading Recued's own answers. They are recorded from a real one (test/helpers/record-answers.mjs), word for word, because a
 *  stand-in only ever says what whoever wrote it believed. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { describe, it } from 'node:test';
import { Agent } from 'undici';
import { WORDS } from '../app/page/words.js';
import { CHANGED, OF_ONE_KEY, OPENED, OWN, TAP, limitIn, makeDoor, makeLine, outcomeOf } from '../app/server/door.mjs';
import { makeWay } from '../app/server/listener.mjs';
import { REPAIR_SHOP } from './helpers/shop.mjs';
import { asStrangers } from './helpers/strangers.mjs';

const answers = JSON.parse(readFileSync(new URL('./fixtures/recued-answers.json', import.meta.url), 'utf8'));
describe('the line all calls go through', () => {
  /** On a clock that only goes on when told to. `sent` is what went out, and when. */
  const lineOn = (t) => {
    let time = 0; t.mock.method(performance, 'now', () => time); t.mock.timers.enable({ apis: ['setTimeout'] }); const line = makeLine(), sent = [];
    const ask = (name, rank) => void line.run(async () => { sent.push([name, time]); }, rank), at = (name) => sent.find(([one]) => one === name)?.[1];
    const pass = async (ms) => { for (const end = time + ms; time < end;) { time += 10; t.mock.timers.tick(10); await new Promise(setImmediate); } };
    return { line, sent, ask, at, pass, empty: async () => { for (let n = 0; n < 18; n += 1) ask('before', TAP); await pass(10); assert.equal(sent.length, 18); } };
  };
  it('⛔ a tap goes as soon as one call is left, also while the app’s own wait until there are more', async (t) => {
    const { ask, at, pass, empty } = lineOn(t); await empty(); ask('own', OWN); await pass(100); ask('tap', TAP); await pass(4000);
    assert.ok(at('tap') <= 550, `${at('tap')} ms`); assert.ok(at('own') > 2000, `${at('own')} ms: some are kept for taps`);
  });
  it('⛔ a tap goes first, then a page someone opened, then a board after a change, and last what the app reads by itself', async (t) => {
    const { sent, ask, at, pass, empty } = lineOn(t); await empty(); for (const [name, rank] of [['own', OWN], ['changed', CHANGED], ['opened', OPENED], ['tap', TAP]]) ask(name, rank); await pass(6000);
    assert.deepEqual(sent.slice(18).map(([name]) => name), ['tap', 'opened', 'changed', 'own']); assert.ok(at('changed') < 1700, `${at('changed')} ms: it goes as soon as one call is left`); assert.ok(at('own') > 3500, `${at('own')} ms`);
  });
  it('says whether one of the app’s own would go now: not when few are left, and not while somebody waits', async (t) => {
    const { line, ask, pass, empty } = lineOn(t); assert.equal(line.room(), true); assert.equal(makeDoor({ url: 'http://127.0.0.1:1', line }).room(), true); await empty(); assert.equal(line.room(), false); await pass(1500); assert.equal(line.room(), false); await pass(700); assert.equal(line.room(), true);
    line.hold(5000); ask('tap', TAP); await pass(4000); assert.deepEqual([line.waiting(), line.room()], [1, false]); await pass(9000); assert.deepEqual([line.waiting(), line.room()], [0, true]);
    const ends = []; for (let n = 0; n < 8; n += 1) void line.run(() => new Promise((done) => { ends.push(done); }), TAP, `key ${n}`); assert.equal(line.room(), false, 'eight are under way'); for (const end of ends) end(); await pass(10); assert.equal(line.room(), true);
  });
  it('goes at the pace that Recued’s door says it allows, and at the old one again when it does not say', async (t) => {
    const { line, sent, ask, pass, empty } = lineOn(t); await empty(); for (let n = 0; n < 60; n += 1) ask('page', OPENED);
    const in_2_s = async () => { const before = sent.length; await pass(2000); return sent.length - before; };
    assert.equal(await in_2_s(), 3, 'nobody said anything'); line.keepTo(limitIn('"key";q=600;w=60')); const fast = await in_2_s(); assert.ok(fast === 18 || fast === 19, `${fast}`);
    line.keepTo(limitIn(null)); const slow = await in_2_s(); assert.ok(slow === 3 || slow === 4, `${slow}`);
    // However many it allows, there are never many in one moment.
    line.keepTo(limitIn('"key";q=600;w=60')); await pass(20_000); sent.length = 0; for (let n = 0; n < 60; n += 1) ask('page', OPENED); await pass(10); assert.equal(sent.length, 18);
  });
  it('⛔ keeps to the limit of its address when the door names one, for that counts all of its keys together', () => {
    const untold = { q: 20, w: 10 }, of = (header) => { const { q, w } = limitIn(header); return { q, w }; };
    assert.deepEqual(['"key";q=600;w=60', '"address";q=20;w=10, "key";q=60;w=60', '"key";q=60;w=60, "address";q=30;w=5'].map(of), [{ q: 600, w: 60 }, { q: 20, w: 10 }, { q: 30, w: 5 }]);
    for (const said of [null, undefined, '', 'nonsense', '"key";q=0;w=60', '"key";q=600;w=0', '"key";q=600', '"other";q=9;w=1']) assert.deepEqual(of(said), untold, `${said}`);
    // Where the owner allows a key less than the old door allowed the whole app, the app, with its many keys, is no slower than it was.
    for (const said of ['"key";q=60;w=60', '"key";q=120;w=60', '"key";q=1;w=60']) assert.deepEqual(of(said), untold, said);
    assert.deepEqual(of('"key";q=121;w=60'), { q: 121, w: 60 });
  });
  it('a door that allows very little still lets the app’s own calls go', async (t) => { const { line, ask, at, pass } = lineOn(t); line.keepTo({ q: 1, w: 1 }); ask('tap', TAP); ask('own', OWN); await pass(3000); assert.ok(at('own') > 900, `${at('own')} ms`); });
  it('⛔ five calls of one key at most are under way, since Recued refuses the sixth, and whoever has another key goes by', async (t) => {
    const { line, pass } = lineOn(t), went = [], ends = [], hang = (key, rank) => void line.run(() => { went.push(key); return new Promise((done) => { ends.push(done); }); }, rank, key);
    for (let n = 0; n < 7; n += 1) hang('customers', OPENED); hang('board', CHANGED); await pass(10); assert.deepEqual(went, [...Array(OF_ONE_KEY).fill('customers'), 'board']); assert.equal(line.waiting(), 2);
    ends[0](); await pass(10); assert.equal(went.length, 7); assert.equal(line.waiting(), 1); for (const end of ends) end(); await pass(10); assert.equal(line.waiting(), 0);
  });
});
describe('what a call came to', () => {
  const { held, waiting } = answers, ref = held.body.result.structuredContent.action_ref;
  it('done at once, and done after the owner said yes', () => { const now = outcomeOf(answers.done); assert.equal(now.ok, true); assert.equal(now.answer.done, true); const later = outcomeOf(answers.done_later); assert.equal(later.ok, true); assert.notEqual(later.answer, null); });
  it('⛔ held for the owner, and still held when asked about later: never a refusal', () => { assert.deepEqual(outcomeOf(held), { ok: false, asked: true, ref }); assert.deepEqual(outcomeOf(waiting), { ok: false, asked: true, ref }); });
  it('⛔ being done at this moment is not over either', () => { const running = structuredClone(waiting); for (const part of [running.body.result.structuredContent]) part.status = 'running'; running.body.result.content = []; assert.deepEqual(outcomeOf(running), { ok: false, asked: true, ref }); });
  it('⛔ a long list that Recued reads or saves by itself: how far it is, or a page of it. Nobody was asked, also where it waits for this app', () => {
    const said = (data) => outcomeOf({ status: 200, body: { result: { content: [], structuredContent: { action_ref: ref, ...data } } } });
    const begun = said({ status: 'import', import_id: ref, phase: 'reading' }); assert.equal(begun.ok, true); assert.equal(begun.answer.ref, ref);
    const waits = said({ status: 'awaiting_approval', terminal: false, import: { phase: 'review', review: { review_id: 'one', new: 2 } } }); assert.equal(waits.ok, true);
    assert.deepEqual([waits.answer.phase, waits.answer.review.review_id, waits.answer.over], ['review', 'one', false]);
    const page = said({ records: [{ id: '7', values: { name: 'Ada' } }], next: null, account: '73' }).answer; assert.deepEqual([page.records.length, page.next, page.account], [1, null, '73']);
  });
  it('the owner said no', () => assert.deepEqual(outcomeOf(answers.denied), { ok: false, why: 'no' }));
  it('the recipe’s own reason, at once and after a yes', () => { for (const one of [answers.refused, answers.refused_later]) assert.deepEqual(outcomeOf(one), { ok: false, why: 'said', say: 'Write who the driver is: a name or a phone number.' }); });
  it('over, with nothing kept of it: the call may be made again', () => { const lost = structuredClone(answers.denied); Object.assign(lost.body.result.structuredContent, { status: 'in_doubt', result: { status: 'in_doubt', message: 'The provider side effect may have occurred.' } }); lost.body.result.content = []; assert.deepEqual(outcomeOf(lost), { ok: false, why: 'gone' }); });
  it('⛔ a switch its recipe needs is off: the same for staff as a recipe that is', () => assert.deepEqual(outcomeOf(answers.switch_off), { ok: false, why: 'off' }));
  it('⛔ a pack the owner lets only read: said in words they can act on, not as one operation’s id', () => assert.deepEqual(outcomeOf(answers.read_only), { ok: false, why: 'level' }));
  it('⛔ an AI that is not there: said in the shop’s words, not in Recued’s own', () => assert.deepEqual(outcomeOf(answers.no_ai), { ok: false, why: 'ai' }));
  it('⛔ another service that did not do it: nobody reads Recued’s own words for that, and its own reason is said as it gave it', () => {
    assert.deepEqual(['service_unknown', 'service_ended', 'service_locked', 'service_away', 'service_busy', 'service_down', 'service_unsure'].map((name) => outcomeOf(answers[name])), ['account', 'account', 'account', 'there', 'busy', 'there', 'unsure'].map((why) => ({ ok: false, why })));
    const { say, ...rest } = outcomeOf(answers.service_refused); assert.deepEqual(rest, { ok: false, why: 'said' }); assert.match(say, /The account period has closed\.$/); assert.doesNotMatch(say, /quickbooks|400/i);
    for (const why of ['account', 'busy', 'there', 'unsure']) assert.ok(WORDS[`problem_${why}`], why);
  });
  it('⛔ this app itself, that Recued did not get through to for a file: not said as if a service were down, since the owner puts it right in the app’s setup', () => {
    for (const name of ['app_unknown', 'app_away']) assert.deepEqual(outcomeOf(answers[name]), { ok: false, why: 'unreached' }, name); assert.match(WORDS.problem_unreached, /setup/);
  });
  it('and the rest', () => assert.deepEqual(['unknown_ref', 'not_turned_on', 'key_off', 'ended', 'paused'].map((name) => outcomeOf(answers[name]).why), ['gone', 'off', 'out', 'out', 'paused']));
});

describe('the connection to Recued', () => {
  /** A Recued that gives these answers, by the method it is asked with, or by what it is asked. `asked`: the methods, in order. */
  const saying = async (said, task, more) => {
    const asked = [], recued = createServer((req, res) => { let text = ''; req.on('data', (part) => { text += part; }); req.on('end', () => { const { method, params } = JSON.parse(text), { status, body, headers } = typeof said[method] === 'function' ? said[method](params) : said[method]; asked.push(method); res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)); }); });
    await new Promise((done) => { recued.listen(0, '127.0.0.1', done); }); try { return await task(makeDoor({ url: `http://127.0.0.1:${recued.address().port}`, ...more }), asked); } finally { recued.closeAllConnections(); recued.close(); }
  };
  it('⛔ it says whose program it is: an AI app is listed other names, and this app would find no recipe by those', async () => {
    const ids = [...REPAIR_SHOP.people.Page].sort(), names = (answer) => answer.body.result.tools.map(({ name }) => name).filter((name) => name.startsWith('recued-workshop')).sort();
    assert.deepEqual([names(answers.list), names(answers.list_for_ai)], [ids.map((id) => `recued-workshop/${id}`), ids.map((id) => `recued-workshop_${id}`)]);
    // Who gets which is Recued's own rule, by the name the caller gives itself.
    await saying({ 'tools/list': ({ _meta }) => (/^recued-/.test(_meta?.['io.modelcontextprotocol/clientInfo']?.name) ? answers.list : answers.list_for_ai) }, async (door) => assert.deepEqual([...(await door.tools('key')).tools.keys()].sort(), ids));
  });
  it('hears from each answer how often it may ask', async () => {
    await saying({ 'tools/call': { ...answers.done, headers: { 'ratelimit-policy': '"key";q=600;w=60' } } }, async (door, asked) => {
      const tool = { name: 'p/see-cars', fields: {} }, began = performance.now(); await Promise.all(Array.from({ length: 26 }, (_, n) => door.run(`key ${n % 4}`, tool, {})));
      // The first 18 go at once. The other eight would take over four seconds at the pace of a door that does not say.
      const ms = performance.now() - began; assert.equal(asked.length, 26); assert.ok(ms > 700 && ms < 3000, `${Math.round(ms)} ms`);
      // Without asking whose program answers: on Windows that alone can take as long for so many calls.
    }, { way: new Agent() });
  });
  it('⛔ a key whose contract was ended is off, though its list is only empty; one with nothing turned on is not', async () => {
    assert.ok(answers.ended_list.body.result.tools.every((tool) => !tool.name.includes('/')), 'no recipes, and no word of why');
    await saying({ 'tools/list': answers.ended_list, 'tools/call': answers.ended }, async (door, asked) => { assert.deepEqual(await door.tools('key'), { ok: false, why: 'out' }); assert.deepEqual(asked, ['tools/list', 'tools/call']); });
    await saying({ 'tools/list': answers.ended_list, 'tools/call': answers.not_turned_on }, async (door) => { const read = await door.tools('key'); assert.deepEqual([read.ok, read.tools.size], [true, 0]); });
    const some = structuredClone(answers.ended_list); some.body.result.tools.push({ name: 'recued-workshop/see-cars', inputSchema: {} }); await saying({ 'tools/list': some }, async (door, asked) => { assert.equal((await door.tools('key')).tools.size, 1); assert.deepEqual(asked, ['tools/list'], 'asked only when it could be'); });
  });
  it('⛔ no program that may not be Recued gets a key, and the app’s window says so once', async () => {
    const heard = [], recued = createServer((req, res) => { heard.push(`${req.headers.host} ${req.headers.authorization}`); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(answers.ended_list.body)); }), lines = []; await new Promise((done) => { recued.listen(0, '127.0.0.1', done); });
    const { port } = recued.address(), ways = { stranger: makeWay(asStrangers(port)), unknown: makeWay({ platform: 'freebsd' }), ours: makeWay() }; let now = 'stranger';
    const door = makeDoor({ url: `http://localhost:${port}`, log: (one) => lines.push(one), way: { dispatch: (...all) => ways[now].dispatch(...all) } }), tool = { name: 'p/see-cars', fields: {} }, ask = async () => [await door.tools('key'), await door.run('key', tool, {}), await door.follow('key', 'ref')];
    try {
      for (const [who, says] of [['stranger', /another account on this computer answers/], ['unknown', /does not say whose program answers .*https address/]]) { now = who; for (let i = 0; i < 2; i += 1) for (const one of await ask()) assert.deepEqual(one, { ok: false, why: 'silent' }); assert.deepEqual(heard, []); assert.equal(lines.length, 1, who); assert.match(lines[0], says); assert.match(lines.pop(), new RegExp(`port ${port}, `)); }
      // Once it is Recued itself, all goes on by itself. When another one takes its place after that, the window says so anew.
      now = 'ours'; assert.equal((await door.tools('key')).ok, true); assert.deepEqual([...new Set(heard)], [`127.0.0.1:${port} Bearer key`], 'and never by a name for this computer'); assert.deepEqual(lines, []); now = 'unknown'; await door.tools('key'); assert.equal(lines.length, 1, 'also when it is what it said last');
    } finally { recued.closeAllConnections(); recued.close(); }
    now = 'ours'; lines.length = 0; await door.tools('key'); assert.deepEqual(lines, [], 'that nobody is there is no such news');
  });
  it('⛔ a key goes to Recued’s own address, and not to where that one sends on', async () => {
    let reached = 0; const far = createServer((_req, res) => { reached += 1; res.end('{}'); }), near = createServer((_req, res) => { res.writeHead(307, { location: `http://127.0.0.1:${far.address().port}/mcp` }); res.end(); }); for (const one of [far, near]) await new Promise((done) => { one.listen(0, '127.0.0.1', done); });
    try { assert.deepEqual(await makeDoor({ url: `http://127.0.0.1:${near.address().port}` }).tools('key'), { ok: false, why: 'silent' }); assert.equal(reached, 0); } finally { for (const one of [far, near]) { one.closeAllConnections(); one.close(); } }
  });
  it('⛔ no call goes out on one that Recued may be giving up at that moment', async () => {
    // A Recued that stood still for a few seconds looks at its clock before it reads the call, and ends the connection the call
    // came on (seen in a full test run, 2026-12-23). This stand-in does that to any connection that is used twice.
    const used = new WeakSet(), recued = createServer((req, res) => {
      if (used.has(req.socket)) { req.socket.destroy(); return; }
      used.add(req.socket); req.resume(); req.on('end', () => { res.setHeader('content-type', 'application/json'); res.end('{"jsonrpc":"2.0","id":1,"result":{"tools":[]}}'); });
    });
    await new Promise((done) => { recued.listen(0, '127.0.0.1', done); });
    try { const door = makeDoor({ url: `http://127.0.0.1:${recued.address().port}` }); for (const call of [1, 2, 3]) assert.equal((await door.tools('key')).ok, true, `call ${call}`); } finally { recued.closeAllConnections(); recued.close(); }
  });
});
