/** Numbers as people type them and amounts as they are shown: in their own language, and never a wrong amount for a mark. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cents, costOf, fromCents, makeFormat, makeSums, ownTax, taxesOf, today, typedNumber } from '../app/page/format.js';
import { makeSay } from '../app/page/words.js';

describe('a typed number', () => {
  it('⛔ is what the person meant, whichever mark they use', () => {
    for (const [text, spanish, english] of [['12,5', 12.5, 12.5], ['12.5', 12.5, 12.5], ['1.250,50 €', 1250.5, 1250.5], ['1,250.50', 1250.5, 1250.5], ['1 250,5', 1250.5, 1250.5], ['1.250', 1250, 1.25], ['1,250', 1.25, 1250], ['84.200', 84200, 84.2], ['0,5', 0.5, 0.5], [',5', 0.5, 0.5], ['-3', -3, -3], ['1.234.567', 1234567, undefined]]) {
      assert.equal(typedNumber(text, ','), spanish, `"${text}" in Spanish`); assert.equal(typedNumber(text, '.'), english, `"${text}" in English`);
    }
  });
  it('nothing typed is nothing; what is no number is not 0', () => { assert.equal(typedNumber('  '), null); for (const text of ['abc', '12a', '1,2,3,4', '.', '--1', '1e5']) assert.equal(typedNumber(text), undefined, text); });
});
it('amounts add up in hundredths', () => { assert.equal(fromCents(cents('0.10') + cents('0.20')), '0.30'); assert.equal(fromCents(cents('1.005') + cents(null)), '1.00'); });

describe('what some lines come to', () => {
  const say = makeSay({ lang: 'en' }), fmt = makeFormat(say), lines = [{ total: '180.0000', tax: '0.0000' }, { total: '86.6000', tax: '6.6000' }, { total: '64.9200', tax: '4.9500' }];
  const sumsOf = (tax) => makeSums({ say, fmt, currency: 'USD', tax });
  it('⛔ tax added at the end: each line without it, then the sum, the tax and the whole amount, which add up', () => {
    const sums = sumsOf({ name: 'Sales tax', added: true }); assert.deepEqual(lines.map(sums.amount), ['$180.00', '$80.00', '$59.97']); assert.equal(sums.total(lines), '331.52');
    assert.deepEqual(sums.above(lines), [['Before tax', '$319.97'], ['Sales tax', '$11.55']]); assert.equal(sums.below(lines), '');
  });
  it('tax inside the prices: each line as it is paid, and below the total what of it is tax', () => {
    const sums = sumsOf({ name: 'VAT', added: false }); assert.deepEqual(lines.map(sums.amount), ['$180.00', '$86.60', '$64.92']); assert.deepEqual(sums.above(lines), []); assert.equal(sums.below(lines), 'including $11.55 VAT');
  });
  it('nothing is said of tax where there is none', () => {
    for (const [tax, some] of [[{ name: 'VAT', added: true }, lines.slice(0, 1)], [{ name: 'VAT', added: false }, lines.slice(0, 1)], [{ name: 'VAT', added: true }, []], [undefined, [{ total: '20.0000' }]]]) { const sums = sumsOf(tax); assert.deepEqual([sums.above(some), sums.below(some)], [[], '']); }
    assert.equal(sumsOf(undefined).amount({ total: '20.0000' }), '$20.00');
  });
  it('a price to book says what comes on top of it, and nothing where there is none', () => {
    const cost = (row, plus) => costOf({ say, fmt }, row, 'USD', plus); assert.equal(cost({ price: '89.0000' }), '$89.00'); assert.equal(cost({ price: '89.0000', price_from: true }, ''), 'from $89.00');
    assert.equal(cost({ price: '89.0000' }, 'Sales tax'), '$89.00 plus Sales tax'); assert.equal(cost({ price: '89.0000', price_from: true }, 'VAT'), 'from $89.00 plus VAT'); assert.equal(cost({ price: null }, 'VAT'), ''); assert.equal(cost({ price: '0.0000' }), '$0.00');
  });
});

describe('the tax of one thing', () => {
  const say = makeSay({ lang: 'en', thing: 'car' }), fmt = makeFormat(say), names = { work_tax: 'Work', parts_tax: 'Parts' }, said = (...taxes) => ownTax({ say, fmt }, { tax: { name: 'Sales tax' }, taxes: taxes.map(([field, percent, usual]) => ({ field, percent, usual })) }, (field) => names[field]);
  it('⛔ is said where it is not the shop’s usual, and only then', () => {
    assert.equal(said(['tax', 0, 9.5]), 'Sales tax for this car: 0% instead of 9.5%'); assert.equal(said(['tax', '9.5000', 9.5]), ''); assert.equal(said(), ''); assert.equal(ownTax({ say, fmt }, undefined, String), '');
    assert.equal(said(['work_tax', 0, 0], ['parts_tax', 4, 8.375]), 'Sales tax for this car: Parts 4% instead of 8.375%'); assert.equal(said(['work_tax', 5, 0], ['parts_tax', 0, 8.375]), 'Sales tax for this car: Work 5% instead of 0%, Parts 0% instead of 8.375%');
  });
  it('is nothing to set before the shop has said what its own is; none at all is a tax too', () => { const none = { field: 'tax', percent: null, usual: null }, zero = { field: 'tax', percent: 0, usual: 0 }; assert.deepEqual([taxesOf({ taxes: [none] }), taxesOf(null), taxesOf({}), taxesOf({ taxes: [zero] })], [[], [], [], [zero]]); });
  it('is written as the person’s language writes a percentage', () => { const es = makeFormat((name) => (name === 'lang' ? 'es' : name)); assert.equal(es.percent('9.5000').replace(/\s/g, ' '), '9,5 %'); assert.equal(fmt.percent(8.8751), '8.8751%'); });
});

describe('what the person reads', () => {
  const fmt = (lang) => makeFormat((name) => (name === 'lang' ? lang : name));
  it('is in their language', () => { assert.equal(fmt('es').money('1234.5', 'EUR').replace(/\s/g, ' '), '1234,50 €'); assert.equal(fmt('en').money('1234.5', 'EUR'), '€1,234.50'); assert.equal(fmt('es').plain(12.5), '12,5'); });
  it('⛔ a day without a time is that day everywhere, and late only once it is over', () => {
    const zone = process.env.TZ;
    try { for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Europe/Madrid']) { process.env.TZ = tz; const f = fmt('en'); assert.equal(f.day(today()), 'today', tz); assert.equal(f.day('2020-03-05'), 'Mar 5, 2020', tz); assert.equal(f.isLate(today()), false, tz); assert.equal(f.isLate('2020-03-05'), true, tz); } } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
  });
  it('as an amount to type over: both digits of the cents, and none where there are none', () => { assert.deepEqual(['96.8000', 96.8, '96.85', '80.0000', 0.5, -3.1, 1200, 12.345].map(fmt('en').amount), ['96.80', '96.80', '96.85', '80', '0.50', '-3.10', '1200', '12.345']); assert.equal(fmt('es').amount('96.8000'), '96,80'); });
  it('nothing where there is nothing', () => { const f = fmt('en'); for (const none of [null, undefined, '']) assert.deepEqual([f.at(none), f.money(none), f.number(none), f.plain(none) || f.amount(none), f.day(none), f.when(none)], ['', '', '', '', '', '']); });
});
