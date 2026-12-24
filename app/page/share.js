/** The customer's link, in every way a shop sends one. The app's server makes it; Recued knows only its fingerprint. */
import { button, copyText, h, note, sheet } from './ui.js';

/** The email address typed here, or null after saying what is wrong with it. */
export const typedAddress = (say, input) => {
  const typed = input.value.trim(); if (typed !== '' && input.checkValidity()) return typed;
  note(typed === '' ? say('missing', { what: say('offer_email_to') }) : say('not_an_email', { what: typed }), 'danger'); input.focus(); return null;
};

/** What opens the phone's own messages, or WhatsApp, with the words already in them. Without a country in front WhatsApp cannot tell whose number it
 *  is, so the person chooses. */
export const waysTo = (phone, words) => {
  const number = String(phone ?? '').replace(/[^\d+]/g, ''), body = encodeURIComponent(words);
  return { text: `sms:${number}?&body=${body}`, whatsapp: `https://wa.me/${number.startsWith('+') ? number.slice(1) : ''}?text=${body}` };
};

/** `text` puts the link into the words that go with it. `emails` opens the email instead, where the layout has one. */
export const share = async (ctx, { text, phone = '', emails }) => {
  const { app, say, id } = ctx, got = await ctx.link(id); if (!got.ok) { note(got.say ?? app.reason(got.why), 'danger'); return; }
  if (got.none) { await sheet(say('offer_link'), (close) => h('div', { class: 'share' }, h('p', {}, say('offer_nowhere')), h('div', { class: 'row end' }, button(say('close'), () => close(), { kind: 'main' })))); return; }
  const words = text(got.url), ways = waysTo(phone, words);
  await sheet(say('offer_link'), (close) => h('div', { class: 'share' },
    h('p', { class: 'link' }, got.url),
    h('div', { class: 'row' },
      navigator.share && button(say('offer_share'), () => void navigator.share({ text: words }).catch(() => undefined), { kind: 'main', icon: 'share' }),
      h('a', { class: 'button plain', href: ways.text }, say('offer_text')),
      h('a', { class: 'button plain', target: '_blank', rel: 'noopener noreferrer', href: ways.whatsapp }, say('offer_whatsapp')),
      emails && button(say('offer_email'), () => { close(); void emails(got.url); }),
      button(say('copy'), async () => { if (await copyText(got.url)) note(say('copied'), 'success'); else getSelection().selectAllChildren(document.querySelector('.share .link')); })),
    h('p', { class: 'help' }, say('offer_scan')), h('img', { class: 'qr', alt: '', src: `data:image/svg+xml,${encodeURIComponent(got.svg)}` })));
};
