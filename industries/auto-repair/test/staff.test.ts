/** Shop App and Auto Repair, used as a shop uses them (`repair-day.ts`): who may do what, and two people on one car. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { APP, LONG, PAGE, repairShop, closeShop, linkOf, secretOf } from './repair-day.js';

vi.setConfig(LONG);
type Day = Awaited<ReturnType<typeof repairShop>>;
let shop: Day['shop'], anna: Day['anna'], ben: Day['ben'], board: Day['board'], page: Day['page'], visitOf: Day['visitOf'], seen: Day['seen'], lines: Day['lines'], pictures: Day['pictures'], screenOf: Day['screenOf'], send: Day['send'], receive: Day['receive'];
beforeAll(async () => { ({ shop, anna, ben, board, page, visitOf, seen, lines, pictures, screenOf, send, receive } = await repairShop()); });
afterAll(closeShop);

describe('a phone, a name, and nothing for anyone else', () => {
  it('keeps the name given the first time, and says it again after that', async () => {
    const again = await anna.call('set-up-shop-phone', { name: 'Eve' });
    expect(again.answer).toMatchObject({ done: true, name: 'Anna' });
    expect(shop.storage.recordsStore!.ownerGet(APP, 'person', anna.contract_id)).toMatchObject({ name: 'Anna', status: 'here' });
  });

  it('⛔ a key that is not on the list, or whose person has left, changes nothing', async () => {
    const stranger = await shop.member('Stranger', ['receive-car', 'save-check']);
    const refused = await stranger.tap('receive-car', { tap: 'stranger', link: linkOf('stranger'), plate: 'X', customer_name: 'X', wrong: 'X' });
    expect(refused.errors.join()).toContain('This phone is not set up yet');
    expect(visitOf('stranger')).toBeNull();
    const id = await receive('gone-check');
    await shop.owner('update-shop-person', { person_id: ben.contract_id, status: 'gone' });
    const gone = await ben.tap('save-check', { id, point: 'Front pads', mark: 'now' }), looks = await ben.call('see-cars');
    // The app reads the board with a key of its own, which is nobody.
    expect((await board.call('see-cars')).answer.rows.length).toBeGreaterThan(0);
    await shop.owner('update-shop-person', { person_id: ben.contract_id, status: 'here' });
    for (const each of [gone, looks]) expect(each.errors.join()).toContain('This key belongs to someone who has left the shop');
    expect((await ben.call('see-cars')).answer.rows.some((row: { id: string }) => row.id === id)).toBe(true);
    expect((await anna.call('see-car', { id })).answer.marks).toEqual([]);
  });

  it('⛔ a key sees and calls only what was turned on for it, and the board and the page read no more', async () => {
    // To an AI app Recued writes `recued-workshop_see-car`, to the shop's own app `recued-workshop/see-car`.
    expect((await page.list()).flatMap((name) => /^recued-workshop[/_](.+)$/.exec(name)?.[1] ?? []).sort()).toEqual([...PAGE].sort());
    expect((await page.call('see-cars')).ok).toBe(false);
    expect((await ben.call('send-quotation', { id: 'x', seen: 1, tap: 't', link: 'x' })).ok).toBe(false);
  });
});

describe('a field someone empties', () => {
  it('is emptied when the app names it, and kept when it is only left out', async () => {
    const id = await receive('emptied', { customer_email: 'lola@elsewhere.example', promised_on: '2026-12-24', deposit: 50, mileage: 90000 });
    await anna.tap('correct-car', { id, seen: seen(id), car: 'Seat León' });
    expect(visitOf(id)).toMatchObject({ car: 'Seat León', customer_email: 'lola@elsewhere.example', promised_on: '2026-12-24', mileage: 90000 });
    const did = await anna.tap('correct-car', { id, seen: seen(id), clear: ['customer_email', 'promised_on', 'deposit', 'mileage'] });
    expect(did.answer).toMatchObject({ done: true, already: false });
    const now = visitOf(id)!;
    expect([now.customer_email || null, now.promised_on ?? null, now.deposit ?? null, now.mileage ?? null, now.customer_phone]).toEqual([null, null, null, null, '600']);
    expect((await anna.call('correct-car', { id, seen: 1, clear: ['customer_email'] })).answer).toMatchObject({ done: true, already: true });
  });

  it('⛔ a visit never loses its car, its driver or what is wrong', async () => {
    const id = await receive('whole'), revision = seen(id);
    expect((await anna.tap('correct-car', { id, seen: revision, clear: ['plate', 'car'] })).errors.join()).toContain('Write the number plate, or what car it is');
    expect((await anna.tap('correct-car', { id, seen: revision, clear: ['customer_name', 'customer_phone'] })).errors.join()).toContain('Write who the driver is');
    expect((await anna.tap('correct-car', { id, seen: revision, clear: ['wrong'] })).errors.join()).toContain('Write what the car came in for');
    expect(seen(id)).toBe(revision);
  });

  it('a line goes back to the shop’s rate, and a picture loses its caption', async () => {
    const id = await receive('shop-rate');
    const made = (await anna.tap('save-line', { id, tap: 'shop-rate-a', kind: 'work', what: 'Fit pads', hours: 1, price: 80, words: 'New pads' })).answer;
    const changed = (await anna.tap('save-line', { id, line: made.id, seen: made.revision, clear: ['price', 'words'] })).answer;
    expect(changed).toMatchObject({ done: true, total: '72.6000' });
    expect((await lines(id))[0]).toMatchObject({ price: '60.0000', words: null });
    await anna.tap('add-car-picture', { id, picture: 'picture-rate', file: 'a.jpg', fingerprint: 'a'.repeat(64), caption: 'Wrong words' });
    const did = await anna.tap('change-car-picture', { id, picture: 'picture-rate', seen: (await pictures(id))[0]!.revision, caption: '' });
    expect([did.errors, did.answer]).toMatchObject([[], { done: true, already: false }]);
    expect((await anna.call('see-car', { id })).answer.pictures[0]).toMatchObject({ shown: true });
    expect((await anna.call('see-car', { id })).answer.pictures[0].caption || null).toBeNull();
  });
});

describe('two people on one car', () => {
  it('⛔ of two who move it at once, one succeeds and the other is told who was first', async () => {
    const id = await receive('race'), revision = seen(id);
    const first = await ben.tap('move-car', { id, seen: revision, stage: 'inspected' });
    expect(first.answer).toMatchObject({ done: true, stage: 'inspected' });
    const second = await anna.tap('correct-car', { id, seen: revision, promised_on: '2026-12-24' });
    expect(second.answer).toMatchObject({ done: false, why: 'first', who: 'Ben', revision: seen(id) });
    expect(second.answer.say).toContain('Ben was first: Moved it to');
    expect(visitOf(id)!.promised_on ?? null).toBeNull();
    const looked = await anna.tap('correct-car', { id, seen: seen(id), promised_on: '2026-12-24' });
    expect(looked.answer).toMatchObject({ done: true, already: false });
    expect(visitOf(id)!.promised_on).toBe('2026-12-24');
  });

  it('⛔ a tap sent twice changes nothing and says it is done', async () => {
    const id = await receive('twice');
    const again = await anna.call('receive-car', { tap: 'twice', link: linkOf('twice'), plate: 'twice-1', car: 'Seat Ibiza', customer_name: 'Lola', customer_phone: '600', wrong: 'Brakes squeal' });
    expect(again.answer).toMatchObject({ done: true, already: true, id });
    const revision = seen(id);
    await ben.tap('move-car', { id, seen: revision, stage: 'inspected' });
    const moved = seen(id), story = (await anna.call('see-car', { id })).answer.story.length;
    const repeat = await ben.call('move-car', { id, seen: revision, stage: 'inspected' });
    expect(repeat.answer).toMatchObject({ done: true, already: true });
    expect(seen(id)).toBe(moved);
    expect((await anna.call('see-car', { id })).answer.story).toHaveLength(story);
  });

  it('⛔ two marks on one point: the second is told, and a changed mind on your own screen is kept', async () => {
    const id = await receive('points');
    const first = await ben.tap('save-check', { id, point: 'Front pads', group: 'Brakes', mark: 'now', note: 'Two millimetres left', reading: '2 mm' });
    expect(first.answer).toMatchObject({ done: true, mark: 'now' });
    const other = await anna.tap('save-check', { id, point: 'Front pads', group: 'Brakes', mark: 'ok' });
    expect(other.answer).toMatchObject({ done: false, why: 'first', who: 'Ben' });
    const later = await ben.call('save-check', { id, point: 'Front pads', group: 'Brakes', mark: 'soon', note: 'Two millimetres left', reading: '2 mm', seen: first.answer.revision });
    expect(later.answer).toMatchObject({ done: true, mark: 'soon' });
    const story = (await anna.call('see-car', { id })).answer.story.map((s: { who: string; what: string }) => `${s.who}: ${s.what}`);
    expect(story).toEqual(['Ben: Front pads: soon', 'Ben: Front pads: now', 'Anna: Received the car']);
  });

  it('⛔ a line someone adds, changes or takes out meanwhile does not go out unseen', async () => {
    const id = await receive('unseen'), link = secretOf('secret-unseen'), offers = async () => (await anna.call('see-car', { id })).answer.offers;
    const mine = (await anna.tap('save-line', { id, tap: 'unseen-a', kind: 'part', what: 'Front pads', price: 80 })).answer;
    // Anna has the sheet open with one line in it. Ben finds more, writes words for the driver, or takes a line out.
    const before = await screenOf(id), more = (await ben.tap('save-line', { id, tap: 'unseen-b', kind: 'part', what: 'Front discs', price: 120 })).answer;
    const refused = await anna.tap('send-quotation', { id, ...before, tap: 'unseen-1', link });
    expect(refused.answer).toMatchObject({ done: false, why: 'first', who: 'Ben', id }); expect(refused.answer.what).toContain('Front discs');
    const added = await screenOf(id); await ben.tap('save-line', { id, line: mine.id, seen: mine.revision, words: 'New pads for the front brakes' });
    expect((await anna.tap('send-quotation', { id, ...added, tap: 'unseen-2', link })).answer).toMatchObject({ done: false, who: 'Ben' });
    const worded = await screenOf(id); await ben.tap('save-line', { id, line: more.id, seen: more.revision, do: 'removed' });
    const taken = (await anna.tap('send-quotation', { id, ...worded, tap: 'unseen-3', link })).answer;
    expect(taken).toMatchObject({ done: false, who: 'Ben' }); expect(taken.what).toContain('Front discs');
    expect(await offers()).toEqual([]); expect(visitOf(id)).toMatchObject({ stage: 'received', waiting: false });
    // With the list as it is now it goes out. Sent again, the same tap is done, also once the driver has answered every line.
    const now = await screenOf(id), sent = (await anna.tap('send-quotation', { id, ...now, tap: 'unseen-4', link })).answer;
    expect(sent).toMatchObject({ done: true, already: false });
    expect((await anna.call('send-quotation', { id, ...now, tap: 'unseen-4', link })).answer).toMatchObject({ done: true, already: true, offer: sent.offer });
    await anna.tap('record-answer', { id, offer: sent.offer, yes: true, chosen: [mine.id], total: '96.80' });
    expect((await anna.call('send-quotation', { id, ...now, tap: 'unseen-4', link })).answer).toMatchObject({ done: true, already: true });
    expect(await offers()).toHaveLength(1);
  });

  it('⛔ whoever has a line open reads who really changed it, also when it changed with the car', async () => {
    const id = await receive('named'), { answer: made } = await ben.tap('save-line', { id, tap: 'named-a', kind: 'part', what: 'Front pads', price: 80 });
    const late = async (change: () => Promise<unknown>) => { const { revision } = (await lines(id))[0]!; await change(); return (await ben.tap('save-line', { id, line: made.id, seen: revision, price: 70 })).answer; };
    expect(await late(() => anna.tap('correct-car', { id, seen: seen(id), plate: 'NAMED 2' }))).toMatchObject({ done: false, why: 'first', who: 'Anna' });
    expect(await late(() => send(id, 'named-1', secretOf('secret-named')))).toMatchObject({ done: false, why: 'first', who: 'Anna' });
    // With the version that is there now it goes through, and the driver's answer carries the driver's name.
    expect((await ben.tap('save-line', { id, line: made.id, seen: (await lines(id))[0]!.revision, price: 70 })).answer).toMatchObject({ done: true });
    const { answer: sent } = await send(id, 'named-2', secretOf('secret-named'));
    await page.tap('answer-quotation', { link: secretOf('secret-named'), offer: sent.offer, yes: true, name: 'Lola Ruiz', chosen: [made.id], total: '84.70' });
    expect((await lines(id))[0]).toMatchObject({ state: 'accepted', by: 'Lola Ruiz' });
  });

  it('⛔ an old screen does not show the driver a picture that a colleague has hidden, and what staff do to a picture is kept', async () => {
    const id = await receive('hidden');
    for (const picture of ['picture-hidden', 'picture-other']) await ben.tap('add-car-picture', { id, picture, file: `${picture}.jpg`, fingerprint: 'b'.repeat(64) });
    const one = async (picture: string) => (await pictures(id)).find((each) => each.id === picture)!, old = await one('picture-hidden');
    expect((await anna.tap('change-car-picture', { id, picture: old.id, seen: old.revision, shown: false })).answer).toMatchObject({ done: true, already: false });
    const late = (await ben.tap('change-car-picture', { id, picture: old.id, seen: old.revision, caption: 'Front pads', shown: true })).answer;
    expect(late).toMatchObject({ done: false, why: 'first', who: 'Anna' }); expect(await one('picture-hidden')).toMatchObject({ shown: false });
    // The same tap again is done already.
    expect((await anna.call('change-car-picture', { id, picture: old.id, seen: old.revision, shown: false })).answer).toMatchObject({ done: true, already: true });
    const now = await one('picture-hidden'); await ben.tap('change-car-picture', { id, picture: now.id, seen: now.revision, caption: 'Front pads', shown: true });
    const other = await one('picture-other'); expect((await anna.tap('change-car-picture', { id, picture: other.id, seen: other.revision, remove: true })).answer).toMatchObject({ done: true, gone: true });
    expect((await pictures(id)).map((each) => [each.id, each.caption])).toEqual([['picture-hidden', 'Front pads']]);
    const story = (await anna.call('see-car', { id })).answer.story.map((each: { who: string; what: string }) => `${each.who}: ${each.what}`);
    expect(story).toEqual(['Anna: Took a picture off', 'Ben: Let the driver see a picture', 'Anna: Hid a picture from the driver', 'Anna: Received the car']);
  });
});

describe('what the owner keeps', () => {
  it('lists people and what each of them changed', async () => {
    expect((await shop.owner('list-shop-people')).answer.rows.map((row: { name: string }) => row.name).sort()).toEqual(['Anna', 'Ben']);
    const changed = (await shop.owner('list-staff-changes', { person_id: ben.contract_id })).answer.rows as Array<{ who: string; what: string }>;
    expect(changed.length).toBeGreaterThan(3);
    expect(new Set(changed.map((row) => row.who))).toEqual(new Set(['Ben']));
  });
});
