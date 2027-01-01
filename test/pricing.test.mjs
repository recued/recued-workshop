import assert from 'node:assert/strict';
import { it } from 'node:test';
import { calculatePrice, pricingProfile, priceDifference, bundlePrice } from '../app/page/pricing.js';
import { makePricing, pricingBook } from '../app/server/pricing.mjs';

const row = (id, name = id) => ({ id, name });
const standard = { ...row('vat'), rate: '20' };
const profile = { name: 'Standard', currency: 'EUR', mode: 'included',
  categories: [row('food'), row('drinks')], taxes: [standard], rules: [] };
const discount = { ...row('member'), kind: 'discount', type: 'percent', value: '10', base: 'original', treatment: 'net' };
const fee = { ...row('service'), kind: 'fee', type: 'percent', value: '10', base: 'discounted', treatment: 'net' };
const item = (price, category = 'food', quantity = '1') => ({ price, category, quantity });
const price = (changes, ...items) => calculatePrice({ ...profile, ...changes }, items);
const amounts = r => [r.net, r.tax, r.total];

it('separates the original, discounted, running and selected-fee bases from the tax included in the menu price', () => {
  const meal = item('120');
  const after = price({ rules: [discount, fee] }, meal);
  assert.deepEqual(amounts(after), ['99.00', '19.80', '118.80']);
  assert.deepEqual(amounts(price({ rules: [discount, { ...fee, value: '10,00' }] }, item('120,00'))), amounts(after));
  assert.deepEqual(after.rules.map(r => [r.base, r.amount, r.change]), [['100.00', '-10.00', '-12.00'], ['90.00', '9.00', '10.80']]);
  assert.equal(price({ rules: [discount, { ...fee, base: 'original' }] }, meal).total, '120.00');
  assert.deepEqual(amounts(price({ mode: 'added', rules: [discount, fee] }, item('100'))), amounts(after));
  const extra = { ...fee, ...row('handling') };
  for (const [base, expected] of [['discounted', '90.00'], ['current', '99.00'], ['charges', '9.00']]) {
    const bill = price({ rules: [discount, fee, { ...extra, base, previous: [fee.id] }] }, meal);
    assert.equal(bill.rules.at(-1).base, expected);
  }
  const gross = price({ rules: [{ ...fee, withTax: true, treatment: 'outside' }] }, meal);
  assert.deepEqual([gross.net, gross.tax, gross.outside, gross.total], ['100.00', '20.00', '12.00', '132.00']);
  assert.equal(priceDifference(gross, '131.99'), '-0.01');
});

it('uses separate categories and compounds only an explicitly chosen earlier tax', () => {
  const taxes = [{ ...standard, categories: ['food'] },
    { ...row('levy'), rate: '5', compound: ['vat'], categories: ['food'] }];
  const bill = price({ mode: 'added', taxes, rules: [{ ...discount, categories: ['food'] }] }, item('100'), item('50', 'drinks'));
  assert.deepEqual(amounts(bill), ['140.00', '23.40', '163.40']);
  assert.deepEqual(bill.taxes.map(t => t.amount), ['18.00', '5.40']);
  assert.equal(bill.items[1].tax, '0.00');
  assert.deepEqual(amounts(price({ taxes }, item('126'))), ['100.00', '26.00', '126.00']);
  const coupon = { ...discount, type: 'amount', value: '10' };
  const split = price({ mode: 'added', taxes, rules: [coupon] }, item('100'), item('100', 'drinks'));
  assert.deepEqual(split.items.map(i => i.net), ['95.00', '95.00']);
  assert.equal(split.total, '214.70');
});

it('limits fees once, supports minimums and tiers and keeps deposit and retention separate from taxes', () => {
  const rules = [{ ...fee, min: '5', max: '12', from: '20', below: '200' },
    { ...row('floor'), kind: 'minimum', base: 'current', value: '15', treatment: 'net' }];
  const calculate = n => price({ mode: 'added', rules, deposit: '25', retention: '5' }, item(n));
  assert.deepEqual(amounts(calculate('10')), ['15.00', '3.00', '18.00']);
  assert.equal(calculate('20').net, '25.00');
  assert.equal(calculate('200').rules[0].applied, false);
  const bill = calculate('150');
  assert.deepEqual(amounts(bill), ['162.00', '32.40', '194.40']);
  assert.deepEqual([bill.deposit, bill.balance, bill.retention], ['48.60', '136.08', '9.72']);
});

it('rounds exactly across items and tax groups and apportions the last minor unit deterministically', () => {
  const taxes = [{ ...row('one'), rate: '5' }, { ...row('two'), rate: '5' }];
  const priced = rounding => price({ taxes, mode: 'added', rounding }, item('0.06'), item('0.06'));
  assert.equal(priced('line').tax, '0.00');
  assert.deepEqual(priced('group').taxes.map(t => t.amount), ['0.01', '0.01']);
  assert.deepEqual(priced('document').items.map(t => t.tax), ['0.01', '0.00']);
  assert.equal(price({ currency: 'JPY', taxes: [] }, item('2.5')).total, '3');
  assert.equal(price({ currency: 'KWD', taxes: [] }, item('1.005', 'food', '1.5')).total, '1.508');
  assert.equal(price({ taxes: [] }, item('1.005')).total, '1.01');
  assert.equal(price({ rules: [{ ...discount, value: '100' }] }, item('0.03')).total, '0.00');
  assert.equal(price({ increment: '5' }, item('10.03')).total, '10.05');
  assert.equal(price({ mode: 'added', rules: [{ ...discount, treatment: 'gross', type: 'amount', value: '0.03' }] },
    item('1.00')).total, '1.17');
  const small = price({ taxes: [], rules: [{ ...discount, type: 'amount', value: '0.01' }] }, item('0.01'), item('0.01'));
  assert.deepEqual(small.items.map(i => i.total), ['0.00', '0.01']);
});

it('keeps redistributed tax pennies out of the basis of a fee on an earlier fee', () => {
  const admin = { ...fee, ...row('admin'), value: '100', base: 'charges', previous: [fee.id], withTax: true };
  // The first fee adds one cent to item two. The same two cents of tax
  // are now both attributed to it, with the first item losing its penny.
  const got = price({ mode: 'added', rounding: 'group', rules: [fee, admin] }, item('0.02'), item('0.07'));
  assert.equal(got.rules[1].base, '0.01');
  assert.deepEqual(amounts(got), ['0.11', '0.02', '0.13']);
});

it('rejects negative, ambiguous or excessive amounts and dangling or forward references', () => {
  for (const bad of ['-1', '1e5', '1.2.3', '1,000', 1.111, '', 'Infinity', '0.0000001']) assert.throws(() => price({}, item(bad)));
  for (const changes of [
    { taxes: [{ ...standard, compound: ['vat'] }] },
    { rules: [{ ...fee, base: 'charges', previous: ['service'] }] },
    { rules: [{ ...fee, categories: ['other'] }] },
    { rules: [{ ...fee, min: '6', max: '2' }] },
    { rules: [{ ...discount, value: '111' }] },
    { rules: [{ ...discount, type: 'amount', value: '0.001' }] },
    { deposit: '90', retention: '11' }, { categories: [row('food'), row('food')] },
  ]) assert.throws(() => pricingProfile({ ...profile, ...changes }));
  assert.throws(() => price({ rules: [discount, { ...discount, ...row('second'), value: '95' }] }, item('120')));
});

it('offers a price to an existing line only when its amount and tax can be reproduced exactly', () => {
  const amount = price({ rules: [discount, fee] }, item('120'));
  const rate = { percent: '20', usual: '20' }, money = { currency: 'EUR', tax: { added: true } };
  assert.equal(bundlePrice(amount, money, rate), '99.00');
  const within = { ...money, tax: { added: false } };
  assert.equal(bundlePrice(amount, within, rate), undefined);
  assert.equal(bundlePrice(amount, within, rate, 'gross'), '118.80');
  assert.equal(bundlePrice(amount, within, rate, 'net'), '99.00');
  assert.equal(bundlePrice(amount, within, { ...rate, usual: '22' }, 'gross'), undefined);
  assert.equal(bundlePrice(amount, money, { percent: '0' }), undefined);
  assert.equal(bundlePrice(amount, { ...money, currency: 'CAD' }, rate), undefined);
  assert.equal(bundlePrice(price({ rules: [{ ...fee, treatment: 'outside' }] }, item('120')), money, rate), undefined);
  assert.equal(bundlePrice(price({}, item('0.03')), money, rate), undefined);
});

it('publishes on the business date, scopes access on every use and never brings back a withdrawn scheduled version', () => {
  let time = Date.parse('2026-12-31T07:59:59Z');
  const settings = { current: { secret: 'private', company: { profile: { zone: 'America/Los_Angeles' } } } };
  const kits = ['a', 'b'].map(id => ({ id, jobs: [{ as: 'phone', id: 'team' }, { as: 'wall', id: 'wall' }] }));
  const { manage, staff } = makePricing({ settings, kits, list: () => kits.map(k => ({ id: k.id, port: 1 })),
    save: value => Object.assign(settings.current, value), now: () => time });
  const read = () => manage({ action: 'read' });
  const services = [{ name: 'Installation', price: '120.00', minutes: '45' }];
  const data = { profile: { ...profile, currency: 'CAD', services }, roles: ['a/team'], action: 'publish', version: read().version, confirmed: true };
  assert.throws(() => manage({ ...data, confirmed: false }));
  assert.throws(() => manage({ ...data, roles: ['a/wall'] }));
  const draft = manage({ ...data, action: 'draft' }), id = draft.profiles[0].id;
  assert.equal(staff('a', 'team'), false);
  assert.throws(() => manage(data));
  const first = manage({ ...data, version: draft.version, id });
  assert.equal(staff('b', 'team'), false);
  assert.deepEqual(staff('a', 'team', { action: 'list' }).profiles[0].services, services);
  const frozen = { id, number: 1, action: 'calculate', items: [item('120')], profile: { taxes: [] } };
  assert.equal(staff('a', 'team', frozen).result.tax, '20.00');
  const saved = manage({ ...data, version: first.version, id, profile: { ...profile, rules: [discount] }, start: '2026-12-31' });
  assert.equal(saved.profiles[0].active, 1);
  assert.deepEqual(saved.profiles[0].pending, [2]);
  assert.deepEqual(pricingBook(settings.current.pricing), settings.current.pricing);
  time += 1000;
  assert.equal(staff('a', 'team', frozen).ok, false);
  assert.equal(staff('a', 'team', { ...frozen, number: 2 }).result.total, '108.00');
  assert.deepEqual(read().profiles[0].versions[0].profile.rules, []);
  const later = manage({ ...data, version: read().version, id, start: '2027-01-05' });
  manage({ action: 'withdraw', confirmed: true, version: later.version, id });
  time += 864000000;
  assert.equal(staff('a', 'team'), false);
});
