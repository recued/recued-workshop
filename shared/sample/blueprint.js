/** An allowlisted, portable form definition. A filled answer never belongs here. */
export const routes = { direct: 'Record immediately', review: 'Review before completing', follow: 'Follow up the next day' };
const check = ok => { if (!ok) throw new Error('Check each name, the workflow and the price. Give the two questions different names.'); };
export const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  keys.length === Object.keys(value).length && keys.every(key => Object.hasOwn(value, key));
export function blueprint(input) {
  check(exact(input, ['term', 'name', 'service', 'price', 'question', 'workflow']));
  const out = {};
  for (const [key, limit] of Object.entries({ term: 36, name: 50, service: 60, question: 70 })) {
    const value = input[key];
    check(typeof value === 'string' && value.trim() && value.length <= limit && !/[\p{Cc}\p{Bidi_Control}]/u.test(value));
    out[key] = value.trim();
  }
  check(typeof input.workflow === 'string' && Object.hasOwn(routes, input.workflow) &&
    out.term.toLowerCase() !== out.question.toLowerCase() &&
    typeof input.price === 'string' && /^(0|[1-9]\d{0,6})(\.\d{1,2})?$/.test(input.price));
  const [units, fraction = ''] = input.price.split('.');
  return { ...out, price: units + '.' + fraction.padEnd(2, '0'), workflow: input.workflow };
}

export function asStarter(input) {
  const f = blueprint(input);
  return {
    description: 'From your demo · Review the reference price and instructions. Access and automation are separate.',
    design: { kind: 'custom', name: f.name, title: f.name, accent: '#136555', style: 'band', font: 'sans', paper: 'A4',
      brand: {}, footer: '', blocks: [
        { id: 'person', type: 'customer', label: f.term, required: true },
        { id: 'service', type: 'note', label: 'Service', text: f.service + ' · Reference price CAD ' + f.price },
        { id: 'request', type: 'long', label: f.question, required: true },
        { id: 'process', type: 'note', label: 'Next step', text: routes[f.workflow] },
      ] },
  };
}
