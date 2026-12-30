import { customerAccess } from '../customer-records/access.mjs';
import { templates } from './templates.mjs';
import { training } from './training.mjs';
import { operations } from './operations.mjs';
const common = ['set-up-shop-phone', 'list-photo-events', 'see-event-coverage', 'mark-photo-needed'];
const camera = [...common, 'add-event-photo'];
const review = [...common, 'review-event-photo', 'dismiss-event-match'];
const library = ['list-photo-profiles', 'read-photo-profile', 'add-photo-profile', 'replace-photo-profile', 'retire-photo-profile', 'enrol-photo-profile',
  'list-photo-staff', 'add-photo-staff', 'edit-photo-staff', 'leave-photo-staff', 'return-photo-staff', 'photo-staff-events'];
const adapter = {
  pack: 'event-photos-matches',
  brings: {
    'shop-app': { name: 'Shop App', publisher: 'recued-workshop', needs: ['install_bulk_pack'] },
    'face-recognition': { name: 'Face Recognition Pack', publisher: 'recued-core', needs: ['install_bulk_pack'] },
    'photo-derive': { name: 'Photo Derive Pack', publisher: 'recued-core', needs: ['install_bulk_pack'] },
    'photo-attribution': { name: 'Photo Attribution', publisher: 'recued-core', needs: ['install_bulk_pack', 'mail_send'] },
  },
};

export default {
  transfer: {
    notes: 'Keep employee numbers and guest IDs as text. Importing a profile does not grant app access, check anyone in or share photos.',
    files: [
      { title: 'Staff directory', role: 'Organiser', screen: 'people',
        steps: 'Open Staff Directory → Sync spreadsheet. Review each employee number, check the results and add headshots when ready.',
        limit: 'A partial list is enough. Only mark a complete list if you want to review departures separately.' },
      { title: 'Guest profiles', role: 'Organiser', screen: 'people',
        steps: 'Choose the event. In People Library choose Spreadsheet + photos. Match IDs and headshots, review duplicates and confirm consent.',
        limit: 'Enable local matching first. Missing or conflicting photos need review. Keep your originals.' },
    ],
  },
  training, templates,
  operations,
  pathWord: 'photos',
  name: 'Event Photos', pack: 'event-photos',
  guide: { directory: { recipes: library, entity: 'profile' }, scan: 'scan-event-photos', mail: 'email-event-photos', mailbox: 'event-photo-mailbox' },
  for: 'A photographer and a team making sure everyone at an event gets a good picture and their own private link.',
  jobs: [
    { id: 'organiser', name: 'Organiser', says: 'Starts events, manages staff profiles, checks people in and shares approved photos. Can also take and review photos.',
      recipes: [...camera, ...library, 'review-event-photo', 'dismiss-event-match', 'start-photo-event', 'close-photo-check-in', 'check-in-person', 'see-event-deliveries', 'change-event-contact', 'share-event-photos'] },
    { id: 'photographer', name: 'Photographer', says: 'Sees who still needs a photo, marks retakes, takes and imports photos.', recipes: camera },
    { id: 'reviewer', name: 'Reviewer', says: 'Checks suggested names, edits captions, flags retakes and approves or holds pictures.', recipes: review },
    { id: 'wall', name: 'Wall screen', as: 'wall', says: 'Shows the check-in count for the newest open event. No guest names or pictures.', recipes: ['count-event-check-ins'] },
  ],
  asks: [{ recipe: 'event-photo-mailbox', saved: { entity: 'sender', id: 'shop' }, fields: ['mailbox'], why: 'Choose a sending mailbox already set up in Recued if you want to email links.' }],
  extras: [
    { recipe: 'scan-event-photos', with: ['save-event-scan'], name: 'Scan for faces', jobs: ['organiser', 'photographer'],
      needs: 'Use the setup guide to install and test local matching on this computer. This switch gives staff permission to scan. Selfies are checked after consent. Sharing always needs your approval.' },
    { recipe: 'email-event-photos', name: 'Email private links', jobs: ['organiser'], also: ['data.mail'],
      needs: 'Choose a sending mailbox in Recued under “Event photo mailbox”. Set a customer address for private links. Each email needs an organiser to review the pictures and press Send.' },
    { recipe: 'read-attribution-roster', name: 'Import Recued roster', jobs: ['organiser'], ...adapter,
      needs: 'Let organisers see active Photo Attribution roster IDs, names and email addresses. Choose the matching headshot folder in the People Library. Each import needs permission.' },
    { recipe: 'match-event-pictures', name: 'Use Photo Attribution suggestions', jobs: ['organiser', 'photographer', 'reviewer'], ...adapter,
      needs: 'For local matching, install face_recognition and libvips on the computer with Recued and the pictures. The owner runs the scan in Recued. Workshop reads suggestions only. Staff choose the recipients.' },
    customerAccess('guest', 'organiser', { name: 'name', email: 'email' },
      ['people'], ['delivery'], 'Only link a guest with permission.',
      'This link does not grant photo access or change consent or the delivery email.'),
  ],
};
