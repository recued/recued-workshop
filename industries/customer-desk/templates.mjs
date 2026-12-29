export const templates = [
  {
    name: 'Independent consultant', plan: { preset: 'personal', options: [] }, accent: '#50539a',
    tasks: [
      ['manager', 'Choose how to group new and returning clients.'],
      ['manager', 'Preview a contact file and review any fields that will be skipped.'],
      ['manager', 'Check the time of a follow-up reminder on your phone.'],
    ],
  },
  {
    name: 'Sales team', plan: { preset: 'sales', options: [] }, accent: '#285a91',
    tasks: [
      ['manager', 'Agree on the stages between an enquiry and a decision.'],
      ['office', 'Review who owns each open opportunity.'],
      ['office', 'Check the next follow-up date for each active customer.'],
    ],
  },
  {
    name: 'Field service team', plan: { preset: 'service', options: [] }, accent: '#0a6a54',
    tasks: [
      ['manager', 'Review access for dispatchers and service workers.'],
      ['office', 'Practise assigning a visit with an address and a due time.'],
      ['field', 'Confirm that My work opens on a paired phone away from the office.'],
      ['office', 'Agree how workers report completed jobs and follow-up visits.'],
    ],
  },
];
