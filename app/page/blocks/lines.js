/** Work, parts, hours and prices, and what the customer is sent. The prices that count are the recipe's: the page only adds up
 *  what the recipe answered. */
import { labelOf, makeFields, newTap } from '../fields.js';
import { makeSums, ownTax, taxesOf } from '../format.js';
import { openPrices } from '../prices.js';
import { isPaper } from '../screens.js';
import { share, typedAddress } from '../share.js';
import { button, group, h, icon, note, pictureName, sheet, working } from '../ui.js';
import { notYet, stateTone, toneOf } from './page.js';

export const parsed = (value) => { if (typeof value !== 'string') return value ?? null; try { return JSON.parse(value); } catch { return null; } };
const UNDECIDED = new Set(['open', 'offered']);

export const lines = (ctx) => {
  const { app, say, fmt, layout, layoutId, screen, id } = ctx, el = h('div', { class: 'work' });
  /** As the shop shows tax now, or as it did in the version `shown` is of. */
  const sums = (shown) => makeSums({ say, fmt, currency: ctx.thing()?.money?.currency, tax: shown?.tax ?? ctx.thing()?.money?.tax }), above = (rows) => rows.map(([what, value]) => h('p', { class: 'part-sum' }, h('span', {}, what), h('span', { class: 'amount' }, value)));
  const money = (value) => fmt.money(value, ctx.thing()?.money?.currency), fact = (name) => ctx.thing()?.facts?.find((one) => one.name === name)?.value ?? '';
  const kindOf = (value) => screen.kinds.find((kind) => kind.value === value) ?? screen.kinds[0];
  const save = async (args, what, recipe = screen.runs) => { const did = await ctx.tap({ recipe, args: { id, ...args }, what }); if (did.done || did.first) await ctx.reload(); return did; };

  /** Fields in a sheet, with the button that saves them. It stays open until they are saved, or somebody else was first. `beside` is one more button. */
  const ask = (title, fields, run, { help, beside } = {}) => sheet(title, (close) => {
    const keep = button(say('save'), () => void working(keep, async () => { const { args, problem } = fields.read(); if (problem) { note(problem, 'danger'); return; } const did = await run(args); if (did.done || did.first) close(did); }), { kind: 'main' });
    return h('form', { class: 'form', novalidate: true, onsubmit: (event) => { event.preventDefault(); keep.click(); } }, help && h('p', { class: 'help' }, help), fields.el(), h('div', { class: 'row end' }, beside?.(close), button(say('cancel'), () => close()), keep));
  });
  /** One line in a sheet: a new one, or one the customer has not answered yet. Someone who was first does not cost a person
   *  what they typed: the sheet opens again with it, on top of what the other did. */
  const edit = async (kind, line, start = {}, typed = {}) => {
    const { check, help, ...given } = start, own = line ? { line: line.id, seen: line.revision, kind: line.kind } : { tap: newTap(), kind: kind.value, ...(check ? { check } : {}) };
    const fields = makeFields({ ...ctx, tool: ctx.tool(screen.runs), names: kind.fields, values: line ? { ...line, promised_on: line.promised } : given });
    fields.put(typed);
    const beside = (close) => { const remove = line && screen.remove && button(say('remove'), () => void working(remove, async () => { const did = await save({ ...own, do: screen.remove }, screen.name); if (did.done || did.first) close(); }), { kind: 'quiet', icon: 'trash' }); return remove; };
    const did = await ask(line ? line.what : say('line_add', { kind: kind.name }), fields, (args) => save({ ...args, ...own }, screen.name), { help, beside });
    const mine = fields.changed(), now = line && ctx.thing()?.lines?.find((one) => one.id === line.id);
    if (did?.first && now && UNDECIDED.has(now.state) && Object.keys(mine).length > 0) await edit(kind, now, {}, mine);
  };
  const calculate = async () => {
    const money = ctx.thing()?.money;
    const priced = await openPrices(app, { app, screen, money });
    if (!priced) return;
    if (ctx.thing()?.closed || JSON.stringify(ctx.thing()?.money) !== JSON.stringify(money)) {
      note('Prices changed. Check the rates before adding this line.', 'warning');
      return;
    }
    await edit(priced.kind, null, { what: priced.what, price: priced.price,
      help: 'Calculated total ' + priced.total + ' for one complete line. Leave units at one and hours empty. Check the saved total before sending.' });
  };
  const taxName = (field) => labelOf(layout, field, ctx.tool(screen.taxes)?.fields?.[field]);
  /** Another tax for this one thing than the shop's usual, which stands under each field. */
  const setTax = async (typed = {}) => {
    const { money: { tax, ...all }, revision } = ctx.thing(), taxes = taxesOf(all), own = Object.fromEntries(taxes.map(({ field, usual }) => [field, { label: taxName(field), help: say('tax_usual', { percent: fmt.percent(usual) }) }]));
    const fields = makeFields({ ...ctx, layout: { ...layout, fields: { ...layout.fields, ...own } }, tool: ctx.tool(screen.taxes), names: Object.keys(own), values: Object.fromEntries(taxes.map(({ field, percent }) => [field, percent])) }); fields.put(typed);
    const did = await ask(say('tax_of', { tax: tax?.name ?? '' }), fields, (args) => save({ seen: revision, ...args }, say('tax_change'), screen.taxes)), mine = fields.changed();
    if (did?.first && !ctx.thing()?.closed && Object.keys(mine).length > 0) await setTax(mine);
  };
  /** What the customer has in hand, and whether something must still go to them: what they have no longer counts once a line in
   *  it was changed or taken away. */
  const standing = (thing) => {
    const undecided = (thing.lines ?? []).filter((line) => UNDECIDED.has(line.state)), current = (thing.offers ?? []).find((offer) => offer.state === 'sent');
    const moved = current && (undecided.some((line) => line.state === 'open') || undecided.length < (parsed(current.lines) ?? []).length);
    return { current, moved, toSend: screen.sends && !thing.closed && undecided.length > 0 && (!current || moved) };
  };

  /** What the customer sees, chosen before it goes: pictures, a word from the shop, and until when it holds. */
  const send = async (typed = {}) => {
    const thing = ctx.thing(), tap = newTap(), needing = new Set((thing.marks ?? []).filter((mark) => mark.mark && toneOf(layout, mark.checklist, mark.mark).tone !== 'success').map((mark) => `${mark.checklist}/${mark.point}`));
    const can = (thing.pictures ?? []).filter((one) => one.shown !== false && !isPaper(layout, one)), last = new Set((parsed(thing.offers?.[0]?.shown)?.pictures ?? []).map((one) => one.id));
    const picks = can.map((one) => ({ one, input: h('input', { type: 'checkbox', checked: typed.pictures?.includes(one.id) ?? (needing.has(one.of) || last.has(one.id)), 'aria-label': pictureName(say, one) }) }));
    const word = h('textarea', { rows: 2, id: 'offer-note' }), until = h('input', { type: 'date', id: 'offer-until' }), chosen = () => picks.filter((pick) => pick.input.checked).map((pick) => pick.one.id);
    word.value = typed.note ?? ''; until.value = typed.until ?? '';
    const did = await sheet(say('offer_send'), (close) => {
      const go = button(say('offer_send'), () => void working(go, async () => {
        const args = { id, seen: thing.revision, lines_seen: thing.lines_revision, tap, pictures: chosen(), note: word.value.trim(), ...(until.value ? { valid_until: until.value } : {}) };
        const sent = await ctx.offer('send', args, say('offer_send')); if (sent.done || sent.first) { await ctx.reload(); close(sent); }
      }), { kind: 'main' });
      return h('div', { class: 'form' }, h('p', { class: 'lead' }, `${say('total')}: ${money(sums().total((thing.lines ?? []).filter((line) => UNDECIDED.has(line.state))))}`),
        picks.length > 0 && group(say('offer_pictures'), h('div', { class: 'picks' }, picks.map(({ one, input }) => h('label', { class: 'pick' }, input, h('img', { src: `./p/${layoutId}/${one.id}/small`, alt: '', loading: 'lazy' }), one.kind === 'video' && h('span', { class: 'thumb-play' }, icon('play')), h('span', { class: 'pick-name' }, one.caption))))),
        h('div', { class: 'field' }, h('label', { for: 'offer-note' }, say('offer_note')), word), h('div', { class: 'field' }, h('label', { for: 'offer-until' }, say('offer_until')), until),
        h('div', { class: 'row end' }, button(say('cancel'), () => close()), go));
    });
    if (did?.done) await shareOffer(); else if (did?.first && standing(ctx.thing()).toSend) await send({ pictures: chosen(), note: word.value, until: until.value });
  };

  const shareOffer = () => {
    const offer = ctx.thing()?.offers?.[0], shop = parsed(offer?.shown)?.shop || layout.name;
    return share(ctx, { text: (link) => say('offer_message', { shop, link }), phone: fact('customer_phone'), emails: screen.emails && offer && ((link) => email(offer, shop, link)) });
  };
  /** The email as the customer gets it, link and all. */
  const email = (offer, shop, link) => {
    const to = h('input', { type: 'email', id: 'email-to', value: fact('customer_email') }), body = h('textarea', { rows: 8, id: 'email-body' }), tap = newTap();
    body.value = say('offer_body', { name: fact('customer_name'), shop, link });
    return sheet(say('offer_email'), (close) => {
      const go = button(say('send'), () => void working(go, async () => {
        const typed = typedAddress(say, to); if (typed === null) return;
        const did = await ctx.offer('email', { id, tap, offer: offer.id, to: typed, subject: say('offer_subject', { shop }), body: body.value }, say('offer_email')); if (did.done) { await ctx.reload(); close(); }
      }), { kind: 'main' });
      return h('div', { class: 'form' }, h('div', { class: 'field' }, h('label', { for: 'email-to' }, say('offer_email_to')), to), h('div', { class: 'field' }, h('label', { for: 'email-body' }, say('offer_email')), body), h('div', { class: 'row end' }, button(say('cancel'), () => close()), go));
    });
  };

  /** An answer given face to face or by phone. It goes by the same rules as one on the customer's own page. */
  const record = (offer) => {
    const all = parsed(offer.lines) ?? [], picks = all.map((line) => ({ line, input: h('input', { type: 'checkbox', checked: true, onchange: () => add() }) })), total = h('strong', {}), parts = h('div', { class: 'parts' }), own = sums(parsed(offer.shown));
    const chosen = () => picks.filter((pick) => pick.input.checked).map((pick) => pick.line), add = () => { total.textContent = money(own.total(chosen())); parts.replaceChildren(...above(own.above(chosen()))); };
    const how = makeFields({ ...ctx, tool: ctx.tool(screen.records), names: ['how'] });
    add();
    return sheet(say('answer_record'), (close) => {
      const answer = (yes) => async () => { const picked = yes ? chosen() : []; const did = await ctx.tap({ recipe: screen.records, args: { id, offer: offer.id, yes, chosen: picked.map((line) => line.id), total: own.total(picked), ...how.read().args }, what: say('answer_record') }); if (did.done || did.first) { await ctx.reload(); close(); } };
      const yes = button(say('answer_yes'), () => void working(yes, answer(true)), { kind: 'main' }), no = button(say('answer_no'), () => void working(no, answer(false)));
      return h('div', { class: 'form' }, h('p', {}, say('answer_choose')), h('ul', { class: 'choose' }, picks.map(({ line, input }) => h('li', {}, h('label', {}, input, h('span', {}, line.what), h('span', { class: 'amount' }, own.amount(line)))))),
        parts, h('p', { class: 'sum' }, say('total'), total), how.el(), h('div', { class: 'row end' }, no, yes));
    });
  };

  const amounts = (line) => [line.hours !== null && line.hours !== undefined ? say('hours', { n: fmt.number(Number(line.hours)) }) : Number(line.quantity ?? 1) === 1 ? '' : fmt.number(Number(line.quantity)), line.price === null || line.price === undefined ? '' : money(line.price)].filter(Boolean).join(' × ');
  const row = (line) => {
    const free = UNDECIDED.has(line.state) && !ctx.thing().closed, next = ctx.thing().closed ? [] : (screen.follow ?? []).filter((step) => step.states.includes(line.state) && (!step.kinds || step.kinds.includes(line.kind)));
    const inside = [h('span', { class: 'line-what' }, h('strong', {}, line.what), line.words && h('span', { class: 'help' }, line.words), h('span', { class: 'help' }, [kindOf(line.kind).name, line.part, amounts(line), line.promised && say('due', { day: fmt.day(line.promised) })].filter(Boolean).join(' · '))),
      h('span', { class: 'line-end' }, h('span', { class: 'amount' }, line.total === null ? say('no_price') : sums().amount(line)), h('span', { class: `chip ${stateTone(line.state)}` }, say(`state_${line.state}`)))];
    return h('li', { class: `line ${line.state}`, data: { line: line.id } }, free ? h('button', { type: 'button', class: 'line-open', onclick: () => void edit(kindOf(line.kind), line) }, inside) : h('div', { class: 'line-open' }, inside),
      next.length > 0 && h('div', { class: 'row' }, next.map((step) => { const one = button(step.name, () => void working(one, () => save({ line: line.id, seen: line.revision, kind: line.kind, do: step.do }, step.name))); return one; })));
  };
  const idea = (text, help, start) => h('li', { class: 'idea' }, h('span', {}, h('strong', {}, text), help && h('span', { class: 'help' }, help)), h('span', { class: 'row' }, screen.kinds.map((kind) => button(kind.name, () => void edit(kind, null, { ...start, help }), { icon: 'plus' }))));
  const leftOut = (offer, line) => offer.state === 'accepted' && !(parsed(offer.chosen) ?? []).includes(line.id);
  const section = (name, ...inside) => (inside.flat().filter(Boolean).length > 0 ? h('section', {}, h('h2', {}, name), inside) : null);

  const draw = (thing) => {
    app.title(thing.title);
    const all = thing.lines ?? [], undecided = all.filter((line) => UNDECIDED.has(line.state)), decided = all.filter((line) => !UNDECIDED.has(line.state)), offers = thing.offers ?? [], { current, moved, toSend } = standing(thing);
    const used = new Set(all.map((line) => line.of).filter(Boolean)), ideas = thing.closed ? [] : (thing.marks ?? []).filter((mark) => mark.mark && toneOf(layout, mark.checklist, mark.mark).tone !== 'success' && !used.has(`check/${mark.id}`));
    const again = thing.closed ? [] : (thing.before?.lines ?? []).filter((line) => line.state === 'declined' && !all.some((one) => one.what === line.what));
    const wordless = screen.words && undecided.some((line) => line.state === 'open' && !line.words), unpriced = undecided.filter((line) => line.total === null).length;
    const words = wordless && button(say('words_write'), () => void working(words, async () => { note(say('words_busy')); const did = await ctx.tap({ recipe: screen.words, args: { id }, what: say('words_write') }); if (did.done) await ctx.reload(); }), { icon: 'light' });
    const own = ownTax({ say, fmt }, thing.money, taxName), change = screen.taxes && !thing.closed && taxesOf(thing.money).length > 0 && button(say('tax_change'), () => void setTax(), { kind: 'quiet' });
    const sendIt = toSend && button(say(moved ? 'offer_send_again' : 'offer_send'), () => void working(sendIt, () => send()), { kind: 'main large' });
    el.replaceChildren(...[
      current && h('div', { class: 'with-customer' }, h('div', {}, h('strong', {}, say('waiting_answer')), h('p', { class: 'help' }, [say('version', { n: current.version }), money(current.total), say('offer_valid', { day: fmt.day(current.valid_until) })].join(' · '))),
        h('div', { class: 'row' }, screen.sends && button(say('offer_link'), () => void shareOffer(), { icon: 'share' }), screen.records && button(say('answer_record'), () => void record(current)))),
      section(say('from_checks'), ideas.length > 0 && h('ul', { class: 'ideas' }, ideas.map((mark) => { const { name } = toneOf(layout, mark.checklist, mark.mark); return idea(mark.label || mark.point, [name, mark.reading, mark.note].filter(Boolean).join(' · '), { what: mark.label || mark.point, check: mark.id }); }))),
      section(say('add_again'), again.length > 0 && h('ul', { class: 'ideas' }, again.map((line) => idea(line.what, [line.total === null ? '' : sums().amount(line), fmt.day(line.at)].filter(Boolean).join(' · '), { what: line.what })))),
      h('section', {}, h('h2', {}, screen.name), undecided.length > 0 ? h('ul', { class: 'lines' }, undecided.map(row)) : decided.length === 0 && h('p', { class: 'empty' }, say('lines_none')),
        above(sums().above(undecided)), undecided.length > 0 && h('p', { class: 'sum' }, say('total'), h('strong', {}, money(sums().total(undecided)))), undecided.length > 0 && h('p', { class: 'help end' }, [sums().below(undecided), unpriced > 0 && say('lines_unpriced', { count: unpriced })].filter(Boolean).join(' · ')), own && h('p', { class: 'help end own-tax' }, own),
        !thing.closed && h('div', { class: 'row' }, screen.kinds.map((kind) => button(say('line_add', { kind: kind.name }), () => void edit(kind, null), { icon: 'plus' })), app.me?.pricing && app.me.lineTaxes && button('Calculate a price', calculate), words, change), sendIt && h('div', { class: 'actions' }, sendIt)),
      section(say('decided'), decided.length > 0 && h('ul', { class: 'lines' }, decided.map(row))),
      section(say('versions'), offers.length > 0 && h('ul', { class: 'versions' }, offers.map((offer) => h('li', {}, h('details', {}, h('summary', {}, h('span', {}, say('version', { n: offer.version })), h('span', { class: `chip ${{ sent: 'warning', accepted: 'success' }[offer.state] ?? 'quiet'}` }, say(`version_${offer.state}`)), h('span', { class: 'amount' }, money(offer.state === 'accepted' ? offer.chosen_total : offer.total))),
        h('ul', { class: 'choose' }, (parsed(offer.lines) ?? []).map((line) => h('li', { class: leftOut(offer, line) ? 'left-out' : '' }, h('span', {}, line.what), h('span', { class: 'amount' }, sums(parsed(offer.shown)).amount(line))))),
        above(sums(parsed(offer.shown)).above((parsed(offer.lines) ?? []).filter((line) => !leftOut(offer, line)))),
        h('p', { class: 'help' }, [offer.sent_by, fmt.when(offer.sent_at), offer.answered_by && `${offer.answered_by}, ${offer.how}`].filter(Boolean).join(' · '))))))),
    ].filter(Boolean));
  };
  let last = '';
  const update = () => {
    const thing = ctx.thing(), now = JSON.stringify([thing, ctx.problem()?.why]);
    if (now === last) return; last = now;
    if (thing) draw(thing); else el.replaceChildren(...notYet(ctx));
  };
  update();
  return { el, update };
};
