/** The app's two listeners, over real HTTP, with a stand-in for Recued: who may ask what, how a change reaches every screen,
 *  and what each of them says when Recued is paused or away, or a key was turned off. */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import sharp from 'sharp';
import { ANNA, BOARD, PACK, PAGE, listen, makeRecued, startWith, until } from './helpers/app.mjs';
import { CHANGED, OPENED, OWN } from '../app/server/door.mjs';
import { hashOf, makeSecrets } from '../app/server/secrets.mjs';
import { makeStandIns } from '../app/server/stand-ins.mjs';

let recued, it_is;
beforeEach(() => { recued = makeRecued(); });
afterEach(async () => { await it_is?.stop(); it_is = undefined; });
const start = async (options) => { it_is = await startWith(recued, options); return it_is; };
const linkOf = async (app, cookie, id = 'v-1') => (await app.ask(app.staff, '/api/offer', { method: 'POST', cookie, body: { layout: 'auto-repair', screen: 'quotation', does: 'link', args: { id } } })).body.url.split('/q/')[1];

describe('a person’s key', () => {
  it('stops a background send if a different person paired after the worker woke up', async () => {
    const app = await start(), cookie = await app.signIn();
    const body = { layout: 'auto-repair', recipe: 'save-line', args: { id: 'v-1', what: 'Old work' } };
    const answer = await app.ask(app.staff, '/api/run', { method: 'POST', cookie, headers: { 'x-screen': 'sync-previous' }, body });
    assert.equal(answer.status, 409);
    assert.equal(recued.calls.some((one) => one.recipe === 'save-line'), false);
  });
  it('⛔ becomes a cookie no script can read, that opens nothing at Recued and does not show the key', async () => {
    const app = await start(), reply = await app.ask(app.staff, '/api/in', { method: 'POST', body: { key: ANNA, as: 'phone' } }), cookie = reply.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly; SameSite=Strict/); assert.ok(!cookie.includes(ANNA)); assert.ok(!Buffer.from(cookie.split(';')[0].slice(5), 'base64url').toString('latin1').includes(ANNA));
    assert.ok(!reply.text.includes(ANNA));
    const me = await app.ask(app.staff, '/api/me', { cookie: cookie.split(';')[0] });
    assert.ok(!me.text.includes(ANNA)); assert.deepEqual(me.body.layouts[0].layout.screens.map((screen) => screen.id), ['cars', 'car', 'quotation']);
  });
  it('is Secure over https', async () => { const app = await start({ staff_url: 'https://shop.example' }); assert.match((await app.ask(app.staff, '/api/in', { method: 'POST', body: { key: ANNA } })).headers.get('set-cookie'), /; Secure/); });
  it('⛔ that Recued does not know signs nobody in, and a cookie somebody changed is nobody’s', async () => {
    const app = await start(), reply = await app.ask(app.staff, '/api/in', { method: 'POST', body: { key: 'a-key-that-is-not-one' } });
    assert.deepEqual(reply.body, { ok: false, why: 'key' }); assert.equal(reply.headers.get('set-cookie'), null);
    const cookie = await app.signIn(); assert.equal((await app.ask(app.staff, '/api/me', { cookie: `${cookie.slice(0, -4)}AAAA` })).status, 401);
  });
  it('⛔ turned off: the next tap is refused, and an open screen is told and closed', async () => {
    const app = await start(), cookie = await app.signIn(), screen = await listen(app.staff, cookie);
    await until(() => screen.told.some((one) => one.event === 'board'));
    recued.keys.delete(ANNA);
    const tap = await app.ask(app.staff, '/api/run', { method: 'POST', cookie, body: { layout: 'auto-repair', recipe: 'move-car', args: { id: 'v-1' } } });
    assert.equal(tap.status, 401); assert.match(tap.headers.get('set-cookie'), /shop=; Path=\/; Max-Age=0/);
    await until(() => screen.told.some((one) => one.event === 'out') && !screen.isOpen(), 'the screen was told');
  });
  it('⛔ can run only what is turned on for it, whatever the page asks', async () => {
    const app = await start(), cookie = await app.signIn(), reply = await app.ask(app.staff, '/api/run', { method: 'POST', cookie, body: { layout: 'auto-repair', recipe: 'answer-quotation', args: {} } });
    assert.deepEqual(reply.body, { ok: false, why: 'off' }); assert.ok(!recued.calls.some((call) => call.recipe === 'answer-quotation'));
  });
  it('the person’s own key makes each change, and the board is read with the board’s', async () => {
    const app = await start(), cookie = await app.signIn(); await app.ask(app.staff, '/api/run', { method: 'POST', cookie, body: { layout: 'auto-repair', recipe: 'move-car', args: { id: 'v-1', stage: 'inspected', seen: 1, nonsense: true } } });
    const [change] = recued.calls.filter((call) => call.recipe === 'move-car'); assert.equal(change.key, ANNA); assert.deepEqual(change.args, { id: 'v-1', stage: 'inspected', seen: 1 });
    const screen = await listen(app.staff, cookie); await until(() => recued.calls.some((call) => call.recipe === 'see-cars')); assert.ok(recued.calls.filter((call) => call.recipe === 'see-cars').every((call) => call.key === BOARD)); await screen.close();
  });
});

describe('the staff’s page', () => {
  it('⛔ takes no change from another site’s page', async () => {
    const app = await start(), cookie = await app.signIn(), body = { layout: 'auto-repair', recipe: 'move-car', args: { id: 'v-1' } };
    for (const headers of [{ origin: 'https://elsewhere.example', 'sec-fetch-site': 'cross-site' }, { origin: 'https://elsewhere.example' }, { 'sec-fetch-site': 'same-site' }]) assert.equal((await app.ask(app.staff, '/api/run', { method: 'POST', cookie, body, headers })).status, 403);
    assert.ok(!recued.calls.some((call) => call.recipe === 'move-car'));
  });
  it('⛔ loads nothing from anywhere else, and may not be shown inside another page', async () => {
    const app = await start(), policy = (await app.ask(app.staff, '/')).headers.get('content-security-policy');
    assert.match(policy, /default-src 'none'; script-src 'self'; style-src 'self'/); assert.match(policy, /frame-ancestors 'none'/); assert.ok(!/unsafe|https?:/.test(policy));
  });
  it('⛔ has every file that one of its pages loads, or that page stays white', async () => {
    const app = await start(), pages = [[app.staff, '/'], [app.staff, '/setup'], [app.customer, '/book']], missing = []; let count = 0;
    for (const [base, first] of pages) {
      const { text } = await app.ask(base, first), open = [...text.matchAll(/(?:src|href)="([^"]+)"/g)].map(([, path]) => new URL(path, `${base}${first}`).pathname), seen = new Set(open);
      while (open.length > 0) {
        const path = open.pop(), got = await app.ask(base, path); count += 1; if (got.status !== 200) { missing.push(`${first} loads ${path}`); continue; }
        if (path.endsWith('.js')) for (const [, from] of got.text.matchAll(/^(?:import|export) [^;]*?from '(\.[^']+)';/gm)) { const next = new URL(from, `${base}${path}`).pathname; if (!seen.has(next)) { seen.add(next); open.push(next); } }
      }
    }
    assert.deepEqual(missing, []); assert.ok(count > 40, `${count} files were looked at`);
  });
  it('gives out only its own files', async () => { const app = await start(); for (const path of ['/server/config.mjs', '/../server/config.mjs', '/%2e%2e/package.json', '/customer.html', '/api', '/nothing']) assert.equal((await app.ask(app.staff, path)).status, 404, path); });
  it('names its files as one build in the service worker', async () => { const app = await start(), { text } = await app.ask(app.staff, '/sw.js'); assert.ok(!/__(BUILD|FILES)__/.test(text)); assert.match(text, /"\/app\.js"/); assert.ok(!/customer|setup/.test(/\[.*?\]/.exec(text)[0])); });
});

describe('where nobody is signed in', () => {
  it('has the shop’s words and look, and nothing else of the shop’s', async () => {
    recued.layouts = [{ id: 'auto-repair', changes: JSON.stringify({ words: { start: 'Empezar' }, look: { accent: '#0b5fa5' } }) }]; const app = await start(), { status, body } = await app.ask(app.staff, '/api/look');
    assert.equal(status, 200); assert.deepEqual(Object.keys(body).sort(), ['look', 'ok', 'words']); assert.equal(body.words.start, 'Empezar'); assert.equal(body.look.accent, '#0b5fa5');
  });
  const code = async (app, headers) => (await app.ask(app.staff, '/api/qr', { method: 'POST', body: { key: ANNA, as: 'desk' }, headers })).body;
  it('the code for a device says whether its key can put a person on the shop’s list', async () => { const app = await start(); assert.equal((await code(app)).names, false); recued.keys.get(ANNA).push('set-up-shop-phone'); assert.equal((await code(app)).names, true); });
  it('⛔ it holds a stand-in and never the key. That signs in every device that shows it in time, and later it is not even asked about', async () => {
    let now = Date.now(); const app = await start({ standIns: makeStandIns({ now: () => now }) }), said = await code(app), standIn = new URLSearchParams(new URL(said.link).hash.slice(1)).get('in'), asked = [], { tools } = recued.door; recued.door.tools = (key, ...more) => { if (key !== BOARD) asked.push(key); return tools(key, ...more); };
    assert.match(said.link, /#in=s\.[\w-]{32}&as=desk$/); assert.ok(!JSON.stringify(said).includes(ANNA)); const enter = async () => (await app.ask(app.staff, '/api/in', { method: 'POST', body: { key: standIn, as: 'desk' } })), me = async (cookie) => (await app.ask(app.staff, '/api/me', { cookie })).body.id;
    for (const phone of [1, 2]) { const reply = await enter(); assert.equal(reply.body.ok, true, `phone ${phone}`); assert.equal(await me(reply.headers.get('set-cookie').split(';')[0]), await me(await app.signIn(ANNA))); } assert.ok(asked.length > 0);
    now += 15 * 60_000; asked.length = 0; const late = await enter(); assert.deepEqual([late.body, late.headers.get('set-cookie'), asked], [{ ok: false, why: 'key' }, null, []]); assert.equal((await app.ask(app.staff, '/api/in', { method: 'POST', body: { key: 7 } })).body.why, 'key');
  });
  it('⛔ a key is typed only where nobody can read along: on this computer or over https', async () => { const app = await start(), from = (origin) => ({ origin, 'x-forwarded-host': new URL(origin).host }); assert.deepEqual(await code(app, from('http://192.168.1.5:8790')), { ok: false, why: 'not_private' }); assert.equal((await code(app, from('https://staff.example'))).ok, true); });
});

describe('a picture that Recued or the owner refuses', () => {
  it('⛔ leaves no file here, and the phone hears so; one the owner agrees to stays', async () => {
    const app = await start(), cookie = await app.signIn(), photo = new Uint8Array(await sharp({ create: { width: 40, height: 30, channels: 3, background: '#c33' } }).jpeg().toBuffer());
    const note = async (id) => (await app.ask(app.staff, `/api/picture/${id}`, { method: 'POST', cookie, body: { layout: 'auto-repair', thing: 'v-1', parts: 1 } })).body;
    const send = async (id) => { await app.ask(app.staff, `/api/picture/${id}/0`, { method: 'PUT', cookie, body: photo }); return note(id); }, files = () => readdirSync(join(app.folder, 'pictures', 'auto-repair')).sort();
    const asked = { ok: false, asked: true, ref: 'r' }; let owner = asked; recued.door.follow = async () => owner; recued.answers['add-car-picture'] = () => ({ outcome: asked });
    assert.equal((await send('picture-0001')).asked, true); assert.equal((await note('picture-0001')).asked, true); assert.deepEqual(files(), ['picture-0001.jpg', 'picture-0001.small.jpg']);
    owner = { ok: false, why: 'no' }; assert.deepEqual(await note('picture-0001'), { ok: false, why: 'no', gone: true }); assert.deepEqual(files(), []);
    owner = asked; await send('picture-0002'); owner = { ok: true, answer: { done: true, revision: 0 } }; assert.equal((await note('picture-0002')).ok, true); assert.equal(files().length, 2);
    recued.answers['add-car-picture'] = () => ({ outcome: { ok: false, why: 'said', say: 'It has left.' } }); assert.deepEqual(await send('picture-0003'), { ok: false, why: 'said', say: 'It has left.', gone: true }); assert.equal(files().length, 2);
    // One that is recorded already is not taken away because the same note comes again.
    assert.deepEqual(await note('picture-0002'), { ok: false, why: 'said', say: 'It has left.' }); assert.equal(files().length, 2);
  });
});

describe('behind a proxy', () => {
  it('⛔ the staff’s door gives nobody from the internet an answer, whatever somebody has led there, and the customers’ door does', async () => {
    const app = await start(), asks = (base, named, path = '/') => app.ask(base, path, { headers: named ? { 'x-forwarded-for': named } : {} }).then(({ status }) => status, () => 'no answer');
    for (const path of ['/', '/api/me', '/setup', '/api/setup', '/here?n=0123456789abcdef']) assert.equal(await asks(app.staff, '203.0.113.7', path), 'no answer', path); assert.equal(await asks(app.staff, '192.168.1.9, 203.0.113.7'), 'no answer');
    for (const named of [undefined, '192.168.1.9', '100.100.20.3']) assert.equal(await asks(app.staff, named), 200, named); assert.equal(await asks(app.customer, '203.0.113.7', '/customer.js'), 200);
  });
  it('⛔ both doors keep a connection longer than the proxy does, so none is ended with a tap on it', async () => {
    const app = await start(), kept = async (base, path) => Number(/timeout=(\d+)/.exec((await app.ask(base, path)).headers.get('keep-alive') ?? '')?.[1] ?? 0);
    assert.ok(await kept(app.staff, '/') > 120); assert.ok(await kept(app.customer, '/customer.js') > 120); // Caddy lets go of one after two minutes
  });
});

describe('every screen, after a change', () => {
  it('has the board at once, and the others who have that thing open are told to read it', async () => {
    const app = await start({ seconds: { board: 60, layouts: 60, keys: 60 } }), cookie = await app.signIn(), mine = await listen(app.staff, cookie, 'screen-a'), other = await listen(app.staff, cookie, 'screen-b');
    await until(() => mine.told.some((one) => one.event === 'board') && other.told.some((one) => one.event === 'board'));
    recued.answers['move-car'] = ({ stage }) => { recued.rows = [{ ...recued.rows[0], stage, revision: 2 }]; return { done: true, id: 'v-1' }; };
    await app.ask(app.staff, '/api/run', { method: 'POST', cookie, headers: { 'x-screen': 'screen-a' }, body: { layout: 'auto-repair', recipe: 'move-car', args: { id: 'v-1', stage: 'ready' } } });
    for (const screen of [mine, other]) await until(() => screen.told.filter((one) => one.event === 'board').at(-1).data.data.rows[0].stage === 'ready', 'the new board');
    await until(() => other.told.some((one) => one.event === 'thing' && one.data.id === 'v-1')); assert.ok(!mine.told.some((one) => one.event === 'thing'));
    await mine.close(); await other.close();
  });
  it('⛔ a board that changes seldom is read at once after a change to its own things, and a little later after others: one key has only so many calls', async () => {
    recued.keys.get(ANNA).push('see-who-to-contact', 'see-message', 'note-contact'); recued.keys.get(BOARD).push('see-who-to-contact'); let rows = [{ id: 'ready.v-1', stage: 'ready', revision: 1, todo: true }]; recued.answers['see-who-to-contact'] = () => ({ rows });
    const app = await start({ seconds: { board: 0.2, layouts: 60, keys: 60 } }), cookie = await app.signIn(), screen = await listen(app.staff, cookie, 'screen-a'), reads = () => recued.calls.filter((one) => one.recipe === 'see-who-to-contact').length;
    const run = (recipe, args) => app.ask(app.staff, '/api/run', { method: 'POST', cookie, body: { layout: 'auto-repair', recipe, args } }), told = () => screen.told.filter((one) => one.event === 'board' && one.data.recipe === 'see-who-to-contact');
    await until(() => told().length === 1); assert.equal(reads(), 1);
    for (let i = 0; i < 5; i += 1) await run('save-line', { id: 'v-1', what: 'Brakes' }); assert.equal(reads(), 1, 'five changes to a car read it no more');
    rows = [{ ...rows[0], revision: 2 }]; await until(() => told().length === 2, 'the change a little later', 2000); assert.equal(reads(), 2);
    rows = [{ ...rows[0], todo: false, revision: 3 }]; const at = Date.now(); await run('note-contact', { id: 'ready.v-1', how: 'call' }); await until(() => told().length === 3, 'its own change'); assert.ok(Date.now() - at < 150, `${Date.now() - at} ms`);
    await screen.close();
  });
  it('⛔ while people ask a lot, the app leaves its own readings for later, and a change is on every screen all the same', async () => {
    const app = await start({ seconds: { board: 0.05, layouts: 60, keys: 60 } }), cookie = await app.signIn(), screen = await listen(app.staff, cookie, 'screen-a'), reads = () => recued.calls.filter((one) => one.recipe === 'see-cars').map((one) => one.rank);
    await until(() => reads().length >= 3, 'its own readings'); assert.deepEqual(reads().slice(0, 2), [OPENED, OWN], 'the first is for whoever opened the page');
    recued.room = false; await new Promise((done) => setTimeout(done, 100)); recued.calls.length = 0; await new Promise((done) => setTimeout(done, 300)); assert.deepEqual(reads(), []);
    recued.answers['move-car'] = ({ stage }) => { recued.rows = [{ ...recued.rows[0], stage, revision: 2 }]; return { done: true, id: 'v-1' }; };
    await app.ask(app.staff, '/api/run', { method: 'POST', cookie, body: { layout: 'auto-repair', recipe: 'move-car', args: { id: 'v-1', stage: 'ready' } } });
    await until(() => screen.told.filter((one) => one.event === 'board').at(-1).data.data.rows[0].stage === 'ready', 'the new board'); assert.deepEqual(reads(), [CHANGED]);
    recued.room = true; await until(() => reads().length >= 3, 'its own readings again'); await screen.close();
  });
  it('⛔ a change made while a board is being read is read after it, and before what the app reads by itself', async () => {
    const app = await start({ seconds: { board: 60, layouts: 60, keys: 60 } }), cookie = await app.signIn(), waits = []; recued.answers['see-cars'] = () => new Promise((done) => { waits.push(() => done({ rows: recued.rows })); });
    const screen = await listen(app.staff, cookie, 'screen-a'), reads = () => recued.calls.filter((one) => one.recipe === 'see-cars').map((one) => one.rank); await until(() => waits.length === 1);
    await app.ask(app.staff, '/api/run', { method: 'POST', cookie, body: { layout: 'auto-repair', recipe: 'move-car', args: { id: 'v-1', stage: 'ready' } } }); assert.deepEqual(reads(), [OPENED], 'one at a time');
    waits[0](); await until(() => waits.length === 2); assert.deepEqual(reads(), [OPENED, CHANGED]); waits[1](); await screen.close();
  });
  it('reads one board for all of them', async () => {
    const app = await start({ seconds: { board: 0.1, layouts: 60, keys: 60 } }), cookie = await app.signIn(), screens = await Promise.all(Array.from({ length: 10 }, () => listen(app.staff, cookie)));
    recued.calls.length = 0; await new Promise((done) => setTimeout(done, 550));
    assert.ok(recued.calls.filter((call) => call.recipe === 'see-cars').length <= 7, 'ten screens cost no more than one'); for (const screen of screens) await screen.close();
  });
  it('someone else changed the same row in that instant: it is asked once more, so the person reads who was first', async () => {
    const app = await start(), cookie = await app.signIn(); let calls = 0;
    recued.answers['move-car'] = () => (++calls === 1 ? { outcome: { ok: false, why: 'moved' } } : { done: false, why: 'first', who: 'Ben' });
    const { body } = await app.ask(app.staff, '/api/run', { method: 'POST', cookie, body: { layout: 'auto-repair', recipe: 'move-car', args: { id: 'v-1' } } });
    assert.equal(body.answer.who, 'Ben'); assert.equal(calls, 2);
  });
});

describe('Recued is paused, or away', () => {
  it('says so to every screen, keeps what they had, and says when it is back', async () => {
    const app = await start(), cookie = await app.signIn(), screen = await listen(app.staff, cookie); await until(() => screen.told.some((one) => one.event === 'board'));
    const states = () => screen.told.filter((one) => one.event === 'state').map((one) => one.data.recued);
    recued.state = 'paused'; await until(() => states().at(-1) === 'paused', 'paused');
    const me = await app.ask(app.staff, '/api/me', { cookie }); assert.equal(me.body.state.recued, 'paused'); assert.ok(me.body.layouts[0].layout.screens.length > 0, 'the screens stay');
    recued.state = 'silent'; await until(() => states().at(-1) === 'silent', 'silent');
    recued.state = 'ok'; await until(() => states().at(-1) === 'ok', 'back'); await screen.close();
  });
  it('⛔ started while Recued is paused, it opens with the layouts it had and does not say all is well', async () => {
    const first = await start(); await until(() => first.app.shop.layouts().size === 1); const { folder } = first; await first.stop({ keep: true });
    recued.state = 'paused'; const again = await start({ folder });
    assert.equal(again.app.shop.status().recued, 'paused'); assert.equal(again.app.shop.layouts().get('auto-repair').layout.name, PACK.name);
  });
  it('the board’s own key was turned off', async () => { recued.keys.delete(BOARD); const app = await start(); assert.equal(app.app.shop.status().recued, 'board_key_off'); });
});

describe('a layout from Recued', () => {
  it('published changes are on every screen, and a draft is on none until then', async () => {
    const app = await start(), cookie = await app.signIn(), screen = await listen(app.staff, cookie);
    const name = async () => (await app.ask(app.staff, '/api/me', { cookie })).body.layouts[0].layout.name;
    recued.layouts = [{ id: 'auto-repair', changes: null, draft: JSON.stringify({ name: 'Harbour Bikes' }), note: 'A name', revision: 1 }];
    const draft = (await app.ask(app.staff, '/api/draft', { cookie })).body; assert.equal(draft.layout.name, 'Harbour Bikes'); assert.deepEqual(draft.drafts[0].problems, []); assert.equal(await name(), 'Auto repair');
    recued.layouts = [{ id: 'auto-repair', changes: JSON.stringify({ name: 'Harbour Bikes' }), draft: null, revision: 2 }];
    await until(() => screen.told.some((one) => one.event === 'changed')); assert.equal(await name(), 'Harbour Bikes'); await screen.close();
  });
  it('⛔ published and not usable: every screen keeps the one before, and the preview says why', async () => {
    const app = await start(), cookie = await app.signIn();
    recued.layouts = [{ id: 'auto-repair', changes: JSON.stringify({ stages: [{ id: 'washing', name: 'Washing' }] }), draft: null, revision: 1 }];
    await until(() => app.app.shop.drafts().length > 0);
    assert.equal((await app.ask(app.staff, '/api/me', { cookie })).body.layouts[0].layout.stages.length, PACK.stages.length);
    const { drafts } = (await app.ask(app.staff, '/api/draft', { cookie })).body; assert.equal(drafts[0].published, true); assert.match(drafts[0].problems[0], /comes after/);
  });
  it('⛔ of an industry that no pack has a layout for: the first draft can be looked at, and nobody works with it before it is published', async () => {
    const app = await start(), cookie = await app.signIn(), names = async () => (await app.ask(app.staff, '/api/me', { cookie })).body.layouts.map((one) => one.layout.name), look = async () => (await app.ask(app.staff, '/api/draft', { cookie })).body;
    const whole = { layout: 1, name: 'Harbour Bikes', screens: [{ id: 'bikes', name: 'Bikes', block: 'board', on: ['desk', 'phone'], from: 'see-cars' }] };
    recued.layouts = [{ id: 'bikes', changes: null, draft: JSON.stringify(whole), note: 'From an AI', revision: 1 }];
    const drawn = await look(); assert.deepEqual(drawn.drafts, [{ id: 'bikes', note: 'From an AI', problems: [] }]); assert.equal(drawn.layout.name, 'Harbour Bikes'); assert.deepEqual(await names(), ['Auto repair']);
    // Changes, where there is nothing to change, and a recipe the shop does not have.
    recued.layouts = [{ id: 'bikes', changes: null, draft: JSON.stringify({ name: 'Harbour Bikes' }), revision: 2 }]; assert.equal((await look()).drafts[0].problems.length, 1);
    recued.layouts = [{ id: 'bikes', changes: null, draft: JSON.stringify({ ...whole, screens: [{ ...whole.screens[0], from: 'see-bikes' }] }), revision: 3 }]; assert.match((await look()).drafts[0].problems.join(), /see-bikes/);
    // Published without a look at it, and not usable: there is nothing to keep on the screens, and the preview says why. The app says it once.
    recued.layouts = [{ id: 'bikes', changes: JSON.stringify({ name: 'Harbour Bikes' }), draft: null, revision: 4 }]; for (const time of [1, 2]) assert.equal((await look()).drafts[0].published, true, String(time)); assert.deepEqual(await names(), ['Auto repair']); assert.equal(app.lines.filter((line) => /"bikes" cannot be used/.test(line)).length, 1);
    recued.layouts = [{ id: 'bikes', changes: JSON.stringify(whole), draft: null, revision: 5 }]; await until(() => app.app.shop.layouts().size === 2); assert.deepEqual(await names(), ['Auto repair', 'Harbour Bikes']); assert.deepEqual((await look()).drafts, []);
  });
  it('one that is broken does not stop the app', async () => { recued.answers['auto-repair-layout'] = () => ({ layout: 1, name: 'x', screens: [null] }); const app = await start(); assert.equal(app.app.shop.status().recued, 'ok'); assert.ok(app.lines.some((line) => /cannot be used/.test(line))); });
});

describe('a paper, such as the shop’s own bill', () => {
  const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(2000, 65), Buffer.from('\n%%EOF')]);
  const shop = async (...recipes) => {
    recued.keys.get(ANNA).push(...recipes); const app = await start(), cookie = await app.signIn(), post = async (path, body) => (await app.ask(app.staff, path, { method: 'POST', cookie, body })).body, files = () => readdirSync(join(app.folder, 'pictures', 'auto-repair')).sort();
    return { app, cookie, post, files, run: (recipe, args, more) => post('/api/run', { layout: 'auto-repair', recipe, args: { id: 'v-1', ...args }, ...more }), send: async (id, of, more = {}) => { await app.ask(app.staff, `/api/picture/${id}/0`, { method: 'PUT', cookie, body: new Uint8Array(PDF) }); return post(`/api/picture/${id}`, { layout: 'auto-repair', thing: 'v-1', parts: 1, of, ...more }); } };
  };
  it('⛔ can be a PDF, which is kept and opened as one; no other picture can', async () => {
    const { app, cookie, send, files } = await shop(); assert.equal((await send('picture-0001', 'invoice', { shown: false })).ok, true); const { args } = recued.calls.find((call) => call.recipe === 'add-car-picture'); assert.deepEqual([args.kind, args.of, args.file, args.shown], ['pdf', 'invoice', 'auto-repair/picture-0001.pdf', false]);
    const got = await app.ask(app.staff, '/p/auto-repair/picture-0001', { cookie }); assert.deepEqual([got.status, got.headers.get('content-type'), got.headers.get('x-content-type-options')], [200, 'application/pdf', 'nosniff']); assert.equal((await app.ask(app.staff, '/p/auto-repair/picture-0001')).status, 401);
    for (const of of ['', 'reception', 'inspection/Leaks', 'constructor']) assert.deepEqual(await send('picture-0002', of), { ok: false, why: 'picture', reason: 'picture_unknown' }, of); assert.deepEqual(files(), ['picture-0001.pdf']);
  });
  it('⛔ taken off, its pages go with it, and no others: also when the owner says yes only later', async () => {
    const { send, files, run, post } = await shop('save-own-invoice', 'change-car-picture'), all = ['picture-0001', 'picture-0002', 'picture-0003', 'picture-0004']; for (const id of all) await send(id, 'invoice'); const left = () => files().map((name) => name.slice(8, 12));
    let gone = { done: true, gone: ['picture-0001', '../picture-0002', 7] }; recued.answers['save-own-invoice'] = () => gone; await run('save-own-invoice', { remove: true }); assert.deepEqual(left(), ['0002', '0003', '0004']);
    // Only the recipe that changes pictures may say it of the one it was called with. A reading takes nothing away.
    gone = { done: true, gone: true }; await run('save-own-invoice', { picture: 'picture-0002' }); gone = { gone: ['picture-0002'] }; await run('save-own-invoice', {}, { reads: true }); assert.equal(left().length, 3);
    recued.answers['change-car-picture'] = () => ({ done: true, gone: true }); await run('change-car-picture', { picture: 'picture-0002', remove: true }); assert.deepEqual(left(), ['0003', '0004']);
    let owner = { ok: false, asked: true, ref: 'r' }; recued.door.follow = async () => owner; for (const recipe of ['change-car-picture', 'save-own-invoice']) recued.answers[recipe] = () => ({ outcome: owner });
    await run('change-car-picture', { picture: 'picture-0003', remove: true }); assert.equal((await post('/api/follow', { ref: 'r' })).asked, true); assert.equal(left().length, 2); owner = { ok: true, answer: { done: true, gone: true } }; await post('/api/follow', { ref: 'r' }); assert.deepEqual(left(), ['0004']);
    owner = { ok: false, asked: true, ref: 'r' }; await run('save-own-invoice', { remove: true }); owner = { ok: false, why: 'no' }; await post('/api/follow', { ref: 'r' }); assert.deepEqual(left(), ['0004']);
    owner = { ok: false, asked: true, ref: 'r' }; await run('save-own-invoice', { remove: true }); owner = { ok: true, answer: { done: true, gone: ['picture-0004'] } }; await post('/api/follow', { ref: 'r' }); assert.deepEqual(left(), []);
  });
  it('⛔ is on the customer’s page under the shop’s own heading: its pages open there, and what was taken back does not a moment later', async () => {
    recued.layouts = [{ id: 'auto-repair', changes: JSON.stringify({ pictures: { papers: { invoice: 'Factura (copia)' } } }) }]; const real = Date.now; let ahead = 0; Date.now = () => real() + ahead;
    try {
      const { app, cookie, send } = await shop(); await send('picture-0002', 'invoice'); await send('picture-0003', 'invoice'); const link = await linkOf(app, cookie), page = async () => (await app.ask(app.customer, `/q/${link}/offer`)).body.offer, open = (id) => app.ask(app.customer, `/q/${link}/p/${id}`), whole = recued.offer;
      assert.equal((await page()).papers, undefined); recued.offer = { ...whole, papers: [{ of: 'invoice', number: 'A/7 ñ', total: '170.0000', currency: 'EUR', files: [{ id: 'picture-0002', kind: 'pdf', caption: '' }] }] };
      const [paper] = (await page()).papers; assert.deepEqual([paper.name, paper.number, paper.files.length], ['Factura (copia)', 'A/7 ñ', 1]); const got = await open('picture-0002'); assert.deepEqual([got.status, got.headers.get('content-type'), got.headers.get('x-robots-tag')], [200, 'application/pdf', 'noindex, nofollow']);
      const name = got.headers.get('content-disposition'); assert.match(name, /^inline; filename\*=UTF-8''[\w%.~-]+$/); assert.equal(decodeURIComponent(name.split("''")[1]), 'Factura (copia) A-7 ñ.pdf'); assert.equal((await open('picture-0003')).status, 404);
      // The shop hid it, or the car it stands by was the wrong one. Whoever had the page open does not get it from there for long.
      recued.offer = { ...whole, papers: [] }; ahead = 20_000; assert.equal((await open('picture-0002')).status, 404); recued.offer = { ...whole, papers: null }; assert.equal((await page()).papers, undefined);
    } finally { Date.now = real; }
  });
  it('⛔ goes to Recued for an email, under the shop’s own name for it, and to nobody who does not show what the setup gave Recued', async () => {
    recued.layouts = [{ id: 'auto-repair', changes: JSON.stringify({ pictures: { papers: { invoice: 'Factura' } } }) }]; const { app, cookie, send } = await shop(); await send('picture-0001', 'invoice');
    const token = makeSecrets(app.config.secret).forRecued, from = (path, shown = `Bearer ${token}`, more = {}) => app.ask(app.staff, `/recued${path}`, { ...more, headers: shown === null ? {} : { authorization: shown } }), PAGE_1 = '/auto-repair/picture-0001?of=invoice', nameOf = (got) => decodeURIComponent(got.headers.get('content-disposition').split("''")[1]);
    assert.deepEqual([(await from('')).status, (await from('')).body], [200, { ok: true }]); const got = await from(`${PAGE_1}&name=${encodeURIComponent('A/7: ñ')}`);
    assert.deepEqual([got.status, got.headers.get('content-type'), got.headers.get('cache-control'), got.text, nameOf(got), nameOf(await from(PAGE_1))], [200, 'application/pdf', 'no-store', PDF.toString('utf8'), 'Factura A-7- ñ.pdf', 'Factura.pdf']);
    // A reason is a `message`, since that is what Recued hands on to the person who pressed the button.
    for (const [shown, more] of [[null], [''], ['Bearer '], [`Bearer ${ANNA}`], [`Bearer ${token}x`], [token], [null, { cookie }]]) for (const path of ['', PAGE_1]) { const { status, body } = await from(path, shown, more); assert.equal(status, 400, String(shown)); assert.match(body.message, /^Recued could not get the files from this app/); }
    for (const path of ['/auto-repair/picture-0009?of=invoice', '/auto-repair/picture-0001', '/auto-repair/picture-0001?of=reception', '/auto-repair/picture-0001?of=constructor', '/auto-repair?of=invoice', '/another/picture-0001?of=invoice', '/auto-repair/..%2f..%2fconfig.json?of=invoice']) { const { status, body } = await from(path); assert.equal(status, 404, path); assert.match(body.message, /not on the shop’s computer any more/); }
    assert.equal((await from('', `Bearer ${token}`, { method: 'POST', body: {} })).status, 404); assert.equal((await app.ask(app.customer, '/recued', { headers: { authorization: `Bearer ${token}` } })).status, 404, 'and none of it is open to the internet');
  });
});

describe('a message to a customer', () => {
  const linksOf = async (app, key = ANNA) => (await app.ask(app.staff, '/api/offer', { method: 'POST', cookie: await app.signIn(key), body: { layout: 'auto-repair', screen: 'message', does: 'link', args: { id: 'v-1' } } }));
  const may = (...more) => { recued.keys.get(ANNA).push('see-message', 'note-contact', ...more); };
  it('gets the link of what it is about, and the page where anybody books', async () => {
    may(); const app = await start(), address = 'https://shop.example:8443/reception/shop-2'; app.config.customer_url = address;
    const { body } = await linksOf(app); assert.equal(body.book, `${address}/book`); assert.equal(body.url, `${address}/q/${await linkOf(app, await app.signIn())}`);
  });
  it('⛔ has no link to give for whoever cannot see such messages, nor to a page that has no address', async () => {
    const app = await start(); assert.equal((await linksOf(app)).status, 404); may(); app.app.shop.recheck?.(); await app.stop();
    it_is = await startWith(recued, {}); it_is.config.customer_url = ''; assert.deepEqual((await linksOf(it_is)).body, { ok: true, none: true });
  });
  it('names no page to book where the layout has none', async () => {
    may(); recued.layouts = [{ id: 'auto-repair', changes: JSON.stringify({ screens: [{ id: 'booking-page', hide: true }] }), draft: null, revision: 1 }];
    const app = await start(); assert.equal((await linksOf(app)).body.book, undefined);
  });
});
describe('the customer’s page', () => {
  it('⛔ is all that listener has: none of the staff’s pages, files or calls', async () => {
    const app = await start(), cookie = await app.signIn();
    for (const path of ['/index.html', '/app.js', '/setup', '/setup.html', '/sw.js', '/api/look', '/api/me', '/api/live', '/api/draft', '/p/auto-repair/picture-0001', '/layout.md']) assert.equal((await app.ask(app.customer, path, { cookie })).status, 404, path);
    for (const path of ['/api/in', '/api/run', '/api/qr', '/api/offer']) assert.equal((await app.ask(app.customer, path, { method: 'POST', cookie, body: {} })).status, 404, path);
  });
  it('opens an offer by its link with the page’s own key, and gives Recued only the link’s hash', async () => {
    const app = await start(), link = await linkOf(app, await app.signIn()); assert.match(link, /^[\w-]{43}$/); recued.calls.length = 0;
    const reply = await app.ask(app.customer, `/q/${link}/offer`); assert.equal(reply.body.offer.title, 'A car'); assert.equal(reply.headers.get('x-robots-tag'), 'noindex, nofollow'); assert.equal(reply.headers.get('cache-control'), 'no-store');
    const [call] = recued.calls.filter((one) => one.recipe === 'see-my-visit'); assert.equal(call.key, PAGE); assert.deepEqual(call.args, { link: hashOf(link) }); assert.ok(!JSON.stringify(recued.calls).includes(link));
  });
  it('⛔ a guessed link, or a real one with a letter changed, never reaches Recued', async () => {
    const app = await start(), link = await linkOf(app, await app.signIn()); recued.calls.length = 0;
    for (const guess of ['x'.repeat(43), `${link.slice(0, 5)}${link[5] === 'A' ? 'B' : 'A'}${link.slice(6)}`, `${link.slice(0, -1)}${link.at(-1) === 'A' ? 'B' : 'A'}`, link.slice(0, 32), '..', '%00']) assert.equal((await app.ask(app.customer, `/q/${guess}/offer`)).status, 404, guess);
    assert.ok(!recued.calls.some((call) => call.recipe === 'see-my-visit'));
  });
  it('a link that opens nothing, and Recued away, are told in the shop’s words and look', async () => {
    recued.layouts = [{ id: 'auto-repair', changes: JSON.stringify({ words: { offer_later: 'Ahora no' }, look: { accent: '#0b5fa5' } }) }];
    const app = await start(), link = await linkOf(app, await app.signIn()), open = async (one) => { const { ok, why, words, look } = (await app.ask(app.customer, `/q/${one}/offer`)).body; return [ok, why, words?.offer_later, look?.accent]; }, own = ['Ahora no', '#0b5fa5'];
    assert.deepEqual(await open('x'.repeat(43)), [false, 'link', ...own]);
    recued.answers['see-my-visit'] = () => ({ outcome: { ok: false, why: 'said', say: 'This link opens nothing.' } }); assert.deepEqual(await open(link), [false, 'link', ...own]);
    recued.answers['see-my-visit'] = () => ({ outcome: { ok: false, why: 'silent' } }); assert.deepEqual(await open(link), [false, 'silent', ...own]);
    recued.keys.delete(PAGE); await until(async () => (await open(link))[1] === 'refused'); assert.deepEqual(await open(link), [false, 'refused', ...own]);
  });
  it('takes the answer and the question, and nothing else that is sent along', async () => {
    const app = await start(), link = await linkOf(app, await app.signIn()); recued.calls.length = 0;
    await app.ask(app.customer, `/q/${link}/answer`, { method: 'POST', body: { offer: 'q-1', yes: true, chosen: ['a'], total: '10.00', link: 'another', recipe: 'move-car' } });
    assert.deepEqual(recued.calls.find((call) => call.recipe === 'answer-quotation').args, { link: hashOf(link), offer: 'q-1', yes: true, chosen: ['a'], total: '10.00' });
    // A question is as long as the shop keeps it, and the page knows how long that is. A longer one is not cut off unseen.
    const question = (length) => app.ask(app.customer, `/q/${link}/ask`, { method: 'POST', body: { offer: 'q-1', question: 'x'.repeat(length) } }), asked = () => recued.calls.filter((call) => call.recipe === 'ask-the-shop').map((call) => call.args.question.length), { asks } = (await app.ask(app.customer, `/q/${link}/offer`)).body;
    assert.equal((await question(asks)).status, 200); assert.equal((await question(asks + 1)).status, 400); assert.deepEqual(asked(), [500]);
    assert.equal((await app.ask(app.customer, `/q/${link}/answer`, { method: 'POST', body: {}, headers: { origin: 'https://elsewhere.example', 'sec-fetch-site': 'cross-site' } })).status, 403);
  });
  it('⛔ shows only the pictures in the version that was sent', async () => { const app = await start(), link = await linkOf(app, await app.signIn()); const reply = await app.ask(app.customer, `/q/${link}/p/picture-0002`); assert.equal(reply.status, 404); assert.deepEqual(reply.body, { why: 'gone' }); });
  it('⛔ answers one link only so many times a minute', async () => { const app = await start(), link = await linkOf(app, await app.signIn()); let status = 200, count = 0; while (status === 200 && count < 100) { status = (await app.ask(app.customer, `/q/${link}/offer`)).status; count += 1; } assert.deepEqual([status, count], [429, 61]); });
  it('⛔ does not tell a customer that a key was turned off, or the ref of a run that waits', async () => {
    const app = await start(), link = await linkOf(app, await app.signIn());
    recued.answers['answer-quotation'] = () => ({ outcome: { ok: false, asked: true, ref: 'secret-ref' } }); assert.deepEqual((await app.ask(app.customer, `/q/${link}/answer`, { method: 'POST', body: {} })).body, { ok: false, asked: true });
    recued.keys.delete(PAGE); await until(async () => (await app.ask(app.customer, `/q/${link}/offer`)).body.why === 'refused', 'the page said so');
  });
  it('⛔ an answer that waits for the owner is shown as given to whoever opens the link, is not asked for twice, and its end is told once', async () => {
    const app = await start(), link = await linkOf(app, await app.signIn()), look = async () => { const { held, said, offer } = (await app.ask(app.customer, `/q/${link}/offer`)).body; return { held, said, offer: offer.offer }; }, yes = (offer = 'q-1') => app.ask(app.customer, `/q/${link}/answer`, { method: 'POST', body: { offer, yes: true, chosen: ['a'], total: '10.00' } });
    let owner = { ok: false, asked: true, ref: 'r' }; recued.door.follow = async (key, ref) => { assert.deepEqual([key, ref], [PAGE, 'r']); return owner; }; recued.answers['answer-quotation'] = () => ({ outcome: { ok: false, asked: true, ref: 'r' } }); const answers = () => recued.calls.filter((one) => one.recipe === 'answer-quotation').length;
    recued.calls.length = 0; await yes(); assert.deepEqual(await look(), { held: { yes: true, chosen: ['a'] }, said: undefined, offer: 'q-1' }); assert.deepEqual((await yes()).body, { ok: false, asked: true }); assert.equal(answers(), 1);
    // Given again just after it was settled, it is told what came of it, and the owner is not asked again.
    owner = { ok: true, answer: { done: true, say: 'Thank you.' } }; assert.deepEqual((await yes()).body, { ok: true, answer: { done: true, say: 'Thank you.' } }); assert.equal(answers(), 1); owner = { ok: false, asked: true, ref: 'r' }; await yes(); assert.equal(answers(), 2);
    // Recued is paused for a moment: nothing is settled by that.
    owner = { ok: false, why: 'paused' }; assert.notEqual((await look()).held, undefined);
    owner = { ok: true, answer: { done: false, why: 'price', say: 'The price has changed.' } }; assert.deepEqual(await look(), { held: undefined, said: { of: 'answer', done: false, why: 'price', say: 'The price has changed.' }, offer: 'q-1' }); assert.deepEqual(await look(), { held: undefined, said: undefined, offer: 'q-1' });
    // The owner says no to the next one, and to the third the shop had sent a new version meanwhile.
    owner = { ok: false, asked: true, ref: 'r' }; await yes(); owner = { ok: false, why: 'no' }; assert.deepEqual((await look()).said, { of: 'answer', done: false }); assert.equal(answers(), 3);
    owner = { ok: false, asked: true, ref: 'r' }; await yes(); recued.offer.offer = 'q-2'; assert.equal((await look()).held, undefined); await yes('q-2'); assert.equal(answers(), 5); assert.notEqual((await look()).held, undefined); recued.offer.offer = 'q-1';
  });
});

describe('the log', () => {
  it('⛔ never has a link or a key in it, even when something breaks', async () => {
    const app = await start(), cookie = await app.signIn(), link = await linkOf(app, cookie);
    recued.answers['see-my-visit'] = () => { throw new Error('broken'); }; assert.equal((await app.ask(app.customer, `/q/${link}/offer`)).status, 500);
    assert.ok(app.lines.some((line) => line.includes('/q/…/offer'))); for (const secret of [link, ANNA, BOARD, PAGE]) assert.ok(!app.lines.join('\n').includes(secret));
  });
});
