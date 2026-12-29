export const training = {
  title: 'From camera to private gallery',
  advice: 'Check that the photographer and reviewer opened the same event. Look in Review for pending suggestions. Only approved photos appear in the gallery.',
  steps: [
    { role: 'Photographer', jobs: ['photographer', 'organiser'], screen: 'people', title: 'Import a camera batch',
      detail: 'Sam agreed to photo matching for this event. Use the two included pictures as your camera batch.',
      photos: [0, 1], action: 'Import two sample photos', result: '2 photos · 2 suggestions awaiting review' },
    { role: 'Reviewer', jobs: ['reviewer', 'organiser'], screen: 'review', title: 'Check the suggestions',
      detail: 'Sam wants only the close-up portrait. Select it below. Suggestions always need a person to confirm them.',
      photos: [0, 1], options: ['Portrait only', 'Both pictures'], answer: 0, hint: 'Only Sam’s portrait belongs in this gallery.',
      action: 'Approve selection', result: 'Sam · 1 approved · 1 left out' },
    { role: 'Organiser', jobs: ['organiser'], screen: 'delivery', title: 'Prepare the private gallery',
      detail: 'Check the approved portrait and recipient before sharing. This example creates no real link.',
      photos: [0], action: 'Simulate sharing with Sam', result: 'Sam’s private gallery · 1 approved portrait' },
    { role: 'Guest', jobs: [], screen: 'collection', title: 'Open the gallery as Sam',
      detail: 'Only the approved picture is visible. The other shot stays out of the guest view.',
      photos: [0], action: 'Finish gallery check', result: 'Only Sam’s approved portrait was shown' },
  ],
};
