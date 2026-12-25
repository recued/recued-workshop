/** One customer to write to or call: why, the shop's message with everything filled in, and the ways to send it. The person sends it themselves,
 *  from their own phone or the shop's mailbox, and the same tap notes it for everybody. */
import { namesIn, textFor } from '../fill.js';
import { boardOf, stagesOf } from '../screens.js';
import { typedAddress, waysTo } from '../share.js';
import { button, h, icon, note, sheet, sure, timeOf, working } from '../ui.js';
import { factList, notYet } from './page.js';

export const message = (ctx) => {
  const { app, say, fmt, layout, screen, id } = ctx, board = boardOf(layout, screen), stages = stagesOf(layout, screen);
  // The box stays where it is while the rest is drawn again, so nobody loses their place in the middle of a word.
  const box = h('textarea', { id: 'message-text', rows: 9, oninput: () => point() }), told = h('div', { class: 'noted-box' }), help = h('div', {}), ways = h('div', { class: 'actions ways' });
  const head = h('header', { class: 'thing-top' }), write = h('section', { class: 'write field' }, h('label', { for: 'message-text' }, say('message')), box, help, ways), facts = h('section', {}), quiet = h('section', { class: 'quiet-actions' });
  const el = h('div', { class: 'thing message' });
  /** The links a message can name: the customer's own page, and the one to book. Null until they are here. */
  let links = null, filled = null, noting = false, last = '';

  const shopOf = (thing) => thing.values?.shop || layout.name;
  const needsLinks = (thing) => (thing.files ?? []).length > 0 || namesIn(thing.text).some((name) => name === 'link' || name === 'book');
  const getLinks = async (thing) => {
    const got = await ctx.link(thing.about?.id ?? id);
    links = got.ok ? { link: got.url, book: got.book, none: got.none === true } : { problem: got.say ?? app.reason(got.why) }; ctx.again();
  };
  /** The two that open another app carry the text as it stands. */
  const point = () => { const to = waysTo(ctx.thing()?.phone, box.value.trim()); for (const one of ways.querySelectorAll('a')) one.href = to[one.dataset.way]; };

  const did = async (how, name, leaves = false) => {
    if (noting) return; noting = true;
    try { await ctx.tap({ recipe: screen.runs, args: { id, how }, what: say(name), leaves }); } finally { noting = false; }
    await ctx.reload();
  };
  const isEmpty = () => { if (box.value.trim() !== '') return false; note(say('missing', { what: say('message') }), 'danger'); box.focus(); return true; };
  /** How many files an email takes with it. Then nobody needs a page to open them on. */
  const carried = (thing) => (screen.carries ? (thing.files ?? []).length : 0);
  const email = (thing) => {
    // Where the customer has a page too, whoever sends it can leave the files out: some are too large for an email.
    const count = carried(thing), along = count > 0 && screen.emails && !links.none ? h('input', { type: 'checkbox', checked: true }) : null;
    const to = h('input', { type: 'email', id: 'email-to', value: thing.email ?? '' }), subject = h('input', { type: 'text', id: 'email-subject', maxlength: 200, value: say('message_subject', { shop: shopOf(thing), title: thing.title }) });
    return sheet(say('offer_email'), (close) => {
      const go = button(say('send'), () => void working(go, async () => {
        const address = typedAddress(say, to); if (address === null) return;
        const sent = await ctx.tap({ recipe: count > 0 && along?.checked !== false ? screen.carries : screen.emails, args: { id, to: address, subject: subject.value.trim(), body: box.value.trim() }, what: say('offer_email') });
        if (sent.done || sent.first) { close(); await ctx.reload(); }
      }), { kind: 'main' });
      return h('form', { class: 'form', novalidate: true, onsubmit: (event) => { event.preventDefault(); go.click(); } }, h('div', { class: 'field' }, h('label', { for: 'email-to' }, say('offer_email_to')), to), h('div', { class: 'field' }, h('label', { for: 'email-subject' }, say('message_subject_name')), subject),
        count > 0 && (along ? h('label', { class: 'field check' }, along, h('span', {}, say('message_attach', { count }))) : h('p', { class: 'help' }, say('message_attached', { count }))), h('div', { class: 'row end' }, button(say('cancel'), () => close()), go));
    });
  };

  /** The next one that waits for somebody, first of the same kind. */
  const nextOf = (thing) => { const rows = (ctx.board(board?.from)?.data?.rows ?? []).filter((row) => row.id !== id && (board.counts === undefined || row[board.counts] === true)); return rows.find((row) => row.stage === thing.stage) ?? rows[0]; };
  const draw = (thing, next) => {
    if (head.parentNode !== el) el.replaceChildren(head, told, write, facts, quiet);
    app.title(thing.title);
    const stage = stages.find((one) => one.id === thing.stage), over = Boolean(thing.told) || thing.closed === true, listed = stage !== undefined, about = layout.screens.find((one) => one.id === thing.about?.screen), phoned = String(thing.phone ?? '').trim() !== '', opens = (kind) => about && button(say('message_open', { screen: about.name }), () => ctx.go(about.id, thing.about.id), { kind });
    head.replaceChildren(h('h2', { class: 'thing-title' }, thing.title), h('div', { class: 'row' }, stage && h('span', { class: 'chip accent' }, stage.name)));
    told.hidden = !over;
    told.replaceChildren(...[
      thing.told && h('p', { class: 'noted' }, icon('check'), h('span', {}, h('strong', {}, thing.told.what), h('small', {}, thing.told.who, ', ', timeOf(fmt, thing.told.at)))),
      thing.closed && h('p', { class: 'lead' }, thing.say || say('closed')),
      // One that is on no list was written from the thing itself, and there the person goes on.
      over && !listed && opens('main large'), over && listed && (next ? button(say('message_next', { what: next[board?.card?.title] ?? say('thing') }), () => ctx.go(screen.id, next.id), { kind: 'main large' }) : h('p', { class: 'help' }, board?.empty ?? say('nothing_now'))),
    ].filter(Boolean));

    write.hidden = over; box.disabled = links === null; box.placeholder = links === null ? say('wait') : '';
    if (links !== null) { const text = textFor(thing, { fmt, shop: shopOf(thing), links }); if (filled === null || box.value === filled) { box.value = text; filled = text; } }
    // With no page to open them on, words alone bring nobody the files a message is about.
    const nowhere = links?.none === true && (thing.files ?? []).length > 0, mails = carried(thing) > 0 || (screen.emails && !nowhere);
    help.replaceChildren(...[links?.none && needsLinks(thing) && h('p', { class: 'help' }, say(!nowhere ? 'message_no_link' : mails ? 'message_nowhere_email' : 'message_nowhere')), links?.problem && h('p', { class: 'help' }, `${links.problem} `, button(say('try_again'), () => { links = null; update(); }, { kind: 'quiet' }))].filter(Boolean));
    const leave = (how, name) => h('a', { class: 'button large', href: '#', data: { way: how }, ...(how === 'whatsapp' ? { target: '_blank', rel: 'noopener noreferrer' } : {}), onclick: (event) => { if (isEmpty()) event.preventDefault(); else void did(how, name, true); } }, h('span', {}, say(name)));
    const called = button(say('message_called'), () => void working(called, () => did('call', 'message_called')), { kind: 'large' });
    const all = links === null ? [] : [phoned && !nowhere && leave('text', 'offer_text'), phoned && !nowhere && leave('whatsapp', 'offer_whatsapp'), mails && button(say('offer_email'), () => { if (!isEmpty()) void email(thing); }, { kind: 'large' }), called].filter(Boolean);
    all[0]?.classList.add('main'); ways.replaceChildren(...all); point();

    facts.replaceChildren(h('h2', {}, say('facts')), factList(ctx, thing));
    const small = (name, how, ask) => { const one = button(say(name), () => void working(one, async () => { if (!ask || await sure(say, say(ask), say(name))) await did(how, name); }), { kind: 'quiet' }); return one; };
    quiet.replaceChildren(h('h2', {}, say('more')), h('div', { class: 'row' }, [!over && listed && small('message_skip', 'skip'), !over && thing.offer === true && small('message_never', 'never', 'message_never_sure'), thing.told && small(listed ? 'message_undo' : 'message_again', 'undo'), (listed || !over) && opens('quiet')]));
  };
  const update = () => {
    const thing = ctx.thing(); if (thing && links === null) { if (needsLinks(thing)) { if (!update.asked) { update.asked = true; void getLinks(thing).finally(() => { update.asked = false; }); } } else links = {}; }
    const next = thing && nextOf(thing), now = JSON.stringify([thing, links, next?.id, ctx.problem()?.why]);
    if (now === last) return; last = now;
    if (thing) draw(thing, next); else el.replaceChildren(...notYet(ctx));
  };
  update();
  // What comes next is on the board, so it is drawn again when that changes.
  return { el, update, follows: board?.from };
};
