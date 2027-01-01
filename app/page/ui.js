/** The few building blocks every screen is made of. */
import { variables } from './look.js';

/** An element. Text goes in as text, never as HTML, so nothing a person or a recipe wrote can become part of the page. */
export const h = (tag, props = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'class') el.className = value;
    else if (name === 'data') for (const [k, v] of Object.entries(value)) { if (v !== undefined && v !== null) el.dataset[k] = String(v); }
    else if (name === 'value' || name === 'checked' || name === 'disabled') el[name] = value;
    else el.setAttribute(name, value === true ? '' : String(value));
  }
  el.append(...children.flat(3).filter((child) => child !== null && child !== undefined && child !== false && child !== ''));
  return el;
};

const PATHS = {
  contact: 'M12 13a4.5 4.5 0 1 0 0-9 4.5 4.5 0 1 0 0 9zM4 21a8 6 0 0 1 16 0',
  car: 'M4 11l2.5-6h11l2.5 6M3 11h18v7H3zM6 18v2m12-2v2M6 14.5h1.5m9 0H18',
  trend: 'M3 16l6-6 4 4 8-9M15 5h6v6M3 20h18',
  workshop: 'M3 7l9-5 9 5-9 5-9-5zm0 5 9 5 9-5M3 17l9 5 9-5',
  sliders: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
  office: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  devices: 'M11 17H3V4h17v4m-13 9v3m-2 0h6m3-9h7v10h-7zM17 18h1',
  refresh: 'M4 11a8 8 0 111 5M4 5v6h6',
  list: 'M3 6h.5M3 12h.5M3 18h.5M8 6h13M8 12h13M8 18h13',
  table: 'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
  folder: 'M3 6a1 1 0 011-1h6l2 2h8a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1z',
  scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 10v1m6-1v1M9 14q3 3 6 0',
  back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5', plus: 'M12 5v14M5 12h14', more: 'M5 12h.01M12 12h.01M19 12h.01', next: 'M9 5l7 7-7 7',
  camera: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.25 3.25 0 100-6.5 3.25 3.25 0 000 6.5z', video: 'M4 7h11v10H4zM15 11l5-3v8l-5-3', play: 'M8 5.5l11 6.5-11 6.5z', picture: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01',
  write: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5', calendar: 'M4.5 6h15v14h-15zM4.5 10.5h15M8.5 3.5V8M15.5 3.5V8', waiting: 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z', warn: 'M12 9v4M12 17h.01M10.3 4.3L2.8 17.5A2 2 0 004.5 20.5h15a2 2 0 001.7-3L13.7 4.3a2 2 0 00-3.4 0z', light: 'M13 3L5 14h6l-1 7 8-11h-6z', share: 'M12 15V4M8 7.5L12 4l4 3.5M6 12v8h12v-8', find: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4', trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13', paper: 'M6.5 3.5h7.5l4 4v13H6.5zM14 3.5v4h4M9.5 12.5h5M9.5 16h5',
};
export const icon = (name) => {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', `icon icon-${name}`);
  path.setAttribute('d', PATHS[name]); svg.append(path); return svg;
};

/** A time of day that stays true while the screen is open. `how` is `when` or `since`. */
export const timeOf = (fmt, ms, how = 'when') => h('time', { data: { at: ms, how } }, fmt[how](ms));
export const tick = (fmt) => { for (const el of document.querySelectorAll('time[data-at]')) { const text = fmt[el.dataset.how](Number(el.dataset.at)); if (el.textContent !== text) el.textContent = text; } };

export const button = (label, onclick, { kind = 'plain', icon: name, ...props } = {}) => h('button', { type: 'button', class: `button ${kind}`, onclick, ...props }, name && icon(name), h('span', {}, label));

/** What belongs together, under a name of its own. It is no `fieldset`, whose name Safari draws across the border. */
export const group = (name, ...children) => h('div', { class: 'group', role: 'group', 'aria-label': name || undefined }, name && h('p', { class: 'group-name' }, name), children);

/** Calls the shop. */
export const callLink = (say, shop, phone) => h('a', { class: 'button quiet', href: `tel:${String(phone).replace(/[^\d+]/g, '')}` }, say('call', { shop }));

/** Puts text on the clipboard, and says whether it is there. A page over plain http is given no clipboard, only the older way. */
export const copyText = async (text) => {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* the older way */ }
  const box = h('textarea', { class: 'unseen', readonly: true, 'aria-hidden': 'true' }); box.value = text;
  ([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body).append(box); box.select();
  try { return document.execCommand('copy'); } catch { return false; } finally { box.remove(); }
};

/** Runs what a button does once: a second tap while it works does nothing. */
export const working = async (el, task) => {
  if (el.disabled) return undefined;
  el.disabled = true; el.classList.add('busy');
  try { return await task(); } finally { el.disabled = false; el.classList.remove('busy'); }
};

let notes = null, clear = 0;
/** A short word at the bottom, read out too. */
/** For a field that takes so much and no more. The browser cuts off the rest of what is pasted into it without a word, so the page says it. */
export const fullAt = (say, most) => ({ target }) => { if (most && target.value.length >= most) note(say('field_full', { most }), 'danger'); };
export const note = (text, tone = 'plain') => {
  if (notes === null || !notes.isConnected) { notes = h('div', { class: 'notes', role: 'status', 'aria-live': 'polite' }); document.body.append(notes); }
  // An open sheet lies above the page, so the word goes into it.
  (([...document.querySelectorAll('dialog[open]')].at(-1)) ?? document.body).append(notes);
  notes.replaceChildren(h('p', { class: `note ${tone}` }, text));
  // A long one needs longer to read.
  clearTimeout(clear); clear = setTimeout(() => notes.replaceChildren(), Math.max(tone === 'danger' ? 9000 : 4500, text.length * 70));
};

/** A sheet over the page. `fill(close)` gives what is in it; the answer is what `close` was given, or nothing. */
export const sheet = (title, fill, { wide = false, canDismiss = () => true } = {}) => new Promise((done) => {
  let answer;
  const close = (value) => { answer = value; el.close(); };
  const dismiss = () => { if (canDismiss()) close(); };
  const el = h('dialog', { class: `sheet${wide ? ' wide' : ''}`, 'aria-label': title });
  el.append(h('header', {}, h('h2', {}, title), h('button', { type: 'button', class: 'button icon-only', 'aria-label': document.body.dataset.close ?? 'Close', onclick: dismiss }, icon('close'))), h('div', { class: 'sheet-body' }, fill(close)));
  el.addEventListener('click', (event) => { if (event.target === el) dismiss(); });
  el.addEventListener('cancel', (event) => { if (!canDismiss()) event.preventDefault(); });
  el.addEventListener('close', () => { el.remove(); done(answer); });
  document.body.append(el); el.showModal();
});
export const sure = (say, question, yes) => sheet(question, (close) => h('div', { class: 'row end' }, button(say('cancel'), () => close(false)), button(yes, () => close(true), { kind: 'main' })));

/** Puts a layout's look on the page, and follows the device between light and dark. */
export const wear = (look, say) => {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const put = () => { const theme = dark.matches ? 'dark' : 'light'; document.documentElement.dataset.theme = theme; for (const [name, value] of Object.entries(variables(look, theme))) document.documentElement.style.setProperty(name, value); };
  if (wear.stop) dark.removeEventListener('change', wear.stop);
  wear.stop = put; dark.addEventListener('change', put); put();
  if (say) { document.documentElement.lang = say('lang') || 'en'; document.body.dataset.close = say('close'); }
};
export const logo = (look) => (look?.logo ? h('img', { class: 'logo', src: new URL('logo', import.meta.url).pathname, alt: '', onerror: (event) => event.target.remove() }) : null);

/** What a picture is called, and what stands in its place where there is no small one of it. */
const KINDS = { photo: 'picture', video: 'video', pdf: 'paper' }, kindOf = (kind) => (Object.hasOwn(KINDS, kind) ? kind : 'photo');
export const pictureName = (say, { kind, caption }) => caption || say(kindOf(kind));
export const noStill = ({ kind }) => h('span', { class: 'no-still' }, icon(KINDS[kindOf(kind)]));
/** A PDF is shown by the browser, which does so only on a page of its own. */
export const pdfLink = (say, src, name) => h('a', { class: 'button plain', href: src, target: '_blank', rel: 'noopener' }, icon('paper'), h('span', {}, name || say('pdf_open')));
/** One picture or video at a time, large. Closing it lets go of it. */
export const showPicture = (say, { src, kind, caption }, more) => sheet(pictureName(say, { kind, caption }), () => {
  const gone = () => el.replaceWith(h('p', { class: 'empty' }, say('picture_gone')));
  const el = kind === 'pdf' ? pdfLink(say, src) : kind === 'video' ? h('video', { src, controls: true, playsinline: true, autoplay: true, preload: 'metadata', onerror: gone }) : h('img', { src, alt: caption || '', onerror: gone });
  return h('div', { class: 'large-picture' }, el, more);
}, { wide: true });
