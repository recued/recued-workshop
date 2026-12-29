/** WORKSHOP_SCALE=1 npm run test:packs -- customer-desk/scale
 * Only fixture seeding uses SQL, in the disposable shop. Read through the
 * installed pack and real staff contract, including Recued's namespace budget. */
import { pathToFileURL } from 'node:url';
import { afterAll, expect, it } from 'vitest';
import { closeComposedServers } from '../helpers/composed-server.js';
import { shippedPack } from '../helpers/shipped-pack.js';
import { closeShopFloors, shopFloor } from '../helpers/shop-floor.js';

afterAll(async () => { await closeShopFloors(); await closeComposedServers(); });
it.runIf(process.env.WORKSHOP_SCALE === '1')('reads 50,000 contacts and 100,000 activities through the office contract', async () => {
  const floor = await shopFloor(['shop-app', 'customer-desk'].map(shippedPack));
  const office = await floor.member('Desk', ['set-up-shop-phone', 'read-customer-desk', 'count-open-desk-jobs', 'add-desk-entry']);
  const field = await floor.member('Field', ['read-assigned-jobs']);
  await office.tap('set-up-shop-phone', { name: 'Desk' });
  const { db } = floor.storage;
  const { publisher, slug, version } = shippedPack('customer-desk').manifest;
  const args = { publisher, slug, version, who: office.contract_id, now: Date.now() - 200000 };
  const columns = '(publisher,pack_slug,kind,pk,version,revision,created_at,updated_at,created_by,updated_by,payload_bytes,s1,s2,s3,s4,s8,s9,s10,b1,t1,t2)';
  const seq = (last: number) => `WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<${last})`;
  const meta = '@version,1,@now+i,@now+i,@who,@who,160';
  db.transaction(() => {
    db.prepare(`${seq(50000)} INSERT INTO core_records ${columns}
      SELECT @publisher,@slug,'client','c'||i,${meta},'Person '||i,'Area '||(i%12),'555'||i,'p'||i||'@example.org',
        'Desk',@who,'contact'||i,0,'{"company":"Local"}',NULL FROM n`).run(args);
    db.prepare(`${seq(100000)} INSERT INTO core_records ${columns}
      SELECT @publisher,@slug,'entry','a'||i,${meta},'c'||(1+(i-1)%50000),CASE WHEN i%10=0 THEN 'job' ELSE 'log' END,
        CASE WHEN i%10=0 THEN 'Pending' ELSE 'Recorded' END,'','Desk',@who,'call'||i,0,'Service '||i,'{}' FROM n`).run(args);
    db.prepare('UPDATE core_record_namespaces SET row_count=150000,payload_bytes=24000000 WHERE publisher=? AND pack_slug=?').run(publisher, slug);
  })();
  const { makeRegisterSearch } = await import(pathToFileURL(process.env.WORKSHOP_ROOT + '/app/server/register-search.mjs').href);
  const search = makeRegisterSearch({ wait: 600_000 });
  const began = performance.now();
  const seen = { clients: new Set<string>(), items: new Set<string>() };
  let calls = 0, failure = '';
  const read = async (args: Record<string, string>) => {
    calls++;
    const reply = await office.tap('read-customer-desk', args);
    if (!reply.ok) failure = reply.errors.join() || reply.raw.slice(-600);
    for (const name of ['clients', 'items'] as const) {
      for (const row of reply.answer?.[name] ?? []) seen[name].add(row.id);
    }
    return { ok: reply.ok, answer: reply.answer };
  };
  const ask = async (tab: string, filters = {}, fresh = false) => {
    const start = performance.now();
    const result = await search('desk', { page: { tab, filters }, fresh }, read, []);
    expect(result.ok && !result.pending, failure).toBe(true);
    const bytes = Buffer.byteLength(JSON.stringify(result));
    console.log(tab, Math.round(performance.now() - start), 'ms', bytes, 'bytes', calls, 'cumulative reads');
    expect(bytes).toBeLessThan(120_000);
    return result.answer;
  };
  const today = await ask('Today');
  expect(today.window.today.counts.jobs).toBe(10000);
  expect(today.window.active).toBe(50000);
  expect(today.items).toHaveLength(60);
  for (const [name, n, id] of [['clients', 50000, 'c'], ['items', 100000, 'a']] as const) {
    expect(seen[name].size).toBe(n);
    for (let i = 1; i <= n; i++) if (!seen[name].has(id + i)) throw new Error('Skipped ' + id + i);
  }
  const full = calls;
  expect((await ask('Reports')).window.report.activities).toBe(100000);
  expect((await ask('Activity', { q: 'p50000@', category: 'Area 8' })).items.map((r: { id: string }) => r.id)).toEqual(['a50000', 'a100000']);
  expect(calls).toBe(full);
  expect((await office.tap('count-open-desk-jobs')).answer.number).toBe(10000);
  const saved = await office.tap('add-desk-entry', { id: 'extra', tap: 'save', kind: 'job', state: 'Pending', assignee: field.contract_id,
    subject: 'Just added', client: 'c1', details: '{}' });
  expect(saved.ok, saved.errors.join()).toBe(true);
  expect((await office.tap('count-open-desk-jobs')).answer.number).toBe(10001);
  const assigned = await field.tap('read-assigned-jobs', { register_part: 'first' });
  expect(assigned.answer.items.map((r: { id: string }) => r.id)).toEqual(['extra']);
  const next = await ask('Activity', { q: 'Just added' }, true);
  expect(next.window.items).toBe(100001);
  expect(next.items[0].id).toBe('extra');
  expect(calls - full).toBeLessThan(full / 2);
  console.log('Full read and updates ms', Math.round(performance.now() - began));
}, 1_800_000);
