/** A shop to try the app against. It starts Recued from its source, with this repository's packs, on a temporary folder. It pairs
 *  as its owner, installs the packs and makes a contract and a key for each person, as the owner does on the Contracts page. It
 *  prints one line of JSON with the addresses and the keys, runs until it is stopped, and then deletes the folder. `shop.mjs`
 *  starts it, with a plan:
 *
 *    {"packs":["shop-app","auto-repair"],"people":{"Anna":["see-cars"]}}
 *
 *  `control` is the owner. POST to it:
 *    {method, params}            calls the server as the owner's own client.
 *    {always: false}             leaves the questions open. While it is on, each is answered "Always, for this recipe".
 *                                "always": false in the plan leaves them open from the start.
 *    {member: name, recipes}     makes one more person.
 *    {update: slug, recipes}     releases the pack's next version and installs it as an update, with these recipes in place of
 *                                its own. Only the server's own copy of the files changes.
 *    {restart: true}             stops the server and starts it again on the same data.
 *    {emails: true}              what the shop has emailed. With "mailbox": "a-name" in the plan it has a mailbox of that name,
 *                                whose emails go no further than here.
 *    {books: {…}}                with "books": "quickbooks" or "xero" in the plan, a made-up one answers in its place: what it was asked and what is in it
 *                                now, and what it is to do next (`next` in industries/auto-repair/test/made-up-books.ts).
 *  With "market": true in the plan, this Recued is as it comes to anyone: it has no packs in its files, and gets them from its
 *  marketplace, whose address is answered from this folder and from Recued's. `bin` in the answer is a folder with its own command, `recued`. Nobody
 *  has opened it yet: {open: true} is its owner's first start, and gives it the plan's mailbox.
 *  Nothing here is a real server's. */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSocket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../../shared/build.mjs';
import { PLACES, named } from './packs.mjs';
import { RECUED, layTree, runner } from './recued.mjs';

const from = (path) => import(pathToFileURL(join(RECUED, path)).href);
const [{ generateRecoveryKey }, { pairHeadlessClient, readPairingCodeFromLog }, { startSmtpSink }] = await Promise.all([from('packages/crypto/src/index.ts'), from('backend/server/src/dev/headless-client.ts'), from('backend/server/src/dev/smtp-sink.ts')]);

const plan = JSON.parse(process.argv[2] ?? '{}');
const realm = mkdtempSync(join(tmpdir(), 'recued-shop-floor-'));
const freePort = () => new Promise((done, fail) => { const s = createSocket(); s.once('error', fail); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });
const port = await freePort(), base = `http://127.0.0.1:${port}`;
const recoveryKey = generateRecoveryKey().mnemonic, passphrase = randomBytes(24).toString('hex');
const PERMISSIONS = ['install_bulk_pack', 'mail_send', 'notification_send', 'read_connection_quickbooks', 'read_connection_xero'];
let log = '', client, server, ended, firstCode, always = plan.always ?? true, stopping = false, restarting = false;

writeFileSync(join(realm, 'config.toml'), '[runtime]\n"network.lan_bind_address" = "127.0.0.1"\n"network.auto_port_mapping" = false\n"lifecycle.watch_config" = false\n');
// The TypeScript runner keeps what it compiled under TMPDIR: point the server at the shared copy, or every start compiles it all again.
for (const cache of [`tsx-${process.getuid()}`, `tsx-cache-${process.getuid()}`]) if (existsSync(join(tmpdir(), cache))) symlinkSync(join(tmpdir(), cache), join(realm, cache));
const tree = join(realm, 'tree');
layTree(tree, { packs: !plan.market });
/** Its marketplace, as it is once this Recued is released: this folder's packs and Recued's own. A pack is answered as its file is, a
 *  recipe with its publisher around it. Nothing is asked of the real one. */
const MARKET = Object.fromEntries(PLACES.map(([from, to]) => [to.slice('community/'.length), from]));
const market = `import { existsSync, readFileSync } from 'node:fs'; const ours = ${JSON.stringify(MARKET)}, theirs = ${JSON.stringify(join(RECUED, 'community'))}, real = globalThis.fetch;
globalThis.fetch = async (to, ...more) => {
  const { host, pathname } = new URL(typeof to === 'string' ? to : to.url ?? to.href); if (host !== 'recued.com') return real(to, ...more);
  const name = pathname.slice(1), file = ours[name] ?? theirs + '/' + name; if (!/^(packs|recipes)\\/[\\w-]+\\.json$/.test(name) || !existsSync(file)) return new Response('', { status: 404 });
  const it = JSON.parse(readFileSync(file, 'utf8')); return Response.json(it.recipe_id === undefined ? it : { recipe_id: it.recipe_id, publisher_id: it.metadata.author, version: it.version, recipe: it });
};`;
/** The service a shop keeps its books in, inside the server: that one reaches for its address as ever, and for no other. It is asked about it on a port of its own. */
const booksPort = plan.books ? await freePort() : null;
const books = `import { createServer } from 'node:http'; const made = await import(${JSON.stringify(pathToFileURL(join(ROOT, 'industries/auto-repair/test/made-up-books.ts')).href)}), it = { quickbooks: made.quickBooks, xero: made.xero }[${JSON.stringify(plan.books ?? '')}]();
createServer((req, res) => { let body = ''; req.on('data', (part) => { body += part; }); req.on('end', () => { Object.assign(it.next, JSON.parse(body)); res.end(JSON.stringify({ asked: it.asked, customers: it.customers ?? it.contacts, invoices: it.invoices })); }); }).listen(${booksPort}, '127.0.0.1').unref();`;
const preload = (code) => ['--import', `data:text/javascript,${encodeURIComponent(code)}`];

const PROGRAM = ['--import', runner(), join(tree, 'backend/server/src/bin.ts')], OWN = ['--db', join(realm, 'shop.db'), '--port', String(port)];
const ENV = { PATH: process.env.PATH, TMPDIR: realm, ...(process.env.TZ ? { TZ: process.env.TZ } : {}), RECUED_CONFIG: join(realm, 'config.toml'), RECUED_PUBLIC_BASE_URL: 'https://shop.example.test', RECUED_IDENTITY_PASSPHRASE: passphrase };
const bin = join(realm, 'bin'), quoted = (text) => `'${text.replaceAll("'", `'\\''`)}'`;
if (plan.market) { mkdirSync(bin); writeFileSync(join(bin, 'recued'), `#!/bin/sh\ncd ${quoted(realm)} && exec env ${Object.entries(ENV).map(([name, value]) => `${name}=${quoted(value)}`).join(' ')} ${[process.execPath, ...PROGRAM].map(quoted).join(' ')} "$@" ${OWN.map(quoted).join(' ')}\n`, { mode: 0o700 }); }

const lastLines = () => log.split('\n').filter((line) => line.trim() && !/pairing code/i.test(line)).slice(-8).join(' / ').slice(0, 900);
const start = async () => {
  log = '';
  // The mail program is loaded with a bare `require`, which a server that runs from its source does not have.
  const extra = [...(plan.mailbox ? preload(`import { createRequire } from 'node:module'; globalThis.require = createRequire(${JSON.stringify(join(RECUED, 'backend/server/package.json'))});`) : []), ...(plan.books ? ['--import', runner(), ...preload(books)] : []), ...(plan.market ? preload(market) : [])];
  server = spawn(process.execPath, [...extra, ...PROGRAM, 'serve', ...OWN], { cwd: realm, stdio: ['ignore', 'pipe', 'pipe'], env: ENV });
  const mine = server;
  for (const stream of [mine.stdout, mine.stderr]) stream.on('data', (bytes) => { log += bytes; });
  ended = new Promise((done) => mine.once('exit', done));
  void ended.then(() => { if (!stopping && !restarting) { console.error('FAILED: the server ended:', lastLines()); void stop(1); } });
  let code;
  for (let i = 0; i < 400 && !code && mine.exitCode === null; i += 1) { await delay(250); if (await fetch(`${base}/health`, { signal: AbortSignal.timeout(700) }).then((r) => r.ok, () => false)) code = readPairingCodeFromLog(log); }
  if (!code) throw Error(`the server did not start: ${lastLines()}`);
  firstCode = code; if (!plan.market || client !== undefined) await open();
};
const open = async () => {
  // A new code ends the one before it, and somebody may have asked for one since the start.
  const code = plan.market ? /Pairing code:\s*(\S+)/.exec(execFileSync(join(bin, 'recued'), ['pair', '--no-url-prefill'], { encoding: 'utf8' }))[1] : firstCode;
  client = await pairHeadlessClient({ baseUrl: base, code, recoveryKey, displayName: 'shop floor', timeoutMs: 20_000 });
};
const end = async () => {
  client?.close();
  if (server && server.exitCode === null) { server.kill('SIGTERM'); if (!(await Promise.race([ended.then(() => true), delay(5000, false)]))) server.kill('SIGKILL'); await ended; }
};
const stop = async (code = 0) => {
  if (stopping) return; stopping = true;
  await end(); rmSync(realm, { recursive: true, force: true }); process.exit(code);
};
const restart = async () => { restarting = true; try { await end(); await start(); } finally { restarting = false; } };
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => void stop());
// Whoever started it is gone: a shop nobody uses must not stay behind.
process.stdin.resume(); process.stdin.on('end', () => void stop()); process.stdin.on('error', () => void stop());

const packFile = (slug) => join(tree, `community/packs/${slug}.json`), recipeFile = (id) => join(tree, `community/recipes/${id}.json`);
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const install = async (slug, review = {}) => {
  const { result } = await client.call('packs.install', { manifest: read(packFile(slug)), ...review, granted_permissions: PERMISSIONS, install_scope: { access: 'all' } }, 60_000);
  if (result?.ok !== true) throw Error(`${slug}: ${JSON.stringify(result?.failure ?? result).slice(0, 900)}`);
  return result;
};
/** What a release does: the pack's version moves, with it the version its recipes name, and each changed recipe's own. */
const update = async (slug, recipes = {}) => {
  const pack = read(packFile(slug)), was = pack.version;
  for (const item of pack.contents.filter((one) => one.type === 'recipe')) {
    const file = recipeFile(item.slug), text = readFileSync(file, 'utf8'), own = recipes[item.slug];
    if (own === undefined && !text.includes(`"expected_version": ${was}`)) continue;
    const recipe = JSON.parse(JSON.stringify(own ?? JSON.parse(text), null, 1).replaceAll(`"expected_version": ${was}`, `"expected_version": ${was + 1}`));
    item.version = JSON.parse(text).version + 1;
    writeFileSync(file, JSON.stringify({ ...recipe, version: item.version }, null, 2));
  }
  writeFileSync(packFile(slug), JSON.stringify({ ...pack, version: was + 1 }, null, 2));
  await restart();
  // A pack that comes with Recued itself was updated by that start.
  if (pack.pre_install) return { from: was, to: was + 1 };
  const { manifest_review_hash } = await client.call('packs.resolveBySlug', { slug }, 45_000);
  await install(slug, manifest_review_hash ? { expected_manifest_hash: manifest_review_hash } : {});
  return { from: was, to: was + 1 };
};
const member = async (name, recipes) => {
  const { contract_id } = await client.call('collection.contract.mintContract', { display_name: name, scope: {}, key_authority: 'contract' });
  for (const id of recipes) await client.call('contract.grant.write', { contract_id, entry_key: `recipe.${named(id)}`, granted: true });
  const issued = await client.call('chat.inbound_token.issue', { label: name, contract_id, grants: {}, concurrency_tier: 5, chat_mode: null });
  return { contract_id, token_id: issued.record.token_id, key: issued.bearer_plaintext };
};

try {
  await start();
  const post = plan.mailbox ? await startSmtpSink() : undefined;
  // Nothing is read: no mail server is at port 1.
  const giveMailbox = async () => { if (post) await client.call('collection.mail.enrollImap', { name: plan.mailbox, host: '127.0.0.1', port: 1, secure: false, username: 'shop@taller.example', password: randomBytes(12).toString('hex'), folders: ['INBOX'],
    smtp: { host: '127.0.0.1', port: post.port, secure: false, from: 'shop@taller.example' } }); };
  if (!plan.market) await giveMailbox();
  for (const slug of plan.packs ?? (plan.market ? [] : ['shop-app', 'auto-repair'])) await install(slug);
  for (const [recipe_id, config] of plan.runs ?? []) {
    const run = await client.call('execute', { recipe_id, config, trigger_source: 'manual' }, 30_000);
    if (run.success !== true) throw Error(`${recipe_id}: ${JSON.stringify(run.errors ?? run).slice(0, 600)}`);
  }
  const people = {};
  for (const [name, recipes] of Object.entries(plan.people ?? {})) people[name] = await member(name, recipes);

  void (async () => {
    while (!stopping) {
      if (always && !restarting && client !== undefined) {
        const { asks } = await client.call('notification.pending_asks', undefined).catch(() => ({ asks: [] }));
        for (const ask of asks) {
          const option = ask.options.find((o) => o.id === 'run_always') ?? ask.options[0];
          await client.call('notification.submitAnswer', { ask_id: ask.ask_id, option_id: option.id }).catch(() => undefined);
        }
      }
      await delay(150);
    }
  })();

  const control = createServer((req, res) => {
    let body = '';
    req.on('data', (bytes) => { body += bytes; }); req.on('end', async () => {
      const answer = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value ?? null)); };
      try {
        const ask = JSON.parse(body);
        if (typeof ask.always === 'boolean') { always = ask.always; return answer(200, { always }); }
        if (ask.member) return answer(200, await member(ask.member, ask.recipes));
        if (ask.update) return answer(200, await update(ask.update, ask.recipes));
        if (ask.emails) return answer(200, (post?.sent() ?? []).map(({ to, from, subject, raw }) => ({ to, from, subject, raw })));
        if (ask.books) return answer(200, await (await fetch(`http://127.0.0.1:${booksPort}`, { method: 'POST', body: JSON.stringify(ask.books) })).json());
        if (ask.open) { await open(); await giveMailbox(); return answer(200, { open: true }); }
        if (ask.restart) { await restart(); return answer(200, { restarted: true }); }
        answer(200, await client.call(ask.method, ask.params, ask.timeout ?? 30_000));
      } catch (e) { answer(500, { error: String(e?.message ?? e) }); }
    });
  });
  await new Promise((done) => control.listen(0, '127.0.0.1', done));
  console.log(JSON.stringify({ recued: base, control: `http://127.0.0.1:${control.address().port}`, people, ...(plan.market ? { bin } : {}) }));
} catch (e) {
  console.error('FAILED:', String(e?.message ?? e).slice(0, 1200)); await stop(1);
}
