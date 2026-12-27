/** An album belongs to one event. A suggested face never grants access. Only a reviewer can put someone
 *  on a photo, and only the organiser can release a particular set of approved revisions to that person. */
import { readFileSync } from 'node:fs';
import { ANSWER, BY, PUBLISHER, SHOP, canary, either, entity, fresh, guard, logged, notGone, object, operation, orElse, pack, pageOnly, person, recipe, refuse, staffOnly, sure, text } from '../../shared/parts.mjs';

const SLUG = 'event-photos', VERSION = 2, HOME = `${PUBLISHER}.${SLUG}`;
const op = (name) => `${HOME}.${name}`;
const staff = [staffOnly('Open Event Photos with your own key.'), ...person];
const looks = [staff[0], ...notGone];
const string = (label, optional = false) => ({ type: 'string', label, ...(optional ? { default: '' } : {}) });
const album = string('Event id'), id = string('Record id'), tap = string('This tap'), link = string('Link fingerprint');
const edit = { album, id, tap, seen: { type: 'number', label: 'Version on the screen' } };
const now = { id: 'now', transform: 'date_add', date: 'now', amount: 0, unit: 'seconds' };
const pk = ['id', 'pk', 'pii:external_id'], by = [['changed_by', 's8', 'pii:name'], ['changed_by_id', 's9', 'optional', 'pii:external_id'], ['last_tap', 's10', 'pii:external_id']];
const entities = {
  profile: entity('profile', [pk, ['code', 's1', 'optional', 'pii:external_id'], ['name', 's2', 'optional', 'pii:name'], ['email', 's3', 'optional', 'pii:email'],
    ['photo', 's4', 'optional', 'pii:external_id'], ['digest', 's5', 'optional', 'pii:external_id'], ['active', 'b1'], ['consented', 'dt1'],
    ['department', 's6', 'optional', 'pii:content'], ['branch', 's7', 'optional', 'pii:content'],
    ['staff_since', 'dt2', 'optional'], ['left_on', 'dt3', 'optional'], ...by]),
  occasion: entity('occasion', [pk, ['title', 's1', 'pii:content'], ['invite', 's2', 'pii:external_id'], ['open', 'b1'], ['source', 't1', 'pii:content'],
    ['scan', 't2', 'optional', 'pii:content'], ['scanned', 'dt1', 'optional'], ...by]),
  attendee: entity('attendee', [pk, ['album', 's1', 'pii:external_id'], ['name', 's2', 'pii:name'], ['email', 's3', 'optional', 'pii:email'], ['reference', 'b1'], ['active', 'b2'], ['consented', 'dt1'],
    ['notice', 's4', 'optional', 'pii:content'], ['marked', 'dt3', 'optional'], ['share', 's5', 'optional', 'pii:external_id'], ['release', 's6', 'optional', 'pii:external_id'], ['selection', 't1', 'optional', 'pii:content'], ['sent', 'dt2', 'optional'], ['attempting', 'b3', 'optional'], ...by]),
  picture: entity('picture', [pk, ['album', 's1', 'pii:external_id'], ['suggestion', 's2', 'optional', 'pii:external_id'], ['state', 's3'], ['fingerprint', 's4', 'pii:external_id'],
    ['recipients', 't1', 'optional', 'pii:content'], ['caption', 't2', 'optional', 'pii:content'], ['dismissed', 's5', 'optional', 'pii:external_id'], ...by]),
  sender: entity('sender', [pk, ['mailbox', 's1']]),
};
const operations = Object.keys(entities).flatMap((kind) => [
  operation(SLUG, `${kind}.get`, `Read one ${kind} by its id.`),
  operation(SLUG, `${kind}.create`, `Keep a new ${kind} in Event Photos.`),
  operation(SLUG, `${kind}.update`, `Change one ${kind} only if the version on the screen is still current.`),
  ...(kind === 'sender' ? [] : [operation(SLUG, `${kind}.search`, `Find the ${kind} records for one event or one link.`, {
    filter_fields: { profile: ['active', 'digest'], occasion: ['invite', 'open'], attendee: ['album', 'share', 'active'], picture: ['album', 'state'] }[kind], sort_fields: ['_record.created_at'],
  })]),
]);
const get = (step, kind, key) => fresh(step, op(`${kind}.get`), { id: key });
const allRows = (step, kind, filters) => sure({ ...fresh(step, op(`${kind}.search`), { filters, sort: '_record.created_at', limit: 200 }), pages: 'all' },
  `{{step.${step}.next_cursor}} is_not_empty`, 'There are too many records to show a complete list. Ask the organiser to start a new event.');
const map = (id, array, expression) => ({ id, transform: 'map', array, expression });
const answer = (value) => object('answer', value);
// A changed write pins the current records version. Keep unchanged reads on their original revision.
const revised = new Set(['event-photos-layout', 'add-photo-profile', 'list-photo-profiles', 'read-photo-profile', 'enrol-photo-profile']);
const define = (id, name, description, variables, steps, more = {}) => recipe({ id, name, description, variables, steps,
  version: revised.has(id) || steps.some((step) => step.args?.expected_version) ? VERSION : 1, pack: SLUG, depends_on: [HOME, SHOP], chat_exposed: false, tags: ['shop', 'event', 'photos'], output: ANSWER, ...more });
const event = sure(get('event', 'occasion', '{{config.album}}'), '{{step.event.record}} is_null', 'Choose an event first.');
const open = guard('open', '{{step.event.record.open}} not_equal true', 'Check-in has closed for this event.');
const needed = (field, message) => guard(`needs_${field}`, `{{config.${field}}} is_empty`, message);
const touch = (kind, what, step = 'saved') => logged({ key: `${SLUG}-${kind}-{{step.${step}.record.id}}-r{{step.${step}.record._record.revision}}`, from: `step.${step}.record`,
  industry: SLUG, thing: `{{step.${step}.record.id}}`, title: 'Event Photos', what });
const who = { ...BY, last_tap: '{{config.tap}}' };
const create = (kind, values) => ({ id: 'saved', op: op(`${kind}.create`), args: { id: '{{config.tap}}', values: { ...who, ...values } } });
const current = (kind) => [
  sure(get('before', kind, '{{config.id}}'), '{{step.before.record}} is_null', 'This item is no longer here.'),
  guard('same_event', `{{step.before.record.${kind === 'occasion' ? 'id' : 'album'}}} not_equal {{config.album}}`, 'This item belongs to another event.'),
  needed('tap', 'Try that again with a new tap.'),
  object('repeated', { done: true, id: '{{config.id}}', already: true }, { skip_when: '{{step.before.record.last_tap}} not_equal {{config.tap}}', stop_when: '{{step.before.record.last_tap}} equal {{config.tap}}' }),
  guard('revision', '{{step.before.record._record.revision}} not_equal {{config.seen}}', 'Somebody changed this. Refresh and check the new version first.'),
  ...(kind === 'attendee' ? [guard('active', '{{step.before.record.active}} not_equal true', 'This person has withdrawn.')] : []),
];
const change = (kind, set, what, unset = [], more = {}, revision = '{{config.seen}}') => [
  { id: 'saved', op: op(`${kind}.update`), args: { id: '{{config.id}}', expected_version: VERSION, expected_revision: revision, set: { ...set, ...who }, ...(unset.length ? { unset } : {}) } },
  touch(kind, what), answer({ done: true, id: '{{config.id}}', say: what, ...more }),
];
const changed = { output: [{ type: 'json', source: 'step.repeated' }, ...ANSWER] };
const done = answer({ done: true, id: '{{step.saved.record.id}}' });

// A library profile is never itself an attendee. Each event gets a separate
// check-in, contact and picture. Replacing a profile cannot redirect a delivery.
const profileFields = { id: '{{item.id}}', code: '{{item.code}}', name: '{{item.name}}', email: '{{item.email}}', photo: '{{item.photo}}', digest: '{{item.digest}}',
  seen: '{{item._record.revision}}', department: '{{item.department}}', branch: '{{item.branch}}', since: '{{item.staff_since}}', left: '{{item.left_on}}', checked: '{{item.consented}}' };
const library = define('list-photo-profiles', 'Open the People Library', 'Only for organisers. See reusable profiles and which guests have already joined or withdrawn from this event. This does not check anyone in.',
  { album }, [...staff, event, allRows('library', 'profile', { active: true }), allRows('joined', 'attendee', { album: '{{config.album}}' }),
    { id: 'available', transform: 'filter', array: '{{step.library.records}}', field: 'left_on', operator: 'is_empty' },
    map('profiles', '{{step.available}}', profileFields),
    map('guests', '{{step.joined.records}}', { id: '{{item.id}}', active: '{{item.active}}' }),
    allRows('retired', 'profile', { active: false }),
    { id: 'removed', transform: 'pluck', array: '{{step.retired.records}}', field: 'id' },
    answer({ profiles: '{{step.profiles}}', guests: '{{step.guests}}', removed: '{{step.removed}}', open: '{{step.event.record.open}}' })]);
const profile = get('before', 'profile', '{{config.id}}');
const inspect = define('read-photo-profile', 'Check a photo profile', 'Only for organisers. Check the current picture and revision before opening, replacing or using a library reference.',
  { album: string('Event id', true), id, guest: string('Event guest id', true) }, [...staff, { ...event, skip_when: '{{config.album}} is_empty' },
    profile, { ...get('guest', 'attendee', '{{config.guest}}'), skip_when: '{{config.guest}} is_empty' },
    answer({ open: '{{step.event.record.open}}', active: '{{step.before.record.active}}', photo: '{{step.before.record.photo}}', digest: '{{step.before.record.digest}}',
      code: '{{step.before.record.code}}', since: '{{step.before.record.staff_since}}', left: '{{step.before.record.left_on}}',
      seen: '{{step.before.record._record.revision}}', joined: '{{step.guest.record.id}}' })]);
const permission = { type: 'boolean', label: 'Permission confirmed' };
const allowed = guard('permission', '{{config.consent}} not_equal true', 'Confirm permission for this use first.');
const profileEdit = { id, tap, seen: edit.seen, consent: permission };
// Both creation routes use zero for a new entry. Never treat a request carrying an existing revision as a new profile.
const creating = guard('new_profile', '{{config.seen}} not_equal 0', 'This request was for an existing profile. Refresh the list first.');
const existing = [profile, guard('available', '{{step.before.record.active}} not_equal true', 'This profile is no longer available.'),
  guard('revision', '{{step.before.record._record.revision}} not_equal {{config.seen}}', 'This profile changed. Reopen the library to review it.')];
const currentStaff = guard('still_here', '{{step.before.record.left_on}} is_not_empty', 'This employee has left. Reactivate them in Staff Directory first.');
const saveProfile = (update) => define(update ? 'replace-photo-profile' : 'add-photo-profile', update ? 'Replace a profile photo' : 'Keep a profile photo',
  'Only for organisers. Keep a checked picture and contact for future events with permission. Each event still needs a separate agreement.',
  { ...profileEdit, code: string('Member ID'), name: string('Name'), email: string('Email', true), photo: string('Picture id'), digest: string('Fingerprint') },
  [...staff, allowed, needed('id', 'Choose a profile.'), needed('name', 'Enter a name.'), needed('code', 'Enter a member ID.'), needed('photo', 'Select a headshot.'), needed('digest', 'Check this headshot first.'),
    ...(update ? [...existing, currentStaff, guard('same_code', '{{step.before.record.code}} not_equal {{config.code}}', 'Use the original member ID.')]
      : [creating, profile, guard('new_id', '{{step.before.record}} is_not_null', 'This ID is already in use or has been withdrawn. Check the library.')]),
    fresh('same', op('profile.search'), { filters: { active: true, digest: '{{config.digest}}' }, limit: 1 }),
    refuse('duplicate', 'Another profile already uses this photo.', '{{step.same.records.0.id}} is_not_empty', '{{step.same.records.0.id}} not_equal {{config.id}}'),
    now, object('details', { ...who, code: '{{config.code}}', name: '{{config.name}}', email: '{{config.email}}', photo: '{{config.photo}}', digest: '{{config.digest}}', active: true, consented: '{{step.now}}' }),
    update ? { id: 'saved', op: op('profile.update'), args: { id: '{{config.id}}', expected_version: VERSION, expected_revision: '{{config.seen}}', set: '{{step.details}}' } }
      : { id: 'saved', op: op('profile.create'), args: { id: '{{config.id}}', values: '{{step.details}}' } },
    touch('profile', update ? 'Replaced a profile photo' : 'Added a profile to the library'), done]);
const retire = define('retire-photo-profile', 'Remove a library profile', 'Only for organisers. Stop future use of this profile and remove its library photo and contact. Event copies have their own withdrawal.',
  profileEdit, [...staff, allowed, ...existing, ...change('profile', { active: false }, 'Removed a library profile', ['code', 'name', 'email', 'photo', 'digest', 'department', 'branch', 'staff_since', 'left_on'])]);
const enrol = define('enrol-photo-profile', 'Check in from the library', 'Only for organisers. With permission for this event, copy one current profile into its guest list. Never reopen a withdrawn check-in or approve any pictures.',
  { ...profileEdit, album }, [...staff, allowed, ...existing, currentStaff,
    guard('portrait', '{{step.before.record.photo}} is_empty', 'Add a checked headshot before check-in.'), event, open, needed('tap', 'Choose a check-in id.'),
    sure(get('prior', 'attendee', '{{config.tap}}'), '{{step.prior.record}} is_not_null', 'This person has already joined or withdrawn. Refresh the event.'),
    now, create('attendee', { album: '{{config.album}}', name: '{{step.before.record.name}}', email: '{{step.before.record.email}}', active: true, reference: true, consented: '{{step.now}}' }),
    touch('attendee', 'Checked in from the library'), done]);

// A staff record can start without a photo. A departure keeps its stable number
// for a deliberate return. A removed library ID can never be reused.
// Reads without a selection can run on first open. Until the organiser has
// set up their phone, return a setup prompt before reading any private rows.
const directoryRead = [...looks, object('refused', { done: false, why: 'setup', say: 'Finish setting up your phone to open the staff directory.' },
  { skip_when: '{{step.person.record.status}} equal here', stop_when: '{{step.person.record.status}} not_equal here' })];
const directory = define('list-photo-staff', 'Open Staff Directory', 'Only organisers can see staff and former employees. Other profiles can be added to staff after review.', {},
  [...directoryRead, allRows('library', 'profile', { active: true }), map('profiles', '{{step.library.records}}', profileFields),
    allRows('retired', 'profile', { active: false }), { id: 'removed', transform: 'pluck', array: '{{step.retired.records}}', field: 'id' },
    answer({ profiles: '{{step.profiles}}', removed: '{{step.removed}}' })]);
const staffDetails = { ...profileEdit, code: string('Employee number'), name: string('Name'), email: string('Email', true),
  department: string('Department', true), branch: string('Branch', true) };
const values = { code: '{{config.code}}', name: '{{config.name}}', email: '{{config.email}}', department: '{{config.department}}', branch: '{{config.branch}}' };
const given = [allowed, needed('id', 'Choose a profile.'), needed('code', 'Enter an employee number.'), needed('name', 'Enter a name.')];
const sameNumber = guard('same_number', '{{step.before.record.code}} not_equal {{config.code}}', 'Use the original employee number.');
const employee = guard('employee', '{{step.before.record.staff_since}} is_empty', 'This profile is not on staff.');
const addStaff = define('add-photo-staff', 'Add an employee', 'Keep a staff entry without a headshot. This grants no app access and checks nobody in.',
  staffDetails, [...staff, ...given, creating, profile, guard('unused', '{{step.before.record}} is_not_null', 'This number is already in use or retired. Refresh the directory.'), now,
    { id: 'saved', op: op('profile.create'), args: { id: '{{config.id}}', values: { ...who, ...values, active: true, staff_since: '{{step.now}}', consented: '{{step.now}}' } } },
    touch('profile', 'Added an employee'), done]);
const editStaff = define('edit-photo-staff', 'Save employee details', 'Add a profile to staff or change their details for future events. Existing check-ins and links stay as they were.',
  staffDetails, [...staff, ...given, ...existing, currentStaff, sameNumber, now, orElse('since', '{{step.before.record.staff_since}}', '{{step.now}}'),
    ...change('profile', { ...values, staff_since: '{{step.since}}' }, 'Saved employee details')]);
const leaveStaff = define('leave-photo-staff', 'Mark an employee as former', 'Stop future use and remove the library headshot and email. Event withdrawals and app access need separate review.',
  profileEdit, [...staff, allowed, ...existing, employee, currentStaff, now,
    ...change('profile', { left_on: '{{step.now}}' }, 'Marked an employee as former', ['photo', 'digest', 'email'])]);
const returnStaff = define('return-photo-staff', 'Reactivate an employee', 'Return an employee to the directory with fresh permission. This restores no headshots, event check-ins or app access.',
  staffDetails, [...staff, ...given, ...existing, employee, sameNumber, guard('absent', '{{step.before.record.left_on}} is_empty', 'This employee is already active.'), now,
    ...change('profile', { ...values, staff_since: '{{step.now}}', consented: '{{step.now}}' }, 'Reactivated an employee', ['left_on'])]);
// Workshop recognises its event-specific IDs, including ones made before the
// directory existed. No matching by display name or shared email address.
const staffEvents = define('photo-staff-events', 'Review linked check-ins', 'Only organisers can review active check-ins across events before withdrawing an employee.', {},
  [...directoryRead, allRows('events', 'occasion', {}), map('albums', '{{step.events.records}}', { id: '{{item.id}}', title: '{{item.title}}' }),
    allRows('active', 'attendee', { active: true }), map('guests', '{{step.active.records}}', { id: '{{item.id}}', album: '{{item.album}}', seen: '{{item._record.revision}}' }),
    answer({ albums: '{{step.albums}}', guests: '{{step.guests}}' })]);

const start = define('start-photo-event', 'Start a photo event', 'Only for the organiser in the shop app. Start a guest list and a separate folder of pictures, with a check-in link for this event alone.',
  { tap, title: string('Event name'), link, source: string('Picture folder') }, [...staff, needed('title', 'Give the event a name.'), needed('tap', 'Choose a new event id.'), needed('link', 'This event needs a check-in link.'),
    create('occasion', { title: '{{config.title}}', invite: '{{config.link}}', source: '{{config.source}}', open: true }), touch('occasion', 'Started a photo event'), done]);
const close = define('close-photo-check-in', 'Close guest check-in', 'Only for the organiser. Stop accepting new people through this event’s QR code. Staff can finish review and delivery afterwards.',
  edit, [...staff, ...current('occasion'), ...change('occasion', { open: false }, 'Closed check-in')], changed);
const list = define('list-photo-events', 'Choose a photo event', 'Only for staff. List events and whether they are taking check-ins. No addresses or private links are shown.', {},
  [...looks, allRows('found', 'occasion', {}), map('rows', '{{step.found.records}}', { id: '{{item.id}}', title: '{{item.title}}', open: '{{item.open}}', seen: '{{item._record.revision}}' }), answer({ albums: '{{step.rows}}' })]);
const wall = define('count-event-check-ins', 'Count checked-in guests', 'Only for the wall screen. Show how many people have opted into the newest open event. It never lists their names or pictures.', {},
  [...looks, fresh('latest', op('occasion.search'), { filters: { open: true }, sort: '-_record.created_at', limit: 1 }),
    { ...allRows('attending', 'attendee', { album: '{{step.latest.records.0.id}}', active: true }), skip_when: '{{step.latest.records.0.id}} is_null' },
    orElse('present', '{{step.attending.records}}', []), { id: 'count', transform: 'count', input: '{{step.present}}' }, answer({ number: '{{step.count}}', at: '{{step.latest.records.0.title}}' })]);
const invitation = [pageOnly, needed('link', 'Open the check-in link.'),
  sure(fresh('invited', op('occasion.search'), { filters: { invite: '{{config.link}}', open: true }, limit: 1 }), '{{step.invited.records.0.id}} is_null', 'This check-in link has closed.')];
const openJoin = define('open-event-check-in', 'Open guest check-in', 'Only for the check-in page. Show the title behind this link while it is open, without revealing any other guest.', { link },
  [...invitation, answer({ id: '{{step.invited.records.0.id}}', title: '{{step.invited.records.0.title}}' })], { depends_on: [HOME] });
const checkIn = (publicPage) => define(publicPage ? 'join-photo-event' : 'check-in-person', publicPage ? 'Join this photo event' : 'Check in a guest',
  'Register one person who agreed to matching and sharing for this event. Keep their name, email and the time they agreed. This never approves a picture.',
  { ...(publicPage ? { link } : { album }), tap, name: string('Name'), email: string('Email', true), consent: { type: 'boolean', label: 'Agreed to matching and sharing' } },
  [...(publicPage ? invitation : [...staff, event, open]), needed('name', 'Give a name.'), needed('tap', 'Choose a new check-in id.'),
    guard('permission', '{{config.consent}} not_equal true', 'Only check in with permission.'),
    ...(publicPage ? [needed('email', 'Give an email address.')] : []), now,
    create('attendee', { album: publicPage ? '{{step.invited.records.0.id}}' : '{{config.album}}', name: '{{config.name}}', email: '{{config.email}}', active: true, reference: publicPage, consented: '{{step.now}}',
      ...(publicPage ? { changed_by: 'Guest', changed_by_id: '{{context.caller.contract_id}}' } : {}) }),
    ...(publicPage ? [answer({ done: true })] : [touch('attendee', 'Checked in a guest'), done])], publicPage ? { depends_on: [HOME] } : {});
const mark = define('mark-photo-needed', 'Update the shot list', 'Only for staff. Note a shot taken but still to import, clear the note or leave a reason why a person needs another picture.',
  { ...edit, notice: string('Shot or retake note', true) }, [...staff, ...current('attendee'), now, ...change('attendee', { notice: '{{config.notice}}', marked: '{{step.now}}' }, 'Updated the shot list')], changed);
const contact = define('change-event-contact', 'Change a guest’s details', 'Only for the organiser. Correct one address or withdraw a person from matching and delivery. Either change closes their old link.',
  { ...edit, email: string('Correct email', true), withdraw: { label: 'Withdraw', type: 'boolean', default: false } },
  [...staff, ...current('attendee'), either('keep', '{{config.withdraw}}', false, true), ...change('attendee', { active: '{{step.keep}}', email: '{{config.email}}' }, 'Updated guest details', ['share', 'selection', 'release', 'sent', 'attempting'], { withdrawn: '{{config.withdraw}}', album: '{{step.saved.record.album}}' })], changed);

const people = allRows('people', 'attendee', { album: '{{config.album}}', active: true });
const pictures = allRows('pictures', 'picture', { album: '{{config.album}}' });
// The computer running Workshop resolves these ids against its own files. Staff cannot
// select another directory on that computer, see a face encoding or run an arbitrary tool.
const scan = define('scan-event-photos', 'Scan for faces', 'Only for an authorised photographer or organiser. Read just the opted-in reference ids and unreviewed photos that Workshop may match locally in this event.',
  { album }, [...staff, event,
    allRows('roster', 'attendee', { album: '{{config.album}}', active: true }),
    { id: 'references', transform: 'filter', array: '{{step.roster.records}}', field: 'reference', operator: 'equal', value: true },
    { id: 'ids', transform: 'pluck', array: '{{step.references}}', field: 'id' },
    allRows('waiting', 'picture', { album: '{{config.album}}', state: 'new' }),
    { id: 'files', transform: 'pluck', array: '{{step.waiting.records}}', field: 'id' },
    answer({ people: '{{step.ids}}', photos: '{{step.files}}', seen: '{{step.event.record._record.revision}}' })]);
const saveScan = define('save-event-scan', 'Save local photo suggestions', 'Only for an authorised photographer or organiser. Save the latest local scan for staff to check. It cannot approve a photo, change a reviewed name or send a link.',
  { ...edit, scan: string('Local suggestions') }, [...staff, ...current('occasion'), needed('scan', 'Run the local scan first.'), now,
    ...change('occasion', { scan: '{{config.scan}}', scanned: '{{step.now}}' }, 'Saved local photo suggestions')], changed);
// One withdrawal also closes a group picture on everybody else's link, without touching
// unrelated pictures or relying on a series of writes to finish. Keep the blocked picture visible to staff.
const checkGroups = (album, array) => [
  allRows('withdrawn', 'attendee', { album, active: false }),
  map('terms', '{{step.withdrawn.records}}', '|{{item.id}}|'),
  { id: 'checked', transform: 'map', array, apply: 'contains_any', field: 'recipients', terms: '{{step.terms}}', output_field: 'blocked' },
];
const desk = (delivery) => define(delivery ? 'see-event-deliveries' : 'see-event-coverage', delivery ? 'Review photo deliveries' : 'See who needs a photo',
  delivery ? 'Only for organisers. Check addresses and see which approved pictures are ready for each guest in this event.' : 'Only for staff. See the people who agreed, their shot notes, and the photos to check in this event. It shows no email addresses.',
  { album }, [...looks, event, people, pictures, ...checkGroups('{{config.album}}', '{{step.pictures.records}}'),
    map('roster', '{{step.people.records}}', { id: '{{item.id}}', name: '{{item.name}}', reference: '{{item.reference}}', notice: '{{item.notice}}', marked: '{{item.marked}}', seen: '{{item._record.revision}}',
      ...(delivery ? { email: '{{item.email}}', selection: '{{item.selection}}', release: '{{item.release}}', sent: '{{item.sent}}', attempting: '{{item.attempting}}' } : {}) }),
    map('shots', '{{step.checked}}', { blocked: '{{item.blocked}}', updated: '{{item._record.updated_at}}', id: '{{item.id}}', state: '{{item.state}}', suggestion: '{{item.suggestion}}', recipients: '{{item.recipients}}', caption: '{{item.caption}}', seen: '{{item._record.revision}}',
      ...(delivery ? {} : { dismissed: '{{item.dismissed}}' }) }),
    answer({ people: '{{step.roster}}', pictures: '{{step.shots}}', open: '{{step.event.record.open}}', seen: '{{step.event.record._record.revision}}',
      ...(delivery ? {} : { scan: '{{step.event.record.scan}}', scanned: '{{step.event.record.scanned}}' }) })]);
const add = define('add-event-photo', 'Add an event photo', 'Only for staff. Record one picture in this event. A person chosen at capture is a suggestion until someone checks the picture.',
  { album, tap, suggestion: string('Person', true), fingerprint: string('File fingerprint') },
  [...staff, event, needed('tap', 'Choose a picture.'), needed('fingerprint', 'The file did not arrive.'),
    get('old', 'picture', '{{config.tap}}'),
    refuse('elsewhere', 'Choose a different picture.', '{{step.old.record}} is_not_null', '{{step.old.record.album}} not_equal {{config.album}}'),
    refuse('different', 'This photo has changed. Check the original.', '{{step.old.record}} is_not_null', '{{step.old.record.fingerprint}} not_equal {{config.fingerprint}}'),
    object('repeated', { done: true, id: '{{config.tap}}', already: true }, { skip_when: '{{step.old.record}} is_null', stop_when: '{{step.old.record}} is_not_null' }),
    create('picture', { album: '{{config.album}}', state: 'new', suggestion: '{{config.suggestion}}', fingerprint: '{{config.fingerprint}}' }), touch('picture', 'Added an event photo'), done], changed);
// A new scan changes the event even when the picture itself has the same revision.
const scanSeen = { type: 'number', label: 'Event version at review', default: -1 };
const freshScan = [event, refuse('scan_changed', 'The event changed. Refresh and check the suggestions again.',
  '{{config.scan_seen}} not_equal -1', '{{step.event.record._record.revision}} not_equal {{config.scan_seen}}')];
const dismiss = define('dismiss-event-match', 'Reject a suggested name', 'Only for reviewers. Remove one incorrect suggestion from this picture, including on future scans. The picture stays open for other guests and for manual review.',
  { ...edit, guest: string('Guest id'), scan_seen: scanSeen }, [...staff, ...current('picture'), ...freshScan,
    guard('pending', '{{step.before.record.state}} not_equal new', 'This photo was already reviewed.'),
    sure(get('guest', 'attendee', '{{config.guest}}'), '{{step.guest.record.active}} not_equal true', 'Choose a checked-in guest.'),
    guard('same_guest_event', '{{step.guest.record.album}} not_equal {{config.album}}', 'Choose somebody in this event.'),
    orElse('prior', '{{step.before.record.dismissed}}', ''), text('excluded', '{{step.prior}}|{{step.guest.record.id}}|'),
    ...change('picture', { dismissed: '{{step.excluded}}' }, 'Rejected a suggested name')], changed);
const review = define('review-event-photo', 'Review an event photo', 'Only for reviewers. Choose the people in this picture by hand, correct the caption and approve or hold it. Every recipient must have opted in here.',
  { ...edit, scan_seen: scanSeen, recipients: { label: 'Recipients', type: 'array', default: [] }, caption: string('Caption', true), approve: { label: 'Approve', type: 'boolean' } },
  [...staff, ...current('picture'), ...freshScan, people,
    ...checkGroups('{{config.album}}', ['{{step.before.record}}']),
    guard('permitted', '{{step.checked.0.blocked}} equal true', 'Someone in that picture has withdrawn. Keep it on hold.'),
    { id: 'selected', transform: 'filter', array: '{{step.people.records}}', field: 'id', operator: 'in', value: '{{config.recipients}}' },
    { id: 'count', transform: 'count', input: '{{step.selected}}' }, { id: 'asked', transform: 'count', input: '{{config.recipients}}' },
    guard('eligible', '{{step.count}} not_equal {{step.asked}}', 'Choose only people who agreed at this event.'),
    refuse('somebody', 'Select at least one person first.', '{{config.approve}} equal true', '{{step.count}} equal 0'),
    { id: 'ids', transform: 'pluck', array: '{{step.selected}}', field: 'id' }, { id: 'joined', transform: 'join', array: '{{step.ids}}', separator: '|' },
    text('names', '|{{step.joined}}|'), either('state', '{{config.approve}}', 'approved', 'held'),
    ...change('picture', { state: '{{step.state}}', caption: '{{config.caption}}', recipients: '{{step.names}}' }, 'Saved the review')], changed);

/** The preview names every revision. The server derives both the recipient and the eligible rows again.
 *  An old link can lose a picture, but can never acquire a new one, even if a name is put back. */
const versions = (album, guest) => [
  allRows('approved', 'picture', { album, state: 'approved' }),
  ...checkGroups(album, '{{step.approved.records}}'),
  { id: 'mine', transform: 'filter', array: '{{step.checked}}', conditions: [{ field: 'blocked', operator: 'equal', value: false }, { field: 'recipients', operator: 'contains', value: `|${guest}|` }] },
  map('versions', '{{step.mine}}', { id: '{{item.id}}', key: '{{item.id}}-r{{item._record.revision}}', caption: '{{item.caption}}' }),
];
const preview = [...versions('{{config.album}}', '{{step.before.record.id}}'),
  { id: 'keys', transform: 'pluck', array: '{{step.versions}}', field: 'key' },
  sure({ id: 'actual', transform: 'join', array: '{{step.keys}}', separator: ',' }, '{{step.actual}} is_empty', 'There are no approved pictures for this person.'),
  guard('same', '{{step.actual}} not_equal {{config.selection}}', 'The approved photos changed. Preview them again.'),
  guard('verify_recipient', '{{config.verified}} not_equal true', 'Check the recipient and pictures before sharing.')];
const selected = { ...edit, selection: string('Previewed photos'), verified: { type: 'boolean', label: 'Checked the recipient and pictures' } };
const share = define('share-event-photos', 'Make a private photo link', 'Only for organisers. Open one link for the approved pictures just previewed for this person at this event. This closes any previous link.',
  { ...selected, link }, [...staff, ...current('attendee'), ...preview, needed('link', 'Set a customer address first.'),
    ...change('attendee', { selection: '{{step.actual}}', release: '{{config.tap}}', share: '{{config.link}}' }, 'Private link ready', ['sent', 'attempting'])], changed);
const gallery = define('my-event-photos', 'Open my event photos', 'Only for the page behind a private link. Show the photos released to this guest which still have the same approval. Return no roster or contact details.',
  { link }, [pageOnly, needed('link', 'Open your personal link.'),
    sure(fresh('found', op('attendee.search'), { filters: { share: '{{config.link}}', active: true }, limit: 1 }), '{{step.found.records.0.id}} is_null', 'This link is closed.'),
    get('event', 'occasion', '{{step.found.records.0.album}}'),
    ...versions('{{step.event.record.id}}', '{{step.found.records.0.id}}'),
    { id: 'keys', transform: 'split', input: '{{step.found.records.0.selection}}', delimiter: ',' },
    { id: 'released', transform: 'filter', array: '{{step.versions}}', field: 'key', operator: 'in', value: '{{step.keys}}' },
    answer({ album: '{{step.event.record.id}}', title: '{{step.event.record.title}}', pictures: '{{step.released}}' })], { depends_on: [HOME] });

const sender = define('event-photo-mailbox', 'Event photo mailbox', 'Set the mailbox that the organiser can send private links from. Choose one that you have connected to Recued. This sends nothing.',
  { mailbox: string('Send emails from') }, [needed('mailbox', 'Choose a sending mailbox.'), get('was', 'sender', 'shop'),
    { id: 'new_sender', op: op('sender.create'), args: { id: 'shop', values: { mailbox: '{{config.mailbox}}' } }, skip_when: '{{step.was.record}} is_not_null' },
    { id: 'update_sender', op: op('sender.update'), args: { id: 'shop', expected_version: VERSION, expected_revision: '{{step.was.record._record.revision}}', set: { mailbox: '{{config.mailbox}}' } }, skip_when: '{{step.was.record}} is_null' },
    answer({ done: true, say: 'Saved the sending mailbox.' })], { chat_exposed: true, depends_on: [HOME] });
const email = define('email-event-photos', 'Email a private photo link', 'Only for organisers. Send the reviewed link to the address on this guest’s record, from the owner’s mailbox. A second tap cannot send the same release again.',
  { ...selected, url: string('Personal link'), secret: string('Link token'), release: string('Release id') },
  [...staff, ...current('attendee'), ...preview,
    guard('delivered', '{{step.before.record.sent}} is_not_empty', 'This link has already been emailed.'),
    guard('published', '{{step.before.record.selection}} not_equal {{step.actual}}', 'Make a link for these pictures first.'),
    guard('version', '{{step.before.record.release}} not_equal {{config.release}}', 'The private link has changed.'),
    needed('url', 'Set a customer address first.'), needed('secret', 'Make a private link first.'),
    sure({ id: 'hash', transform: 'sha256', input: '{{config.secret}}' }, '{{step.hash}} not_equal {{step.before.record.share}}', 'This link is no longer current.'),
    guard('recipient', '{{step.before.record.email}} is_empty', 'Enter an email address first.'),
    sure(get('sender', 'sender', 'shop'), '{{step.sender.record.mailbox}} is_empty', 'Choose a sending mailbox in Event photo mailbox in Recued.'),
    // Claim this revision before the external call. A failed or uncertain send stays visible,
    // and retries reuse the same release and the same mail reconciliation id.
    { id: 'attempt', op: op('attendee.update'), args: { id: '{{config.id}}', expected_version: VERSION, expected_revision: '{{config.seen}}', set: { attempting: true, ...BY } } },
    { ...touch('attendee', 'Started an email', 'attempt'), id: 'attempt_log' },
    { id: 'sent', op: 'core.mail.send', args: { sender_mail_instance: '{{step.sender.record.mailbox}}', to: ['{{step.before.record.email}}'], subject: 'Your event photos',
      body: 'Your pictures are ready. This link is personal. Please keep it private.\n\n{{config.url}}', body_format: 'text', reconciliation_id: 'event-photos-{{config.id}}-{{config.release}}' } },
    now, ...change('attendee', { sent: '{{step.now}}', attempting: false }, 'Emailed the private link', [], {}, '{{step.attempt.record._record.revision}}')], { ...changed, depends_on: [HOME, SHOP, 'recued'] });

export const LAYOUT = JSON.parse(readFileSync(new URL('./layout.json', import.meta.url), 'utf8'));
const layoutRecipe = define('event-photos-layout', 'Event Photos layout', 'Read the screens, words and colours of Event Photos in the shop app before making your own changes to them.', {}, [answer(LAYOUT)], { depends_on: [HOME] });
// Version 2 adds optional profile fields only. Verify each existing kind before
// promotion, leaving all guest profiles, event links and consent dates intact.
// Only the Records installer can run this hidden migration.
const fromOne = { from_v: 1, new_v: 2 };
const upgrade = {
  recipe_id: 'event-photos-upgrade-from-1', version: 1, chat_exposed: false, ttl: 0,
  metadata: { name: 'Update Event Photos data from version 1', author: PUBLISHER, supported_platforms: [], recipe_bundle: `${PUBLISHER}/${SLUG}`,
    description: 'Use “Update Event Photos data from version 1” in Recued. Check existing profiles and events before adding the Staff Directory. Nobody joins staff automatically.' },
  variables: {}, prefetch_steps: [], output: { render: [] },
  steps: [
    ...['profile', 'occasion', 'attendee', 'picture', 'sender'].map((kind) => ({ id: `verify_${kind}`, op: 'core.records.verify-migration', args: { kind, ...fromOne } })),
    { id: 'finish', op: 'core.records.finalize-migration', args: fromOne },
  ],
};
export const recipes = [canary(SLUG), layoutRecipe, start, close, list, wall, openJoin, checkIn(true), checkIn(false), mark, contact, desk(false), desk(true), add, review, dismiss, scan, saveScan, share, gallery, sender, email,
  library, inspect, saveProfile(false), saveProfile(true), retire, enrol, directory, addStaff, editStaff, leaveStaff, returnStaff, staffEvents, upgrade];
export const manifest = pack({
  slug: SLUG, name: 'Event Photos', version: VERSION, tags: ['event', 'photography', 'shop', 'staff', 'workflow'],
  description: 'Use Event Photos in Recued with the shop app to check in guests who opt in, see who needs another shot, review names and captions and give each guest a private link to approved pictures. Only organisers can share or email a link.',
  dependencies: [{ type: 'pack', slug: 'shop-app', min_version: 1 }], requires: ['mail_send'], entities, operations,
  recipes: recipes.map(({ recipe_id, version }) => ({ recipe_id, version, visible: ![layoutRecipe.recipe_id, recipes[0].recipe_id, upgrade.recipe_id].includes(recipe_id) })),
});
