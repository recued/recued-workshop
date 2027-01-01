/** Staff only see the selected profile's public choices and a calculation
 * returned by Workshop. No forms, prices or role lists go in offline storage. */
import { button, h, note, sheet, working } from './ui.js';
import { bundlePrice, priceDifference } from './pricing.js';

const stack = (...items) => h('div', { class: 'price-stack' }, items);
const row = (...items) => h('div', { class: 'row' }, items);
const help = text => h('p', { class: 'help' }, text);
const field = (label, input) => {
  input.setAttribute('aria-label', label);
  if (input.tagName === 'INPUT' && !input.hasAttribute('type')) input.type = 'text';
  return h('label', { class: 'field' }, h('span', { class: 'label' }, label), input);
};
const option = (value, text, selected) => h('option', { value, selected, data: { priceRef: value } }, text);
const nonzero = text => !/^0(\.0+)?$/.test(text);
export const priceMode = mode => mode === 'added' ? 'Tax added to prices' : 'Tax included in prices';

export const newItem = (profile, name = '', price = '') =>
  ({ name, price, quantity: '1', category: profile.categories[0].id });

export function lineInputs(profile, items, render, changed) {
  return stack(items.map((item, i) => {
    const input = (key, props) => h('input', { value: item[key], ...props,
      oninput: e => { item[key] = e.target.value; changed(); } });
    const n = i + 1;
    return stack(row(h('strong', {}, 'Item ' + n), items.length > 1 && button('Remove', () => {
      items.splice(i, 1); render();
    }, { kind: 'quiet', 'aria-label': 'Remove item ' + n })),
    profile.services && field('Fill from service menu', h('select', { onchange: e => {
      const selected = profile.services[e.target.value];
      if (!selected) return;
      item.name = selected.name; item.price = selected.price; item.category = profile.categories[0].id;
      changed(); render();
    } }, h('option', { value: '' }, 'Choose a service'), profile.services.map((s, i) =>
      h('option', { value: String(i) }, s.name + ' · ' + s.minutes + ' min · CAD ' + s.price)))),
    h('div', { class: 'price-pair' },
      field('Description', input('name', { maxlength: 120, placeholder: 'Item ' + n })),
      field('Category', h('select', { onchange: e => { item.category = e.target.value; changed(); } },
        profile.categories.map(c => option(c.id, c.name, item.category === c.id)))),
      field('Quantity', input('quantity', { inputmode: 'decimal' })),
      field('Unit price', input('price', { inputmode: 'decimal' }))));
  }), items.length < 80 && row(button('Add item', () => { items.push(newItem(profile)); render(); }, { icon: 'plus' })));
}

function bill(result, full) {
  const { currency, mode, subtotal, taxes, net, rules, total, rounding, deposit, retention, balance } = result;
  const included = mode === 'included';
  const line = (label, value, why) => h('div', { class: 'price-row' },
    h('div', {}, label, why && help(why)), h('span', { class: 'amount' }, value));
  return stack(
    full && result.items.map(item => line(item.name, item.subtotal,
      item.categoryName + ' · ' + item.quantity + ' × ' + item.price)),
    line(included ? 'Subtotal including tax' : 'Subtotal before tax', subtotal),
    rules.map(r => {
      const how = r.percent == null ? '' : r.percent + '% on ' + r.base + (r.withTax ? ' including tax' : ' before tax');
      const label = { outside: 'No tax change', net: 'Before tax', gross: 'Including tax' }[r.treatment];
      return line(r.name, r.applied ? r.change : 'Skipped', r.applied ?
        [how, label + ' ' + r.amount].filter(Boolean).join(' · ') : 'Outside the selected range or categories');
    }),
    line('Net before tax', net),
    taxes.map(t => line(t.name + ' ' + t.rate + '%' + (included ? ' included' : ''), t.amount)),
    nonzero(result.outside) && line('Adjustments outside tax', result.outside),
    nonzero(rounding) && line('Rounding', rounding),
    h('div', { class: 'price-total' }, h('strong', {}, 'Total · ' + currency), h('strong', {}, total)),
    (nonzero(deposit) || nonzero(retention)) && stack(
      help('Payment schedule'), nonzero(deposit) && line('Deposit', deposit),
      line('Balance', balance), nonzero(retention) && line('Held back', retention)));
}

export function priceBreakdown(result, full = false) {
  const difference = h('p', { class: 'help', role: 'status' });
  const input = h('input', { inputmode: 'decimal', placeholder: 'Total in ' + result.currency, oninput: () => {
    if (!input.value) { difference.textContent = ''; return; }
    try {
      const delta = priceDifference(result, input.value);
      difference.textContent = nonzero(delta) ? 'Other total differs by ' + result.currency + ' ' + delta : 'Totals match';
    } catch (e) { difference.textContent = e.message; }
  } });
  return stack(bill(result, full), h('details', {}, h('summary', {}, 'Compare with another total'),
    field('Accounting or payment total', input), difference, help('Compare only. This leaves both amounts unchanged.')));
}

function printPrice(result, caption) {
  const paper = h('section', { id: 'printed-price' }, h('h1', {}, 'Price breakdown'),
    h('h2', {}, result.name), help(caption), bill(result, true));
  document.body.append(paper);
  try { window.print(); } finally { paper.remove(); }
}

function offerButtons(result, context, close, entry) {
  if (!context) return;
  const { screen, app, money } = context;
  if (!entry && money?.tax?.added === false && money.taxes?.some(t => Number(t.usual) > 0)) {
    const options = stack();
    return stack(field('How does your shop enter line prices?', h('select', {
      onchange: e => options.replaceChildren(...(e.target.value ? [offerButtons(result, context, close, e.target.value)] : [])),
    }, option('', 'Check your shop rates and choose', true), option('net', 'Before tax'), option('gross', 'Including tax'))),
    help('Check the price you normally type. The customer sees tax included in either case.'), options);
  }
  const available = [];
  for (const kind of screen.kinds) {
    const field = app.me.lineTaxes?.[kind.value];
    if (!field) continue;
    const tax = money?.taxes?.find(t => t.field === field || t.field === 'tax');
    let price;
    try { price = bundlePrice(result, money, tax, entry); } catch { continue; }
    if (price) available.push(button('Use for ' + kind.name, () => close({
      kind, price, what: result.items.map(i => i.name).join(' + '), total: result.currency + ' ' + result.total,
    }), { kind: 'main' }));
  }
  return available.length ? stack(help('Start a new line for the whole amount. Review its price before saving.'), row(available)) :
    help('Use a single category with a matching currency and tax rate. Separate charges, payment schedules and rounding may require separate lines.');
}

export async function openPrices(app, context) {
  const reply = await app.post('/api/pricing', { action: 'list' });
  if (!reply.ok) { note(reply.say || 'Reconnect to Workshop and check pricing access.', 'danger'); return; }
  return sheet('Prices', close => {
    let profile = reply.profiles[0], items = [newItem(profile)], revision = 0;
    const form = stack(), answer = stack();
    const reset = () => { revision++; answer.replaceChildren(); };
    const run = button('Calculate price', () => working(run, async () => {
      reset();
      const turn = revision;
      const got = await app.post('/api/pricing', { action: 'calculate', id: profile.id, number: profile.number, items });
      if (revision !== turn || !form.isConnected) return;
      if (!got.ok) { answer.replaceChildren(h('p', { class: 'banner warning', role: 'alert' },
        got.say || 'Could not calculate this price. Reopen Prices and check your connection.')); return; }
      const { result, summary } = got;
      const caption = 'Version ' + summary.number + ' · In effect from ' + summary.start + ' · ' + new Date().toLocaleString();
      answer.replaceChildren(help(caption), priceBreakdown(result, true),
        row(got.canPrepare && button('Prepare document', () => app.openDocuments({
          price: { id: profile.id, number: profile.number, items: structuredClone(items) },
        })), button('Print or save PDF', () => printPrice(result, caption))));
      if (context) answer.append(offerButtons(result, context, close));
      answer.scrollIntoView({ block: 'nearest' });
    }), { kind: 'main' });
    const render = () => {
      reset();
      form.replaceChildren(help(profile.currency + ' · ' + priceMode(profile.mode)),
        help('Enter amounts without thousands separators. Use 12.50 or 12,50.'), lineInputs(profile, items, render, reset));
    };
    render();
    return stack(field('Pricing profile', h('select', { onchange: e => {
      if (items.some(i => i.name || i.price || i.quantity !== '1') && !window.confirm('Changing profiles clears these items. Continue?')) {
        e.target.value = profile.id;
        return;
      }
      profile = reply.profiles.find(p => p.id === e.target.value);
      items = [newItem(profile)];
      render();
    } }, reply.profiles.map(p => option(p.id, p.name, p === profile)))),
    form, row(run, button('Close', () => close())), answer);
  }, { wide: true });
}
