/** What a customer sees behind their link: first their booking, then how far their thing is, then what the shop offers, with the pictures, the
 *  lines to choose from, the total and their answer. The total here is only a sum of what was sent; the shop's recipe adds it up again and
 *  refuses any other. */
import { costOf, makeSums } from '../format.js';
import { makeTimes } from '../times.js';
import { button, callLink, fullAt, h, icon, noStill, note, pdfLink, pictureName, sheet, showPicture, sure, working } from '../ui.js';

/** `answer({yes, chosen, total, name})`, `ask(question)` and `change({do, when, was})` send, and say what came of it; `src(id)` is where a picture is.
 *  `asks` is how long a question may be, where one can be asked, and `signs` asks for the name of whoever says yes. `times` reads the free times,
 *  `calendar` is where the booking is as a file, and `again` where anybody books. */
export const offer = ({ say, fmt, src, asks, signs, answer, ask, change, times, calendar, again, name }) => {
  const el = h('div', { class: 'offer' });
  let now = null, left_out = new Set(), told = null;
  /** 'yes' or 'no' while the answer is with the shop and does not count yet: nothing is left to tap. */
  let held = null;
  /** The booking, or a change to it, that the shop has yet to say yes to: `{ do: 'book' | 'move' | 'cancel', when }`. */
  let waiting = null;
  const signed = h('input', { type: 'text', id: 'signed', autocomplete: 'name', maxlength: 80, oninput: () => signed.removeAttribute('aria-invalid') });
  const money = (value) => fmt.money(value, now.currency), chosen = () => now.lines.filter((line) => !left_out.has(line.id)), sums = () => makeSums({ say, fmt, currency: now.currency, tax: now.shown?.tax });
  const tell = (text, tone) => { told = { text, tone }; draw(); el.querySelector('.told')?.scrollIntoView({ block: 'center' }); };
  /** What the page still says is about what they sent before this. */
  const changes = (given) => { told = null; return change(given); };

  /** `of` is the version that was on the page when they tapped. A newer one can come in while they are asked whether they are sure. */
  const send = async (yes, of = now.offer) => {
    if (yes && signs && signed.value.trim() === '') { signed.setAttribute('aria-invalid', 'true'); signed.focus(); note(say('missing', { what: say('your_name') }), 'danger'); return; }
    const picked = yes ? chosen() : [], did = await answer({ offer: of, yes, chosen: picked.map((line) => line.id), total: sums().total(picked), ...(yes && signs ? { name: signed.value.trim() } : {}) });
    if (did?.held) held = yes ? 'yes' : 'no';
    if (did?.say) tell(did.say, did.done ? 'success' : 'warning');
  };
  const question = () => sheet(say('offer_question'), (close) => {
    const text = h('textarea', { rows: 4, maxlength: asks, oninput: fullAt(say, asks), 'aria-label': say('offer_question') });
    const go = button(say('send'), () => void working(go, async () => { if (text.value.trim() === '') { text.focus(); return; } const did = await ask({ offer: now.offer ?? '', question: text.value.trim() }); if (did?.done) { close(); note(did.say ?? say('offer_asked'), 'success'); } else if (did?.say) note(did.say, 'danger'); }), { kind: 'main' });
    return h('div', { class: 'form' }, text, h('div', { class: 'row end' }, button(say('cancel'), () => close()), go));
  });

  /** Another time for the same booking. Its own place counts as free. `was` is the time they decide by: the shop may move it while the sheet is open. */
  const move = ({ when: was, ref }) => sheet(say('booking_move'), (close) => {
    const read = async () => { const given = await times(); picker.show(given); picker.put({ service: ref ? given?.rows?.find((row) => row.ref === ref) : undefined }); };
    const picker = makeTimes({ say, fmt, id: 'move', again: () => void read() });
    const go = button(say('book_send'), () => void working(go, async () => {
      const when = picker.value(); if (when === '') { picker.focus(); note(say('missing', { what: say('times_when') }), 'danger'); return; }
      if (when === was) { close(); return; }
      const did = await changes({ do: 'move', when, was }); if (did.done || did.first) { close(); if (did.first) tell(did.say, 'warning'); else if (!did.held) tell(say('booking_moved'), 'success'); } else { note(did.say, 'danger'); if (did.gone) await read(); }
    }), { kind: 'main' });
    void read(); return h('div', { class: 'form' }, picker.el, h('div', { class: 'row end' }, button(say('cancel'), () => close()), go));
  });
  const cancel = async ({ when: was }) => { if (!await sure(say, say('booking_cancel_sure'), say('booking_cancel'))) return; const did = await changes({ do: 'cancel', was }); if (did.first) tell(did.say, 'warning'); else if (!did.done) note(did.say, 'danger'); };
  const bookAgain = () => again && now.books !== false && h('a', { class: 'button plain', href: again }, say('book_title'));
  const bookingPart = (booking) => (booking.open ? h('section', { class: 'booked' }, h('p', { class: `told ${booking.state === 'asked' ? 'info' : 'success'}` }, say(booking.state === 'asked' ? 'booking_asked' : 'booking_booked')),
    h('p', { class: 'when' }, fmt.at(booking.when)), booking.service && h('p', { class: 'lead' }, [booking.service, costOf({ say, fmt }, booking, booking.currency, booking.plus)].filter(Boolean).join(' · ')), booking.wrong && h('p', { class: 'help' }, booking.wrong),
    waiting ? waiting.do !== 'book' && h('p', { class: 'told info' }, say(waiting.do === 'cancel' ? 'booking_cancel_waits' : 'booking_move_waits', { when: fmt.at(waiting.when) })) : h('div', { class: 'actions' }, calendar && h('a', { class: 'button plain', href: calendar }, icon('calendar'), h('span', {}, say('booking_calendar'))), change && now.books !== false && button(say('booking_move'), () => void move(booking)), change && button(say('booking_cancel'), () => void cancel(booking), { kind: 'quiet' })),
    h('p', { class: 'help' }, say('booking_keep'))) : h('section', { class: 'booked' }, h('p', { class: 'told' }, say(booking.state === 'cancelled' ? 'booking_cancelled' : 'booking_over')), h('p', { class: 'when over' }, fmt.at(booking.when)), h('div', { class: 'actions' }, bookAgain())));
  /** How far it is: a bar, and what that means in words. The shop's own names for its stages are not shown. */
  const wayPart = ({ way, promised }) => way && h('section', { class: 'way' }, h('div', { class: 'way-bar', role: 'img', 'aria-label': say('way_step', { n: way.n, of: way.of }) }, Array.from({ length: way.of }, (_, i) => h('span', { class: i < way.n ? 'done' : '' }))),
    way.tells && h('p', { class: 'lead' }, way.tells), promised && way.n < way.of && h('p', { class: 'help' }, say('way_promised', { day: fmt.day(promised) })));

  const thumb = (one) => {
    const small = h('img', { src: `${src(one.id)}/small`, alt: one.caption || '', loading: 'lazy', onerror: () => small.replaceWith(noStill(one)) });
    return h('button', { type: 'button', class: 'thumb', 'aria-label': pictureName(say, one), onclick: () => void showPicture(say, { src: src(one.id), kind: one.kind, caption: one.caption }) }, small, one.kind === 'video' && h('span', { class: 'thumb-play' }, icon('play')), one.caption && h('span', { class: 'thumb-name' }, one.caption));
  };
  /** What they get to read, such as a bill: what it says, and its pages. */
  const paperPart = ({ name: heading, number, total, currency, files = [] }) => {
    const says = [number, total && fmt.money(total, currency)].filter(Boolean).join(' · '), pdfs = files.filter((one) => one.kind === 'pdf'), pages = files.filter((one) => one.kind !== 'pdf');
    return h('section', { class: 'paper' }, h('h2', {}, heading), says && h('p', { class: 'lead' }, says), pages.length > 0 && h('div', { class: 'strip large' }, pages.map(thumb)), pdfs.length > 0 && h('div', { class: 'row' }, pdfs.map((one) => pdfLink(say, src(one.id), one.caption))));
  };

  const offerPart = () => {
    const { shown = {}, state } = now, open = state === 'sent' && held === null && !now.over && !now.changing && !now.closed, { total, amount, above, below } = sums();
    const parts = h('div', { class: 'parts' }), sum = h('strong', { class: 'offer-sum' }), count = h('span', { class: 'help' }), under = h('p', { class: 'help end' });
    /** The lines the total is of: those they choose or chose, and all of them where nothing was. */
    const counted = () => (open || held === 'yes' ? chosen() : state === 'accepted' ? now.lines.filter((one) => (now.chosen ?? []).includes(one.id)) : now.lines);
    const yes = open && button('', () => void working(yes, () => send(true)), { kind: 'main large' });
    const add = () => {
      sum.textContent = money(total(counted())); parts.replaceChildren(...above(counted()).map(([what, value]) => h('div', { class: 'part-sum' }, h('span', {}, what), h('span', { class: 'amount' }, value))));
      under.textContent = [below(counted()), open && say('offer_valid', { day: fmt.day(now.valid_until) })].filter(Boolean).join(' · '); if (!open) return; count.textContent = left_out.size > 0 ? say('offer_left', { count: left_out.size }) : ''; yes.lastChild.textContent = `${say('offer_yes')} · ${sum.textContent}`; yes.disabled = chosen().length === 0;
    };
    const line = (one) => {
      const kept = open || held === 'yes' ? !left_out.has(one.id) : held === 'no' ? false : state !== 'accepted' || (now.chosen ?? []).includes(one.id);
      const words = [h('span', { class: 'offer-what' }, one.what, one.promised && h('span', { class: 'help' }, say('due', { day: fmt.day(one.promised) }))), h('span', { class: 'amount' }, amount(one))];
      if (!open) return h('li', { class: kept ? '' : 'left-out' }, h('div', { class: 'offer-line' }, state === 'accepted' || held ? icon(kept ? 'check' : 'close') : h('span', {}), words));
      const input = h('input', { type: 'checkbox', checked: kept, onchange: () => { if (input.checked) left_out.delete(one.id); else left_out.add(one.id); row.classList.toggle('left-out', !input.checked); add(); } }), row = h('li', { class: kept ? '' : 'left-out' }, h('label', { class: 'offer-line' }, input, words));
      return row;
    };
    add();
    return [
      open && now.extra && h('p', { class: 'told info' }, say('offer_extra')),
      shown.note && h('p', { class: 'offer-note' }, shown.note),
      (shown.pictures ?? []).length > 0 && h('section', {}, h('h2', {}, say('pictures')), h('div', { class: 'strip large' }, shown.pictures.map(thumb))),
      h('ul', { class: 'offer-lines' }, now.lines.map(line)),
      parts, h('div', { class: 'offer-total' }, h('span', {}, say('total'), ' ', count), sum), under,
      open && h('div', { class: 'offer-answer' }, signs && h('div', { class: 'field' }, h('label', { for: 'signed' }, say('your_name')), signed), yes, button(say('offer_no'), async () => { const { offer: of } = now; if (await sure(say, say('offer_no_sure'), say('offer_no'))) await send(false, of); }, { kind: 'large' })),
    ];
  };
  /** What became of it, said above everything else. */
  const statusOf = () => {
    const { state, visit } = now;
    return visit?.cancelled ? ['visit_cancelled', 'quiet'] : now.closed ? ['offer_closed', 'quiet'] : state === 'accepted' ? ['offer_accepted', 'success'] : state === 'declined' ? ['offer_declined', 'quiet'] : now.over ? ['offer_over', 'warning'] : now.changing || state === 'replaced' ? ['offer_changing', 'warning'] : null;
  };

  const draw = () => {
    const { booking, visit } = now, status = statusOf(), shop = now.shop || now.shown?.shop || name, phone = now.phone || now.shown?.phone, some = now.offer !== null && now.offer !== undefined;
    el.replaceChildren(...[
      h('header', { class: 'offer-top' }, h('p', { class: 'help' }, now.customer ? say('hello', { name: now.customer }) : ''), h('h1', {}, now.title)),
      told && h('p', { class: `told ${told.tone}`, role: 'status' }, told.text),
      booking && bookingPart(booking), visit && !now.closed && wayPart(visit),
      status && h('p', { class: `told ${status[1]}` }, say(status[0]), now.state === 'accepted' && !told && ` ${say('offer_thanks')}`),
      ...(now.papers ?? []).map(paperPart),
      ...(some ? offerPart() : []),
      h('div', { class: 'row offer-more' }, asks && !now.closed && !booking && button(say('offer_ask'), () => void question(), { kind: 'quiet' }), phone && callLink(say, shop, phone), now.closed && bookAgain()),
    ].flat().filter(Boolean));
  };
  return {
    el,
    /** What the shop has now. Choices stay while it is the same version; another version starts afresh. */
    show: (next, { keep_told = false, held: given, waits = null } = {}) => {
      const was = JSON.stringify([now, held, waiting]); if (now?.offer !== next.offer) left_out = new Set();
      held = given ? (given.yes ? 'yes' : 'no') : null; if (held === 'yes') left_out = new Set(next.lines.map((line) => line.id).filter((id) => !given.chosen.includes(id)));
      now = next; waiting = waits; if (!keep_told) told = held ? { text: say('offer_held'), tone: 'success' } : null;
      if (!keep_told || JSON.stringify([now, held, waiting]) !== was) draw();
    },
    tell: (text, tone = 'warning') => { told = { text, tone }; draw(); },
  };
};
