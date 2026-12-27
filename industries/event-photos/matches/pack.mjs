/** The owner runs Photo Attribution on two folders prepared for this event. File names are opaque
 *  Workshop ids. Never match by display name or import people from the owner's general address book. */
import { PUBLISHER, RECUED, SHOP, fresh, notGone, object, orElse, pack, recipe, staffOnly, sure } from '../../../shared/parts.mjs';

const SLUG = 'event-photos-matches', HOME = `${PUBLISHER}.event-photos`, CORE = `${RECUED}.photo-attribution`;
const rows = (id, source, filters, more = {}) => sure({ ...fresh(id, `${source}.search`, { filters, limit: 200 }, more), pages: 'all' },
  `{{step.${id}.next_cursor}} is_not_empty`, 'Too many results to show all the matches. Check the scan in Recued.');
const map = (id, array, expression) => ({ id, transform: 'map', array, expression });
const inside = (value) => ({ op: 'in', value });
const scope = { album: '{{config.album}}' };
export const recipes = [recipe({
  id: 'match-event-pictures', pack: SLUG, name: 'See suggestions for an event', tags: ['staff', 'shop', 'event', 'photos'], chat_exposed: false, depends_on: [HOME, SHOP, CORE],
  description: 'Only for staff in the shop app. Read Photo Attribution suggestions for pictures in this event folder and people who agreed here. No match sends or approves a photo.',
  variables: { album: { type: 'string', label: 'Event id' } },
  steps: [staffOnly('Run Scan an event folder in Recued.'), ...notGone,
    sure(fresh('event', `${HOME}.occasion.get`, { id: '{{config.album}}' }), '{{step.event.record.source}} is_empty', 'Choose an event first.'),
    rows('people', `${HOME}.attendee`, { ...scope, active: true }), { id: 'ids', transform: 'pluck', array: '{{step.people.records}}', field: 'id' },
    rows('files', `${HOME}.picture`, scope), map('names', '{{step.files.records}}', '{{item.id}}.jpg'),
    rows('scan', `${CORE}.photo`, { event_key: '{{step.event.record.source}}' }),
    { id: 'mine', transform: 'filter', array: '{{step.scan.records}}', conditions: [{ field: 'filename', operator: 'in', value: '{{step.names}}' }, { field: 'status', operator: 'not_equal', value: 'skipped' }] },
    map('photos', '{{step.mine}}', { ref: 'photo/{{item.id}}', file: '{{item.filename}}', caption: '{{item.sentence}}', at: '{{item.scanned_at}}' }),
    { id: 'refs', transform: 'pluck', array: '{{step.photos}}', field: 'ref' },
    rows('profiles', `${CORE}.face_profile`, { roster_key: inside('{{step.ids}}'), status: 'active' }, { skip_when: '{{step.ids}} is_empty' }),
    orElse('found', '{{step.profiles.records}}', []), map('keys', '{{step.found}}', { ref: 'face_profile/{{item.id}}', person: '{{item.roster_key}}' }),
    rows('pairs', `${CORE}.attributed_result`, { photo_ref: inside('{{step.refs}}'), status: 'pending' }, { skip_when: '{{step.refs}} is_empty' }),
    orElse('links', '{{step.pairs.records}}', []),
    { id: 'joined', transform: 'enrich_by', array: '{{step.links}}', with: '{{step.keys}}', key: 'profile_ref', with_key: 'ref', fields: { person: 'person' } },
    { id: 'known', transform: 'filter', array: '{{step.joined}}', field: 'person', operator: 'is_not_empty' },
    map('matches', '{{step.known}}', { ref: '{{item.photo_ref}}', person: '{{item.person}}' }),
    object('answer', { photos: '{{step.photos}}', matches: '{{step.matches}}' })],
  output: [{ type: 'json', source: 'step.answer' }],
})];
export const manifest = pack({
  slug: SLUG, name: 'Event Photos matches', version: 1, tags: ['shop', 'event', 'photography', 'workflow'],
  description: 'Use Event Photos matches in Recued with Photo Attribution. Staff in the shop app can see candidate names and captions from the owner’s local scan. Every picture still needs a person to review it before it can be shared.',
  dependencies: ['event-photos', 'shop-app', 'face-recognition', 'photo-derive', 'photo-attribution'].map((slug) => ({ type: 'pack', slug, min_version: 1 })),
  recipes,
});
