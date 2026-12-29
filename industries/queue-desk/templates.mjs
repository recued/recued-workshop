export const templates = [
  {
    name: 'Single reception desk', plan: { preset: 'single', options: [] }, accent: '#236566',
    tasks: [
      ['owner', 'Choose who will cover the desk during breaks.'],
      ['front-desk', 'Practise issuing a number for General.'],
      ['counter', 'Call the sample number and finish service.'],
    ],
  },
  {
    name: 'Shared line with several counters', plan: { preset: 'multiple', options: ['wall'] }, accent: '#285e95',
    tasks: [
      ['owner', 'Label each counter and review access for its operator.'],
      ['front-desk', 'Check that the wall display is readable from the waiting area.'],
      ['counter', 'Agree when to recall an absent visitor.'],
    ],
  },
  {
    name: 'Multi-service centre', plan: { preset: 'services', options: ['wall'] }, accent: '#68548e',
    tasks: [
      ['owner', 'Choose a distinct letter for each service line.'],
      ['front-desk', 'Check which line to use for each visitor request.'],
      ['counter', 'Confirm which services this counter handles.'],
      ['front-desk', 'Check that calls show the correct number and counter on the wall.'],
    ],
  },
];
