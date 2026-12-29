export const training = {
  title: 'Serve your first visitor',
  handover: 'Check numbers being served or set aside, agree who covers each counter and review any shared tablets.',
  practice: {
    'front-desk': { screen: 'give', title: 'Choose the service', detail: 'A visitor needs a different service from the last person. What should you check?',
      options: ['Which line covers the request', 'Which number is the lowest'], answer: 0, hint: 'The service determines the right line.', result: 'Visitor directed to the right line' },
    counter: { screen: 'ticket', title: 'Handle a missed call', detail: 'The next visitor did not come to the counter after you called again. What should you do?',
      options: ['Mark them served', 'Set the number aside'], answer: 1, hint: 'They have not received service yet.', result: 'Number set aside' },
  },
  advice: 'Check that the person selected the correct line and counter. The wall screen shows calls and cannot issue or serve a number.',
  steps: [
    { role: 'Front desk', jobs: ['front-desk'], screen: 'give', title: 'Issue a number',
      detail: 'Sam arrives for General service. Give Sam the first number in this sample line.',
      action: 'Give A-1', result: 'General · A-1 waiting' },
    { role: 'Counter staff', jobs: ['counter', 'front-desk'], screen: 'call', title: 'Call the next visitor',
      detail: 'Counter 1 is open. Choose which number should appear on the wall screen.',
      options: ['A-2', 'A-1'], answer: 1, hint: 'Call the person who arrived first.',
      action: 'Call to Counter 1', result: 'Now calling A-1 · Counter 1' },
    { role: 'Counter staff', jobs: ['counter', 'front-desk'], screen: 'ticket', title: 'Finish serving Sam',
      detail: 'Sam has been served. Choose how to leave the counter ready for the next visitor.',
      options: ['Finish service', 'Return to the line'], answer: 0, hint: 'Return to the line only when someone is still waiting.',
      action: 'Finish A-1', result: 'A-1 · Served · Counter 1 available' },
  ],
};
