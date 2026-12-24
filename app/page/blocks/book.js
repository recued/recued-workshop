/** Where anybody books a time: what it is for, a free time, the thing itself and who they are. It keeps nothing on the device. */
import { makeFields } from '../fields.js';
import { button, callLink, group, h, note, working } from '../ui.js';

/** `form` is what the shop asks for, as the app's server gives it; `times` the free times, and `look` reads them anew. `send` books, and says what
 *  came of it: `gone` when somebody else took the time meanwhile, or the shop has stopped offering this. */
export const book = ({ say, fmt, name, form: { groups, fields: own, tool }, times, look = async () => times, send }) => {
  const shop = times.shop || name, el = h('div', { class: 'offer' }), call = times.phone && callLink(say, shop, times.phone);
  if (times.open !== true) { el.append(h('h1', {}, say('book_title')), h('p', { class: 'told' }, say('book_closed')), ...(call ? [call] : [])); return { el }; }
  let first = true; const newest = async () => { if (first) { first = false; return times; } return look(); };
  const names = groups.flatMap((group) => group.fields), picked = h('p', { class: 'book-picked', role: 'status' });
  /** What the button does: the time it is for stands beside it, so nobody has to look for it above. */
  const end = () => {
    const typed = fields.typed(), when = names.find((one) => own[one]?.times), what = names.find((one) => own[one]?.choices), row = fields.given(what)?.rows?.find((one) => one.id === typed[what]), asks = times.confirms === true || row?.asks_first === true;
    picked.textContent = typed[when] ? [fmt.at(typed[when]), row?.name].filter(Boolean).join(' · ') : ''; go.lastChild.textContent = say(asks ? 'book_ask' : 'book_send');
  };
  const fields = makeFields({ say, fmt, layout: { fields: own, stages: [] }, tool, names, cards: true, look: newest, onchange: () => end(), onread: () => end() });
  const go = button('', () => void working(go, async () => {
    const { args, problem } = fields.read(groups); if (problem) { note(problem, 'danger'); return; }
    const did = await send(args); if (did.say) note(did.say, 'danger');
    // They stand at the button, far below what they have to choose anew. Reading the form takes them there, as for anything that is missing.
    if (did.gone) { await fields.again(); fields.read(groups); }
  }), { kind: 'main large' });
  el.append(h('header', { class: 'offer-top' }, h('h1', {}, say('book_title')), times.confirms === true && h('p', { class: 'help' }, say('book_confirms'))), ...(times.note ? [h('p', { class: 'offer-note' }, times.note)] : []),
    h('form', { class: 'form', novalidate: true, onsubmit: (event) => { event.preventDefault(); go.click(); } }, groups.map((one) => group(one.name, fields.el(one.fields))),
      h('div', { class: 'offer-answer' }, picked, go, h('p', { class: 'help' }, say('book_private')))), h('div', { class: 'row offer-more' }, call));
  end();
  return { el, /** For somebody who comes back to the page: the times may be others by now. What they typed stays. */ again: () => fields.again({ keep: true }) };
};
