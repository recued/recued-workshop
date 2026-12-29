import assert from 'node:assert/strict';
import { it } from 'node:test';
import { makeRegisterSearch } from '../app/server/register-search.mjs';

const clock = Date.parse('2026-03-08T17:00:00Z');
const staff = [{ id: 'desk', name: 'Desk' }, { id: 'pat', name: 'Pat' }];
const client = n => ({ id: 'c' + n, name: 'Person ' + n, email: 'p' + n + '@example.org', category: 'Area ' + n % 12,
  external_source: 'vendor', external_account_id: 'Main', external_id: String(n), details: '{"company":"Local"}',
  _record: { revision: 1, updated_at: n, created_at: n } });
const item = n => ({ id: 'a' + n, client: 'c' + n, kind: n % 10 ? 'log' : 'job', state: n % 10 ? 'Recorded' : 'Pending',
  subject: 'Service ' + n, duration: 1, details: '{}', _record: { revision: 1, updated_at: n, created_at: n } });
const list = (n, create) => Array.from({ length: n }, (_, i) => create(n - i));

function register(source, { who = 'desk', size = 1000 } = {}) {
  const data = { clients: [], items: [], files: [], notes: [], links: [], mine: [], shared: [], ...source };
  const calls = [];
  async function read({ register_order, register_part, register_cursor, register_prefix }) {
    assert.equal(register_order, '-_record.updated_at');
    calls.push(register_part);
    const answer = { who, continuation: {} };
    for (const name of register_part === 'directory' ? Object.keys(data).filter(n => n !== 'items') : [register_part]) {
      const start = Number(register_cursor), end = start + size;
      const list = name !== 'items' || !register_prefix ? data[name] : data[name].filter(r => r.client.startsWith(register_prefix));
      answer[name] = list.slice(start, end);
      if (end < list.length) answer.continuation[name] = String(end);
    }
    return { ok: true, answer };
  }
  return { calls, read };
}

it('opens an empty office with no cursors and refuses a missing contact list', async () => {
  const search = makeRegisterSearch();
  const { read } = register({});
  const body = { page: { tab: 'Today' } };
  const result = await search('desk', body, read, staff);
  assert.deepEqual(result.answer.clients, []);
  assert.deepEqual(result.answer.items, []);
  const missing = async args => {
    const page = await read(args);
    delete page.answer.clients;
    return page;
  };
  assert.equal((await search('desk', body, missing, staff)).ok, false);
});

it('counts before paging, scopes linked details and checks open work and conflicts outside a contact page', async () => {
  const jobs = list(85, n => ({ ...item(n), client: 'c1', kind: 'log', state: 'Recorded' }));
  const visit = { ...item(90), client: 'c1', assignee: 'pat', when_at: '2026-03-08T05:00:00Z', bell: '2026-03-08T06:00:00Z', duration: 60 };
  const { read } = register({ clients: [client(1)], items: [...jobs, visit],
    notes: [{ id: '1', entry: 'a90', message: 'Visit' }, { id: '2', entry: 'a76', message: 'Other' }],
    files: [{ id: 'f1', entry: 'a90' }], links: [{ id: 'a90', share: 'abc' }] });
  const search = makeRegisterSearch({ now: () => clock });
  const ask = async (page, args) => (await search('desk', { page, ...args }, read, staff)).answer;
  const history = await ask({ tab: 'Contacts', contact: true, id: 'c1', offset: 60 });
  assert.equal(history.window.total, 86);
  assert.equal(history.items.length, 26);
  assert.ok(history.window.openWork);
  assert.equal(history.window.nextAction.id, 'a90');
  assert.equal(history.notes.length, 0);
  const detail = await ask({ tab: 'Activity', id: 'a90' });
  assert.deepEqual(detail.notes.map(n => n.message), ['Visit']);
  assert.equal(detail.files[0].id, 'f1');
  delete detail.links[0].share;
  assert.equal((await ask({ tab: 'Jobs', id: 'a90' })).links[0].share, 'abc');
  const action = { action: 'schedule', jobs: [visit], exclude: [] };
  assert.match((await ask(null, action)).issues[0], /Pat has an overlap/);
  assert.deepEqual((await ask(null, { ...action, exclude: ['a90'] })).issues, []);
  const result = await ask({ tab: 'Reports' });
  assert.equal(result.items.length, 0);
  assert.equal(result.window.report.minutes, 145);
  assert.deepEqual(result.window.report.staff.at(-1), ['pat', 1]);
});

it('uses a staff member’s saved time zone for search, Today and calendar across a short day', async () => {
  const items = ['2026-03-08T04:59:59Z', '2026-03-08T05:00:00Z', '2026-03-09T03:59:59Z', '2026-03-09T04:00:00Z']
    .map((when_at, n) => ({ ...item(n + 1), when_at, details: '{"values":{"s1":"blue"}}' }));
  const search = makeRegisterSearch({ now: () => clock });
  const data = { clients: list(80, client), items };
  const a = register({ ...data, mine: [{ id: '1', details: '{"zone":"America/Toronto"}' }] });
  const b = register(data, { who: 'other' });
  const query = { zone: 'UTC', page: { tab: 'Activity', filters: { from: '2026-03-08', to: '2026-03-08', field: 's1', value: 'Blue' } } };
  const ask = async (page = query.page, source = a) =>
    (await search(source === a ? 'desk' : 'other', { ...query, page }, source.read, staff)).answer;
  assert.deepEqual((await ask()).items.map(r => r.id), ['a2', 'a3']);
  assert.deepEqual((await ask(undefined, b)).items.map(r => r.id), ['a1', 'a2']);
  assert.deepEqual((await ask({ tab: 'Calendar', format: 'Day', date: '2026-03-08' })).items.map(r => r.id), ['a2', 'a3']);
  assert.equal((await ask({ tab: 'Today' })).window.today.counts.planned, 2);
  assert.deepEqual(a.calls, ['directory', 'items']);
  assert.deepEqual(b.calls, ['directory', 'items']);
});

it('coalesces cold polls and refreshes past tied edits, keeping the unchanged tail and refusing a failed page', async () => {
  let advance, revision = 1;
  const search = makeRegisterSearch({ wait: 5, changes: () => revision });
  const clients = list(100, client);
  const { read, calls } = register({ clients }, { size: 10 });
  const page = { tab: 'Contacts' };
  const delayed = new Promise(resolve => { advance = resolve; });
  const held = args => args.register_part === 'directory' ? delayed.then(() => read(args)) : read(args);
  assert.ok((await search('desk', { page }, held, staff)).pending);
  const pending = search('desk', { page, poll: true }, held, staff);
  advance();
  assert.equal((await pending).answer.window.total, 100);
  assert.equal(calls.length, 11);
  for (let i = 0; i < 12; i++) {
    const c = clients.pop();
    clients.unshift({ ...c, category: 'Edited', _record: { updated_at: 100, revision: 2 } });
  }
  revision++;
  const refreshed = await search('desk', { page: { ...page, filters: { category: 'Edited' } } }, read, staff);
  assert.equal(refreshed.answer.window.total, 12);
  assert.equal((await search('desk', { page }, read, staff)).answer.window.total, 100);
  assert.deepEqual(calls.slice(11), ['directory', 'clients', 'items']);
  const broken = args => args.register_part === 'directory' ? read(args) : { ok: false, why: 'out' };
  assert.deepEqual(await search('desk', { page, fresh: true }, broken, staff), { ok: false, why: 'out' });
});

it('pages and searches the same 50,000 contacts and 100,000 activities without fetching the register again',
  { skip: process.env.WORKSHOP_SCALE !== '1' }, async () => {
    const { read, calls } = register({ clients: list(50_000, client), items: list(100_000, n => ({ ...item(n), client: 'c' + ((n - 1) % 50_000 + 1) })) });
    const search = makeRegisterSearch();
    const ask = async (tab, filters, offset) => {
      const start = performance.now();
      const result = await search('desk', { page: { tab, filters, offset } }, read, staff);
      const bytes = Buffer.byteLength(JSON.stringify(result));
      console.log(tab, Math.round(performance.now() - start), 'ms', bytes, 'bytes');
      assert.ok(bytes < 100_000);
      return result.answer;
    };
    const first = await ask('Today');
    assert.equal(first.window.today.counts.jobs, 10_000);
    assert.equal(first.window.active, 50_000);
    assert.equal(first.items.length, 60);
    const initial = calls.length;
    const last = await ask('Contacts', {}, 49_980);
    assert.equal(last.clients.length, 20);
    assert.equal(last.clients.at(-1).id, 'c50000');
    const found = await ask('Activity', { category: 'Area 8', q: 'P50000@' });
    assert.deepEqual(found.items.map(r => r.id), ['a50000', 'a100000']);
    assert.equal(found.clients.length, 1);
    const jobs = await ask('Jobs', { state: 'active' });
    assert.equal(jobs.window.total, 10000);
    assert.equal(jobs.items.length, 60);
    const report = await ask('Reports');
    assert.equal(report.window.report.activities, 100_000);
    assert.equal(report.window.report.minutes, 100_000);
    assert.equal(calls.length, initial);
  });
