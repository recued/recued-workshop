/** The same printable layout is used in Manager, on staff phones and by
 * the print dialog. Text nodes only. Amounts are already rounded. */
import { h } from './ui.js';
const nonzero = s => !/^0(\.0+)?$/.test(s);
const caption = label => h('div', { class: 'paper-label' }, label);

function table({ label, result }) {
  const { mode, currency, items, subtotal, rules, taxes, net, total, outside, rounding, deposit, retention, balance } = result;
  const included = mode === 'included';
  const line = (label, amount, strong = false) => h('div', { class: strong ? 'paper-total' : 'paper-sum' },
    h('span', {}, label), h('span', {}, amount));
  if (result.payment) {
    const { number, received, method } = result.payment;
    return h('section', { class: 'paper-items' }, caption('Payment for ' + number),
      h('div', { class: 'paper-totals' }, line('Received', received), line('Method', method),
        line('Amount received · ' + currency, total, true)));
  }
  return h('section', { class: 'paper-items' },
    h('table', {}, h('caption', {}, label + ' · ' + currency + (included ? ' · Tax included' : ' · Before tax')),
      h('thead', {}, h('tr', {}, ['Description', 'Qty', 'Unit price', 'Amount'].map(t => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, items.map(i => h('tr', {}, h('td', {}, i.name), h('td', {}, i.quantity),
        h('td', {}, i.price), h('td', {}, i.subtotal))))),
    h('div', { class: 'paper-totals' },
      line('Subtotal', subtotal),
      rules.filter(r => r.applied).map(r => line(r.name + (r.percent ? ' · ' + r.percent + '%' : ''), r.change)),
      taxes.length > 0 && line('Net before tax', net),
      taxes.map(t => line(t.name + ' ' + t.rate + '%' + (included ? ' included' : ''), t.amount)),
      nonzero(outside) && line('Adjustments outside tax', outside),
      nonzero(rounding) && line('Rounding', rounding),
      line('Total · ' + currency, total, true),
      (nonzero(deposit) || nonzero(retention)) && [
        nonzero(deposit) && line('Deposit', deposit), line('Balance', balance),
        nonzero(retention) && line('Held back', retention)]));
}
function section(block) {
  if (block.type === 'items') return table(block);
  if (block.type === 'signature') return h('div', { class: 'paper-sign' }, caption(block.label));
  return h('section', { class: 'paper-section paper-' + block.type }, caption(block.label), h('div', {}, block.value));
}

export function documentPaper(doc, sample = false) {
  const { brand, title, accent, style, font, paper, reference, date, sections, draft, footer } = doc;
  const mark = [sample && 'Sample', draft && 'Draft', doc.voided ? 'VOID' : doc.paid &&
    (sections.some(s => s.result?.payment) ? 'Payment received' : 'Paid in full')].filter(Boolean).join(' · ');
  const el = h('article', { class: 'doc-paper paper-' + style + ' paper-' + font + ' paper-' + paper,
    'aria-label': title + (mark ? ' · ' + mark : '') },
  h('div', { class: 'paper-heading' },
    h('div', { class: 'paper-identity' }, brand.logo && h('img', { alt: 'Business logo', src: brand.logo }),
      brand.name && h('strong', {}, brand.name),
      [brand.address, brand.email, brand.phone].filter(Boolean).map(value => h('div', {}, value))),
    h('div', { class: 'paper-title' }, mark && h('span', { class: doc.voided ? 'paper-mark paper-void' : 'paper-mark' }, mark),
      h('div', {}, title), doc.documentNumber && h('strong', { class: 'paper-number' }, doc.documentNumber),
      reference && h('div', { class: 'paper-reference' }, reference), h('time', {}, date))),
  sections.map(section),
  footer && h('div', { class: 'paper-end' }, footer));
  el.style.setProperty('--ink', accent);
  return el;
}

export async function printDocument(doc, sample = false) {
  const page = documentPaper(doc, sample);
  page.id = 'printed-document';
  document.body.append(page);
  try {
    await Promise.all([...page.querySelectorAll('img')].map(img => img.decode()));
    window.print();
  } finally { page.remove(); }
}
