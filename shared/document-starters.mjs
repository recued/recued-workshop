/** Editable starting layouts for Workshop Manager. The samples never contain a real customer. */
const customer = label => ({ id: 'customer', type: 'customer', label, required: true });
const items = { id: 'items', type: 'items', label: 'Items', pricing: '' };
const field = (id, type, label, required = false) => ({ id, type, label, required });
const signature = { id: 'sign', type: 'signature', label: 'Customer signature' };
const terms = { id: 'terms', type: 'note', label: 'Terms', text: 'Please confirm the scope and price before work begins.' };
const starter = (kind, title, description, accent, blocks, style = 'classic') => ({
  description, design: { kind, name: title, title, accent, style, font: 'sans', paper: 'A4',
    brand: {}, footer: '', blocks },
});

export const documentStarters = [
  starter('proposal', 'Quotation', 'Present an itemised price, terms and a date to respond by.', '#22566c',
    [customer('Prepared for'), field('valid', 'date', 'Valid until'), items, terms, signature]),
  starter('invoice', 'Invoice', 'Preview a draft with a billing address, payment date and totals.', '#265c53',
    [customer('Bill to'), field('due', 'date', 'Due date'), items, field('payment', 'long', 'Payment instructions')], 'band'),
  starter('receipt', 'Receipt', 'Design a draft with items, tax and a payment reference.', '#875433',
    [customer('Customer'), items, field('payment', 'short', 'Payment reference')], 'simple'),
  starter('order', 'Work order', 'Record a request, who will carry it out and the agreed scope.', '#374d78',
    [customer('Customer'), field('assigned', 'short', 'Assigned to'), field('work', 'long', 'Work requested', true),
      field('when', 'date', 'Scheduled date'), signature], 'band'),
  starter('report', 'Service report', 'Describe completed work, observations and the next visit.', '#5d487d',
    [customer('Customer'), field('work', 'long', 'Work completed', true), field('notes', 'long', 'Observations'),
      field('next', 'date', 'Next visit'), signature], 'simple'),
  starter('custom', 'Blank document', 'Build a form with your own fields and instructions.', '#315d66', []),
];
