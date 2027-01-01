/** Shared by Manager previews and the server that prices a staff request.
 * Keep financial inputs as decimal text. All calculations use integer ratios
 * and currency minor units, with ties rounded away from zero. */
import { serviceList } from '../../shared/sample/menu.js';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const clean = (value, limit = 60) => {
  check(typeof value === 'string' && value.trim() && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value),
    'Enter a name of up to ' + limit + ' characters.');
  return value.trim();
};
const choice = (value, allowed) => {
  check(allowed.includes(value), 'Choose an available pricing option.');
  return value;
};
const rows = (items, max) => {
  check(Array.isArray(items) && items.length <= max && items.every(i => i && typeof i === 'object' && !Array.isArray(i)),
    'Check the list. It can contain up to ' + max + ' entries.');
  return items;
};
const pow = digits => 10n ** BigInt(digits);
const round = (n, d) => (n + d / 2n) / d;
export const fixed = (n, digits) => {
  if (n < 0n) return '-' + fixed(-n, digits);
  const s = String(n).padStart(digits + 1, '0');
  return digits ? s.slice(0, -digits) + '.' + s.slice(-digits) : s;
};
export const decimal = (s, digits, label) => {
  // Accept decimal commas on phone keyboards, but never read 1,000 as 1.
  if (typeof s === 'string' && /^\d{1,12},\d{1,2}$/.test(s)) s = s.replace(',', '.');
  check(typeof s === 'string' && /^\d{1,12}(\.\d{1,6})?$/.test(s) && (s.split('.')[1]?.length ?? 0) <= digits,
    'Enter ' + label + ' as a positive amount or zero, with up to ' + digits + ' decimal places.');
  const [whole, part = ''] = s.split('.');
  return BigInt(whole + part.padEnd(digits, '0'));
};
export function digitsFor(currency) {
  check(typeof currency === 'string' && Intl.supportedValuesOf('currency').includes(currency), 'Choose a currency.');
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
}
const PERCENT = 1000000n; // 100.0000%
const rate = (s, limit = 100) => {
  check(decimal(s, 4, 'the percentage') <= BigInt(limit) * 10000n, 'Use a percentage up to ' + limit + '%.');
  return s;
};
const ids = (value, available) => {
  check(Array.isArray(value) && value.length <= available.length && value.every(id => available.includes(id)) &&
    new Set(value).size === value.length, 'Use existing categories and refer only to earlier charges or taxes.');
  return [...value];
};
const identity = (row, previous) => {
  const id = row.id, name = clean(row.name);
  check(typeof id === 'string' && /^[a-z][a-z0-9_-]{0,35}$/.test(id) &&
    !previous.some(item => item.id === id || item.name.toLowerCase() === name.toLowerCase()),
  'Give each entry its own name and identifier.');
  return { id, name };
};

export function pricingProfile(input) {
  check(input && typeof input === 'object', 'Choose a pricing profile.');
  const name = clean(input.name), currency = input.currency, digits = digitsFor(currency);
  const mode = choice(input.mode, ['included', 'added']);
  const rounding = choice(input.rounding ?? 'line', ['line', 'group', 'document']);
  const increment = choice(input.increment ?? '1', ['1', '5', '10', '25', '50', '100']);
  const amount = (s, label = 'the amount') => { decimal(s, digits, label); return s; };
  const categories = [], taxes = [], rules = [];
  for (const row of rows(input.categories, 16)) categories.push(identity(row, categories));
  check(categories.length, 'Add at least one item category.');
  const scope = row => ids(row.categories ?? [], categories.map(c => c.id));
  for (const row of rows(input.taxes, 8)) {
    taxes.push({ ...identity(row, taxes), categories: scope(row), rate: rate(row.rate),
      compound: ids(row.compound ?? [], taxes.map(t => t.id)) });
  }
  for (const row of rows(input.rules, 20)) {
    const kind = choice(row.kind, ['discount', 'fee', 'minimum']);
    const type = kind === 'minimum' ? 'amount' : choice(row.type, ['percent', 'amount']);
    const base = choice(row.base, ['original', 'current', 'discounted', 'charges']);
    const previous = base === 'charges' ? ids(row.previous, rules.filter(r => r.kind !== 'discount').map(r => r.id)) : [];
    check(base !== 'charges' || previous.length, 'Select at least one earlier fee.');
    const treatment = choice(row.treatment, ['net', 'gross', 'outside']);
    check(kind !== 'minimum' || (base === 'current' && treatment !== 'outside'),
      'A minimum charge needs the current subtotal and a tax treatment.');
    const value = type === 'percent' ? rate(row.value, kind === 'discount' ? 100 : 1000) : amount(row.value);
    const rule = { ...identity(row, rules), kind, type, value, treatment, categories: scope(row), base, previous,
      withTax: kind === 'minimum' ? treatment === 'gross' : row.withTax === true };
    for (const key of ['min', 'max', 'from', 'below']) {
      if (row[key] != null && row[key] !== '') rule[key] = amount(row[key]);
    }
    check(!rule.max || !rule.min || decimal(rule.min, digits) <= decimal(rule.max, digits), 'The minimum fee exceeds the maximum.');
    check(!rule.from || !rule.below || decimal(rule.from, digits) < decimal(rule.below, digits), 'Check the range of eligible subtotals.');
    check(type === 'percent' || (!rule.min && !rule.max), 'Only percentage rules take minimum or maximum amounts.');
    rules.push(rule);
  }
  const deposit = rate(input.deposit ?? '0'), retention = rate(input.retention ?? '0');
  check(decimal(deposit, 4) + decimal(retention, 4) <= PERCENT, 'Deposit and retention together exceed 100%.');
  const profile = { name, currency, mode, rounding, increment, categories, taxes, rules, deposit, retention };
  if (input.services !== undefined) {
    check(currency === 'CAD', 'Remove the CAD menu before changing currency.');
    profile.services = serviceList(input.services);
  }
  return profile;
}

const sum = (rows, fn = n => n) => rows.reduce((s, row) => s + fn(row), 0n);
const matches = (scope, category) => !scope.length || scope.includes(category);

// Distribute pennies by largest remainder, breaking ties in input order.
// The portions always add up to the published total.
function allocate(total, numerators, denominator) {
  if (!denominator) return numerators.map(() => 0n);
  const values = numerators.map(n => n / denominator);
  let remaining = total - sum(values);
  const order = numerators.map((n, i) => ({ i, rest: n % denominator }))
    .sort((a, b) => a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1);
  for (const { i } of order) if (remaining-- > 0n) values[i]++;
  return values;
}

// Rounding a group can move a penny of tax between two items, even when
// only one got the fee. A later percentage uses the fee's overall change,
// attributed only to the items that actually received a share of it.
function attributed(deltas, portions) {
  const weights = deltas.map((n, i) => portions[i] && n > 0n ? n : 0n);
  const total = sum(deltas);
  if (total <= 0n) return weights.map(() => 0n);
  const basis = sum(weights) ? weights : portions;
  return allocate(total, basis.map(n => total * n), sum(basis));
}

// Express every tax as an exact fraction of the untaxed amount. Each
// compound step needs at most one more factor of PERCENT in the divisor.
function taxPlan(profile) {
  const unit = PERCENT ** BigInt(profile.taxes.length);
  const groups = new Map();
  let common = unit;
  for (const { id } of profile.categories) {
    const weights = new Map();
    for (const tax of profile.taxes) {
      const base = unit + sum(tax.compound, key => weights.get(key));
      weights.set(tax.id, matches(tax.categories, id) ? base * decimal(tax.rate, 4) / PERCENT : 0n);
    }
    const rates = [...weights.values()], gross = unit + sum(rates);
    groups.set(id, { rates, gross });
    common *= gross;
  }
  for (const group of groups.values()) {
    group.net = group.rates.map(n => n * (common / unit));
    group.included = group.rates.map(n => n * (common / group.gross));
  }
  return { groups, common };
}

// Round once per selected scope. Allocate each rounded tax back to the
// lines so that the displayed tax, net and grand total always reconcile.
function assess(profile, plan, lines) {
  const groups = new Map();
  const result = lines.map(({ price, category, included }, i) => {
    const weights = plan.groups.get(category);
    const taxes = (included ? weights.included : weights.net).map((weight, j) => {
      const key = profile.rounding === 'line' ? i + '/' + j : profile.rounding === 'group' ? j : 'all';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ i, j, numerator: price * weight });
      return 0n;
    });
    return { taxes, included, net: price, gross: price };
  });
  for (const entries of groups.values()) {
    const raw = entries.map(e => e.numerator);
    const target = round(sum(raw), plan.common);
    const allocated = allocate(target, raw, plan.common);
    entries.forEach(({ i, j }, k) => { result[i].taxes[j] = allocated[k]; });
  }
  for (const item of result) {
    const amount = sum(item.taxes);
    if (item.included) item.net -= amount;
    else item.gross += amount;
    check(item.net >= 0n, 'Tax rounding exceeds an item price. Check the rates and rounding method.');
  }
  return result;
}

export function calculatePrice(input, items) {
  const p = pricingProfile(input), plan = taxPlan(p), digits = digitsFor(p.currency);
  const money = value => fixed(value, digits), amount = value => decimal(value, digits);
  const percent = (value, r) => round(value * decimal(r, 4), PERCENT);
  const included = p.mode === 'included';
  const lines = rows(items, 80).map((item, i) => {
    const category = choice(item.category, p.categories.map(c => c.id));
    const quantity = item.quantity ?? '1', count = decimal(quantity, 6, 'the quantity');
    check(count > 0n, 'Enter a quantity greater than zero.');
    const unit = decimal(item.price, 6, 'the unit price');
    const price = round(unit * count * pow(digits), pow(12));
    check(price < pow(12 + digits), 'Reduce the quantity or unit price.');
    return { category, price, initial: price, included, outside: 0n, discount: { net: 0n, gross: 0n },
      item: { name: clean(item.name || 'Item ' + (i + 1), 120), category, quantity, price: item.price } };
  });
  check(lines.length, 'Add an item to calculate the price.');
  const original = assess(p, plan, lines), fees = new Map(), results = [];
  let current = original;
  for (const rule of p.rules) {
    const eligible = lines.map(l => matches(rule.categories, l.category));
    const basis = lines.map((l, i) => {
      if (!eligible[i]) return 0n;
      const key = rule.withTax ? 'gross' : 'net';
      if (rule.base === 'charges') return sum(rule.previous, id => fees.get(id)[i][key]);
      if (rule.base === 'original') return original[i][key];
      if (rule.base === 'discounted') return original[i][key] - l.discount[key];
      return current[i][key] + l.outside;
    });
    check(basis.every(n => n >= 0n), 'An earlier discount exceeds the eligible item price.');
    const base = sum(basis);
    const applies = eligible.some(Boolean) && (!rule.from || base >= amount(rule.from)) &&
      (!rule.below || base < amount(rule.below)) && (rule.base !== 'charges' || base > 0n);
    const sign = rule.kind === 'discount' ? -1n : 1n;
    let value = rule.type === 'percent' ? percent(base, rule.value) : amount(rule.value);
    if (rule.kind === 'minimum') value = value > base ? value - base : 0n;
    if (rule.min && value < amount(rule.min)) value = amount(rule.min);
    if (rule.max && value > amount(rule.max)) value = amount(rule.max);
    if (!applies) value = 0n;
    // Split a fixed or capped rule just once, even across different rates.
    const weights = base ? basis : eligible.map(e => e ? 1n : 0n);
    const portions = allocate(value, weights.map(w => value * w), sum(weights));
    // Apply the rule to the requested side of each price. Converting a
    // rounded discount separately can leave a cent after a full discount.
    const outside = rule.treatment === 'outside';
    for (const [i, line] of lines.entries()) {
      const part = portions[i];
      if (!part) continue;
      if (outside) line.outside += sign * part;
      else {
        line.price = current[i][rule.treatment] + sign * part;
        line.included = rule.treatment === 'gross';
        check(line.price >= 0n, rule.name + ' exceeds the eligible item price.');
      }
    }
    const next = outside ? current : assess(p, plan, lines);
    const deltas = key => outside ? portions : next.map((line, i) => sign * (line[key] - current[i][key]));
    const net = deltas('net'), gross = deltas('gross');
    const impact = sign * sum(included ? gross : net);
    const beforeTax = attributed(net, portions), withTax = attributed(gross, portions);
    if (rule.kind === 'discount') {
      for (const [i, line] of lines.entries()) {
        line.discount.net += beforeTax[i];
        line.discount.gross += withTax[i];
      }
    } else fees.set(rule.id, lines.map((_, i) => ({ net: beforeTax[i], gross: withTax[i] })));
    current = next;
    results.push({ name: rule.name, kind: rule.kind, applied: applies, treatment: rule.treatment, withTax: rule.withTax,
      base: money(base), amount: money(value * sign), change: money(impact),
      ...(rule.type === 'percent' && { percent: rule.value }) });
  }
  const final = current;
  const net = sum(final, l => l.net), tax = sum(final, l => sum(l.taxes)), outside = sum(lines, l => l.outside);
  const before = net + tax + outside, increment = BigInt(p.increment);
  check(before >= 0n && lines.every((line, i) => final[i].gross + line.outside >= 0n &&
    final[i].net + line.outside >= 0n), 'A discount exceeds the eligible price. Check each rule.');
  check(before + increment < pow(12 + digits), 'The total is too large.');
  const total = round(before, increment) * increment, deposit = percent(total, p.deposit);
  const held = percent(total, p.retention), retention = held + deposit > total ? total - deposit : held;
  return { name: p.name, mode: p.mode, currency: p.currency,
    items: lines.map((line, i) => ({ ...line.item, categoryName: p.categories.find(c => c.id === line.category).name,
      subtotal: money(line.initial), net: money(final[i].net), tax: money(sum(final[i].taxes)),
      outside: money(line.outside), total: money(final[i].gross + line.outside) })),
    subtotal: money(sum(lines, l => l.initial)), rules: results,
    taxes: p.taxes.map((t, j) => ({ name: t.name, rate: t.rate, amount: money(sum(final, l => l.taxes[j])) })),
    net: money(net), tax: money(tax), outside: money(outside), rounding: money(total - before), total: money(total),
    deposit: money(deposit), retention: money(retention), balance: money(total - deposit - retention) };
}

export function priceDifference(result, value) {
  const digits = digitsFor(result.currency);
  return fixed(decimal(value, digits, 'the comparison total') - decimal(result.total, digits), digits);
}

// A single bundled item is only possible when the receiving app's normal
// calculation will reproduce both amounts, including its own rounding.
export function bundlePrice(result, money, tax, entry) {
  if (!tax || money.currency !== result.currency || digitsFor(result.currency) !== 2 ||
      result.taxes.length > 1 || new Set(result.items.map(i => i.category)).size > 1 ||
      result.outside !== '0.00' || result.rounding !== '0.00' ||
      result.deposit !== '0.00' || result.retention !== '0.00') return;
  const rate = decimal(String(tax.percent), 4, 'the tax rate');
  if (rate !== decimal(result.taxes[0]?.rate ?? '0', 4)) return;
  // Tax shown within the customer total can mean *either* input mode.
  // Ask explicitly in that case. The app removes its usual tax on entry.
  const usual = decimal(String(tax.usual), 4);
  if (money.tax.added || usual === 0n) entry = 'net';
  if (entry !== 'net' && (entry !== 'gross' || rate !== usual)) return;
  const total = decimal(result.total, 2), net = decimal(result.net, 2);
  if (!total || total > 99999999999n || round(total * rate, PERCENT + rate) !== total - net ||
      (entry === 'net' && round(net * (PERCENT + rate), PERCENT) !== total)) return;
  return entry === 'net' ? result.net : result.total;
}
