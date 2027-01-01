import { afterAll, expect, it, vi } from 'vitest';
import { parseBulkPackManifest } from '@recued/contracts';
import { selectRecordsMigrationRoute } from '../../records/migration.js';
import { prepareRecordsReviewTarget } from '../../records/pack-review.js';
import { composeImports } from '../../serve/compose-imports.js';
import { closeComposedServers } from '../helpers/composed-server.js';
import { shippedPack } from '../helpers/shipped-pack.js';
import { closeShopFloors, shopFloor } from '../helpers/shop-floor.js';

afterAll(async () => { await closeShopFloors(); await closeComposedServers(); });
it('upgrades the original register and the team version without rewriting their data', async () => {
  const pack = shippedPack('customer-desk'), parsed = parseBulkPackManifest(pack.manifest);
  if (!parsed.ok) throw new Error('Customer Desk must be installable');
  const { manifest } = parsed;
  const target = await prepareRecordsReviewTarget({ manifest, recipes: pack.recipes.map((recipe) => ({
    recipe, slug: recipe.recipe_id, version: recipe.version, publisher_id: manifest.publisher,
  })) });
  if (!target) throw new Error('Expected a Records pack');
  for (const version of [1, 2, 3, 4, 5]) {
    const steps = selectRecordsMigrationRoute(target.migration_plans, version, manifest.version).flatMap((plan) => plan.steps);
    expect(steps.every((step) => step.op === 'core.records.verify-migration')).toBe(true);
    expect(steps.map((step) => step.args.kind).sort()).toEqual(['attachment', 'bookmark', 'client', 'entry', 'options', ...version >= 3 ? ['portal'] : [], 'remark']);
  }
});
it('links history by reference, checks assignment on each request and refuses a stale office edit', async () => {
  const floor = await shopFloor(['shop-app', 'customer-desk'].map(shippedPack));
  const setup = 'set-up-shop-phone';
  const office = await floor.member('Desk', [setup, 'add-desk-contact', 'edit-desk-contact', 'add-desk-entry', 'edit-desk-entry',
    'read-customer-desk', 'merge-desk-contacts', 'set-desk-fields', 'save-desk-view', 'read-desk-history', 'attach-desk-file']);
  const tech = [setup, 'read-assigned-jobs', 'open-assigned-job', 'report-job-progress', 'note-assigned-job', 'open-job-file'];
  const lee = await floor.member('Lee', tech), sam = await floor.member('Sam', tech);
  const call = async (actor: typeof office, name: string, args: Record<string, unknown> = {}) => {
    const res = await actor.tap(name, args);
    expect(res.ok, name + ' ' + JSON.stringify(res.errors) + res.raw.slice(-450)).toBe(true);
    return res.answer;
  };
  for (const [who, name] of [[office, 'Desk'], [lee, 'Lee'], [sam, 'Sam']] as const) await call(who, setup, { name });
  const contact = { id: 'jackson-1', tap: 'contact-id', name: 'Taylor Jackson', details: '{"work":"00123"}', external_source: 'source', external_account_id: '55', external_id: '0099' };
  await call(office, 'add-desk-contact', contact);
  await call(office, 'set-desk-fields', { id: 'settings', tap: 'settings1', seen: 0, details: '{"fields":[]}' });
  await call(office, 'save-desk-view', { tap: 'bookmark1', details: '{"name":"Today"}', shared: true });
  const job = { id: 'visit0001', tap: 'add-visit', client: contact.id, kind: 'job', state: 'Scheduled', subject: 'Visit', details: '{}', assignee: lee.contract_id, when_at: '2026-12-28T12:30:00.000Z' };
  await call(office, 'add-desk-entry', job);
  const log = { ...job, id: 'call00001', kind: 'log', state: 'Recorded', tap: 'log-staff', subject: 'Call', assignee: '', when_at: '', bell: '2020-12-28T12:30:00Z' };
  await call(office, 'add-desk-entry', log);
  const read = await call(office, 'read-customer-desk');
  expect(read.clients).toMatchObject([{ external_id: '0099', details: contact.details }]);
  expect(read.items).toHaveLength(2);
  expect(read.shared).toHaveLength(1);
  expect((await call(lee, 'read-assigned-jobs')).items).toMatchObject([{ id: job.id }]);
  expect((await call(sam, 'read-assigned-jobs')).items).toEqual([]);
  const id = job.id;
  expect((await sam.tap('open-assigned-job', { id })).ok).toBe(false);
  const file = { id, picture: 'snap0001', kind: 'photo', fingerprint: 'hash', file: 'sample.jpg', bytes: 100 };
  await call(office, 'attach-desk-file', file);
  await call(lee, 'note-assigned-job', { id, tap: 'note0001', message: 'At the side door' });
  const open = await call(lee, 'open-assigned-job', { id });
  expect(open.name).toBe(contact.name);
  expect(open.notes).toMatchObject([{ message: 'At the side door' }]);
  expect((await call(lee, 'open-job-file', { id: file.picture })).id).toBe(file.picture);
  const start = { id, seen: open.item._record.revision, state: 'Working', tap: 'start-job' };
  expect((await lee.tap('report-job-progress', { ...start, state: 'Completed' })).ok).toBe(false);
  const started = await call(lee, 'report-job-progress', start);
  expect((await call(lee, 'report-job-progress', start)).already).toBe(true);
  const assign = { ...job, tap: 'reassign', state: 'Working', assignee: sam.contract_id, seen: start.seen };
  expect((await office.tap('edit-desk-entry', assign)).ok).toBe(false);
  const moved = await call(office, 'edit-desk-entry', { ...assign, seen: started.revision });
  expect((await lee.tap('open-job-file', { id: file.picture })).ok).toBe(false);
  expect((await lee.tap('report-job-progress', { ...start, tap: 'next', seen: moved.revision })).ok).toBe(false);
  expect((await call(sam, 'open-assigned-job', { id })).item.assignee).toBe(sam.contract_id);
  const next = await call(sam, 'report-job-progress', { id, tap: 'wait-for-part', seen: moved.revision, state: 'Waiting for parts' });
  const resumed = await call(sam, 'report-job-progress', { id, tap: 'resume', seen: next.revision, state: 'Working' });
  await call(sam, 'report-job-progress', { id, tap: 'return', seen: resumed.revision, state: 'Return visit' });
  expect((await call(sam, 'open-assigned-job', { id })).notes).toHaveLength(5);
  const told: unknown[] = [];
  floor.storage.eventBus!.subscribe('the owner', { kinds: ['notification.notify'] }, (event) => { told.push(event); });
  expect((await floor.owner('daily-desk-briefing')).errors).toEqual([]);
  expect(told).toMatchObject([{ text: expect.stringContaining('Overdue follow-ups · 1\nWaiting or due back · 1\nUnassigned jobs · 0') }]);
  expect(JSON.stringify(told)).not.toContain(contact.name);
  const primary = { id: 'other', tap: 'add-other', name: 'Taylor', details: '{}' };
  const added = await call(office, 'add-desk-contact', primary);
  const contacts = (await call(office, 'read-customer-desk')).clients;
  const revision = contacts.find((x: any) => x.id === contact.id)._record.revision;
  const join = { ...primary, tap: 'merge-tap', seen: added.revision, other: contact.id, revision };
  expect((await office.tap('merge-desk-contacts', { ...join, revision: revision + 1 })).ok).toBe(false);
  await call(office, 'merge-desk-contacts', join);
  const merged = await call(office, 'read-customer-desk');
  expect(merged.items.map((r: any) => r.client)).toEqual([primary.id, primary.id]);
  expect(merged.clients.find((r: any) => r.id === contact.id)).toMatchObject({ archived: true, merged_into: primary.id });
  expect((await call(sam, 'open-assigned-job', { id })).name).toBe('Taylor');
  expect((await call(office, 'read-desk-history')).rows).toContainEqual(expect.objectContaining({ who: 'Lee', thing: id }));
}, 180_000);

it('limits each page to one current job and accepts each customer reply once', async () => {
  const floor = await shopFloor(['shop-app', 'customer-desk'].map(shippedPack));
  const office = await floor.member('Office', ['set-up-shop-phone', 'add-desk-contact', 'add-desk-entry', 'edit-desk-entry', 'share-desk-job',
    'read-customer-desk', 'report-desk-progress']);
  const page = await floor.member('Page', ['read-service-visit', 'reply-to-service-visit']);
  const call = async (actor: typeof office, name: string, args: Record<string, unknown> = {}) => {
    const res = await actor.tap(name, args);
    expect(res.ok, name + ' ' + JSON.stringify(res.errors) + res.raw.slice(-650)).toBe(true);
    return res.answer;
  };
  await call(office, 'set-up-shop-phone', { name: 'Dana' });
  await call(office, 'add-desk-contact', { id: 'only', tap: 'only', name: 'Secret customer', details: '{}' });
  const job = { id: 'client-job', client: 'only', tap: 'create-job', kind: 'job', subject: 'Private subject', amount: 2000,
    details: '{"notes":"Private note"}', state: 'Scheduled', when_at: '2031-05-01T12:00:00Z' };
  const created = await call(office, 'add-desk-entry', job);
  const share = { id: job.id, tap: 'issue', link: 'first', seen: 0, job_rev: created.revision, title: 'Kitchen service',
    currency: 'CAD', enabled: true, expires: Date.now() + 86_400_000, priced: false };
  await call(office, 'share-desk-job', share);
  const view = () => call(page, 'read-service-visit', { link: 'first' });
  const shown = await view();
  expect(shown.title).toBe('Kitchen service');
  expect(JSON.stringify(shown)).not.toMatch(/Private|Secret|2000/);
  const reply = { link: 'first', page: shown.page, seen: shown.revision, tap: 'reply-id', message: 'Confirmed' };
  await call(page, 'reply-to-service-visit', reply);
  await call(page, 'reply-to-service-visit', reply);
  expect((await call(office, 'read-customer-desk')).notes).toHaveLength(1);
  const started = await call(office, 'report-desk-progress', { id: job.id, tap: 'arrived', seen: created.revision, state: 'Working', occurred: '2026-12-25T10:00:00Z' });
  expect((await page.tap('reply-to-service-visit', { ...reply, tap: 'outdated' })).ok).toBe(false);
  const report = '{"summary":"Fixed"}';
  const completed = await call(office, 'report-desk-progress', { id: job.id, tap: 'finished', seen: started.revision, state: 'Completed', report });
  expect((await view()).report).toBe(report);
  const rotated = { ...share, job_rev: completed.revision, seen: shown.page, tap: 'rotate', link: 'second', priced: true };
  await call(office, 'share-desk-job', rotated);
  expect((await page.tap('read-service-visit', { link: 'first' })).ok).toBe(false);
  const latest = await call(page, 'read-service-visit', { link: 'second' });
  expect(latest.price).toBe(2000);
  await call(office, 'share-desk-job', { ...rotated, tap: 'expired', link: 'third', seen: latest.page, expires: Date.now() - 1000 });
  expect((await page.tap('read-service-visit', { link: 'third' })).ok).toBe(false);
}, 150_000);

it('continues a large register through the staff contract and keeps field work scoped', async () => {
  const floor = await shopFloor(['shop-app', 'customer-desk'].map(shippedPack));
  const office = await floor.member('Desk', ['set-up-shop-phone', 'read-customer-desk', 'add-desk-contact', 'add-desk-entry', 'count-open-desk-jobs']);
  const field = await floor.member('Lee', ['read-assigned-jobs']);
  await office.tap('set-up-shop-phone', { name: 'Desk' });
  await office.tap('add-desk-contact', { id: 'client1', name: 'Taylor', tap: 'newclient', details: '{}' });
  const store = floor.storage.recordsStore!, spy = vi.spyOn(store, 'execute');
  const job = { id: 'job-0', tap: 'add-job', client: 'client1', kind: 'job', state: 'Pending', subject: 'Visit', details: '{}', assignee: field.contract_id };
  expect((await office.tap('add-desk-entry', job)).ok).toBe(true);
  const [seed] = spy.mock.calls.find(([call]) => call.binding.entity === 'entry' && call.binding.action === 'create')!;
  spy.mockRestore();
  const args = seed.args as { values: Record<string, unknown> };
  for (let i = 1; i <= 1001; i++) await store.execute({ ...seed, args: { id: 'job-' + i, values: { ...args.values, assignee: '' } } });
  const read = 'read-customer-desk';
  expect((await office.tap(read)).ok).toBe(false);
  const directory = await office.tap(read, { register_part: 'directory', register_order: '-_record.updated_at' });
  expect(directory.answer.clients[0].id).toBe('client1');
  expect(directory.answer.items?.length ?? 0).toBe(0);
  const outside = await office.tap(read, { register_part: 'items', register_prefix: '0' });
  expect(outside.answer.items).toEqual([]);
  const first = await office.tap(read, { register_part: 'first' });
  expect(first.ok, first.raw.slice(-400)).toBe(true);
  expect(first.answer.items.length).toBe(1000);
  const inside = await office.tap(read, { register_part: 'items', register_prefix: 'cli' });
  expect(inside.answer.items.length).toBe(1000);
  expect(inside.answer.items[0]._record.updated_at).toBeGreaterThan(0);
  const next = await office.tap(read, { register_part: 'items', register_cursor: first.answer.continuation.items });
  expect(next.ok, next.raw.slice(-400)).toBe(true);
  expect(new Set([...first.answer.items, ...next.answer.items].map(r => r.id)).size).toBe(1002);
  expect(next.answer.continuation.items).toBeFalsy();
  expect((await field.tap('read-assigned-jobs', { register_part: 'first' })).answer.items).toMatchObject([{ id: job.id }]);
  expect((await office.tap('count-open-desk-jobs')).answer.number).toBe(1002);
}, 180_000);

it('takes a reviewed list in parts, checks every linked contact, and saves it as the manager who approved it', async () => {
  const floor = await shopFloor(['shop-app', 'customer-desk'].map(shippedPack));
  const imports = composeImports({ storage: floor.storage, execution: floor.execution, canRun: () => true, changed: () => {}, appLabel: () => undefined })!;
  const lists = ['set-up-shop-phone', 'import-desk-contacts', 'import-desk-history', 'save-desk-import', 'read-customer-desk', 'read-desk-history', 'add-desk-contact'];
  const manager = await floor.member('Manager', lists), second = await floor.member('Second', lists);
  await manager.tap('set-up-shop-phone', { name: 'Manager' });
  await second.tap('set-up-shop-phone', { name: 'Second' });
  const hand = async (recipe: string, list: string, rows: object[], last = false) => {
    const reply = await manager.call(recipe, { rows, list, last });
    const { status, action_ref } = JSON.parse(reply.raw);
    return status === 'import' ? action_ref as string : reply.errors.join();
  };
  const state = async (ref: string) => JSON.parse((await manager.follow(ref)).raw).import;
  const approve = async (ref: string, who = manager) => who.tap('save-desk-import', { import_id: ref, review_id: (await state(ref)).review.review_id });
  const saved = async () => {
    const pages: any = { clients: [], items: [] };
    for (const name of ['clients', 'items']) for (let cursor = ''; cursor !== null;) {
      const { answer } = await manager.tap('read-customer-desk', { register_part: name, register_cursor: cursor });
      pages[name].push(...answer[name]);
      cursor = answer.continuation[name] || null;
    }
    return pages;
  };
  const rows = Array.from({ length: 1250 }, (_, i) => ({ id: 'client-' + i, tap: 'import-' + i, name: 'Customer ' + i, category: '', email: '', mobile: '', archived: i === 7,
    external_source: 'vendor', external_account_id: '01', external_id: 'a' + i, changed_by: 'Other', details: '{}' }));
  expect(await hand('import-desk-contacts', 'unnamed', [{ ...rows[0], name: '' }], true)).toMatch(/Review the names/);
  expect(await hand('import-desk-contacts', 'large', rows.slice(0, 1001), true)).toMatch(/up to 1,000 records/);
  const contacts = await hand('import-desk-contacts', 'contacts', rows.slice(0, 1000));
  expect(await hand('import-desk-contacts', 'contacts', rows.slice(1000), true)).toBe(contacts);
  await imports.tick();
  expect((await state(contacts)).review).toMatchObject({ new: 1250, changed: 0, refused: 0, can_take: false });
  expect((await saved()).clients).toEqual([]);
  // What the register cannot take is named, with the reason, before anything is saved.
  const long = await hand('import-desk-contacts', 'long', [{ ...rows[0], id: 'long', name: 'Robin '.repeat(1000) }, rows[1]!], true);
  await imports.tick();
  expect(await state(long)).toMatchObject({ review: { new: 1, refused: 1 }, problems: [{ label: expect.stringMatching(/^Robin Robin/), reason: expect.stringMatching(/name/) }] });
  // Another manager's list is not theirs to approve, whatever they are allowed.
  expect((await approve(contacts, second)).errors.join()).toMatch(/no such import/);
  const yes = await approve(contacts);
  expect(yes.answer, yes.errors.join()).toEqual({ done: true, id: contacts });
  await imports.tick();
  expect(await state(contacts)).toMatchObject({ phase: 'finished', saved: 1250 });

  const log = (i: number, more = {}) => ({ id: 'log-' + i, tap: 'at-' + i, client: 'client-' + i, kind: 'log', state: 'Recorded', subject: 'Note ' + i, archived: false,
    when_at: null, bell: null, duration: 0, amount: 0, external_source: 'vendor', external_account_id: '01', external_id: 'n' + i, details: '{}', ...more });
  // Nearly a thousand different contacts, so the one that is wrong is among the last that are looked up.
  const logs = Array.from({ length: 950 }, (_, i) => log(i < 8 ? 0 : i));
  logs.forEach((one, i) => { one.id = 'log-' + i; one.external_id = 'n' + i; });
  logs[1] = { ...logs[1]!, kind: 'job', state: 'Completed', when_at: '2026-06-01T12:30:00Z', bell: '2026-06-02T08:00:00Z', duration: 45, amount: 1250, archived: true } as any;
  for (const [i, wrong, why] of [[1, { client: 'unknown' }, /linked contact is missing/], [2, { client: 'client-7' }, /linked contact is archived/],
    [3, { state: 'Won' }, /supported type of work/], [4, { duration: -1 }, /positive duration/]] as const) {
    expect(await hand('import-desk-history', 'wrong-' + i, [...logs, log(900, wrong)], true)).toMatch(why);
  }
  const history = await hand('import-desk-history', 'history', logs, true);
  await imports.tick();
  expect((await approve(history)).ok).toBe(true);
  await imports.tick();
  const all = await saved();
  expect([all.clients.length, all.items.length]).toEqual([1250, 950]);
  expect(new Set(all.clients.map((r: any) => r.changed_by + r.changed_by_id))).toEqual(new Set(['Manager' + manager.contract_id]));
  expect(all.clients.find((r: any) => r.id === 'client-7')).toMatchObject({ archived: true, last_tap: 'import-7', external_id: 'a7' });
  expect(all.items.find((r: any) => r.id === 'log-1')).toMatchObject({ client: 'client-0', kind: 'job', state: 'Completed', archived: true, duration: 45, amount: 1250, assignee: '',
    when_at: '2026-06-01T12:30:00.000Z', bell: '2026-06-02T08:00:00.000Z', changed_by: 'Manager' });
  expect((await manager.tap('read-desk-history')).answer.rows.map((r: any) => [r.who, r.what])).toEqual([['Manager', 'Approved an import · 950 records'], ['Manager', 'Approved an import · 1250 records']]);
  await imports.stop();
}, 120_000);
