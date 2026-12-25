/** A repair shop on a working day, for the tests of its packs: Anna at the front desk and Ben in the workshop each have a contract
 *  with a key of their own, and the board and the customer's page have a key each. Everything they do goes through the server's
 *  own door, its check of what a key may be given, and the owner's "Always". Rows are read back from the store. */
import { createHash } from 'node:crypto';

import { expect } from 'vitest';

// From Recued: `run.mjs` puts this folder among its tests.
import { closeComposedServers } from '../helpers/composed-server.js';
import { shippedPack } from '../helpers/shipped-pack.js';
import { closeShopFloors, shopFloor } from '../helpers/shop-floor.js';

const PACKS = [shippedPack('shop-app'), shippedPack('auto-repair')], { publisher } = PACKS[0]!.manifest as unknown as { publisher: string };
export const CAR = { publisher, pack_slug: 'auto-repair' }, APP = { publisher, pack_slug: 'shop-app' };
const DESK = ['set-up-shop-phone', 'see-cars', 'see-car', 'receive-car', 'save-line', 'set-car-tax', 'send-quotation', 'record-answer', 'move-car', 'correct-car', 'hand-over-car', 'cancel-visit', 'add-car-picture', 'change-car-picture', 'save-check',
  'see-free-times', 'see-bookings', 'see-booking', 'book-car', 'change-booking', 'notice-booking', 'end-booking', 'receive-booked-car', 'see-message', 'note-contact', 'email-message', 'save-own-invoice'];
const WORKSHOP = ['see-message', 'note-contact', 'set-up-shop-phone', 'see-cars', 'see-car', 'save-check', 'save-line', 'move-car', 'add-car-picture', 'change-car-picture'];
export const PAGE = ['see-my-visit', 'answer-quotation', 'ask-the-shop', 'see-free-times', 'book-online', 'change-my-booking'];
/** What an owner can say of the prices they type, in the words of the form. */
export const PRICES = { inside: 'include tax', shown: 'are before tax, and drivers see them with it', after: 'are before tax, and it is added at the end' };
/** A case is ten to thirty calls, one after another, and opening a shop is more. On a computer that is busy with other things as well, one took over
 *  90 s, so there is time enough: slow is not wrong. */
export const LONG = { testTimeout: 240_000, hookTimeout: 240_000 };
export const secretOf = (secret: string) => createHash('sha256').update(secret).digest('hex');
/** The fingerprint of a driver's link, as the app makes it from the thing the link is for. */
export const linkOf = (thing: string) => secretOf(`link of ${thing}`);
/** Every part of a run's output, where a list shows more than one. */
export const partsOf = (reply: { raw: string }): any[] => (JSON.parse(reply.raw).output.render as Array<{ data: unknown }>).map((part) => part.data);

/** `rates` is false for a shop whose owner has not filled them in. `more`: what else its owner installed, after the shop's own. */
export const repairShop = async ({ rates = true, more = [] as ReturnType<typeof shippedPack>[] } = {}) => {
  const shop = await shopFloor([...PACKS, ...more]);
  const anna = await shop.member('Anna', DESK), ben = await shop.member('Ben', WORKSHOP);
  const board = await shop.member('Board', ['see-cars', 'see-bookings', 'see-who-to-contact', 'shop-layouts', 'auto-repair-layout']), page = await shop.member('Customer page', PAGE);
  if (rates) await shop.owner('set-repair-shop-rates', { hourly_rate: 60, tax_percent: 21, prices: PRICES.shown, shop_name: 'Taller Rueda', shop_phone: '+34 600 000 000' });
  await anna.tap('set-up-shop-phone', { name: 'Anna' }); await ben.tap('set-up-shop-phone', { name: 'Ben' });

  const rowOf = (entity: string, id: string) => shop.storage.recordsStore!.ownerGet(CAR, entity, id) as Record<string, any> | null;
  const visitOf = (id: string) => rowOf('visit', id);
  const seen = (id: string): number => visitOf(id)!._record.revision;
  const seeCar = async (id: string) => (await anna.call('see-car', { id })).answer;
  const lines = async (id: string) => (await seeCar(id)).lines as Array<Record<string, any>>;
  const pictures = async (id: string) => (await seeCar(id)).pictures as Array<Record<string, any>>;
  /** The desk's screen as it is now, and what it sends when “Send the quotation” is pressed there. */
  const screenOf = async (id: string) => { const { revision, lines_revision } = await seeCar(id); return { seen: revision as number, lines_seen: lines_revision as number }; };
  const send = async (id: string, tap: string, link: string, more: Record<string, unknown> = {}) => anna.tap('send-quotation', { id, ...await screenOf(id), tap, link, ...more });
  /** A visit the desk opens; `tap` names it. */
  const receive = async (tap: string, more: Record<string, unknown> = {}) => {
    const reply = await anna.tap('receive-car', { tap, link: linkOf(tap), plate: `${tap}-1`, car: 'Seat Ibiza', customer_name: 'Lola', customer_phone: '600', wrong: 'Brakes squeal', ...more });
    expect(reply.errors).toEqual([]);
    return tap;
  };
  return { shop, anna, ben, board, page, rowOf, visitOf, seen, lines, pictures, screenOf, send, receive };
};
export const closeShop = async (): Promise<void> => { await closeShopFloors(); await closeComposedServers(); };
