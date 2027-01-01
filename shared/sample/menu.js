import { exact } from './blueprint.js';

export const maxServices = 12;
const check = (ok, message) => { if (!ok) throw new Error(message || 'Check the service menu.'); };
const amount = (text, limit) => {
  check(typeof text === 'string' && /^\d{1,7}([.,]\d{1,2})?$/.test(text) && Number(text.replace(',', '.')) <= limit,
    'Use positive prices or zero and percentages up to 100, with up to two decimal places.');
  const [units, fraction = ''] = text.replace(',', '.').split('.');
  return Number(units) + '.' + fraction.padEnd(2, '0');
};
export function serviceList(rows) {
  check(Array.isArray(rows) && rows.length && rows.length <= maxServices, 'Use between 1 and 12 services.');
  const names = new Set();
  return Array.from(rows, item => {
    check(exact(item, ['name', 'price', 'minutes']));
    const { name, minutes } = item;
    check(typeof name === 'string' && name.trim() && name.length <= 60 && !/[\p{Cc}\p{Bidi_Control}]/u.test(name) &&
      !names.has(name.trim().toLowerCase()), 'Give each service a different name of up to 60 characters.');
    names.add(name.trim().toLowerCase());
    check(typeof minutes === 'string' && /^[1-9]\d{0,3}$/.test(minutes) && +minutes <= 1440,
      'Use a whole number of minutes between 1 and 1440.');
    return { name: name.trim(), minutes, price: amount(item.price, 9999999.99) };
  });
}
export function serviceMenu(input) {
  check(exact(input, ['services', 'mode', 'tax', 'discount', 'fee']) && ['included', 'added'].includes(input.mode));
  return { services: serviceList(input.services), mode: input.mode,
    tax: amount(input.tax, 100), discount: amount(input.discount, 100), fee: amount(input.fee, 100) };
}
export function menuProfile(input) {
  const { services, mode, tax, fee, discount } = serviceMenu(input);
  const rule = (kind, name, base, value) => ({ kind, name, id: kind, base, value, type: 'percent', treatment: 'net' });
  return { name: 'Service menu', currency: 'CAD', mode, services, categories: [{ id: 'work', name: 'Service' }],
    taxes: +tax ? [{ id: 'tax', name: 'Tax', rate: tax }] : [],
    rules: [rule('discount', 'Discount', 'original', discount), rule('fee', 'Service fee', 'discounted', fee)].filter(r => +r.value) };
}
export function priceService(calculate, menu, index, quantity = '1') {
  const profile = menuProfile(menu), item = profile.services[index];
  check(item && typeof quantity === 'string' && /^[1-9]\d{0,2}$/.test(quantity), 'Choose a service and a quantity from 1 to 999.');
  const { name, minutes, price } = item;
  const result = calculate(profile, [{ name, price, category: 'work', quantity }]);
  return { name, price, minutes: +minutes * +quantity, quantity, result };
}
export const menuDetails = m => 'Tax ' + m.tax + '% ' + m.mode + ' · Discount ' + m.discount + '% before tax · Fee ' + m.fee + '% after discount';
export const breakdown = ({ quantity, minutes, result: r }) => [
  quantity + ' × CA$' + r.items[0].price, minutes + ' min', ...r.rules.map(v => v.name + ' ' + v.change),
  'Net ' + r.net, 'Tax ' + r.tax, 'Total CA$' + r.total,
].join(' · ');

// Always render the calculated snapshot. In particular, a saved quotation
// and its invoice never look up a price or tax rate on the current menu.
export function receipt(h, { result: r, quantity, minutes }) {
  const line = (label, amount) => h('div', {}, h('dt', {}, label), h('dd', {}, amount));
  const tax = r.mode === 'included' ? 'Tax included' : 'Tax added';
  return h('div', { class: 'lab-receipt' }, h('strong', {}, r.items[0].name + ' · ' + minutes + ' min'),
    h('dl', {}, line(quantity + ' × CA$' + r.items[0].price, r.subtotal),
      r.rules.map(rule => line(rule.name + ' · ' + Number(rule.percent) + '%', rule.change)),
      line('Before tax', r.net), line(tax + ' · ' + Number(r.taxes[0]?.rate ?? 0) + '%', r.tax)),
    h('strong', { class: 'lab-total' }, 'Total CA$' + r.total));
}
