// Guidance for the first real task. The staff app owns all record changes.
const guides = {
  'customer-desk': ['Log a conversation',
    'Search Contacts for the person first. Add a contact only if needed. Open their history, log a real conversation and save once.',
    'Reopen the timeline. Check the person, date, notes and any promised follow-up.', ['add-desk-entry']],
  'auto-repair': ['Take a booking',
    'Check the diary for an existing visit. Use Book a car in to enter the driver, vehicle and agreed time. Check the day before saving.',
    'Find the booking in the diary and check the plate and time with the driver.', ['book-car']],
  'event-photos': ['Check in a participant',
    'Select the right event. Confirm the person’s identity and permission. Check them in once. Keep their photos private.',
    'Check the event roster and consent status before taking or sharing any photos.', ['check-in-person']],
  'queue-desk': ['Serve the first visitor',
    'Check the open line and counter. Give a waiting visitor a number, call it when ready and finish after serving them.',
    'Check the number has left the waiting list and the counter is free.', ['finish-queue-number']],
  'marketing-desk': ['Review a shared campaign',
    'Ask the owner to share a campaign in Recued. Open Morning review, compare one group and read the original source.',
    'Check the campaign and lead. Readers can stop here. A decision requires separate permission. Check approval status before retrying.', []],
};
export function launchGuide(id) {
  if (!Object.hasOwn(guides, id)) return;
  const [title, work, verify, events] = guides[id];
  return { title, work, verify, events };
}
