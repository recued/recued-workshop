import { createHash } from 'node:crypto';
import { collection } from '../../app/page/blocks/collection.js';

export const operations = {
  manage: 'start-photo-event', access: ['see-event-coverage'],
  dashboard: [
    { screen: 'people', label: 'Events', action: 'View events', entity: 'occasion', group: 'open',
      metrics: count => [['Accepting check-ins', count(true)]] },
    { screen: 'review', label: 'Photos across all events', action: 'Review photos', entity: 'picture', group: 'state',
      metrics: count => [
        ['Awaiting review', count('new'), 'Choose the event and check suggested names before sharing any photos.', 2],
        ['On hold', count('held'), 'Decide which photos should stay on hold or need another shot.', 4],
        ['Approved', count('approved')],
      ] },
  ],
  camera: { identify: 'set-up-shop-phone', add: 'add-event-photo', scan: 'scan-event-photos', save: 'save-event-scan', read: 'see-event-coverage' },
  sources: {
    people: {
      read: 'see-event-coverage', album: true, tools: { shots: true, load: 'Photographer assignments' }, delivery: 'see-event-deliveries',
      messages: [{ id: 'visit', name: 'Photo appointment', text: 'Hello {item}, please visit the photographer for your picture.' }], label: 'Event', fields: ['Table number', 'Membership ID', 'Photographer'],
      stages: { missing: 'Needs a photo', again: 'Retake', taken: 'Awaiting import', pending: 'Suggested', covered: 'Covered',
        new: 'Awaiting review', approved: 'Approved', held: 'Held' },
      rows: (answer, now, delivery) => {
        const status = delivery && collection(delivery).roster;
        const { people, shots } = collection(answer);
        return [...people.map((p) => ({ id: 'person-' + p.id, title: p.name, guest: true, delivery: status?.get(p.id)?.delivery, closed: p.status === 'covered',
          stage: p.status, detail: p.approved.length + ' approved',
          revision: createHash('sha256').update(JSON.stringify([p.seen, p.marked, p.preview, p.pending.map((photo) => photo.key)])).digest('hex'),
          attention: ({ missing: 'Needs a photo', again: 'Retake', taken: 'Awaiting import', pending: 'Check suggestions' })[p.status] })),
          ...shots.map((s, i) => ({ id: 'photo-' + s.id, title: s.caption || 'Photo ' + (i + 1), stage: s.state, closed: s.state !== 'new',
            revision: s.seen, since: Number(s.updated), attention: s.state === 'new' ? 'Review photo' : '' }))];
      },
      templates: [
        { name: 'Review backlog', stage: 'new', count: 10, message: '{count} photos need review' },
        { name: 'Guest without a photo', stage: 'missing', wait: 30, message: 'Find a photographer for {item}' },
        { name: 'Retake requested', stage: 'again', message: 'Arrange another photo of {item}' },
        { name: 'Missing camera exports', stage: 'taken', wait: 15, message: 'Check camera imports for {item}' },
      ],
    },
  },
  events: {
    'add-event-photo': ['people', 'Photo imported', 'import', 'photo-'], 'review-event-photo': ['people', 'Photo reviewed', 'finished', 'photo-'],
    'mark-photo-needed': ['people', 'Updated shot request', '', 'person-'], 'check-in-person': ['people', 'Checked in', '', 'person-'],
    'enrol-photo-profile': ['people', 'Imported profile', 'import', 'person-'], 'save-event-scan': ['people', 'Saved scan'],
    'share-event-photos': ['people', 'Shared gallery', '', 'person-'], 'email-event-photos': ['people', 'Emailed gallery', '', 'person-'],
  },
};
