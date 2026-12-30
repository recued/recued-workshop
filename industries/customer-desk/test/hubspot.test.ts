import { afterAll, it, expect } from 'vitest';
import { composeImports } from '../../serve/compose-imports.js';
import { closeComposedServers } from '../helpers/composed-server.js';
import { shippedPack } from '../helpers/shipped-pack.js';
import { closeShopFloors, shopFloor } from '../helpers/shop-floor.js';
import { handleConnectionEnroll } from '../../connection-handler.js';

afterAll(async () => { await closeShopFloors(); await closeComposedServers(); });

it('reads every contact and note of one account for the manager who asked, with note links, and keeps them for that manager alone', async () => {
  const floor = await shopFloor([shippedPack('customer-desk-hubspot')]);
  const lists = ['import-hubspot-contacts', 'import-hubspot-notes'];
  const manager = await floor.member('Manager', lists), other = await floor.member('Other', lists);
  const imports = composeImports({ storage: floor.storage, execution: floor.execution, canRun: () => true, changed: () => {}, appLabel: () => undefined })!;
  const original = globalThis.fetch, requests: URL[] = [];
  let portalId = 73;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === '127.0.0.1') return original(input, init);
    if (url.hostname !== 'api.hubapi.com') throw new Error('Unexpected service');
    if (url.pathname === '/account-info/v3/details') return Response.json({ portalId });
    requests.push(url);
    const from = Number(url.searchParams.get('after') ?? 0), notes = url.pathname.endsWith('/notes'), all = notes ? 3 : 1230;
    const results = Array.from({ length: Math.min(100, all - from) }, (_, i) => ({ id: String(from + i + 1), archived: false,
      properties: notes ? { hs_note_body: 'Called' } : { firstname: 'Robin', lastname: null }, ...notes && { associations: { contacts: { results: [{ id: '7' }] } } } }));
    return Response.json({ results, ...from + 100 < all && { paging: { next: { after: String(from + 100) } } } });
  }) as typeof fetch;
  try {
    await handleConnectionEnroll({ store: floor.app.connectionStoreRef!, now: Date.now, getEncryptionKey: floor.app.keys!.keyProvider('connection') } as never,
      { name: 'hubspot', kind: 'api', display_name: 'HubSpot', config: { vendor: 'hubspot', base_url: 'https://api.hubapi.com' },
        auth: { type: 'oauth2_refresh', refresh_token: 'fake-refresh', client_id: 'sample', client_secret: 'fake-secret',
          token_endpoint: 'https://api.hubapi.com/oauth/v1/token', current_access_token: 'fake-token', expires_at: Date.now() + 3600000 } } as never);
    floor.execution.reconcileConnectionProfile!('hubspot');
    const read = async (name: string, list = 'transfer', who = manager) => JSON.parse((await who.call(name, { list })).raw);
    const page = async (action_ref: string, after?: string, who = manager) => {
      const { body } = await floor.rpc(who.key, 'tools/call', { name: 'recued_actionStatus', arguments: { action_ref, ...after !== undefined && { after, limit: 500 } } }) as any;
      const { text } = body.result.content[0];
      return text.startsWith('{') ? JSON.parse(text) : text;
    };
    expect((await manager.call('import-hubspot-contacts', { list: '' })).ok).toBe(false);
    const { action_ref, status } = await read('import-hubspot-contacts');
    expect(status).toBe('import');
    await imports.tick();
    expect(await page(action_ref)).toMatchObject({ terminal: true, import: { phase: 'kept', read: 1230 } });
    expect(requests.map(url => url.searchParams.get('after'))).toEqual([null, ...Array.from({ length: 12 }, (_, i) => String((i + 1) * 100))]);
    expect(requests.every(url => url.searchParams.get('limit') === '100')).toBe(true);
    // Asked again under the same name it is the same list. No page is read twice.
    expect((await read('import-hubspot-contacts')).action_ref).toBe(action_ref);
    const ids: string[] = [];
    for (let after: string | null = ''; after !== null;) {
      const { records, next, account } = await page(action_ref, after);
      expect(account).toBe('73');
      ids.push(...records.map((r: any) => r.id));
      after = next;
    }
    expect([ids.length, new Set(ids).size, requests.length]).toEqual([1230, 1230, 13]);
    expect((await page(action_ref, '')).records[0]).toMatchObject({ id: '1', values: { properties: { firstname: 'Robin', lastname: null } } });
    expect(await page(action_ref, '', other)).toMatch(/not found/);

    const notes = await read('import-hubspot-notes');
    await imports.tick();
    expect(requests.at(-1)!.searchParams.get('associations')).toBe('contacts');
    expect((await page(notes.action_ref, '')).records).toHaveLength(3);
    expect((await page(notes.action_ref, '')).records[0].values.associations.contacts.results).toEqual([{ id: '7' }]);

    // The connection was signed in to another business halfway.
    const { action_ref: moved } = await read('import-hubspot-contacts', 'later');
    portalId = 74;
    await imports.tick();
    expect(await page(moved)).toMatchObject({ status: 'paused', import: { halted: { by: 'problem' } } });
  } finally { globalThis.fetch = original; await imports.stop(); }
}, 120_000);
