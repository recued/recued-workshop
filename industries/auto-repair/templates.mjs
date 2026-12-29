export const templates = [
  {
    name: 'Independent garage', plan: { preset: 'small', options: [] }, accent: '#345478',
    tasks: [
      ['owner', 'Set the hourly rate and tax used for estimates.'],
      ['front-desk', 'Check the time allowed for each booking service.'],
      ['front-desk', 'Practise recording a driver’s answer at reception.'],
    ],
  },
  {
    name: 'Workshop with several bays', plan: { preset: 'full', options: [] }, accent: '#905025',
    tasks: [
      ['owner', 'Review mechanic access and choose where the work board will be visible.'],
      ['front-desk', 'Agree on a visit to use for the training handoff.'],
      ['mechanic', 'Practise recording an inspection on a paired device.'],
      ['front-desk', 'Check that labour and parts are both included in the quote.'],
    ],
  },
  {
    name: 'Online service bookings', plan: { preset: 'online', options: ['mail'] }, accent: '#136c71',
    tasks: [
      ['owner', 'Confirm opening hours and any days the garage is closed.'],
      ['owner', 'Review the sending mailbox and quotation permissions.'],
      ['front-desk', 'Check the customer page on another phone.'],
      ['front-desk', 'Review the booking and quote wording before the first send.'],
    ],
  },
];
