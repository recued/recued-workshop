/** The whole way of an import, with the app's own door and import service against this Recued. Only the vendor is made up. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { handleConnectionEnroll } from '../../connection-handler.js';
import { composeImports } from '../../serve/compose-imports.js';
import { closeComposedServers } from '../helpers/composed-server.js';
import { shippedPack } from '../helpers/shipped-pack.js';
import { closeShopFloors, shopFloor } from '../helpers/shop-floor.js';

const app = (path: string) => import(/* @vite-ignore */ pathToFileURL(join(process.env.WORKSHOP_ROOT!, path)).href);
const IMPORTS = ['import-desk-contacts', 'import-desk-history', 'save-desk-import'];
let floor: Awaited<ReturnType<typeof shopFloor>>, imports: any, kit: any, door: any, makeMigrations: any, folder: string, worker: NodeJS.Timeout | undefined;
let limited = 0, notesThere = 700;
const asked: string[] = [], original = globalThis.fetch;
/** Recued's own rhythm: it looks after its imports by itself. */
const work = (on: boolean) => { clearInterval(worker); worker = on ? setInterval(() => void imports.tick(), 20) : undefined; };

beforeAll(async () => {
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === '127.0.0.1') return original(input, init);
    if (url.hostname !== 'api.hubapi.com') throw new Error('Unexpected service');
    if (url.pathname === '/account-info/v3/details') return Response.json({ portalId: 73 });
    const from = Number(url.searchParams.get('after') ?? 0), notes = url.pathname.endsWith('/notes'), all = notes ? notesThere : 1230;
    if (from === 600 && limited > 0) { limited -= 1; return Response.json({ message: 'You have reached your secondly limit.', policyName: 'SECONDLY' }, { status: 429, headers: { 'retry-after': '1' } }); }
    asked.push(url.pathname.split('/').at(-1) + ':' + from);
    return Response.json({ results: Array.from({ length: Math.min(100, all - from) }, (_, i) => from + i + 1).map(n => ({ id: String(n), archived: false,
      properties: notes ? { hs_note_body: 'Note ' + n, hs_timestamp: '2026-03-01T08:00:00Z' } : { firstname: 'Robin', lastname: String(n), mobilephone: '00' + n },
      ...notes && { associations: { contacts: { results: [{ id: String(n % 600 + 1) }] } } } })),
      ...from + 100 < all && { paging: { next: { after: String(from + 100) } } } });
  });
  const { readKits } = await app('app/server/kits.mjs'), { makeDoor } = await app('app/server/door.mjs');
  ({ makeMigrations } = await app('app/server/migrations.mjs'));
  kit = (await readKits()).find((one: any) => one.id === 'customer-desk');
  floor = await shopFloor(['shop-app', 'customer-desk', 'customer-desk-hubspot'].map(shippedPack));
  await handleConnectionEnroll({ store: floor.app.connectionStoreRef!, now: Date.now, getEncryptionKey: floor.app.keys!.keyProvider('connection') } as never,
    { name: 'hubspot', kind: 'api', display_name: 'HubSpot', config: { vendor: 'hubspot', base_url: 'https://api.hubapi.com' }, auth: { type: 'bearer', token: 'fake-token' } } as never);
  floor.execution.reconcileConnectionProfile!('hubspot');
  imports = composeImports({ storage: floor.storage, execution: floor.execution, canRun: () => true, changed: () => {}, appLabel: () => 'Workshop' })!;
  door = makeDoor({ url: floor.url.replace(/\/mcp$/, '') });
  folder = mkdtempSync(join(tmpdir(), 'desk-import-'));
  work(true);
}, 120_000);
afterAll(async () => { work(false); await imports?.stop(); await closeShopFloors(); await closeComposedServers(); vi.unstubAllGlobals(); rmSync(folder, { recursive: true, force: true }); });

/** A manager in the app. `without`: what the owner has not turned on for them. */
const managerOf = async (name: string, without: string[] = []) => {
  const recipes = [...kit.jobs[0].recipes, ...Object.values(kit.migrations.profiles.hubspot.streams) as string[]].filter((id: string) => !without.includes(id));
  const member = await floor.member(name, recipes);
  // As the setup does for each code: the owner has read what it may do, so Recued is told "Always" ahead.
  const ahead = floor.approvalAhead.list(member.contract_id).recipes.map(({ recipe_id, review_id }) => ({ recipe_id, review_id }));
  expect(ahead.map(one => one.recipe_id).includes('save-desk-import')).toBe(!without.includes('save-desk-import'));
  floor.approvalAhead.allow(member.contract_id, ahead);
  expect((await member.call('set-up-shop-phone', { name })).ok).toBe(true);
  const person = { id: member.contract_id, staff: { id: member.contract_id }, key: member.key, tools: (await door.tools(member.key)).tools };
  const runs: string[] = [];
  const desk = { seen: undefined as ((state: any) => void) | undefined };
  const counted = { ...door, follow: async (...asked: unknown[]) => { const reply = await door.follow(...asked); desk.seen?.(reply.answer); return reply; }, run: (key: string, tool: any, ...rest: unknown[]) => { runs.push(tool.name.split('/').at(-1)); return door.run(key, tool, ...rest); } };
  const open = () => makeMigrations({ kit, config: { secret: 's', recued: 'r', extras: ['import-hubspot-contacts'] }, folder: join(folder, name), door: counted,
    shop: { who: async () => ({ ok: true, person }), refresh() {}, touched() {} }, automations: { importsEnabled: () => false },
    delay: (ms: number) => new Promise(done => { setTimeout(done, Math.min(ms, 20)); }) });
  let service = open();
  const user = (action: string, values = {}) => service.handle(person, { action, ...values });
  const view = () => user('status').job;
  return Object.assign(desk, { member, person, runs, view, user, restart: async () => { await service.stop(); service = open(); },
    run: async (action: string, values = {}) => { const reply = user(action, { id: view()?.id, ...values }); expect(reply.ok, reply.say).toBe(true); await service.idle(); return view(); },
    register: async () => (await door.run(member.key, person.tools.get('read-customer-desk'), {})).answer });
};
const file = (section: string, rows: unknown[][]) => ({ section, name: section + '.csv',
  bytes: Buffer.from(rows.map(row => row.map(cell => '"' + String(cell).replaceAll('"', '""') + '"').join(',')).join('\n')).toString('base64') });

it('reads an account through the connection, waits out its limit, and saves what the manager approved as lists', async () => {
  const desk = await managerOf('Main');
  limited = 1;
  const read = await desk.run('start', { source: 'hubspot', connected: true, history: true });
  expect(read, read.message).toMatchObject({ phase: 'review', total: 1930, account: '73', read: { contacts: { count: 1230, done: true }, activities: { count: 700, done: true } } });
  // Only the part that met the limit was read again.
  expect([new Set(asked).size, asked.length]).toEqual([20, 21]);
  // Its lists are no longer kept in Recued.
  expect(imports.list({}, { execution_source: { channel: 'user', actor: 'user_self', user_id: 'local', client_token_id: 'page' }, tool_names: [] }).filter((one: any) => !one.ended_at)).toEqual([]);
  expect((await desk.register()).clients).toEqual([]);
  desk.runs.length = 0;
  const done = await desk.run('approve', { review: read.review, accepted: true });
  expect(done, done.message).toMatchObject({ phase: 'complete', saved: 1930, total: 1930 });
  expect(done.report.changes).toEqual([]);
  // Two parts of contacts, one of history, one yes to each. No record goes by itself.
  expect(desk.runs.filter(name => name !== 'read-customer-desk')).toEqual(['import-desk-contacts', 'import-desk-contacts', 'save-desk-import', 'import-desk-history', 'save-desk-import']);
  const { clients, items } = await desk.register();
  expect([clients.length, items.length]).toEqual([1230, 700]);
  const robin = clients.find((one: any) => one.external_id === '601');
  expect(robin).toMatchObject({ name: 'Robin 601', mobile: '00601', external_source: 'hubspot', external_account_id: '73', changed_by: 'Main', changed_by_id: desk.member.contract_id });
  expect(items.find((one: any) => one.external_id === '10')).toMatchObject({ client: clients.find((one: any) => one.external_id === '11').id, subject: 'Note 10', when_at: '2026-03-01T08:00:00.000Z' });
  // Read again later, with no notes left in the account: everything is there already.
  notesThere = 0;
  await desk.run('clear', { confirmed: true });
  const later = await desk.run('start', { source: 'hubspot', connected: true, history: true });
  expect(later, later.message).toMatchObject({ phase: 'review', total: 0, account: '73', read: { contacts: { count: 1230, done: true }, activities: { count: 0, done: true } } });
}, 120_000);

it('saves nothing more once the manager pauses, and after a new approval only what is missing', async () => {
  const desk = await managerOf('Pauses'), people = 2000, theirs = async () => (await desk.register()).clients.filter((one: any) => one.external_account_id === 'paused');
  const first = await desk.run('start', { source: 'hubspot', account: 'paused', files: [file('contacts', [['Record ID', 'First Name'], ...Array.from({ length: people }, (_, n) => [n + 1, 'Person ' + n])])] });
  expect(first, first.message).toMatchObject({ phase: 'review', total: people });
  desk.seen = state => { if (state?.phase === 'saving' && state.saved > 0) desk.user('pause', { id: first.id }); };
  const paused = await desk.run('approve', { review: first.review, accepted: true });
  desk.seen = undefined;
  expect(paused).toMatchObject({ phase: 'paused', message: expect.stringMatching(/^Paused/) });
  const { length: kept } = await theirs();
  expect(kept).toBeGreaterThan(0); expect(kept).toBeLessThan(people);
  await new Promise(done => { setTimeout(done, 300); });
  expect(await theirs()).toHaveLength(kept);
  const again = await desk.run('resume');
  expect(again, again.message).toMatchObject({ phase: 'review', saved: kept, total: people });
  const done = await desk.run('approve', { review: again.review, accepted: true });
  expect(done, done.message).toMatchObject({ phase: 'complete', saved: people });
  expect(new Set((await theirs()).map((one: any) => one.external_id)).size).toBe(people);
}, 120_000);

it('goes on where it was when the app restarts while Recued saves, and keeps every kind of record of a contact log', async () => {
  const desk = await managerOf('Log');
  const id = (n: number) => 'c' + String(n).padStart(5, '0'), people = 2500;
  const files = [
    file('contacts', [['Source', 'UserID', 'SyncID', 'Name', 'Mobile', 'isDeleted'], ...Array.from({ length: people }, (_, n) => ['log', '01', id(n), 'Person ' + n, '00' + n, n === 5 ? 1 : 0])]),
    file('activities', [['Source', 'UserID', 'SyncID', 'ClientID', 'Description', 'Kind', 'Stage', 'Date', 'BellTime', 'Duration', 'Amount', 'isDeleted'],
      ['log', '01', 'a1', id(1), 'Called', 'log', '', '2026-02-03T08:00:00-08:00', '', 15, '', 0], ['log', '01', 'a2', id(2), 'Call back', 'reminder', 'Open', '', '2026-12-30T09:00:00Z', '', '', 0],
      ['log', '01', 'a3', id(3), 'Repair', 'job', 'Completed', '2026-02-04T08:00:00Z', '', 45, '12.50', 1], ['log', '01', 'a4', id(4), 'Offer', 'sale', 'Won', '', '', '', '450', 0]])];
  const first = await desk.run('start', { source: 'contact-log', files });
  expect(first, first.message).toMatchObject({ phase: 'review', total: people + 4 });
  // Recued has the yes and stands still. The app is closed and opened again.
  const { tick } = imports;
  let yes = false;
  imports.tick = async () => { if (imports.list({}, { execution_source: { channel: 'user', actor: 'user_self', user_id: 'local', client_token_id: 'page' }, tool_names: [] }).some((one: any) => one.phase === 'saving')) yes = true; else await tick(); };
  const approving = desk.run('approve', { review: first.review, accepted: true });
  await vi.waitFor(() => expect(yes).toBe(true), 20_000);
  expect(desk.view().phase).toBe('saving');
  await desk.restart();
  await approving.catch(() => {});
  expect(desk.view()).toMatchObject({ phase: 'paused' });
  expect((await desk.register()).clients.filter((one: any) => one.external_source === 'log')).toEqual([]);
  imports.tick = tick;
  desk.runs.length = 0;
  const again = await desk.run('resume');
  expect(again, again.message).toMatchObject({ phase: 'review', saved: people, total: people + 4 });
  const done = await desk.run('approve', { review: again.review, accepted: true });
  expect(done, done.message).toMatchObject({ phase: 'complete', saved: people + 4 });
  expect(desk.runs.filter(name => name === 'import-desk-contacts')).toEqual([]);
  const register = await desk.register(), of = (rows: any[]) => rows.filter((one: any) => one.external_source === 'log');
  expect(of(register.clients)).toHaveLength(people);
  expect(new Set(of(register.clients).map((one: any) => one.external_id)).size).toBe(people);
  expect(of(register.clients).find((one: any) => one.external_id === id(5)).archived).toBe(true);
  const items = Object.fromEntries(of(register.items).map((one: any) => [one.external_id, one]));
  expect(items.a1).toMatchObject({ kind: 'log', state: 'Recorded', duration: 15, when_at: '2026-02-03T16:00:00.000Z' });
  expect(items.a2).toMatchObject({ kind: 'reminder', state: 'Open', bell: '2026-12-30T09:00:00.000Z' });
  expect(items.a3).toMatchObject({ kind: 'job', state: 'Completed', duration: 45, amount: 1250, archived: true });
  expect(items.a4).toMatchObject({ kind: 'sale', state: 'Won', amount: 45000 });
}, 120_000);

it('saves one record at a time for a manager whose code has no import yet', async () => {
  const desk = await managerOf('Earlier', IMPORTS);
  const first = await desk.run('start', { source: 'hubspot', account: 'small', files: [file('contacts', [['Record ID', 'First Name'], [1, 'Ada'], [2, 'Lee']])] });
  expect(first, first.message).toMatchObject({ phase: 'review', total: 2 });
  const done = await desk.run('approve', { review: first.review, accepted: true });
  expect(done, done.message).toMatchObject({ phase: 'complete', saved: 2 });
  expect(desk.runs.filter(name => name !== 'read-customer-desk')).toEqual(['add-desk-contact', 'add-desk-contact']);
}, 120_000);
