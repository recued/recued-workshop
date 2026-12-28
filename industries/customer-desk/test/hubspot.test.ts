import { afterAll, it, expect } from 'vitest';
import { closeComposedServers } from '../helpers/composed-server.js';
import { shippedPack } from '../helpers/shipped-pack.js';
import { closeShopFloors, shopFloor } from '../helpers/shop-floor.js';
import { handleConnectionEnroll } from '../../connection-handler.js';

afterAll(async () => { await closeShopFloors(); await closeComposedServers(); });

it('reads exactly one page at a time through the connected account, including note links', async () => {
  const floor = await shopFloor([shippedPack('customer-desk-hubspot')]);
  const manager = await floor.member('Manager', ['import-hubspot-contacts', 'import-hubspot-notes']);
  const original = globalThis.fetch, requests: URL[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === '127.0.0.1') return original(input, init);
    if (url.hostname !== 'api.hubapi.com') throw new Error('Unexpected service');
    if (url.pathname === '/account-info/v3/details') return Response.json({ portalId: 73 });
    requests.push(url);
    return Response.json({ results: [{ id: url.searchParams.get('after') || '1', properties: { firstname: 'Robin' } }],
      ...requests.length === 1 && { paging: { next: { after: '42' } } } });
  }) as typeof fetch;
  try {
    await handleConnectionEnroll({ store: floor.app.connectionStoreRef!, now: Date.now, getEncryptionKey: floor.app.keys!.keyProvider('connection') } as never,
      { name: 'hubspot', kind: 'api', display_name: 'HubSpot', config: { vendor: 'hubspot', base_url: 'https://api.hubapi.com' },
        auth: { type: 'oauth2_refresh', refresh_token: 'fake-refresh', client_id: 'sample', client_secret: 'fake-secret',
          token_endpoint: 'https://api.hubapi.com/oauth/v1/token', current_access_token: 'fake-token', expires_at: Date.now() + 3600000 } } as never);
    floor.execution.reconcileConnectionProfile!('hubspot');
    const first = await manager.tap('import-hubspot-contacts');
    expect(first.ok, first.errors.join()).toBe(true);
    expect(first.answer).toMatchObject({ account: 73, page: { results: [{ id: '1' }], paging: { next: { after: '42' } } } });
    expect(requests).toHaveLength(1);
    const next = await manager.tap('import-hubspot-contacts', { after: '42' });
    expect(next.answer, next.errors.join()).toMatchObject({ page: { results: [{ id: '42' }] } });
    expect((await manager.tap('import-hubspot-notes')).ok).toBe(true);
    expect(requests[2]?.searchParams.get('associations')).toBe('contacts');
  } finally { globalThis.fetch = original; }
}, 120_000);
