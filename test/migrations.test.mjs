import { it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buffer } from 'node:stream/consumers';
import yazl from 'yazl';
import { Open } from 'unzipper-esm';
import { readKits } from '../app/server/kits.mjs';
import { makeMigrations } from '../app/server/migrations.mjs';
import { hashOf, makeSecrets } from '../app/server/secrets.mjs';
import { readSourceFiles } from '../app/server/migration-files.mjs';
import { workbook } from '../app/server/register-export.mjs';
import { importBatches } from '../app/page/blocks/register-work.js';

const kit = (await readKits()).find(k => k.id === 'customer-desk');
const { convert, imports, prepare, profiles } = kit.migrations;
const { contacts, activities } = profiles.hubspot.streams;
const screen = kit.pack.layout.screens[0];
const file = (name, data) => ({ name, bytes: Buffer.from(data).toString('base64') });
const success = answer => ({ ok: true, answer });
const contact = id => ({ id, values: { properties: { firstname: 'Robin', custom: 'private' } } });
const note = (id, client, text = 'Hello') => ({ id, values: { properties: { hs_note_body: text, hs_timestamp: '2026-03-01T08:00:00Z' },
  associations: { contacts: { results: [{ id: client }] } } } });

const reviewOf = (ref, n) => ({ review_id: 'review of ' + ref, new: n, changed: 0, same: 0, refused: 0 });
/** Saves the first `n` of a list, as Recued does fifty at a time. */
const saveSome = (one, n) => { one.to.push(...one.rows.slice(0, n).map(row => ({ ...row, last_tap: row.tap }))); return { phase: 'saving', saved: n }; };

/** The register with a made-up Recued behind it. `source` gives the records of a list that Recued reads, alone or with the `states` it goes
 *  through first. `lists`: whether this manager may hand in lists. */
function start(t, source, lists = false) {
  const folder = mkdtempSync(join(tmpdir(), 'migration-'));
  t.after(() => rmSync(folder, { force: true, recursive: true }));
  const manager = { id: 'manager', staff: { id: 'manager' }, key: 'person-key', tools: new Map([...kit.jobs[0].recipes.filter(k => lists || !Object.values(imports).includes(k)), contacts, activities]
    .map(name => [name, { name, fields: { list: {} } }])) };
  manager.tools.set(screen.from, { name: screen.from, fields: { register_part: {}, register_cursor: {} } });
  const live = { clients: [], items: [], who: manager.staff.id };
  const shop = { who: async () => ({ ok: true, person: manager }), refresh() {}, touched() {} };
  const config = { secret: 'sample-secret', recued: 'local', extras: source ? [contacts] : [] };
  let interrupted = false, rules = false;
  // What Recued reads or saves by itself, by its reference: the name it was begun under. `coming`: what the next list goes through.
  const recued = new Map(), ended = [], coming = [];
  const door = { async run(key, { name: recipe }, args) {
    assert.equal(key, manager.key);
    if ([contacts, activities].includes(recipe)) {
      const ref = recipe + '/' + args.list, came = source(recipe, args.list);
      if (came.ok === false) return came;
      recued.set(ref, { account: '123', states: [], ...Array.isArray(came) ? { records: came } : came });
      return success({ ref, phase: 'reading' });
    }
    if (recipe === screen.from) return success(live);
    if (recipe === screen.settings) {
      assert.equal(args.seen, live.preferences?._record.revision ?? 0);
      live.preferences = { ...args, _record: { revision: args.seen + 1 } };
      return success({ done: true });
    }
    if (recipe === imports.creates || recipe === imports.adds) {
      assert.ok(args.rows.length <= 1000 && Buffer.byteLength(JSON.stringify(args.rows)) <= 1100000);
      const one = recued.get(args.list) ?? { rows: [], states: coming.splice(0), to: recipe === imports.creates ? live.clients : live.items };
      assert.ok(!one.last, 'a list that is complete takes no more');
      one.rows.push(...args.rows); one.last = args.last; one.parts = (one.parts ?? 0) + 1;
      recued.set(args.list, one);
      return success({ ref: args.list, phase: args.last ? 'comparing' : 'adding' });
    }
    if (recipe === imports.save) {
      const one = recued.get(args.import_id);
      assert.equal(args.review_id, 'review of ' + args.import_id);
      one.yes = true;
      if (interrupted) { interrupted = false; return { ok: false, why: 'silent' }; }
      return success({ done: true, id: args.import_id });
    }
    assert.ok([screen.creates, screen.adds].includes(recipe));
    const rows = recipe === screen.creates ? live.clients : live.items;
    assert.equal(rows.some(r => r.id === args.id), false);
    rows.push({ ...args, last_tap: args.tap });
    if (interrupted) { interrupted = false; return { ok: false, why: 'silent' }; }
    return success({ done: true, id: args.id });
  }, async follow(key, ref, after) {
    assert.equal(key, manager.key);
    const one = recued.get(ref);
    if (!one) return { ok: false, why: 'gone' };
    if (after !== undefined) {
      const from = Number(after), records = one.records.slice(from, from + 500);
      return success({ ref, records, next: from + 500 < one.records.length ? String(from + 500) : null, account: one.account });
    }
    if (ended.includes(ref)) return success({ ref, phase: one.rows ? 'cancelled' : 'finished', over: true, read: 0, saved: 0, refused: 0, problems: [] });
    const next = one.states.shift(), state = typeof next === 'function' ? await next(one) : next;
    if (state) return success({ ref, problems: [], ...state });
    if (one.records) return success({ ref, phase: 'kept', over: true, read: one.records.length, problems: [] });
    if (!one.last) return success({ ref, phase: 'adding', read: one.rows.length, problems: [] });
    if (!one.yes) return success({ ref, phase: 'review', read: one.rows.length, problems: [], review: reviewOf(ref, one.rows.length) });
    one.to.push(...one.rows.splice(0).map(row => ({ ...row, last_tap: row.tap })));
    return success({ ref, phase: 'finished', over: true, saved: one.to.length, refused: 0, problems: [] });
  }, async end(key, ref) { assert.equal(key, manager.key); ended.push(ref); } };
  const open = () => makeMigrations({ kit, config, folder, shop, door, delay: async () => {}, automations: { importsEnabled: () => rules } });
  let service = open();
  const user = (action, values) => service.handle(manager, { action, ...values });
  const view = () => user('status').job;
  const run = async (action, values) => {
    const reply = user(action, { id: view()?.id, ...values });
    assert.ok(reply.ok, reply.say);
    await service.idle(); return view();
  };
  const files = () => readdirSync(join(folder, readdirSync(folder).find(name => name.startsWith('migration-'))));
  return { run, user, live, view, folder, manager, recued, ended, coming, files, current: () => service, restart: async () => { await service.stop(); service = open(); },
    interrupt() { interrupted = true; }, rules(on) { rules = on; } };
}
it('imports each offered file example with its history on an installation without a connected account', async t => {
  const desk = start(t);
  const { options } = desk.user('status');
  assert.ok(options.every(o => !o.connection));
  assert.equal(desk.user('start', { source: 'hubspot', connected: true }).ok, false);
  for (const option of options) {
    const zip = new yazl.ZipFile();
    for (const list of option.files) zip.addBuffer(Buffer.from(list.example), list.label + '.csv');
    zip.end();
    const job = await desk.run('start', { source: option.id, account: 'Main', files: [file('Export.zip', await buffer(zip.outputStream))] });
    assert.equal(job.phase, 'review', job.message);
    assert.equal(job.total, ['salesforce', 'pipedrive'].includes(option.id) ? 3 : 2, option.name);
    assert.deepEqual(job.report.losses.ignored, []);
    const saved = await desk.run('approve', { review: job.review, accepted: true });
    assert.equal(saved.phase, 'complete', saved.message);
    const person = desk.live.clients.at(-1), entry = desk.live.items.at(-1);
    assert.equal(person.external_source, option.id);
    assert.equal(person.name, 'Robin Lee');
    assert.equal(entry.client, person.id);
    assert.equal(entry.when_at, option.history ? '2026-02-03T16:00:00.000Z' : '');
    await desk.run('clear', { confirmed: true });
  }
});

it('takes what Recued read, handles a lost write receipt and restarts from durable source IDs without saving the staff key', async t => {
  let calls = 0;
  const desk = start(t, name => {
    calls++;
    if (calls === 1) return { ok: false, why: 'busy' };
    return name === contacts ? [contact('001'), contact('002')] : [note('123', '002')];
  });
  const initial = await desk.run('start', { source: 'hubspot', connected: true, history: true });
  assert.equal(initial.phase, 'review', initial.message);
  assert.deepEqual(initial.lacking, ['Import customer contacts', 'Import customer history', 'Save an import']);
  assert.deepEqual(initial.read, { contacts: { count: 2, done: true }, activities: { count: 1, done: true } });
  // Recued need not keep a list that is here.
  assert.deepEqual(desk.ended, [contacts, activities].map(name => name + '/' + initial.id));
  assert.deepEqual(initial.report.losses.tables[0].archive, ['custom']);
  const { id, review } = initial;
  assert.equal(desk.user('approve', { id, review }).ok, false);
  assert.equal(desk.user('approve', { id, review: 'stale', accepted: true }).ok, false);
  assert.equal(desk.current().archive({ ...desk.manager, staff: { id: 'second' } }, id), null);
  desk.rules(true);
  assert.equal(desk.user('approve', { id, review, accepted: true }).ok, false);
  assert.equal(desk.live.clients.length, 0);
  desk.rules(false);
  desk.interrupt();
  assert.equal((await desk.run('approve', { review, accepted: true })).phase, 'paused');
  assert.equal(desk.live.clients.length, 1);
  const path = join(desk.folder, readdirSync(desk.folder)[0]);
  for (const name of readdirSync(path)) assert.doesNotMatch(readFileSync(join(path, name), 'utf8'), /person-key|Robin|private/);
  await desk.restart();
  const resumed = await desk.run('resume');
  assert.equal(resumed.saved, 1);
  const done = await desk.run('approve', { review: resumed.review, keep: true, accepted: true });
  assert.equal(done.phase, 'complete', done.message);
  assert.equal(calls, 3);
  assert.equal(done.saved, 3);
  assert.equal(desk.live.items[0].client, desk.live.clients[1].id);
  assert.equal(importBatches(prepare(desk.live)).find(b => b.type === 'Contacts').protected.length, 1);
  const zip = await Open.buffer(await buffer(desk.current().archive(desk.manager, id)));
  assert.equal(zip.files.length, 3);
  assert.match(String(await zip.files[1].buffer()), /private/);
  assert.ok(desk.user('clear', { id, confirmed: true }).ok);
  assert.equal(desk.current().archive(desk.manager, id), null);
  assert.equal(desk.live.clients.length, 2);
});

it('goes on with the same list after a problem, and refuses a change of account and a list that was ended in Recued', async t => {
  const names = [], reason = 'HubSpot is connected to another account now.';
  const answers = [{ ok: false, why: 'account' }, { records: [], states: [{ phase: 'reading', read: 1, halted: { by: 'problem', reason } }] },
    { records: [], states: [{ phase: 'cancelled', over: true, read: 1 }] }, [contact('1')], { records: [note('9', '1')], account: '456' }, [note('9', '1')]];
  const desk = start(t, (name, list) => { names.push(name + '/' + list); return answers.shift(); });
  const first = await desk.run('start', { source: 'hubspot', connected: true, history: true });
  assert.equal(first.phase, 'paused');
  await desk.restart();
  for (const problem of [reason, /ended in Recued/, /account changed/]) {
    const response = await desk.run('resume');
    assert.equal(response.phase, 'paused');
    if (typeof problem === 'string') assert.equal(response.message, problem); else assert.match(response.message, problem);
  }
  assert.deepEqual(desk.view().read, { contacts: { count: 1, done: true }, activities: { count: 1, done: false } });
  const good = await desk.run('resume');
  assert.equal(good.phase, 'review', good.message); assert.equal(good.total, 2);
  // Under one name throughout, so Recued reads nothing twice, and the list that is here is not asked for again.
  assert.deepEqual(names, [...Array(4).fill(contacts), ...Array(2).fill(activities)].map(name => name + '/' + first.id));
  assert.equal(desk.live.clients.length, 0);
});

it('says what Recued waits for, leaves it reading during a pause, and ends the list of an import that is cancelled', async t => {
  const until = Date.now() + 3600000, seen = [];
  const desk = start(t, () => ({ records: [contact('1'), contact('2')], states: [
    () => ({ phase: 'reading', read: 1, waiting: { until, reason: 'HubSpot asked Recued to wait.' } }),
    () => { seen.push(desk.view()); return { phase: 'reading', read: 1, halted: { by: 'pause' } }; },
    () => { seen.push(desk.view()); desk.user('pause', { id: desk.view().id }); return { phase: 'reading', read: 1 }; }] }));
  const paused = await desk.run('start', { source: 'hubspot', connected: true });
  assert.deepEqual(seen.map(({ phase, message, until, read }) => [phase, message, until, read.contacts.count]), [
    ['reading', 'HubSpot asked Recued to wait.', until, 1], ['reading', 'Paused in Recued. The owner can resume it on the recipe’s page.', undefined, 1]]);
  assert.equal(paused.phase, 'paused');
  assert.match(paused.message, /^Paused/);
  assert.deepEqual(desk.ended, []);
  assert.ok(desk.user('clear', { id: paused.id, confirmed: true }).ok);
  assert.deepEqual(desk.ended, [contacts + '/' + paused.id]);
  assert.deepEqual(readdirSync(desk.folder), []);
});

it('refuses a list of more than 50,000 records, and a connection whose pack still hands over one page at a time', async t => {
  const desk = start(t, () => ({ records: [], states: [{ phase: 'reading', read: 50000 }, { phase: 'reading', read: 50100 }] }));
  const large = await desk.run('start', { source: 'hubspot', connected: true });
  assert.match(large.message, /50,000 records/);
  assert.deepEqual(desk.ended, [contacts + '/' + large.id]);
  assert.ok(desk.user('clear', { id: large.id, confirmed: true }).ok);
  desk.manager.tools.set(contacts, { name: contacts, fields: { after: {} } });
  const older = desk.user('start', { source: 'hubspot', connected: true });
  assert.equal(older.ok, false); assert.match(older.say, /Update the pack/);
  assert.deepEqual(readdirSync(desk.folder), []);
});

it('takes up an account that an earlier version had half read: what was complete stays, and the rest is read by Recued', async t => {
  const lists = [], desk = start(t, name => { lists.push(name); return [note('n1', '002')]; });
  const { id } = await desk.run('start', { source: 'hubspot', connected: true });
  // As version 3.7 kept it: whole answers of the vendor, and where the next page began.
  const scope = JSON.stringify([kit.id, 'local', 'sample-secret']), box = makeSecrets(hashOf('migration-source/' + scope));
  const dir = join(desk.folder, 'migration-' + hashOf(scope).slice(0, 20));
  const seal = (file, data) => writeFileSync(join(dir, file), box.seal({ id, file, data }));
  const answer = (results, after) => ({ account: 123, page: { results: results.map(({ id, values }) => ({ id, ...values })), ...after && { paging: { next: { after } } } } });
  seal('page-0', { key: 'contacts', data: answer([contact('001')], '1') });
  seal('page-1', { key: 'contacts', data: answer([contact('002')]) });
  seal('page-2', { key: 'activities', data: answer([note('n0', '001')], '5') });
  seal('state', { id, format: 2, at: Date.now(), actor: desk.manager.staff.id, source: 'hubspot', account: '123', connected: true, phase: 'paused', saved: 0, pages: 3, bytes: 900,
    read: { contacts: { count: 2, cursor: '', seen: ['1'], done: true }, activities: { count: 1, cursor: '5', seen: ['5'], done: false } }, retained: false });
  lists.length = 0;
  await desk.restart();
  const job = await desk.run('resume');
  assert.equal(job.phase, 'review', job.message);
  assert.deepEqual(lists, [activities]);
  assert.deepEqual(job.report.counts.map(r => r.source), [2, 1]);
  const done = await desk.run('approve', { review: job.review, accepted: true });
  assert.equal(done.phase, 'complete', done.message);
  assert.deepEqual(desk.live.items.map(row => row.external_id), ['n1']);
  assert.deepEqual(desk.files().sort(), ['report', 'state']);
});

it('keeps the office available and preserves an unreadable transfer for recovery', async t => {
  const desk = start(t, () => [contact('1')]);
  await desk.run('start', { source: 'hubspot', connected: true });
  const file = join(desk.folder, readdirSync(desk.folder)[0], 'state');
  writeFileSync(file, 'damaged');
  await desk.restart();
  assert.match(desk.user('status').say, /restore/);
  assert.equal(desk.user('start', { source: 'hubspot', connected: true }).ok, false);
  assert.equal(readFileSync(file, 'utf8'), 'damaged');
});

it('reads vendor archives and shows every excluded link, simplified field and unsupported file', async t => {
  const zip = new yazl.ZipFile();
  zip.addBuffer(Buffer.from('Id,FirstName,BillingCode\n002,Ada,443'), 'Contact.csv');
  zip.addBuffer(Buffer.from('Id,Subject,WhoId,CreatedDate\n01,Follow up,002,2026-03-01 12:00:00\n02,Unlinked,123,'), 'Task.csv');
  zip.addBuffer(Buffer.from('Id,Value\n222,77'), 'Opportunity.csv');
  zip.end();
  const desk = start(t);
  const startFile = { source: 'salesforce', account: 'ABC', files: [file('data.zip', await buffer(zip.outputStream))] };
  const staged = await desk.run('start', startFile);
  assert.equal(staged.phase, 'review', staged.message);
  const { tables, ignored } = staged.report.losses;
  assert.deepEqual(ignored, ['Opportunity.csv']);
  assert.deepEqual(tables[0].archive, ['BillingCode']);
  assert.equal(tables[1].excluded[0].id, '02');
  assert.equal(Object.values(tables[1].changed)[0], 1);
  const completed = await desk.run('approve', { review: staged.review, accepted: true });
  assert.equal(completed.phase, 'complete', completed.message);
  assert.equal(desk.current().archive(desk.manager, staged.id), null);
  assert.equal(desk.live.items[0].when_at, '');
  await desk.run('clear', { confirmed: true });
  const again = await desk.run('start', startFile);
  assert.equal(again.total, 0);
  assert.equal(again.report.counts[0].matched, 1);
});

it('reads XLSX and JSON with the same text identifiers and stops on duplicate IDs or ambiguous headings', async () => {
  const header = ['Person - ID', 'Person - Name', 'Person - Phone - Mobile'];
  const grid = [header, ['004', 'Ada', '0001']];
  const book = await buffer(workbook({ People: grid }));
  const job = { source: 'pipedrive', account: 'a' };
  const xlsx = await readSourceFiles([file('People.xlsx', book)], profiles.pipedrive);
  const json = await readSourceFiles([file('People.json', JSON.stringify([Object.fromEntries(header.map((h, i) => [h, grid[1][i]]))]))], profiles.pipedrive);
  const result = convert(job, xlsx);
  assert.deepEqual(result.data, convert(job, json).data);
  assert.ok(result.data.contacts[1].includes('004'));
  assert.throws(() => convert(job, { tables: { contacts: [...grid, grid[1]] } }), /repeated/);
  assert.throws(() => convert(job, { tables: { contacts: [[...header, 'ID'], grid[1]] } }), /one column/);
});

it('takes 10,001 contacts and long notes, and hands them to Recued as lists of parts it can take', async t => {
  const desk = start(t, name => name === activities ? Array.from({ length: 900 }, (_, n) => note('n' + n, String(10001 - n), 'Long '.repeat(500)))
    : Array.from({ length: 10001 }, (_, n) => contact(String(n + 1))), true);
  const review = await desk.run('start', { source: 'hubspot', connected: true, history: true });
  assert.equal(desk.files().filter(name => name.startsWith('page-')).length, 23);
  assert.equal(review.total, 10901);
  assert.deepEqual(review.lacking, []);
  assert.equal(desk.live.clients.length, 0);
  const finished = await desk.run('approve', { review: review.review, accepted: true });
  assert.equal(finished.phase, 'complete', finished.message);
  assert.equal(finished.saved, 10901);
  assert.deepEqual([1, 2].map(n => desk.recued.get(review.id + '-' + n).parts), [11, 3]);
  assert.deepEqual(finished.report.changes, []);
  assert.equal(finished.report.counts[0].matched, 10001);
  assert.equal(new Set(desk.live.clients.map(row => row.external_id)).size, 10001);
  assert.equal(desk.live.items[0].client, desk.live.clients[10000].id);
});

const threePeople = { source: 'hubspot', account: 'Main', files: [file('list.csv', 'Record ID,First Name\n001,Robin\n002,Lee\n003,Kim')] };
it('lets Recued finish a list whose approval got lost on the way, and hands nothing in twice', async t => {
  const desk = start(t, null, true);
  const first = await desk.run('start', threePeople);
  desk.interrupt();
  const lost = await desk.run('approve', { review: first.review, accepted: true });
  assert.equal(lost.phase, 'paused'); assert.match(lost.message, /did not confirm/);
  assert.equal(desk.live.clients.length, 0);
  await desk.restart();
  const list = desk.recued.get(first.id + '-1');
  list.states.push({ phase: 'saving', done: 1, saved: 1 }, { phase: 'saving', done: 2, saved: 2 });
  const again = await desk.run('resume');
  assert.deepEqual([again.phase, again.saved, again.total], ['review', 3, 3], again.message);
  assert.deepEqual([...desk.recued.keys()], [first.id + '-1']);
  const done = await desk.run('approve', { review: again.review, accepted: true });
  assert.equal(done.phase, 'complete', done.message);
  assert.deepEqual(desk.live.clients.map(row => row.external_id), ['001', '002', '003']);
});

it('counts as saving while Recued goes on after a restart, and stops the list when the import is put away', async t => {
  const desk = start(t, null, true);
  const first = await desk.run('start', threePeople);
  assert.equal(desk.current().saving(), false);
  desk.interrupt();
  await desk.run('approve', { review: first.review, accepted: true });
  await desk.restart();
  assert.equal(desk.view().phase, 'paused');
  assert.equal(desk.current().saving(), true);
  await desk.run('park');
  assert.equal(desk.current().saving(), false);
  assert.deepEqual(desk.ended, [first.id + '-1']);
  const again = await desk.run('restore', { id: first.id });
  assert.deepEqual([again.phase, again.saved, again.total], ['review', 0, 3], again.message);
  const done = await desk.run('approve', { review: again.review, accepted: true });
  assert.equal(done.phase, 'complete', done.message);
  assert.equal(desk.live.clients.length, 3);
});

it('ends a list when the manager pauses, keeps what it saved, and hands in only the rest under a new name', async t => {
  const desk = start(t, null, true);
  const first = await desk.run('start', threePeople);
  desk.coming.push({ phase: 'comparing' }, one => ({ phase: 'review', review: reviewOf(first.id + '-1', one.rows.length) }),
    one => { desk.user('pause', { id: first.id }); return saveSome(one, 1); });
  const paused = await desk.run('approve', { review: first.review, accepted: true });
  assert.deepEqual([paused.phase, paused.saved], ['paused', 1]);
  assert.deepEqual(desk.ended, [first.id + '-1']);
  const rest = await desk.run('resume');
  assert.deepEqual([rest.phase, rest.saved, rest.total], ['review', 1, 3], rest.message);
  const done = await desk.run('approve', { review: rest.review, accepted: true });
  assert.equal(done.phase, 'complete', done.message);
  assert.equal(desk.live.clients.length, 3);
  assert.deepEqual([...desk.recued.keys()], [first.id + '-1', first.id + '-2']);
});

it('names a record that Recued cannot save before anything is saved, and compares again when the register changed meanwhile', async t => {
  const desk = start(t, null, true);
  const first = await desk.run('start', threePeople);
  desk.coming.push({ phase: 'review', review: { ...reviewOf(first.id + '-1', 2), refused: 1 }, problems: [{ label: 'Kim', reason: 'The name is too long.' }] });
  const refused = await desk.run('approve', { review: first.review, accepted: true });
  assert.deepEqual([refused.phase, refused.message], ['paused', '1 of these records cannot be saved. Kim · The name is too long.']);
  // A rule that acts on imported records was turned on while Recued compared them.
  const rules = await desk.run('resume');
  desk.coming.push(() => { desk.rules(true); return { phase: 'comparing' }; });
  assert.match((await desk.run('approve', { review: rules.review, accepted: true })).message, /^Pause rules/);
  desk.rules(false);
  assert.equal(desk.live.clients.length, 0);
  const second = await desk.run('resume');
  // Someone else saved a record of the list in that moment, so Recued asks once more instead of finishing.
  desk.coming.push(one => ({ phase: 'review', review: reviewOf(first.id + '-3', one.rows.length) }),
    one => { one.yes = false; return { ...saveSome(one, 2), phase: 'review', review: { ...reviewOf(first.id + '-3', 0), again: true, changed: 1 } }; });
  const changed = await desk.run('approve', { review: second.review, accepted: true });
  assert.equal(changed.phase, 'paused'); assert.match(changed.message, /Compare again/);
  const last = await desk.run('resume');
  assert.deepEqual([last.phase, last.saved, last.total], ['review', 2, 3], last.message);
});

it('requires a fresh comparison if the register changes after review', async t => {
  const desk = start(t);
  const initial = await desk.run('start', { source: 'hubspot', account: '01', files: [file('input.csv', 'Record ID,First Name\n123,Robin')] });
  desk.live.clients.push({ id: 'old', name: 'Updated', external_source: 'hubspot', external_account_id: '01', external_id: '123', details: '{}' });
  const changed = await desk.run('approve', { review: initial.review, accepted: true });
  assert.equal(changed.phase, 'review');
  assert.notEqual(changed.review, initial.review);
  assert.equal(changed.report.counts[0].changed, 1);
  assert.equal(desk.live.clients.length, 1);
});

it('keeps a file import when the same account connects later and links new notes to the original contact', async t => {
  const desk = start(t, name => name === activities ? [note('10', '10', 'Called')] : [contact('10'), contact('11')]);
  const fileReview = await desk.run('start', { source: 'hubspot', account: '123',
    files: [file('Contacts.csv', 'Record ID,First Name,Archived\n10,Robin,false\n11,Archived,true')] });
  assert.equal(fileReview.report.losses.tables[0].excluded[0].id, '11');
  await desk.run('approve', { review: fileReview.review, accepted: true });
  const original = desk.live.clients[0].id;
  await desk.run('clear', { confirmed: true });
  const review = await desk.run('start', { source: 'hubspot', connected: true, history: true });
  assert.equal(review.report.counts[0].matched, 1);
  assert.equal(review.total, 2);
  const saved = await desk.run('approve', { review: review.review, accepted: true });
  assert.equal(saved.phase, 'complete');
  assert.equal(desk.live.clients.length, 2);
  assert.equal(desk.live.items[0].client, original);
});

it('can put away an in-progress checkpoint from the previous version immediately after restarting', async t => {
  const desk = start(t);
  const files = [file('contacts.csv', 'Record ID,First Name\n001,Robin')];
  const { id } = await desk.run('start', { source: 'hubspot', account: 'Main', files });
  // The previous format sealed the file name and payload without a transfer ID.
  const scope = JSON.stringify([kit.id, 'local', 'sample-secret']);
  const box = makeSecrets(hashOf('migration-source/' + scope));
  const dir = join(desk.folder, 'migration-' + hashOf(scope).slice(0, 20));
  const old = { id, actor: desk.manager.staff.id, source: 'hubspot', account: 'Main', connected: false,
    at: Date.now(), phase: 'comparing', read: {}, saved: 0, pages: 0, bytes: 0, retained: true };
  for (const [file, data] of Object.entries({ state: old, files }))
    writeFileSync(join(dir, file), box.seal({ file, data }));
  await desk.restart();
  assert.equal(desk.view().phase, 'paused');
  await desk.run('park');
  await desk.restart();
  const job = await desk.run('restore', { id });
  assert.equal(job.phase, 'review', job.message);
  assert.equal(job.total, 1);
  assert.equal(desk.live.clients.length, 0);
});

it('requires consent for shared fields and rechecks intervening business edits before any writes', async t => {
  const desk = start(t, null, true);
  const files = [
    { section: 'contacts', ...file('Contacts.csv', 'Source,UserID,SyncID,Name\nlegacy,001,21,Robin') },
    { section: 'settings', ...file('Settings.csv', 'Source,UserID,s10,sn10\nlegacy,001,0,Unit number') },
  ];
  const initial = await desk.run('start', { source: 'contact-log', files });
  assert.equal(initial.setup, true);
  const consent = { id: initial.id, review: initial.review, accepted: true };
  assert.match(desk.user('approve', consent).say, /shared settings/);
  desk.live.preferences = { details: '{"currency":"CAD"}', _record: { revision: 4 } };
  const again = await desk.run('approve', { ...consent, settings: true });
  assert.equal(again.phase, 'review', again.message);
  assert.notEqual(again.review, consent.review);
  assert.equal(desk.live.clients.length, 0);
  assert.equal(desk.live.preferences._record.revision, 4);
  const done = await desk.run('approve', { review: again.review, accepted: true, settings: true });
  assert.equal(done.phase, 'complete', done.message);
  const settings = JSON.parse(desk.live.preferences.details);
  assert.equal(settings.currency, 'CAD');
  assert.equal(settings.fields.find(f => f.id === 's10').enabled, false);
  assert.equal(desk.live.clients.length, 1);
  assert.equal(desk.current().archive(desk.manager, initial.id), null);
});

it('saves an interrupted transfer beside another account and requires a fresh review before resuming it', async t => {
  const desk = start(t);
  const input = { source: 'hubspot', account: 'Main', files: [file('list.csv', 'Record ID,First Name\n001,Robin\n002,Lee')] };
  const first = await desk.run('start', input);
  desk.interrupt();
  const paused = await desk.run('approve', { review: first.review, accepted: true });
  assert.equal(paused.phase, 'paused');
  assert.equal(desk.live.clients.length, 1);
  await desk.run('park');
  const other = await desk.run('start', { ...input, account: 'Elsewhere' });
  assert.equal(desk.user('restore', { id: first.id }).ok, false);
  const done = await desk.run('approve', { review: other.review, accepted: true });
  assert.equal(done.phase, 'complete');
  await desk.run('park');
  await desk.restart();
  assert.deepEqual(new Set(desk.user('history').history.map(h => h.id)), new Set([first.id, other.id]));
  const second = { ...desk.manager, staff: { id: 'someone-else' } };
  assert.deepEqual(desk.current().handle(second, { action: 'history' }).history, []);
  for (const action of ['restore', 'inspect', 'deleteSaved', 'discardSource']) {
    assert.equal(desk.current().handle(second, { action, id: first.id, confirmed: true }).ok, false);
  }
  assert.equal(desk.current().archive(second, first.id), null);
  assert.equal(desk.user('restore', { id: '../' + first.id }).ok, false);
  const again = await desk.run('restore', { id: first.id });
  assert.equal(again.phase, 'review', again.message);
  assert.equal(again.saved, 1);
  assert.equal(again.total, 2);
  assert.notEqual(again.review, first.review);
  assert.equal(desk.user('approve', { id: first.id, review: first.review, accepted: true }).ok, false);
  assert.equal((await desk.run('approve', { review: again.review, accepted: true })).phase, 'complete');
  assert.deepEqual(desk.live.clients.filter(c => c.external_account_id === 'Main').map(c => c.external_id), ['001', '002']);
  assert.equal(desk.user('inspect', { id: other.id }).archived.phase, 'complete');
  assert.equal(desk.user('deleteSaved', { id: other.id }).ok, false);
  assert.ok(desk.user('deleteSaved', { id: other.id, confirmed: true }).ok);
  assert.equal(desk.view().id, first.id);
  assert.equal(desk.live.clients.length, 4);
});

it('keeps an encrypted receipt with all exclusions and adjustments after deleting the original source independently', async t => {
  const desk = start(t);
  const excluded = Array.from({ length: 28 }, (_, i) => 'n' + i + ',unknown,Unlinked,');
  const contacts = 'Record ID,First Name,Custom detail\n001,Robin,Never imported';
  const notes = ['Record ID,Associated Contact IDs,Note Body,Activity date', '0001,001,Conversation,unknown', ...excluded].join('\n');
  const initial = await desk.run('start', { source: 'hubspot', account: 'Main', files: [
    file('Original contacts.csv', contacts), file('Notes.csv', notes)] });
  assert.equal(initial.report.losses.tables[1].excluded.length, 20);
  assert.equal(initial.report.losses.tables[1].excludedCount, 28);
  const { id } = await desk.run('approve', { review: initial.review, accepted: true, keep: true });
  await desk.run('park');
  await desk.restart();
  const download = format => desk.current().archive(desk.manager, id, format);
  const listing = desk.user('history').history[0];
  assert.deepEqual(listing.filenames, ['Original contacts.csv', 'Notes.csv']);
  assert.equal(listing.saved, 2);
  const zip = await Open.buffer(await buffer(download()));
  const original = await zip.files.find(f => f.path === 'source-0.csv').buffer();
  assert.equal(original.toString(), contacts);
  const receipt = JSON.parse(download('json'));
  assert.equal(receipt.transfer.files[0].name, 'Original contacts.csv');
  assert.equal(receipt.transfer.files[0].copy, 'source-0.csv');
  assert.equal(receipt.losses.tables[0].archiveDetails[0].populated, 1);
  assert.equal(receipt.losses.tables[1].excluded.length, 28);
  assert.equal(receipt.losses.tables[1].changedRows[0].id, '0001');
  const text = download('txt');
  assert.match(text, /Excluded · n27 · Missing or ambiguous contact link/);
  assert.match(text, /Adjusted · 0001 · Date/);
  assert.doesNotMatch(text, /Never imported/);
  assert.equal(desk.user('discardSource', { id, confirmed: true }).ok, true);
  await desk.restart();
  assert.equal(download(), null);
  assert.equal(download('txt'), text);
  const storage = readdirSync(desk.folder, { recursive: true, withFileTypes: true }).filter(f => f.isFile());
  assert.deepEqual(storage.map(f => f.name).sort(), ['report', 'state']);
  for (const f of storage) assert.doesNotMatch(readFileSync(join(f.parentPath, f.name), 'utf8'), /Original contacts|Never imported|person-key|Missing or ambiguous/);
  assert.ok(desk.user('deleteSaved', { id, confirmed: true }).ok);
  assert.equal(download('txt'), null);
  assert.equal(desk.live.items.length, 1);
});

const archive = async entries => {
  const zip = new yazl.ZipFile();
  for (const [name, data] of Object.entries(entries)) zip.addBuffer(Buffer.from(data), name);
  zip.end();
  return buffer(zip.outputStream);
};

it('reads separate Zoho ZIPs, retains text IDs and excludes notes outside the contact module', async t => {
  const desk = start(t);
  const contacts = await archive({ 'export/Contacts_001.csv': 'Record Id,First Name,Mailing City,Mobile,Custom,Date of Birth\nzcrm_00001,Pat,Toronto,00123,secret,03/04/2001' });
  const notes = await archive({ 'Notes_Contacts.csv': [
    'Record Id,Parent Id,Parent Module,Note Title,Note Content,Created Time',
    'n01,zcrm_00001,Contacts,,First call,2026-02-03 08:00:00-0800',
    'n02,zcrm_00001,Deals,Unrelated,Contract,',
    'n03,00001,Contacts,No link,Second call,',
  ].join('\n') });
  const files = [file('Contacts.zip', contacts), file('Notes.zip', notes)];
  const job = await desk.run('start', { source: 'zoho', account: 'Main', files });
  assert.equal(job.phase, 'review', job.message);
  assert.deepEqual(job.report.losses.tables[1].excluded.map(r => r.id), ['n02', 'n03']);
  assert.match(desk.current().archive(desk.manager, job.id, 'txt'), /Adjusted · zcrm_00001 · Birthday/);
  assert.equal(job.report.losses.tables[0].archiveDetails[0].populated, 1);
  const result = await desk.run('approve', { review: job.review, accepted: true });
  assert.equal(result.phase, 'complete', result.message);
  assert.equal(desk.live.clients[0].external_id, 'zcrm_00001');
  assert.equal(desk.live.clients[0].mobile, '00123');
  assert.equal(JSON.parse(desk.live.clients[0].details).birthday, '');
  assert.equal(desk.live.items[0].client, desk.live.clients[0].id);
  assert.equal(desk.live.items[0].subject, 'First call');
  assert.equal(desk.live.items[0].when_at, '2026-02-03T16:00:00.000Z');
  assert.equal(desk.live.items.length, 1);
  await assert.rejects(readSourceFiles([...files.slice(0, 1), file('Notes.zip', await archive({ 'Deals.csv': 'Other\n1' }))], profiles.zoho), /No .* list found/);
});

it('keeps embedded transcripts together, skips archived contacts and flags updated history on repeat exports', async t => {
  const desk = start(t, null, true);
  const input = text => ({ source: 'onepagecrm', account: 'Main', files: [file('onepagecrm_contacts.csv', [
    'Contact ID,First name,Email (Home),Email (Work),Notes,Call notes,Meeting notes,Archived',
    '007,Lee,home@test.net,work@test.net,"Line 1,\nLine 2",' + text + ',Met in person,no',
    '009,Lee,,,Hidden,Private,,yes',
  ].join('\n'))] });
  const first = await desk.run('start', input('Call'));
  assert.equal(first.total, 4, first.message);
  assert.equal(first.report.losses.tables[0].excluded[0].id, '009');
  const done = await desk.run('approve', { review: first.review, accepted: true });
  assert.equal(done.phase, 'complete', done.message);
  assert.equal(desk.live.clients[0].email, 'work@test.net');
  assert.deepEqual(desk.live.items.map(i => i.subject), ['Line 1,\nLine 2', 'Call', 'Met in person']);
  assert.ok(desk.live.items.every(i => i.client === desk.live.clients[0].id && !i.when_at));
  await desk.run('park');
  const repeat = await desk.run('start', input('Call with changes'));
  assert.equal(repeat.total, 0);
  assert.deepEqual(repeat.report.changes.map(row => row.id), ['calls:007']);
  assert.equal(desk.live.items[1].subject, 'Call');
});

it('keeps project files outside Capsule and never treats an unknown last column as contact history', async t => {
  const desk = start(t);
  const zip = await archive({
    'Data/Contacts.csv': 'Contact ID,Organisation,History,Internal\n001,Company,"First visit\nSecond visit",private',
    'Data/Opportunities.csv': 'ID,History\n1,Not a contact',
    'Data/Projects.csv': 'ID,History\n2,Not a contact',
  });
  const first = await desk.run('start', { source: 'capsule', account: 'Main', files: [file('capsule.zip', zip)] });
  assert.deepEqual(first.report.losses.ignored, ['Opportunities.csv', 'Projects.csv']);
  assert.deepEqual(first.report.losses.tables[0].archive, ['Internal']);
  await desk.run('approve', { review: first.review, accepted: true });
  assert.equal(desk.live.clients[0].name, 'Company');
  assert.deepEqual(desk.live.items.map(r => r.subject), ['First visit\nSecond visit']);
  await desk.run('park');
  const repeat = await desk.run('start', { source: 'capsule', account: 'Main', files: [
    file('Contacts.csv', 'Contact ID,Organisation,Private data\n001,Company,unmapped')] });
  assert.match(repeat.report.losses.unavailable.join(' '), /No history/);
  assert.equal(repeat.total, 0);
});

it('keeps Pipedrive note IDs separate from activity IDs and supports Notes alone on a later import', async t => {
  const desk = start(t);
  const contacts = file('People.csv', 'Person - ID,Person - Name\n01,Lee');
  const note = text => ({ section: 'notes', ...file('Notes.csv', 'Note - ID,Note - Person ID,Note - Content\n21,01,' + text) });
  const first = await desk.run('start', { source: 'pipedrive', account: 'Main', files: [contacts,
    file('Activities.csv', 'Activity - ID,Person ID,Subject\n21,01,Meeting'), note('Noted')] });
  assert.equal(first.total, 3, first.message);
  await desk.run('approve', { review: first.review, accepted: true });
  assert.deepEqual(desk.live.items.map(i => i.external_id), ['21', 'note:21']);
  assert.equal(JSON.parse(desk.live.items[1].details).sourceId, '21');
  await desk.run('park');
  const again = await desk.run('start', { source: 'pipedrive', account: 'Main', files: [contacts, note('Updated')] });
  assert.equal(again.total, 0);
  assert.equal(again.report.changes[0].id, 'note:21');
  assert.equal(again.report.counts[1].outsideFile, 1);
});

it('requires review for Jobber matching, protects ambiguous visits and groups properties without duplicate clients', async t => {
  const desk = start(t, null, true);
  const clients = [
    'J-ID,First Name,Email,Main Phone,Property Street 1,Property City',
    '001_7,Lee,lee@example.org,555-1234,1 King St,Toronto',
    '001_8,Lee,lee@example.org,555-1234,2 Queen St,Toronto',
    '002_9,Sam,shared@example.org,555-2222,3 Beach St,Toronto',
    '003_1,Kim,shared@example.org,555-2222,4 Beach St,Toronto',
  ];
  const visits = [
    'Visit ID,Jobber Client ID,Job #,Date,Visit title,Client email,Client phone,Visit completed,Time tracked',
    'v01,001,31,2026-12-03T09:00:00-0500,Visit,,,Yes,1:15',
    ',,32,2026-12-04,Check pump,LEE@example.org,5551234,Yes,0:30',
    'v03,,33,2026-12-05,Shared,shared@example.org,5552222,Yes,0:30',
    'v04,999,34,2026-12-05,Wrong ID,lee@example.org,5551234,Yes,0:15',
    'v05,001,35,2026-12-06,Unfinished,,,No,',
    ',001,36,2026-12-07,First,,,Yes,0:10',
    ',001,36,2026-12-07,Second,,,Yes,0:20',
    'v08,,37,2026-12-08,Email alone,lee@example.org,,Yes,',
  ];
  const input = rows => ({ source: 'jobber', account: 'Main', files: [
    file('Clients.csv', rows.join('\n')), file('Visits.csv', visits.join('\n'))] });
  const job = await desk.run('start', input(clients));
  assert.equal(job.total, 4, job.message);
  assert.equal(job.report.losses.tables[1].included, 1);
  const checked = await desk.run('match', { review: job.review, matching: true });
  assert.notEqual(checked.review, job.review);
  assert.equal(desk.user('approve', { id: job.id, review: job.review, accepted: true }).ok, false);
  assert.equal(desk.live.clients.length, 0);
  const report = checked.report.losses.tables[1];
  assert.deepEqual(report.links, [{ id: 'job-32@2026-12-04', client: '001' }]);
  assert.equal(report.excludedCount, 6);
  assert.deepEqual(report.excluded.map(e => e.id), ['v03', 'v04', 'v05', 'Visits row 7', 'Visits row 8', 'v08']);
  await desk.run('park');
  await desk.restart();
  const reopened = await desk.run('restore', { id: job.id });
  assert.equal(reopened.total, 5);
  const done = await desk.run('approve', { review: reopened.review, accepted: true });
  assert.equal(done.phase, 'complete', done.message);
  assert.deepEqual(done.report.changes, []);
  assert.equal(desk.live.clients.length, 3);
  const person = desk.live.clients[0];
  assert.deepEqual(JSON.parse(person.details).sites.map(site => site.address), ['1 King St, Toronto', '2 Queen St, Toronto']);
  assert.deepEqual(desk.live.items.map(i => i.duration), [75, 30]);
  assert.ok(desk.live.items.every(i => i.client === person.id && i.kind === 'log'));
  assert.equal(desk.live.items[0].when_at, '2026-12-03T14:00:00.000Z');
  assert.equal(desk.live.items[1].when_at, null);
  assert.match(JSON.parse(desk.live.items[1].details).notes, /2026-12-04/);
  const receipt = desk.current().archive(desk.manager, job.id, 'txt');
  assert.match(receipt, /Matched · job-32@2026-12-04 · Contact 001/);
  assert.doesNotMatch(receipt, /example.org|5551234/);
  await desk.run('park');
  const next = await desk.run('start', input([clients[0], ...clients.slice(1).reverse()]));
  const repeat = await desk.run('match', { review: next.review, matching: true });
  assert.equal(repeat.total, 0);
  assert.deepEqual(repeat.report.changes, []);
});

it('combines consecutive ZIP parts in order and refuses gaps, mixed headings and duplicate uploads', async () => {
  const first = 'Contact ID,First name,Email (Home),Email (Work)\n001,Sam,home@test.net,',
    second = 'Contact ID,First name,Email (Home),Email (Work)\n002,Lee,other@test.net,work@test.net';
  const parts = { 'Contacts_002.csv': second, 'Contacts_001.csv': first };
  const load = async entries => readSourceFiles([file('export.zip', await archive(entries))], profiles.onepagecrm);
  const result = convert({ source: 'onepagecrm', account: 'Main' }, await load(parts));
  assert.deepEqual(result.losses.parts.map(p => p.name), ['Contacts_001.csv', 'Contacts_002.csv']);
  const [header, ...people] = result.data.contacts;
  assert.deepEqual(people.map(r => r[header.indexOf('Email')]), ['home@test.net', 'work@test.net']);
  assert.deepEqual(result.losses.tables[0].changedRows.map(c => [c.id, c.field]), [['002', 'Email (Home)']]);
  await assert.rejects(load({ 'Contacts_001.csv': first, 'Contacts_003.csv': second }), /consecutive/);
  await assert.rejects(load({ ...parts, 'Contacts_002.csv': 'Contact ID,First name\n002,Lee' }), /columns/);
  await assert.rejects(readSourceFiles([file('Export.zip', await archive({ 'Contacts.csv': profiles.zoho.example,
    'Notes.csv': profiles.zoho.historyExample })), file('Notes.csv', profiles.zoho.historyExample)], profiles.zoho), /only once/);
});
