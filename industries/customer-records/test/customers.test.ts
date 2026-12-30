import { afterAll, expect, it, vi } from 'vitest';
import { closeComposedServers } from '../helpers/composed-server.js';
import { shippedPack } from '../helpers/shipped-pack.js';
import { closeShopFloors, shopFloor } from '../helpers/shop-floor.js';

afterAll(async () => { await closeShopFloors(); await closeComposedServers(); });

it('keeps one imported identity, hides private data, isolates links, and rejects stale decisions', async () => {
  const floor = await shopFloor(['shop-app', 'customer-desk', 'customer-records'].map(shippedPack));
  const setup = 'set-up-shop-phone';
  const desk = await floor.member('Office', [setup, 'add-desk-contact', 'edit-desk-contact', 'read-customer-desk', 'add-desk-entry']);
  const front = await floor.member('Front', [setup, 'list-shared-customers', 'create-shared-customer', 'customer-for-visit', 'link-customer-visit']);
  const line = await floor.member('Line', [setup, 'customer-for-number', 'link-customer-number']);
  const call = async (who: typeof desk, recipe: string, args: Record<string, unknown> = {}) => {
    const res = await who.tap(recipe, args);
    expect(res.ok, recipe + JSON.stringify(res.errors) + res.raw.slice(-400)).toBe(true);
    return res.answer;
  };
  for (const [actor, name] of [[desk, 'Office'], [front, 'Front'], [line, 'Line']] as const) await call(actor, setup, { name });
  const imported = { id: 'client-from-legacy', name: 'Jesse Lee', external_id: 'private-id', details: '{"notes":"private info"}', mobile: '0012', email: 'j@example.org' };
  await call(desk, 'add-desk-contact', { ...imported, tap: 'previous' });
  await call(desk, 'add-desk-entry', { id: 'entry-1', tap: 'history', client: imported.id, kind: 'log', state: 'Recorded', subject: 'Private call', details: '{}' });
  const first = (await call(front, 'list-shared-customers')).customers;
  expect(first).toEqual([{ id: imported.id, name: imported.name, mobile: imported.mobile, email: imported.email, revision: 0 }]);
  expect((await front.tap('read-customer-desk', {})).ok).toBe(false);
  const item = { id: 'work-01' };
  expect((await call(front, 'customer-for-visit', item)).customer).toBeFalsy();
  const choice = { ...item, seen: -1, tap: 'link-001', customer: imported.id, revision: 0 };
  await call(front, 'link-customer-visit', choice);
  await call(front, 'link-customer-visit', choice);
  expect((await call(front, 'customer-for-visit', item)).customer).toEqual(first[0]);
  expect((await call(line, 'customer-for-number', item)).customer).toBeFalsy();
  expect((await line.tap('customer-for-visit', item)).ok).toBe(false);
  await call(desk, 'edit-desk-contact', { ...imported, seen: 0, tap: 'edit-mobile', mobile: '0099' });
  expect((await call(front, 'customer-for-visit', item)).customer).toEqual({ ...first[0], revision: 1, mobile: '0099' });
  expect((await line.tap('link-customer-number', choice)).ok).toBe(false);
  const next = { name: 'Casey Hill', tap: 'new-0001', email: 'casey@example.org' };
  const added = (await call(front, 'create-shared-customer', next)).customer;
  await call(front, 'create-shared-customer', next);
  const office = await call(desk, 'read-customer-desk');
  expect(office.clients).toHaveLength(2);
  expect(office.clients).toContainEqual(expect.objectContaining({ id: added.id, name: next.name }));
  expect(office.items).toMatchObject([{ client: imported.id, subject: 'Private call' }]);
  const replace = { ...choice, customer: added.id, tap: 'another' };
  expect((await front.tap('link-customer-visit', replace)).ok).toBe(false);
  await call(front, 'link-customer-visit', { ...replace, seen: 0 });
  expect((await call(front, 'customer-for-visit', item)).customer.id).toBe(added.id);
  await call(front, 'link-customer-visit', { ...item, seen: 1, tap: 'undo-link', customer: '', revision: 0 });
  expect((await call(front, 'customer-for-visit', item)).customer).toBeFalsy();
  expect((await call(front, 'list-shared-customers')).customers).toHaveLength(2);
}, 120_000);

it('continues past a full page and omits archived contacts from the staff directory', async () => {
  const floor = await shopFloor(['shop-app', 'customer-desk', 'customer-records'].map(shippedPack));
  const front = await floor.member('Front', ['set-up-shop-phone', 'create-shared-customer', 'list-shared-customers']);
  await front.tap('set-up-shop-phone', { name: 'Front' });
  const store = floor.storage.recordsStore!, spy = vi.spyOn(store, 'execute');
  const first = await front.tap('create-shared-customer', { tap: 'oldest', name: 'Original contact' });
  const [seed] = spy.mock.calls.find(([call]) => call.binding.entity === 'client' && call.binding.action === 'create')!;
  spy.mockRestore();
  const { values } = seed.args as { values: Record<string, unknown> };
  for (let i = 0; i <= 200; i++) {
    await store.execute({ ...seed, args: { id: 'later-' + i, values: { ...values, name: 'Another contact ' + i, archived: i === 200 } } });
  }
  const page = await front.tap('list-shared-customers', {});
  expect(page.answer.customers).toHaveLength(200);
  expect(page.answer.cursor).toBeTruthy();
  const next = await front.tap('list-shared-customers', { cursor: page.answer.cursor });
  expect(next.answer.customers).toEqual([first.answer.customer]);
  expect(next.answer.cursor).toBeFalsy();
}, 120_000);
