/** Auto Repair, from the quotation to the handover (`repair-day.ts`): what the driver sees, says yes to and pays. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { LONG, repairShop, closeShop, partsOf, secretOf } from './repair-day.js';

vi.setConfig(LONG);
type Day = Awaited<ReturnType<typeof repairShop>>;
let shop: Day['shop'], anna: Day['anna'], ben: Day['ben'], board: Day['board'], page: Day['page'], visitOf: Day['visitOf'], seen: Day['seen'], lines: Day['lines'], pictures: Day['pictures'], send: Day['send'], receive: Day['receive'];
beforeAll(async () => { ({ shop, anna, ben, board, page, visitOf, seen, lines, pictures, send, receive } = await repairShop()); });
afterAll(closeShop);

describe('no repair before a yes, and no yes to an old price', () => {
  const quoted = async (tap: string) => {
    const id = await receive(tap);
    const pads = await ben.tap('save-check', { id, point: 'Front pads', mark: 'now', note: 'Worn out' });
    await anna.tap('save-line', { id, tap: `${tap}-a`, kind: 'work', what: 'Fit front pads', hours: 1.5, check: pads.answer.id });
    await anna.tap('save-line', { id, tap: `${tap}-b`, kind: 'part', what: 'Front pads', price: 80, quantity: 1 });
    await anna.tap('save-line', { id, tap: `${tap}-c`, kind: 'part', what: 'Wiper blades', price: 20, quantity: 2 });
    const link = secretOf(`secret-${tap}`);
    const sent = await send(id, `${tap}-1`, link);
    expect(sent.errors).toEqual([]);
    return { id, link, sent: sent.answer };
  };

  it('works out every price with the shop\'s rate and VAT, and the driver sees them as sent', async () => {
    const { id, link, sent } = await quoted('prices');
    expect(sent).toMatchObject({ done: true, stage: 'quoted' });
    expect((await lines(id)).map((line) => line.total)).toEqual(['108.9000', '96.8000', '48.4000']);
    const opened = (await page.call('see-my-visit', { link })).answer;
    expect(opened).toMatchObject({ done: true, state: 'sent', total: '254.1000', currency: 'EUR', title: 'PRICES-1 Seat Ibiza', shown: { shop: 'Taller Rueda' } });
    expect(opened.lines.map((line: { what: string }) => line.what)).toEqual(['Fit front pads', 'Front pads', 'Wiper blades']);
    expect((await page.call('see-my-visit', { link: secretOf('guessed') })).errors.join()).toContain('This link does not open anything');
  });

  it('⛔ leaves out a line, sees the total change, says yes: the car moves on and the desk knows', async () => {
    const { id, link } = await quoted('yes');
    const { offer, lines: shown } = (await page.call('see-my-visit', { link })).answer;
    const chosen = shown.slice(0, 2).map((line: { id: string }) => line.id);
    const unsigned = await page.tap('answer-quotation', { link, offer, yes: true, name: '  ', chosen, total: '205.70' });
    expect(unsigned.errors.join()).toContain('Type your name');
    const answered = await page.tap('answer-quotation', { link, offer, yes: true, name: ' Lola Ruiz ', chosen, total: '205.70' });
    expect(answered.answer).toMatchObject({ done: true, stage: 'approved' });
    expect(visitOf(id)).toMatchObject({ stage: 'approved', counts_as: 'approved', agreed: true, waiting: false, agreed_total: '205.7000', last_change: 'Said yes to 2 of 3 lines, 205.70 EUR' });
    // The answer keeps the name they typed, and when.
    expect((await anna.call('see-car', { id })).answer.offers[0]).toMatchObject({ state: 'accepted', answered_by: 'Lola Ruiz', how: 'on the page', chosen_total: '205.7000' });
    expect((await lines(id)).map((line) => line.state)).toEqual(['accepted', 'accepted', 'declined']);
    expect((await board.call('see-cars')).answer.rows.find((row: { id: string }) => row.id === id)).toMatchObject({ stage: 'approved', agreed: true });
    // The same yes again is done already, and a no after it is too late.
    expect((await page.call('answer-quotation', { link, offer, yes: true, name: 'Lola Ruiz', chosen, total: '205.70' })).answer).toMatchObject({ done: true, already: true });
    expect((await page.call('answer-quotation', { link, offer, yes: false })).answer).toMatchObject({ done: false, why: 'answered' });
    const declined = (await shop.owner('list-declined-work', { plate: 'yes-1' })).answer;
    expect(declined.rows).toMatchObject([{ plate: 'YES-1', what: 'Wiper blades', total: '€48.40' }]);
    // The owner's own lists: the cars in the shop, and one of them with all that happened to it.
    const mine = (await shop.owner('list-cars-in-shop')).answer.rows.find((row: { id: string }) => row.id === id);
    expect(mine).toMatchObject({ plate: 'YES-1', stage: 'approved', agreed: true, changed_by: 'Lola Ruiz', actions: [{ kind: 'recipe.run', recipe_id: 'show-car-visit', config: { id } }] });
    const [card, marks, work, offers, story] = partsOf(await shop.owner('show-car-visit', mine.actions[0].config));
    expect(card.fields).toEqual(expect.arrayContaining([{ label: 'Car', value: 'YES-1 Seat Ibiza' }, { label: 'Agreed', value: '205.7000', format: 'currency', currency: 'EUR' }]));
    expect(marks.rows).toMatchObject([{ label: 'Front pads', mark: 'now', note: 'Worn out', by: 'Ben' }]);
    expect(work.rows.map((row: { what: string; hours: number; total: string; state: string }) => [row.what, row.hours, row.total, row.state])).toEqual([['Fit front pads', 1.5, '€108.90', 'accepted'], ['Front pads', null, '€96.80', 'accepted'], ['Wiper blades', null, '€48.40', 'declined']]);
    expect(offers.rows).toMatchObject([{ version: 1, state: 'accepted', total: '€254.10', chosen_total: '€205.70', answered_by: 'Lola Ruiz' }]);
    // Nothing agreed and nothing priced yet reads as nothing, never as 0.
    const early = await receive('early'); await anna.tap('save-line', { id: early, tap: 'early-a', kind: 'part', what: 'A bulb' });
    const [first, , bulb] = partsOf(await shop.owner('show-car-visit', { id: early }));
    expect(first.fields).toEqual(expect.arrayContaining([expect.objectContaining({ label: 'Agreed', value: null })])); expect(bulb.rows).toMatchObject([{ what: 'A bulb', quantity: 1, total: null }]);
    expect(story.rows[0]).toMatchObject({ who: 'Lola Ruiz' }); expect(story.rows.at(-1)).toMatchObject({ who: 'Anna', what: 'Received the car' });
  });

  it('⛔ a yes to a price that is not the price does nothing, and says why', async () => {
    const { id, link } = await quoted('price');
    const { offer, lines: shown } = (await page.call('see-my-visit', { link })).answer;
    const all = shown.map((line: { id: string }) => line.id);
    const wrong = await page.tap('answer-quotation', { link, offer, yes: true, name: 'Lola Ruiz', chosen: all, total: '1.00' });
    expect(wrong.answer).toMatchObject({ done: false, why: 'price' });
    // The desk changes a line without sending: the version on the driver's screen can no longer be said yes to.
    const [, pads] = await lines(id);
    await anna.tap('save-line', { id, line: pads!.id, seen: pads!.revision, price: 90 });
    expect((await page.call('see-my-visit', { link })).answer).toMatchObject({ changing: true });
    expect((await page.call('answer-quotation', { link, offer, yes: true, name: 'Lola Ruiz', chosen: all, total: '254.10' })).answer).toMatchObject({ done: false, why: 'changing' });
    // Sent again at the same link, the old one is refused and the new one is what the link opens.
    await send(id, 'price-2', link);
    expect((await page.call('answer-quotation', { link, offer, yes: true, name: 'Lola Ruiz', chosen: all, total: '254.10' })).answer).toMatchObject({ done: false, why: 'newer' });
    const now = (await page.call('see-my-visit', { link })).answer;
    expect(now).toMatchObject({ version: 2, total: '266.2000', state: 'sent' });
    expect(visitOf(id)).toMatchObject({ stage: 'quoted', waiting: true });
    expect(visitOf(id)!.agreed ?? null).toBeNull();
    expect((await page.tap('answer-quotation', { link, offer: now.offer, yes: true, name: 'Lola Ruiz', chosen: all, total: '266.20' })).answer).toMatchObject({ done: true, stage: 'approved' });
  });

  it('⛔ what was sent never changes: a picture in it cannot be taken away, and one hidden later is still there', async () => {
    const id = await receive('kept'), link = secretOf('secret-kept'), driver = async () => (await page.call('see-my-visit', { link })).answer.shown.pictures.map((each: { id: string }) => each.id);
    for (const picture of ['picture-sent', 'picture-kept']) await ben.tap('add-car-picture', { id, picture, file: `${picture}.jpg`, fingerprint: 'c'.repeat(64) });
    await anna.tap('save-line', { id, tap: 'kept-a', kind: 'part', what: 'Front pads', price: 80 }); await send(id, 'kept-1', link, { pictures: ['picture-sent'] });
    expect(await driver()).toEqual(['picture-sent']);
    const [sent, other] = await pictures(id);
    const refused = await anna.tap('change-car-picture', { id, picture: sent!.id, seen: sent!.revision, remove: true });
    expect(refused.errors.join()).toContain('The driver was sent this picture with a quotation'); expect(await pictures(id)).toHaveLength(2);
    await anna.tap('change-car-picture', { id, picture: sent!.id, seen: sent!.revision, shown: false }); expect(await driver()).toEqual(['picture-sent']);
    expect((await anna.tap('change-car-picture', { id, picture: other!.id, seen: other!.revision, remove: true })).answer).toMatchObject({ gone: true });
    // The next version goes without the hidden one, even from a screen that still had it.
    const [line] = await lines(id); await anna.tap('save-line', { id, line: line!.id, seen: line!.revision, price: 85 }); await send(id, 'kept-2', link, { pictures: ['picture-sent'] });
    expect(await driver()).toEqual([]); expect(JSON.parse((await anna.call('see-car', { id })).answer.offers.at(-1).shown).pictures).toMatchObject([{ id: 'picture-sent' }]);
  });

  it('⛔ extra work needs a yes of its own, and the car goes on meanwhile', async () => {
    const { id, link } = await quoted('extra');
    const { offer, lines: shown } = (await page.call('see-my-visit', { link })).answer;
    await page.tap('answer-quotation', { link, offer, yes: true, name: 'Lola Ruiz', chosen: shown.map((line: { id: string }) => line.id), total: '254.10' });
    await anna.tap('save-line', { id, tap: 'extra-d', kind: 'part', what: 'Brake disc', price: 100, quantity: 1 });
    const sent = await send(id, 'extra-2', link);
    expect(sent.answer).toMatchObject({ done: true, stage: 'approved' });
    const more = (await page.call('see-my-visit', { link })).answer;
    expect(more).toMatchObject({ extra: true, total: '121.0000' });
    expect(more.lines).toHaveLength(1);
    expect((await ben.tap('move-car', { id, seen: seen(id), stage: 'ready' })).errors.join()).toContain('The driver has a quotation they have not answered');
    await page.tap('answer-quotation', { link, offer: more.offer, yes: true, name: 'Lola Ruiz', chosen: more.lines.map((line: { id: string }) => line.id), total: '121.00' });
    expect(visitOf(id)).toMatchObject({ stage: 'approved', agreed_total: '375.1000', waiting: false });
  });

  it('⛔ keeps the stages that carry a rule: no quotation by dragging, no repair without a yes', async () => {
    const id = await receive('rules');
    expect((await ben.tap('move-car', { id, seen: seen(id), stage: 'quoted' })).errors.join()).toContain('A car goes to the driver by sending its quotation');
    expect((await ben.call('move-car', { id, seen: seen(id), stage: 'approved' })).errors.join()).toContain('The driver has not said yes yet');
    expect((await ben.call('move-car', { id, seen: seen(id), stage: 'nowhere' })).errors.join()).toContain('The shop has no such stage');
    await shop.owner('change-shop-layout', { layout: 'auto-repair', action: 'Save a draft', changes: JSON.stringify({ stages: [{ id: 'washing', name: 'Washing', after: 'approved' }] }) });
    await shop.owner('change-shop-layout', { layout: 'auto-repair', action: 'Publish the draft' });
    expect((await ben.call('move-car', { id, seen: seen(id), stage: 'washing' })).errors.join()).toContain('The driver has not said yes yet');
    expect((await board.tap('shop-layouts')).answer.layouts[0]).toMatchObject({ id: 'auto-repair', changes: expect.stringContaining('washing') });
  });

  it('an answer given at the counter is kept by the person who took it, by the same rules', async () => {
    const { id, link } = await quoted('counter');
    const { offer, lines: shown } = (await page.call('see-my-visit', { link })).answer;
    const taken = await anna.tap('record-answer', { id, offer, yes: true, chosen: [shown[0].id], total: '108.90', how: 'by phone' });
    expect(taken.answer).toMatchObject({ done: true, stage: 'approved' });
    expect(visitOf(id)).toMatchObject({ changed_by: 'Anna', last_change: 'The driver said yes by phone to 1 of 3 lines, 108.90 EUR' });
  });

  it('⛔ a cancelled visit says what became of the deposit and of each ordered part', async () => {
    const { id, link } = await quoted('cancel');
    await anna.tap('correct-car', { id, seen: seen(id), deposit: 50 });
    const { offer, lines: shown } = (await page.call('see-my-visit', { link })).answer;
    await page.tap('answer-quotation', { link, offer, yes: true, name: 'Lola Ruiz', chosen: shown.map((line: { id: string }) => line.id), total: '254.10' });
    const part = (await lines(id)).find((line) => line.what === 'Front pads')!;
    await anna.tap('save-line', { id, line: part.id, seen: part.revision, do: 'ordered' });
    expect((await anna.tap('cancel-visit', { id, seen: seen(id) })).errors.join()).toContain('Say whether it was given back or kept');
    expect((await anna.call('cancel-visit', { id, seen: seen(id), deposit: 'given back' })).errors.join()).toContain('A part was ordered for this car');
    const ordered = (await lines(id)).find((line) => line.id === part.id)!;
    await anna.call('save-line', { id, line: part.id, seen: ordered.revision, do: 'returned' });
    expect((await anna.call('cancel-visit', { id, seen: seen(id), deposit: 'given back', reason: 'Sold the car' })).answer).toMatchObject({ done: true });
    expect(visitOf(id)).toMatchObject({ archived: true, cancelled: true, deposit_returned: true, last_change: 'Cancelled the visit: Sold the car' });
    expect((await page.call('see-my-visit', { link })).answer).toMatchObject({ closed: true });
  });

  it('hands the car over, and the next visit knows what was declined', async () => {
    const { id, link } = await quoted('back');
    const { offer, lines: shown } = (await page.call('see-my-visit', { link })).answer;
    await page.tap('answer-quotation', { link, offer, yes: true, name: 'Lola Ruiz', chosen: shown.slice(0, 2).map((line: { id: string }) => line.id), total: '205.70' });
    await anna.tap('move-car', { id, seen: seen(id), stage: 'ready' });
    expect((await anna.tap('hand-over-car', { id, seen: seen(id), mileage: 120000 })).answer).toMatchObject({ done: true });
    expect((await board.call('see-cars')).answer.rows.some((row: { id: string }) => row.id === id)).toBe(false);
    const again = await receive('back-2', { plate: 'back-1' });
    const before = (await anna.call('see-car', { id: again })).answer.before;
    expect(before.visits).toMatchObject([{ id, wrong: 'Brakes squeal', mileage: 120000 }]);
    expect(before.lines.find((line: { what: string }) => line.what === 'Wiper blades')).toMatchObject({ state: 'declined' });
  });

  /** What “See a car” tells of the car's visits before this one. */
  const earlier = async (visit: string) => (await anna.call('see-car', { id: visit })).answer.before as { visits: Array<{ id: string }>; lines: Array<{ what: string; state: string }> };

  it('⛔ what was declined is found after the plate was corrected, however it is written', async () => {
    const { id, link } = await quoted('wrong-plate');
    const { offer, lines: shown } = (await page.call('see-my-visit', { link })).answer;
    await page.tap('answer-quotation', { link, offer, yes: true, name: 'Lola Ruiz', chosen: shown.slice(0, 2).map((line: { id: string }) => line.id), total: '205.70' });
    expect((await anna.tap('correct-car', { id, seen: seen(id), plate: '4821-kdt' })).answer).toMatchObject({ done: true, already: false });
    expect(visitOf(id)).toMatchObject({ plate: '4821-KDT', last_change: 'Corrected the details' });
    await anna.tap('move-car', { id, seen: seen(id), stage: 'ready' }); await anna.tap('hand-over-car', { id, seen: seen(id) });
    const again = await earlier(await receive('right-plate', { plate: '4821 KDT' }));
    expect(again.visits.map((visit) => visit.id)).toEqual([id]); expect(again.lines.filter((line) => line.state === 'declined').map((line) => line.what)).toEqual(['Wiper blades']);
    expect((await earlier(await receive('old-plate', { plate: 'wrong-plate-1' }))).visits).toEqual([]);
    for (const plate of ['4821kdt', '4821 - KDT']) expect((await shop.owner('list-declined-work', { plate })).answer.rows).toMatchObject([{ plate: '4821-KDT', what: 'Wiper blades' }]);
  });

  it('⛔ two cars nobody has a plate for are not taken for one', async () => {
    const [first, second] = [await receive('no-plate-1', { plate: '' }), await receive('no-plate-2', { plate: '' })];
    await anna.tap('cancel-visit', { id: first, seen: seen(first) }); expect((await earlier(second)).visits).toEqual([]);
  });
});
