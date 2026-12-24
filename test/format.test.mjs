/** Numbers as people type them and amounts as they are shown: in their own language, and never a wrong amount for a mark. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cents, fromCents, makeFormat, today, typedNumber } from '../app/page/format.js';

describe('a typed number', () => {
  it('⛔ is what the person meant, whichever mark they use', () => {
    for (const [text, spanish, english] of [['12,5', 12.5, 12.5], ['12.5', 12.5, 12.5], ['1.250,50 €', 1250.5, 1250.5], ['1,250.50', 1250.5, 1250.5], ['1 250,5', 1250.5, 1250.5], ['1.250', 1250, 1.25], ['1,250', 1.25, 1250], ['84.200', 84200, 84.2], ['0,5', 0.5, 0.5], [',5', 0.5, 0.5], ['-3', -3, -3], ['1.234.567', 1234567, undefined]]) {
      assert.equal(typedNumber(text, ','), spanish, `"${text}" in Spanish`); assert.equal(typedNumber(text, '.'), english, `"${text}" in English`);
    }
  });
  it('nothing typed is nothing; what is no number is not 0', () => { assert.equal(typedNumber('  '), null); for (const text of ['abc', '12a', '1,2,3,4', '.', '--1', '1e5']) assert.equal(typedNumber(text), undefined, text); });
});
it('amounts add up in hundredths', () => { assert.equal(fromCents(cents('0.10') + cents('0.20')), '0.30'); assert.equal(fromCents(cents('1.005') + cents(null)), '1.00'); });

describe('what the person reads', () => {
  const fmt = (lang) => makeFormat((name) => (name === 'lang' ? lang : name));
  it('is in their language', () => { assert.equal(fmt('es').money('1234.5', 'EUR').replace(/\s/g, ' '), '1234,50 €'); assert.equal(fmt('en').money('1234.5', 'EUR'), '€1,234.50'); assert.equal(fmt('es').plain(12.5), '12,5'); });
  it('⛔ a day without a time is that day everywhere, and late only once it is over', () => {
    const zone = process.env.TZ;
    try { for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Europe/Madrid']) { process.env.TZ = tz; const f = fmt('en'); assert.equal(f.day(today()), 'today', tz); assert.equal(f.day('2020-03-05'), 'Mar 5, 2020', tz); assert.equal(f.isLate(today()), false, tz); assert.equal(f.isLate('2020-03-05'), true, tz); } } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
  });
  it('nothing where there is nothing', () => { const f = fmt('en'); for (const none of [null, undefined, '']) assert.deepEqual([f.at(none), f.money(none), f.number(none), f.plain(none), f.day(none), f.when(none)], ['', '', '', '', '', '']); });
});
