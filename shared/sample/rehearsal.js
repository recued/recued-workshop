import { blueprint, exact, routes } from './blueprint.js';
import { breakdown, menuDetails, priceService, serviceMenu } from './menu.js';
import { trades } from './scenarios.js';

// A guest gets one selected service and a blank form. Never take a filled
// request, a whole menu or a client-computed total into the room.
export function rehearsalChoice(style, id, trade, index) {
  const plan = trades.find(t => t.id === id && (!trade || t.key === trade));
  const form = style.form ?? { term: plan.term, name: 'Service request', question: 'What do you need?',
    service: plan.service, price: plan.price, workflow: 'direct' };
  const item = style.menu?.services[index];
  const menu = item ? { ...style.menu, services: [item] } : null;
  return { business: style.name, form: blueprint(item ? { ...form, service: item.name, price: item.price } : form), menu };
}
export function rehearsalDetails(input, calculate) {
  const fail = () => { throw new Error('Review the practice settings.'); };
  if (!exact(input, ['business', 'form', 'menu']) || typeof input.business !== 'string' ||
    !input.business.trim() || input.business.length > 60 || /[\p{Cc}\p{Bidi_Control}]/u.test(input.business)) fail();
  const f = blueprint(input.form);
  let price = 'CAD ' + f.price;
  if (input.menu !== null) {
    const menu = serviceMenu(input.menu), [item] = menu.services;
    if (menu.services.length !== 1 || f.service !== item.name || f.price !== item.price) fail();
    price = menuDetails(menu) + ' · ' + breakdown(priceService(calculate, menu, 0));
  }
  return { business: input.business.trim(), title: f.name + ' · ' + f.term + ' Morgan Lee',
    summary: f.service + ' · ' + price + ' · ' + routes[f.workflow], question: f.question, workflow: f.workflow };
}
