/** Money, numbers and days, as the person's own language writes them. */
const DAY = 86_400_000;
/** A day without a time ("2026-12-24") is that day everywhere, so it is never read as a moment. */
export const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
/** A day and a time of the shop's, "2026-12-28 08:30". It reads the same wherever the phone is, so it is no moment either. */
export const isDayTime = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(value);
export const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const daysFrom = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

export const makeFormat = (say) => {
  const lang = say('lang') || undefined, decimal = decimalOf(lang);
  const number = (value) => { const n = Number(value); return value === null || value === undefined || value === '' || Number.isNaN(n) ? '' : new Intl.NumberFormat(lang, { maximumFractionDigits: 4 }).format(n); };
  const time = (ms) => new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(new Date(ms));
  const day = (value) => {
    if (!value) return '';
    const iso = isDay(value) ? value : today(new Date(value)), away = daysFrom(today(), iso);
    if (away === 0) return say('today'); if (away === 1) return say('tomorrow'); if (away === -1) return say('yesterday');
    return new Intl.DateTimeFormat(lang, { weekday: Math.abs(away) < 7 ? 'short' : undefined, day: 'numeric', month: 'short', year: Math.abs(away) > 300 ? 'numeric' : undefined, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  };
  const written = (iso, options) => new Intl.DateTimeFormat(lang, { ...options, timeZone: 'UTC' }).format(new Date(iso));
  const formats = {
    lang, decimal, number, time, day,
    weekday: (value) => written(`${value}T00:00:00Z`, { weekday: 'short' }),
    date: (value, short = false) => written(`${value}T00:00:00Z`, short ? { day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' }),
    clock: (value) => written(`1970-01-01T${value}:00Z`, { hour: 'numeric', minute: '2-digit' }),
    at: (value) => { const [day, time] = String(value ?? '').split(' '); return [day && formats.date(day), time && formats.clock(time)].filter(Boolean).join(', '); },
    /** A number as it would be typed. */
    plain: (value) => { const n = Number(value); return value === null || value === undefined || value === '' || Number.isNaN(n) ? '' : String(n).replace('.', decimal); },
    /** An amount of money the same way, with both digits of its cents where it has any. */
    amount: (value) => formats.plain(value).replace(/[.,]\d$/, (tenths) => `${tenths}0`),
    money: (value, currency) => { const n = Number(value); if (value === null || value === undefined || value === '' || Number.isNaN(n)) return ''; try { return new Intl.NumberFormat(lang, { style: 'currency', currency: currency || 'EUR' }).format(n); } catch { return `${n.toFixed(2)} ${currency}`; } },
    percent: (value) => new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 4 }).format(Number(value) / 100),
    /** The time today, and the day with it before that. */
    moment: (ms) => (today(new Date(Number(ms))) === today() ? time(Number(ms)) : `${day(Number(ms))} ${time(Number(ms))}`),
    /** When something happened. What says "just now" is written again as time goes by. */
    when: (ms) => (!ms ? '' : Date.now() - Number(ms) < 60_000 ? say('just_now') : formats.moment(ms)),
    elapsed: (ms) => {
      const minutes = Math.max(0, Math.floor((Date.now() - Number(ms)) / 60_000));
      return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
    },
    since: (ms) => (Date.now() - Number(ms) < 60_000 ? say('just_now') : say('came', { time: formats.when(ms) })),
    isLate: (value) => isDay(value) && daysFrom(today(), value) < 0,
  };
  return formats;
};

/** Amounts are added in hundredths, never as binary numbers. */
export const cents = (value) => Math.round(Number(value ?? 0) * 100);
export const fromCents = (amount) => (amount / 100).toFixed(2);
/** What some lines come to. A shop shows tax in one of two ways: inside every price, or added at the end (`tax.added`). A line's `total` always has it. */
export const makeSums = ({ say, fmt, currency, tax }) => {
  const sum = (lines, field) => lines.reduce((all, line) => all + cents(line[field]), 0), money = (amount) => fmt.money(fromCents(amount), currency), added = tax?.added === true;
  return {
    total: (lines) => fromCents(sum(lines, 'total')),
    /** What is written next to one line. */
    amount: (line) => money(cents(line.total) - (added ? cents(line.tax) : 0)),
    /** What comes above the total, as names with amounts. Without tax there is nothing to say of it. */
    above: (lines) => { const of = sum(lines, 'tax'); return added && of > 0 ? [[say('before_tax'), money(sum(lines, 'total') - of)], [tax.name, money(of)]] : []; },
    /** What comes below it. */
    below: (lines) => { const of = sum(lines, 'tax'); return !added && of > 0 ? say('tax_within', { amount: money(of), tax: tax?.name ?? '' }) : ''; },
  };
};
/** Which taxes something has, each with the field that sets it. There are none to speak of before the shop has said what its tax is. */
export const taxesOf = (money) => (money?.taxes ?? []).filter((one) => one.percent !== null && one.percent !== undefined);
/** What is said of something that has another tax than the shop's usual. Where there are several, `nameOf` a field names each one that is another. */
export const ownTax = ({ say, fmt }, money, nameOf) => {
  const taxes = taxesOf(money), others = taxes.filter((one) => Number(one.percent) !== Number(one.usual)), said = (one) => say('tax_instead', { percent: fmt.percent(one.percent), usual: fmt.percent(one.usual) });
  return others.length > 0 ? say('tax_own', { tax: money.tax?.name ?? '', taxes: others.map((one) => (taxes.length > 1 ? `${nameOf(one.field)} ${said(one)}` : said(one))).join(', ') }) : '';
};
/** What something that can be booked costs, or nothing where that is not known. `plus` is the tax that comes on top. */
export const costOf = ({ say, fmt }, { price, price_from }, currency, plus) => { const amount = fmt.money(price, currency); return amount && [price_from ? say('price_from', { price: amount }) : amount, plus && say('price_plus', { tax: plus })].filter(Boolean).join(' '); };
/** What this language writes between a number and its fraction. */
export const decimalOf = (lang) => new Intl.NumberFormat(lang || undefined).formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';
/** A number as a person types it, in their own way or the other: "12,5", "12.5", "1.250,50 €". `null` for nothing typed,
 *  `undefined` for what is no number. With both marks in it, the last one starts the fraction, whatever the language. Only
 *  "1.250" and "1,250" need the language to tell what is meant. */
export const typedNumber = (text, decimal = '.') => {
  const clean = String(text ?? '').replace(/[\s€$£%]/g, '');
  if (clean === '') return null;
  const [dot, comma] = [clean.lastIndexOf('.'), clean.lastIndexOf(',')];
  const mark = dot >= 0 && comma >= 0 ? (dot > comma ? '.' : ',') : decimal, other = mark === ',' ? '.' : ',';
  const point = clean.includes(mark) ? clean.replaceAll(other, '').replace(mark, '.') : new RegExp(`^-?\\d{1,3}(\\${other}\\d{3})+$`).test(clean) ? clean.replaceAll(other, '') : clean.replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(point) ? Number(point) : undefined;
};
