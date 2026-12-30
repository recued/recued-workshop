import { afterAll, expect, it } from 'vitest';
import { parseBulkPackManifest } from '@recued/contracts';
import { selectRecordsMigrationRoute } from '../../records/migration.js';
import { prepareRecordsReviewTarget } from '../../records/pack-review.js';
import { closeComposedServers } from '../helpers/composed-server.js';
import { shippedPack } from '../helpers/shipped-pack.js';
import { closeShopFloors, shopFloor } from '../helpers/shop-floor.js';

afterAll(async () => { await closeShopFloors(); await closeComposedServers(); });

it('promotes the first link store without rewriting any customer references', async () => {
  const pack = shippedPack('customer-records'), parsed = parseBulkPackManifest(pack.manifest);
  if (!parsed.ok) throw new Error('Customer Records must be installable');
  const { manifest } = parsed;
  const target = await prepareRecordsReviewTarget({ manifest, recipes: pack.recipes.map(recipe => ({
    recipe, slug: recipe.recipe_id, version: recipe.version, publisher_id: manifest.publisher,
  })) });
  if (!target) throw new Error('Missing record definitions');
  const route = selectRecordsMigrationRoute(target.migration_plans, 1, manifest.version);
  expect(route.flatMap(plan => plan.steps).map(step => [step.op, step.args.kind])).toEqual([['core.records.verify-migration', 'association']]);
});

it('reads only the approved source for one current contact, including changes to older links', async () => {
  const floor = await shopFloor(['shop-app', 'customer-desk', 'customer-records', 'queue-desk', 'queue-desk-staff', 'auto-repair',
    'event-photos', 'customer-desk-numbers', 'customer-desk-visits', 'customer-desk-guests'].map(shippedPack));
  const setup = 'set-up-shop-phone';
  const front = await floor.member('Front', [setup, 'link-customer-visit', 'link-customer-guest', 'link-customer-number',
    'create-shared-customer', 'book-car', 'receive-booked-car', 'receive-car', 'give-queue-number', 'finish-queue-number', 'start-photo-event', 'check-in-person', 'change-event-contact']);
  const manager = await floor.member('Office', [setup, 'read-linked-numbers', 'read-linked-visits', 'read-linked-guests']);
  const call = async (who: typeof manager, recipe: string, args: Record<string, unknown> = {}) => {
    const result = await who.tap(recipe, args);
    expect(result.ok, recipe + JSON.stringify(result.errors) + result.raw.slice(-330)).toBe(true);
    return result.answer;
  };
  await call(manager, setup, { name: 'Office' });
  await call(front, setup, { name: 'Front' });
  const create = async (tap: string) => (await call(front, 'create-shared-customer', { name: 'Private name', tap })).customer.id;
  const customer = await create('primary'), other = await create('same-name');
  const link = (kind: string, id: string, to = customer, seen = -1) => call(front, 'link-customer-' + kind,
    { customer: to, id, seen, revision: 0, tap: 'link-' + kind + '-' + id + '-' + seen });
  const list = (kind: string, id = customer, cursor = '') => call(manager, 'read-linked-' + kind, { customer: id, cursor });
  expect((await list('numbers')).items).toEqual([]);
  expect((await front.tap('read-linked-visits', { customer })).ok).toBe(false);
  expect((await manager.tap('read-linked-visits', { customer: 'invalid' })).ok).toBe(false);
  expect((await manager.tap('see-queue-number', { id: 'anything' })).ok).toBe(false);
  expect((await floor.owner('add-queue-service', { queue_id: 'line', name: 'Line', code: 'A', pick_value: 'Line', endpoint_ref: 'none', sort_order: 1 })).errors).toEqual([]);
  const { id } = await call(front, 'give-queue-number', { tap: 'number-original', queue: 'line', need: 'private reason' });
  await link('number', id);
  const visit = await call(front, 'receive-car', { tap: 'visit-original', link: 'a'.repeat(64), plate: 'SECRET', car: 'Small van',
    customer_name: 'Private name', customer_phone: '555', wrong: 'Private notes' });
  await link('visit', visit.id);
  const album = 'event-test';
  await call(front, 'start-photo-event', { tap: album, title: 'Gala', link: 'b'.repeat(64), source: '/private/folder' });
  const guest = await call(front, 'check-in-person', { album, name: 'Private guest', consent: true, tap: 'guest-test' });
  await link('guest', guest.id);
  expect((await list('numbers')).items).toEqual([{ at: expect.anything(), code: 'A', place: 1, state: 'waiting' }]);
  expect((await list('numbers', other)).items).toEqual([]);
  const summary = (await list('visits')).items;
  expect(summary).toMatchObject([{ stage: 'received', vehicle: 'Small van' }]);
  expect(JSON.stringify(summary)).not.toMatch(/private|SECRET/i);
  expect((await list('guests')).items).toEqual([{ at: expect.anything(), title: 'Gala', open: true }]);
  await call(front, 'change-event-contact', { album, id: guest.id, seen: 0, tap: 'withdrawn', withdraw: true });
  expect((await list('guests')).items).toEqual([]);
  await call(front, 'finish-queue-number', { id, seen: 0, tap: 'finished' });
  for (let n = 0; n < 4; n++) await link('guest', 'missing-' + n);
  const page = await list('numbers');
  expect(page.items).toEqual([]);
  expect(page.cursor).toBeTruthy();
  expect((await list('numbers', customer, page.cursor)).items).toMatchObject([{ state: 'done' }]);
  await link('number', id, other, 0);
  expect((await list('numbers', other)).items).toMatchObject([{ state: 'done' }]);
  await link('number', id, '', 1);
  expect((await list('numbers', other)).items).toEqual([]);

  // A booking becomes a visit under the same id. Keep just one summary.
  expect((await floor.owner('set-booking-times', { weekdays: '8:00, 8:30' })).errors).toEqual([]);
  const when = new Date(Date.now() + 7 * 86_400_000);
  while ([0, 6].includes(when.getDay())) when.setDate(when.getDate() + 1);
  const day = when.toLocaleDateString('sv-SE');
  const booked = await call(front, 'book-car', { tap: 'booked', link: 'c'.repeat(64), when: day + ' 08:00', car: 'Taxi',
    wrong: 'Private', plate: 'PRIVATE', customer_name: 'Private', customer_phone: '555' });
  await link('visit', booked.id, other);
  expect((await list('visits', other)).items).toMatchObject([{ day, booked: 'Taxi' }]);
  await call(front, 'receive-booked-car', { id: booked.id, seen: 0 });
  expect((await list('visits', other)).items).toMatchObject([{ vehicle: 'Taxi', stage: 'received' }]);
}, 180_000);
