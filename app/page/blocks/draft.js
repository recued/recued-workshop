/** A draft of a layout, drawn with made-up things before anyone works with it, or what is wrong with it in words an AI can use. */
import { makeFormat } from '../format.js';
import { button, copyText, h, logo, note, wear, working } from '../ui.js';
import { makeSay } from '../words.js';
import { gallery, signup } from './signup.js';
import { book } from './book.js';
import { offer } from './offer.js';

export const draft = async (app, root, name, blocks) => {
  root.replaceChildren(h('main', { class: 'alone' }, h('p', { class: 'lead' }, app.say('wait'))));
  const got = await app.post(`/api/draft${name ? `?layout=${encodeURIComponent(name)}` : ''}`, undefined, 'GET'), { say } = app;
  if (!got.ok) { if (got.why !== 'out') root.replaceChildren(h('main', { class: 'alone' }, h('p', { class: 'lead' }, app.reason(got.why)))); return; }
  // The person went on while it was read.
  if (app.at.layout !== 'draft') return;
  const one = got.drafts.find((draft) => draft.id === name) ?? (got.drafts.length === 1 ? got.drafts[0] : null);
  const top = h('header', { class: 'top' }, h('h1', {}, one ? `${say('draft')}: ${one.id}` : say('draft')), button(say('close'), () => { app.go(app.me.layouts[0]?.id ?? '', ''); }));
  const list = got.drafts.length > 1 && h('nav', { class: 'row' }, got.drafts.map((draft) => h('a', { class: 'button plain', href: `#/draft/${encodeURIComponent(draft.id)}`, 'aria-current': draft === one ? 'page' : undefined }, draft.id)));
  /** An AI that has never seen this app needs its format once. */
  const format = button(say('draft_format'), () => void working(format, async () => {
    const text = await fetch('./layout.md').then((reply) => (reply.ok ? reply.text() : null), () => null);
    if (text === null) note(app.reason('offline'), 'danger'); else if (await copyText(text)) note(say('copied'), 'success'); else open('./layout.md');
  }), { icon: 'share' });
  if (one === null) { root.replaceChildren(top, h('main', { class: 'alone' }, h('p', { class: 'lead' }, say(got.drafts.length === 0 ? 'draft_none' : 'choose')), list, format)); return; }
  if (one.problems.length > 0) {
    root.replaceChildren(top, h('main', { class: 'alone draft' }, list, h('h2', {}, say(one.published ? 'draft_published_bad' : 'draft_bad')), h('ul', { class: 'problems' }, one.problems.map((problem) => h('li', {}, problem))),
      button(say('draft_copy'), async () => { if (await copyText(`${say('draft_bad')}\n${one.problems.map((problem) => `- ${problem}`).join('\n')}`)) note(say('copied'), 'success'); }, { kind: 'main' }), format));
    return;
  }

  // The same blocks as the real screens, on made-up answers. Nothing here can change anything.
  const { layout, answers, tools, forms } = got, words = makeSay(layout.words), fmt = makeFormat(words), nothing = async () => { note(words('draft')); return { done: false }; };
  wear(layout.look, words);
  const made_up = { ...app, say: words, fmt, waiting: { checks: [], pictures: [] }, screens: [], title: () => {}, cameBack: () => undefined, waitingChanged: async () => {}, sender: { kick: () => {} }, back: () => {},
    store: { get: async () => undefined, all: async () => [], keys: async () => [], put: async () => {}, update: async () => {}, remove: async () => {} } };
  const shown = layout.screens.map((screen) => {
    const ctx = { preview: true, app: made_up, layoutId: one.id, layout, screen, id: 'sample-1', query: new URLSearchParams(), say: words, fmt, can: (recipe) => Object.hasOwn(tools, recipe), tool: (recipe) => tools[recipe], go: () => {}, board: () => ({ data: answers[screen.from], at: Date.now() }),
      waiting: () => ({ checks: [], pictures: [] }), tap: nothing, offer: nothing, link: async () => ({ ok: false, why: 'app' }), reload: async () => {}, look: async (recipe) => answers[recipe] ?? null, thing: () => answers[screen.from], problem: () => null, again: () => block.update?.() };
    if (screen.block === 'signup') return { screen, el: signup(layout.fields, nothing).el };
    if (screen.block === 'gallery') return { screen, el: gallery({ pictures: [] }, '').el };
    if (screen.block === 'offer') { const block = offer({ say: words, fmt, name: layout.name, asks: screen.asks !== undefined, src: () => '', answer: nothing, ask: nothing, ...(screen.changes && screen.times ? { change: nothing, times: async () => answers[screen.times] ?? null } : {}) }); block.show(answers[screen.from]); return { screen, el: block.el }; }
    if (screen.block === 'book') { const { el } = book({ say: words, fmt, name: layout.name, form: forms[screen.id], times: answers[screen.from], send: nothing }); return { screen, el }; }
    const block = blocks[screen.block](ctx); block.update?.();
    return { screen, el: block.el };
  });
  root.replaceChildren(top, h('main', { class: 'preview' }, h('p', { class: 'banner info' }, words('draft_good')), one.note && h('p', { class: 'help' }, one.note), list, h('p', { class: 'preview-name' }, logo(layout.look), layout.name),
    shown.map(({ screen, el }) => h('section', { class: `preview-screen ${screen.on.includes('wall') && screen.block === 'number' ? 'as-wall' : ''}` }, h('h2', {}, screen.name, h('span', { class: 'help' }, ` ${screen.on.join(', ')}`)), h('div', { class: `pane ${screen.block}-pane` }, el)))));
};
