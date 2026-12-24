/** Queue Desk for Staff, used as a waiting room uses it: Anna gives numbers at the door, Ben and Carla each
 *  call people to a counter, and the wall shows who is called. Each has a contract with a key of their own and goes through
 *  the server's own door. Queue Desk itself is as it was: its lines and counters are set up with its own recipes, and what its
 *  owner does in Recued meanwhile counts too. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// From Recued: `run.mjs` puts this folder among its tests.
import { closeComposedServers } from '../helpers/composed-server.js';
import { shippedPack } from '../helpers/shipped-pack.js';
import { closeShopFloors, shopFloor } from '../helpers/shop-floor.js';

/* A case here is a piece of a working day: ten to thirty calls, one after another, through the server's own door. On a busy
 * computer that took up to 26 s (2026-12-23), too near the usual 30. */
vi.setConfig({ testTimeout: 240_000 });

const DESK = { publisher: 'recued-core', pack_slug: 'queue-desk' } as const;
const DOOR = ['set-up-shop-phone', 'see-waiting-line', 'see-queue-number', 'give-queue-number', 'finish-queue-number', 'pass-queue-number', 'put-queue-number-back', 'pick-waiting-line'];
const COUNTER = ['set-up-shop-phone', 'see-waiting-line', 'see-queue-number', 'call-next-number', 'finish-queue-number', 'pass-queue-number', 'put-queue-number-back', 'pick-waiting-line', 'pick-service-counter'];

type Floor = Awaited<ReturnType<typeof shopFloor>>;
type Member = Awaited<ReturnType<Floor['member']>>;
let desk: Floor, anna: Member, ben: Member, carla: Member, wall: Member, taps = 0;
const tap = () => `tap-${String(taps += 1).padStart(4, '0')}`;
const ticket = (id: string) => desk.storage.recordsStore!.ownerGet(DESK, 'ticket', id) as Record<string, any>;
const seen = (id: string): number => ticket(id)._record.revision;
/** What the board shows, by number. */
const board = async (): Promise<Record<string, any>> => Object.fromEntries((await wall.call('see-waiting-line')).answer.rows.map((row: { number: string }) => [row.number, row]));
const give = async (queue: string, visitor_name = '', more: Record<string, unknown> = {}) => (await anna.tap('give-queue-number', { tap: tap(), queue, visitor_name, ...more })).answer;

beforeAll(async () => {
  desk = await shopFloor(['shop-app', 'queue-desk', 'queue-desk-staff'].map(shippedPack));
  for (const [queue_id, name, code, sort_order] of [['papers', 'Papers', 'A', 1], ['cash', 'Cash desk', 'B', 2]] as const)
    expect((await desk.owner('add-queue-service', { queue_id, name, code, pick_value: name, endpoint_ref: 'none', sort_order })).errors).toEqual([]);
  for (const config of [{ counter_id: 'one', name: 'Counter 1' }, { counter_id: 'two', name: 'Counter 2' }, { counter_id: 'till', name: 'Till', serves_queue_id: 'cash' }])
    expect((await desk.owner('add-service-counter', config)).errors).toEqual([]);
  anna = await desk.member('Anna', DOOR); ben = await desk.member('Ben', COUNTER); carla = await desk.member('Carla', COUNTER);
  wall = await desk.member('Wall', ['see-waiting-line', 'now-calling', 'queue-desk-layout']);
  for (const [member, name] of [[anna, 'Anna'], [ben, 'Ben'], [carla, 'Carla']] as const) await member.tap('set-up-shop-phone', { name });
}, 240_000);
afterAll(async () => { await closeShopFloors(); await closeComposedServers(); });

describe('a number, the same wherever it is read', () => {
  it('a wall with nobody called yet says so', async () => {
    expect((await wall.call('now-calling')).answer).toEqual({ number: null, before: [] });
    expect((await wall.call('see-waiting-line')).answer.rows).toEqual([]);
  });

  it('counts each line by itself, those already gone included, and agrees with Queue Desk’s own count', async () => {
    const first = await give('papers', 'Marta', { visitor_phone: '600 111 222', people: 2, need: 'A copy of the deeds' });
    expect(first).toMatchObject({ done: true, already: false, number: 'A-1', ahead: 0, say: 'A-1 is next in line.' });
    const cash = await give('cash', 'Omar');
    expect(cash).toMatchObject({ number: 'B-1', ahead: 0 });
    const second = await give('papers', 'Lola');
    expect(second).toMatchObject({ number: 'A-2', ahead: 1, say: 'A-2, with 1 ahead.' });
    await anna.tap('finish-queue-number', { id: first.id, seen: seen(first.id), tap: tap() });
    expect(await give('papers', 'Iván')).toMatchObject({ number: 'A-3', ahead: 1 });
    expect(Object.values(await board()).map((row) => [row.number, row.queue, row.visitor, row.stage])).toEqual([['B-1', 'Cash desk', 'Omar', 'waiting'], ['A-2', 'Papers', 'Lola', 'waiting'], ['A-3', 'Papers', 'Iván', 'waiting']]);

    const own = await desk.owner('issue-walk-in-number', { queue_id: 'papers', visitor_name: 'Walk-in' });
    expect(own.raw).toContain('A-4');
    expect((await board())['A-4']).toMatchObject({ visitor: 'Walk-in', stage: 'waiting' });
    const page = (await anna.call('see-queue-number', { id: (await board())['A-4'].id })).answer;
    expect(page).toMatchObject({ title: 'A-4 Walk-in', stage: 'waiting', closed: false, story: [] });
    expect(page.facts.find((fact: { name: string }) => fact.name === 'ahead').value).toBe(2);
  });

  it('⛔ a line whose letter is a digit keeps its hyphen, and is not worked out as a sum', async () => {
    await desk.owner('add-queue-service', { queue_id: 'seven', name: 'Window 7', code: '7', pick_value: 'Seven', endpoint_ref: 'none', sort_order: 7 });
    const [one, two] = [await give('seven', 'Uno'), await give('seven', 'Dos')];
    expect([one.number, two.number]).toEqual(['7-1', '7-2']);
    expect((await board())['7-2']).toMatchObject({ visitor: 'Dos' });
    for (const { id } of [one, two]) await anna.tap('finish-queue-number', { id, seen: seen(id), tap: tap() });
  });

  it('shows one number in full, with who gave it', async () => {
    const marta = Object.values(await board()).find((row) => row.visitor === 'Lola')!;
    const page = (await ben.call('see-queue-number', { id: marta.id })).answer;
    expect(page).toMatchObject({ id: marta.id, title: 'A-2 Lola', revision: marta.revision, story: [{ who: 'Anna', what: 'Gave the number' }] });
    expect(page.facts.find((fact: { name: string }) => fact.name === 'came').value).toMatch(/^\d\d:\d\d$/u);
  });
});

describe('calling', () => {
  it('⛔ calls whoever waited longest, to the counter chosen, and says so on the wall', async () => {
    const called = (await ben.tap('call-next-number', { tap: tap(), counter: 'one', queue: 'papers' })).answer;
    expect(called).toMatchObject({ done: true, already: false, number: 'A-2', say: 'A-2 Lola: Called to Counter 1.' });
    expect(ticket(called.id)).toMatchObject({ status: 'called', counter_ref: 'counter/one' });
    expect((await board())['A-2']).toMatchObject({ stage: 'called', counter: 'Counter 1' });
    expect((await wall.call('now-calling')).answer).toMatchObject({ number: 'A-2', at: 'Counter 1', before: [] });
  });

  it('⛔ a tap sent twice calls nobody else', async () => {
    const same = { tap: tap(), counter: 'two', queue: 'papers' }, waiting = Object.values(await board()).filter((row) => row.stage === 'waiting').length;
    const once = (await carla.tap('call-next-number', same)).answer, again = (await carla.call('call-next-number', same)).answer;
    expect(once).toMatchObject({ already: false, number: 'A-3' });
    expect(again).toMatchObject({ done: true, already: true, id: once.id, number: 'A-3', say: 'A-3: Called to Counter 2.' });
    expect(Object.values(await board()).filter((row) => row.stage === 'waiting')).toHaveLength(waiting - 1);
    expect((await wall.call('now-calling')).answer).toMatchObject({ number: 'A-3', at: 'Counter 2', before: ['A-2'] });
  });

  it('⛔ two counters calling in one instant never get the same person', async () => {
    for (const name of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6']) await give('papers', name);
    const got: string[] = [];
    // What the app's server does when the store says that someone else changed the same row in that very instant.
    const next = async (who: Member, counter: string) => {
      const mine = { tap: tap(), counter, queue: 'papers' };
      for (let tries = 0; tries < 3; tries += 1) {
        const reply = await who.call('call-next-number', mine);
        if (reply.ok) { got.push(reply.answer.id); return; }
        expect(reply.errors.join()).toMatch(/records_conflict|changed|revision/iu);
      }
      throw new Error('never got through');
    };
    for (let round = 0; round < 3; round += 1) await Promise.all([next(ben, 'one'), next(carla, 'two')]);
    expect(new Set(got).size).toBe(6);
    const wallNow = (await wall.call('now-calling')).answer;
    expect(wallNow.before).toHaveLength(4);
  });

  it('a counter that serves one line calls only from that line', async () => {
    const till = (await ben.tap('call-next-number', { tap: tap(), counter: 'till' })).answer;
    expect(till).toMatchObject({ number: 'B-1', say: 'B-1 Omar: Called to Till.' });
    expect((await ben.call('call-next-number', { tap: tap(), counter: 'till', queue: 'papers' })).errors.join()).toContain('This counter serves another line');
    expect((await ben.call('call-next-number', { tap: tap(), counter: 'till' })).errors.join()).toContain('Nobody is waiting in this line.');
    expect((await ben.call('call-next-number', { tap: tap(), counter: 'one' })).errors.join()).toContain('Choose the line to call from');
    await desk.owner('set-counter-status', { counter_id: 'till', status: 'closed' });
    expect((await ben.call('call-next-number', { tap: tap(), counter: 'till' })).errors.join()).toContain('This counter is closed');
    expect((await ben.call('pick-service-counter')).answer.rows.map((row: { name: string }) => row.name)).toEqual(['Counter 1', 'Counter 2']);
  });

  it('works for a desk without counters', async () => {
    await give('cash', 'Sin mostrador');
    const called = (await ben.call('call-next-number', { tap: tap(), queue: 'cash' })).answer;
    expect(called).toMatchObject({ number: 'B-2', say: 'B-2 Sin mostrador: Called.' });
    expect(ticket(called.id).counter_ref ?? null).toBeNull();
  });
});

describe('what becomes of a number', () => {
  it('⛔ of two who settle it at once, one succeeds and the other is told who was first', async () => {
    const one = await give('papers', 'Race'), revision = seen(one.id);
    expect((await ben.tap('pass-queue-number', { id: one.id, seen: revision, tap: tap() })).answer).toMatchObject({ done: true, stage: 'skipped', say: `${one.number} did not come. It can go back in the line.` });
    const late = (await carla.tap('finish-queue-number', { id: one.id, seen: revision, tap: tap() })).answer;
    expect(late).toMatchObject({ done: false, why: 'first', who: 'Ben', what: 'Did not come', revision: seen(one.id), say: 'Ben was first: Did not come.' });
    expect(ticket(one.id).status).toBe('skipped');
  });

  it('says it was the owner when it was changed in Recued', async () => {
    const one = await give('papers', 'Owner first'), revision = seen(one.id);
    await desk.owner('skip-queue-ticket', { ticket_id: one.id });
    expect((await anna.call('finish-queue-number', { id: one.id, seen: revision, tap: tap() })).answer).toMatchObject({ done: false, who: 'The owner', what: 'Changed it in Recued' });
  });

  it('puts a number back at its own place, and it can be called again', async () => {
    const one = await give('cash', 'Late'), behind = await give('cash', 'Behind');
    await ben.call('call-next-number', { tap: tap(), counter: 'one', queue: 'cash' });
    await ben.tap('pass-queue-number', { id: one.id, seen: seen(one.id), tap: tap() });
    expect((await board())[one.number]).toMatchObject({ stage: 'skipped' });
    const back = (await ben.tap('put-queue-number-back', { id: one.id, seen: seen(one.id), tap: tap() })).answer;
    expect(back).toMatchObject({ done: true, stage: 'waiting' });
    expect([ticket(one.id).counter_ref ?? null, ticket(one.id).called_at ?? null, ticket(one.id).closed_at ?? null]).toEqual([null, null, null]);
    expect((await ben.call('call-next-number', { tap: tap(), counter: 'one', queue: 'cash' })).answer.id).toBe(one.id);
    expect((await ben.call('call-next-number', { tap: tap(), counter: 'one', queue: 'cash' })).answer.id).toBe(behind.id);
  });

  it('⛔ the same tap or the same wish twice changes nothing more, and a finished number stays finished', async () => {
    const one = await give('papers', 'Twice'), args = { id: one.id, seen: seen(one.id), tap: tap() };
    expect((await anna.tap('finish-queue-number', args)).answer).toMatchObject({ done: true, already: false });
    const revision = seen(one.id), story = (await anna.call('see-queue-number', { id: one.id })).answer;
    expect((await anna.call('finish-queue-number', args)).answer).toMatchObject({ done: true, already: true });
    expect(seen(one.id)).toBe(revision);
    expect(story).toMatchObject({ closed: true, stage: 'done' });
    expect((await anna.call('see-queue-number', { id: one.id })).answer.story).toHaveLength(story.story.length);
    expect((await anna.tap('put-queue-number-back', { id: one.id, seen: revision, tap: tap() })).errors.join()).toContain('This number is finished');
    expect(Object.values(await board()).some((row) => row.id === one.id)).toBe(false);
  });
});

describe('the owner’s day', () => {
  it('⛔ a tap sent again after the line has closed still gives its number, and a closed line gives no new one', async () => {
    const mine = { tap: tap(), queue: 'cash', visitor_name: 'Last one' }, once = (await anna.tap('give-queue-number', mine)).answer;
    await desk.owner('close-queue-service', { queue_id: 'cash' });
    expect((await anna.call('give-queue-number', mine)).answer).toMatchObject({ done: true, already: true, id: once.id, number: once.number });
    expect((await anna.call('give-queue-number', { tap: tap(), queue: 'cash' })).errors.join()).toContain('This line is closed');
    expect((await anna.call('pick-waiting-line')).answer.rows).toEqual([{ id: 'papers', name: 'Papers' }, { id: 'seven', name: 'Window 7' }, { id: 'cash', name: 'Cash desk (closed)' }].sort((a, b) => ['papers', 'cash', 'seven'].indexOf(a.id) - ['papers', 'cash', 'seven'].indexOf(b.id)));
    expect((await ben.call('call-next-number', { tap: tap(), counter: 'one', queue: 'cash' })).answer.id).toBe(once.id);
  });

  it('a new session starts every line’s numbers again, and yesterday’s are gone from the board', async () => {
    await desk.owner('start-queue-session', { queue_id: 'papers', session_key: 'the-next-day' });
    expect(Object.values(await board()).filter((row) => row.queue === 'Papers')).toEqual([]);
    expect(await give('papers', 'New day')).toMatchObject({ number: 'A-1', ahead: 0 });
    expect((await board())['A-1']).toMatchObject({ visitor: 'New day' });
  });

  it('⛔ past a thousand numbers in one session the newest are all on the board, and no number is ever a wrong one', async () => {
    const from = Date.now();
    for (let n = 0; n < 1_000; n += 1) await desk.write(DESK, 'ticket.create', { values: { queue_ref: 'queue/papers', session_key: 'the-next-day', status: n < 990 ? 'done' : 'waiting', code: 'A', origin_ref: `bulk:${n}`, origin: 'desk', taken_at: from + n } });
    const rows = (await wall.call('see-waiting-line')).answer.rows.filter((row: { queue: string }) => row.queue === 'Papers');
    expect(rows).toHaveLength(10);
    expect(new Set(rows.map((row: { number: string }) => row.number))).toEqual(new Set(['A']));
    expect((await anna.call('see-queue-number', { id: rows.at(-1).id })).answer.title).toBe('A-1001');
  });
});

it('hands over its layout, and a phone that is not on the list can do nothing', async () => {
  expect((await wall.call('queue-desk-layout')).answer).toMatchObject({ layout: 1 });
  const stranger = await desk.member('Stranger', ['give-queue-number', 'call-next-number']);
  expect((await stranger.tap('give-queue-number', { tap: tap(), queue: 'papers' })).errors.join()).toContain('This phone is not set up yet');
});

it('⛔ someone who has left sees no line, no wall screen and no list to pick from, though their key still works', async () => {
  const dana = await desk.member('Dana', [...COUNTER, 'now-calling']), looks = ['see-waiting-line', 'now-calling', 'pick-waiting-line', 'pick-service-counter'];
  await dana.tap('set-up-shop-phone', { name: 'Dana' });
  for (const recipe of looks) expect((await dana.call(recipe)).errors).toEqual([]);
  await desk.owner('update-shop-person', { person_id: dana.contract_id, status: 'gone' });
  for (const recipe of looks) expect((await dana.call(recipe)).errors.join()).toContain('This key belongs to someone who has left the shop');
  expect((await wall.call('see-waiting-line')).errors).toEqual([]);
});
