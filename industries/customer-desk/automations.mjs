/** A kit supplies examples and the names of the recipes its register uses.
 * These templates are suggestions. Nothing runs until a manager enables a rule. */
const template = (group, name, kind, stage, wait, message, options = {}) =>
  ({ group, name, kind, stage, wait, message, ...options });
const personal = 'Personal Contact Log', sales = 'Sales Office', service = 'Home Services';
const check = (field, value, op = 'is') => ({ field, op, value });
export const automations = {
  recipes: { identify: 'set-up-shop-phone', read: 'read-customer-desk', create: 'add-desk-entry',
    note: 'note-desk-entry', manage: 'set-desk-fields' },
  templates: [
    template(personal, 'Welcome a new contact', 'contact', '', 1, 'Welcome {customer} and ask how we can help'),
    template(personal, 'Return a promised call', 'log', '', 0, 'Call {customer} about {subject}', { clock: 'bell' }),
    template(personal, 'Check an unanswered message', 'log', '', 2, 'Check for a reply from {customer}', { conditions: [check('awaiting', 'yes')] }),
    template(personal, 'Reconnect after 90 days', 'contact', '', 90, 'Check in with {customer}', { clock: 'last', unit: 'days' }),
    template(personal, 'Review overdue callbacks', 'reminder', 'Open', 1, 'Review missed callback for {customer}', { clock: 'bell', owner: 'manager' }),
    template(sales, 'Respond to a new enquiry', 'sale', 'Enquiry', 2, 'Follow up on {subject}', { owner: 'assigned', unit: 'hours' }),
    template(sales, 'Follow up a quotation', 'sale', 'Quoted', 3, 'Ask {customer} about {subject}', { escalate: 2 }),
    template(sales, 'Review a high-value offer', 'sale', 'Quoted', 0, 'Manager review of {subject}', { owner: 'manager', conditions: [check('amount', '10000', 'gte')] }),
    template(sales, 'Hand a won sale to service', 'sale', 'Won', 0, 'Plan first visit for {customer}', { action: 'job', review: true }),
    template(sales, 'Learn from a lost sale', 'sale', 'Lost', 5, 'Review the decision on {subject}'),
    template(service, 'Assign pending work', 'job', 'Pending', 1, 'Assign {subject}', { conditions: [check('assignee', '', 'empty')], owner: 'manager' }),
    template(service, 'Prepare for tomorrow’s visit', 'job', 'Scheduled', -1, 'Check instructions for {subject}', { clock: 'when', action: 'note' }),
    template(service, 'Chase missing parts', 'job', 'Waiting for parts', 2, 'Check parts availability for {subject}', { action: 'note', escalate: 1 }),
    template(service, 'Check an unsigned visit', 'job', 'Completed', 0, 'Review acceptance for {subject}', { conditions: [check('signed', 'no')] }),
    template(service, 'Arrange six-month maintenance', 'job', 'Completed', 6, 'Maintenance visit for {customer}', { unit: 'months', action: 'job', owner: 'assigned', review: true }),
  ],
};
