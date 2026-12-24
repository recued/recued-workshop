/** The shop's own messages to customers, with everything filled in. */
import { isDay, isDayTime } from './format.js';

const NAME = /\{(\w+)\}/g;
export const namesIn = (text) => [...String(text ?? '').matchAll(NAME)].map(([, name]) => name);

/** A line that names something there is nothing for is left out as a whole, so "Call us: " never goes out with nothing after it. A name nobody
 *  knows stays as it was typed, so whoever reads the message before it goes out sees that. */
export const fill = (text, values) => {
  const known = (name) => Object.hasOwn(values, name), nothing = (name) => known(name) && String(values[name] ?? '').trim() === '';
  return String(text ?? '').split('\n').filter((line) => !namesIn(line).some(nothing)).join('\n').replace(NAME, (all, name) => (known(name) ? String(values[name]) : all)).trim();
};

/** A value as a customer reads it: the whole day, for "tomorrow" is wrong once they read it, and an amount with its currency. */
export const readable = (fmt, currency) => (value) => (isDay(value) ? fmt.date(value) : isDayTime(value) ? fmt.at(value) : /^-?\d+\.\d{4}$/.test(value) ? fmt.money(value, currency) : value);

/** The message to one customer. `thing` is what the recipe answered; `links` is what only the app knows: the customer's own page, and the one where
 *  anybody books, which is left out while customers do not book by themselves. */
export const textFor = (thing, { fmt, shop, links }) => {
  const read = readable(fmt, thing.money?.currency), values = Object.fromEntries(Object.entries(thing.values ?? {}).map(([name, value]) => [name, read(value)]));
  return fill(thing.text, { ...values, shop, link: links.link, book: thing.books === false ? '' : links.book });
};
