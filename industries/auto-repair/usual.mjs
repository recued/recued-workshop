/** What the owner's settings are until they say otherwise. The recipes start from these, and the setup page shows them. */
/** What is true of the prices a shop types. It also says how a driver sees them: with the tax in each one, or with the tax added at the end. */
export const PRICES = { inside: 'include tax', shown: 'are before tax, and drivers see them with it', after: 'are before tax, and it is added at the end' };
/** Tax on parts is said only where it is another than on work. */
export const RATES = { hourly_rate: null, currency: 'EUR', tax_name: 'VAT', tax_percent: 21, parts_tax_percent: null, prices: PRICES.inside, valid_days: 14, shop_name: '', shop_phone: '', mailbox: '' };
/** A service nobody has said anything about yet. */
export const NEW_SERVICE = { name: '', help: '', price: null, a_day: null, until: '', price_from: false, asks_first: false, off: false };
export const TIMES = { weekdays: '8:00, 8:30, 9:00, 9:30, 10:00', saturday: '', sunday: '', at_once: 1, a_day: 8, days_before: 1, days_ahead: 30, online: true, confirms: false, note: '' };
/** What the shop's people write to drivers. A line that names something there is none of is left out, so each line makes sense by itself. */
export const MESSAGES = {
  ready: 'Hello {customer}.\nYour car ({car}) is ready to collect.\nIt comes to {total}.\nHere you can see what was done: {link}\n{shop}\n{phone}',
  tomorrow: 'Hello {customer}.\nWe expect your car ({car}) on {when}.\nIf you cannot come, please say so here: {link}\n{shop}\n{phone}',
  quotation: 'Hello {customer}.\nWe wait for your answer before we work on your car ({car}).\nYou can look at the quotation and answer it here: {link}\nIf you have a question, call us: {phone}\n{shop}',
  declined: 'Hello {customer}.\nWhen your car ({car}) was here, you left this for later: {work}.\nShall we do it now? Call us: {phone}\nYou can choose a time here: {book}\nIf you would rather not get messages like this, just tell us.\n{shop}',
  due: 'Hello {customer}.\nThe next service or inspection of your car ({car}) is due: {when}.\nTo bring it in, call us: {phone}\nYou can choose a time here: {book}\nIf you would rather not get messages like this, just tell us.\n{shop}',
  thanks: 'Hello {customer}.\nThank you for bringing your car to us. We hope all is well with it.\nHow was it? A short review helps us and other drivers: {review}\nIf you would rather not get messages like this, just tell us.\n{shop}',
  invoice: 'Hello {customer}.\nHere is the invoice for your car ({car}).\nIt comes to {total}.\nYou can open it here: {link}\n{shop}\n{phone}',
  review: '',
};
