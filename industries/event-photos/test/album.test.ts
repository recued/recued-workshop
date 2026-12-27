/** Use real keys and the real records store. Neither a check-in nor a suggestion grants access to a picture. */
import { afterAll, expect, it } from 'vitest';
import { parseBulkPackManifest } from '@recued/contracts';
import { selectRecordsMigrationRoute } from '../../records/migration.js';
import { prepareRecordsReviewTarget } from '../../records/pack-review.js';
import { closeComposedServers } from '../helpers/composed-server.js';
import { shippedPack } from '../helpers/shipped-pack.js';
import { closeShopFloors, shopFloor } from '../helpers/shop-floor.js';

afterAll(async () => { await closeShopFloors(); await closeComposedServers(); });
it('gives Recued a verification-only upgrade from v1 for profiles and existing events', async () => {
  const pack = shippedPack('event-photos'), parsed = parseBulkPackManifest(pack.manifest);
  if (!parsed.ok) throw new Error('Event Photos must be an installable pack');
  const { manifest } = parsed;
  const target = await prepareRecordsReviewTarget({ manifest, recipes: pack.recipes.map((recipe) => ({
    recipe, slug: recipe.recipe_id, version: recipe.version, publisher_id: manifest.publisher,
  })) });
  if (!target) throw new Error('Event Photos must be a Records pack');
  const route = selectRecordsMigrationRoute(target.migration_plans, 1, manifest.version);
  const steps = route.flatMap((plan) => plan.steps);
  expect(steps.every((step) => step.op === 'core.records.verify-migration')).toBe(true);
  expect(steps.map((step) => step.args.kind).sort()).toEqual(['attendee', 'occasion', 'picture', 'profile', 'sender']);
});

it('checks a group, publishes only this event and these revisions, and honours withdrawal', async () => {
  const floor = await shopFloor(['shop-app', 'event-photos'].map(shippedPack));
  const staff = await floor.member('Staff', ['set-up-shop-phone', 'list-photo-events', 'start-photo-event', 'close-photo-check-in', 'check-in-person', 'see-event-coverage', 'see-event-deliveries', 'add-event-photo', 'review-event-photo', 'mark-photo-needed', 'change-event-contact', 'share-event-photos']);
  const page = await floor.member('Page', ['open-event-check-in', 'join-photo-event', 'my-event-photos']);
  const wall = await floor.member('Wall', ['count-event-check-ins']);
  const use = async (who: typeof staff, recipe: string, args: Record<string, unknown> = {}) => {
    const got = await who.tap(recipe, args);
    expect(got.ok, recipe + ' ' + JSON.stringify(got.errors) + got.raw.slice(-800)).toBe(true);
    return got.answer;
  };
  await use(staff, 'set-up-shop-phone', { name: 'Lee' });
  expect((await use(wall, 'count-event-check-ins')).number).toBe(0);
  const album = 'event-one', link = 'a'.repeat(64), guest = 'guest-0001', id = 'photo-0001', other = 'event-two';
  for (const tap of [other, album]) await use(staff, 'start-photo-event', { tap, title: tap, link: tap === album ? link : 'b'.repeat(64), source: '/albums/' + tap });
  expect((await use(staff, 'list-photo-events')).albums).toHaveLength(2);
  expect(await use(page, 'open-event-check-in', { link })).toEqual({ id: album, title: album });
  const join = { tap: guest, link, name: 'Jules', email: 'jules@example.org', consent: true };
  expect((await page.tap('join-photo-event', { ...join, consent: false })).ok).toBe(false);
  await use(page, 'join-photo-event', join);
  await use(staff, 'check-in-person', { album, tap: 'guest-0002', name: 'Jo', consent: true });
  await use(staff, 'check-in-person', { album: other, tap: 'guest-0003', name: 'Jules', consent: true });
  expect(await use(wall, 'count-event-check-ins')).toMatchObject({ number: 2, at: album });
  const roster = await use(staff, 'see-event-coverage', { album });
  expect(roster.people).toHaveLength(2);
  expect(JSON.stringify(roster)).not.toContain('@');
  expect((await use(staff, 'see-event-deliveries', { album })).people[0].email).toBe(join.email);
  await use(staff, 'add-event-photo', { album, tap: id, suggestion: guest, fingerprint: 'abc' });
  const approve = { id, album, seen: 0, tap: 'review-001', approve: true, caption: 'A good day', recipients: [guest, 'guest-0002'] };
  const publish = { album, id: guest, seen: 0, verified: true, selection: id + '-r1', link: 'c'.repeat(64), tap: 'release-001' };
  expect((await staff.tap('share-event-photos', publish)).ok).toBe(false);
  expect((await staff.tap('review-event-photo', { ...approve, recipients: ['guest-0003'] })).ok).toBe(false);
  await use(staff, 'review-event-photo', approve);
  expect((await use(staff, 'review-event-photo', approve)).already).toBe(true);
  expect((await staff.tap('review-event-photo', { ...approve, tap: 'other-tap' })).ok).toBe(false);
  expect((await staff.tap('share-event-photos', { ...publish, selection: id + '-r0' })).ok).toBe(false);
  await use(staff, 'share-event-photos', publish);
  const mine = () => use(page, 'my-event-photos', { link: publish.link });
  expect((await page.call('my-event-photos', { link })).ok).toBe(false);
  expect((await mine()).pictures).toEqual([{ id, key: id + '-r1', caption: 'A good day' }]);
  await use(staff, 'add-event-photo', { album, tap: 'photo-0002', fingerprint: 'def' });
  await use(staff, 'review-event-photo', { ...approve, id: 'photo-0002' });
  expect((await mine()).pictures).toHaveLength(1);
  await use(staff, 'review-event-photo', { ...approve, approve: false, seen: 1, tap: 'hold-0001' });
  expect((await mine()).pictures).toHaveLength(0);
  const also = { ...publish, id: 'guest-0002', selection: 'photo-0002-r1', tap: 'release-002', link: 'e'.repeat(64) };
  await use(staff, 'share-event-photos', also);
  const second = () => use(page, 'my-event-photos', { link: also.link });
  expect((await second()).pictures).toHaveLength(1);
  await use(staff, 'change-event-contact', { album, id: guest, seen: 1, tap: 'opt-out-01', withdraw: true });
  expect((await page.call('my-event-photos', { link: publish.link })).ok).toBe(false);
  expect((await second()).pictures).toHaveLength(0);
  const remaining = await use(staff, 'see-event-coverage', { album });
  expect(remaining.people).toHaveLength(1);
  expect(remaining.pictures[1].blocked).toBe(true);
  expect((await staff.tap('review-event-photo', { ...approve, id: 'photo-0002', seen: 1, tap: 'override-001', recipients: ['guest-0002'] })).ok).toBe(false);
  await use(staff, 'close-photo-check-in', { album, id: album, tap: 'close-001', seen: 0 });
  expect((await page.tap('join-photo-event', { ...join, tap: 'late-0001' })).ok).toBe(false);
}, 240_000);

it('keeps library and event consent separate and never changes earlier deliveries or reopens withdrawn guests', async () => {
  const floor = await shopFloor(['shop-app', 'event-photos'].map(shippedPack));
  const desk = await floor.member('Library', ['set-up-shop-phone', 'start-photo-event', 'close-photo-check-in', 'see-event-deliveries', 'change-event-contact',
    'add-photo-profile', 'replace-photo-profile', 'list-photo-profiles', 'read-photo-profile', 'enrol-photo-profile', 'retire-photo-profile']);
  const run = async (recipe: string, args: Record<string, unknown>) => {
    const got = await desk.tap(recipe, args);
    expect(got.ok, recipe + ' ' + JSON.stringify(got.errors) + got.raw.slice(-600)).toBe(true);
    return got.answer;
  };
  await run('set-up-shop-phone', { name: 'Lou' });
  const album = 'autumn-event', other = 'spring-event', id = 'member-0001';
  for (const tap of [album, other]) await run('start-photo-event', { tap, title: tap, source: '/events/' + tap, link: tap });
  const add = { id, tap: 'first-tap', seen: 0, code: '001', name: 'Sam', email: 'first@example.org', photo: 'portrait-01', digest: 'headshot', consent: true };
  expect((await desk.tap('add-photo-profile', { ...add, consent: false })).ok).toBe(false);
  await run('add-photo-profile', add);
  expect((await desk.tap('add-photo-profile', { ...add, id: 'member-0002', code: '002' })).ok).toBe(false);
  const first = await run('list-photo-profiles', { album });
  expect(first.guests).toEqual([]);
  expect(first.profiles).toMatchObject([{ id, code: '001', name: 'Sam' }]);
  const guest = { id, album, tap: 'guest-one', seen: first.profiles[0].seen, consent: true };
  expect((await desk.tap('enrol-photo-profile', { ...guest, consent: false })).ok).toBe(false);
  await run('enrol-photo-profile', guest);
  const next = { ...add, tap: 'new-photo', photo: 'portrait-02', digest: 'different', email: 'next@example.org', seen: guest.seen };
  await run('replace-photo-profile', next);
  expect((await desk.tap('enrol-photo-profile', { ...guest, album: other, tap: 'guest-two' })).ok).toBe(false);
  const state = await run('read-photo-profile', { album, id, guest: guest.tap });
  expect(state).toMatchObject({ photo: next.photo, joined: guest.tap, active: true });
  const original = (await run('see-event-deliveries', { album })).people[0];
  expect(original).toMatchObject({ email: add.email, reference: true });
  await run('change-event-contact', { album, id: original.id, tap: 'withdraw-tap', seen: original.seen, withdraw: true });
  expect((await desk.tap('enrol-photo-profile', { ...guest, seen: state.seen })).ok).toBe(false);
  const second = { ...guest, album: other, tap: 'guest-two', seen: state.seen };
  await run('enrol-photo-profile', second);
  await run('retire-photo-profile', { id, seen: state.seen, tap: 'retire-it', consent: true });
  expect(await run('list-photo-profiles', { album })).toMatchObject({ profiles: [], removed: [id] });
  expect((await desk.tap('add-photo-profile', add)).ok).toBe(false);
  expect((await desk.tap('enrol-photo-profile', { ...second, tap: 'new-guest' })).ok).toBe(false);
  expect((await run('see-event-deliveries', { album: other })).people[0].email).toBe(next.email);
}, 240_000);

it('reads only matching event files and opted-in roster keys from Photo Attribution', async () => {
  const floor = await shopFloor(['shop-app', 'event-photos', 'face-recognition', 'photo-derive', 'photo-attribution', 'event-photos-matches'].map(shippedPack));
  const person = await floor.member('Reviewer', ['set-up-shop-phone', 'start-photo-event', 'check-in-person', 'add-event-photo', 'match-event-pictures']);
  const use = async (recipe: string, args: Record<string, unknown>) => {
    const got = await person.tap(recipe, args);
    expect(got.ok, recipe + ' ' + JSON.stringify(got.errors)).toBe(true);
    return got.answer;
  };
  await use('set-up-shop-phone', { name: 'Kai' });
  const album = 'event-0001', source = '/shop/one/photos', tap = 'guest-001', file = 'shot-0001';
  await use('start-photo-event', { tap: album, title: 'Day out', source, link: 'd'.repeat(64) });
  expect(await use('match-event-pictures', { album })).toEqual({ photos: [], matches: [] });
  await use('check-in-person', { album, tap, name: 'Sam', consent: true });
  await use('add-event-photo', { album, tap: file, fingerprint: 'abcdef' });
  const owner = { publisher: 'recued-core', pack_slug: 'photo-attribution' };
  const create = async (entity: string, values: Record<string, unknown>) => {
    const saved = await floor.write(owner, entity + '.create', { values }) as { record: { id: string } };
    return entity + '/' + saved.record.id;
  };
  const known = await create('face_profile', { roster_key: tap, status: 'active' });
  const other = await create('face_profile', { roster_key: 'not-here', status: 'active' });
  await create('face_profile', { roster_key: 'former', status: 'retired' });
  const organiser = await floor.member('Organiser', ['set-up-shop-phone', 'read-attribution-roster']);
  await organiser.tap('set-up-shop-phone', { name: 'Ari' });
  const resultList = await organiser.tap('read-attribution-roster', {});
  expect(resultList.answer.roster.map((p: { code: string }) => p.code).sort()).toEqual([tap, 'not-here']);
  expect((await person.tap('read-attribution-roster', {})).ok).toBe(false);
  const photo = (event_key: string, filename: string) => create('photo', { source_path: event_key + '/' + filename, event_key, filename, status: 'scanned', sentence: 'Out in the sun' });
  const shot = await photo(source, file + '.jpg');
  for (const photo_ref of [shot, await photo('/shop/two/photos', file + '.jpg'), await photo(source, 'unknown.jpg')]) {
    for (const profile_ref of [known, other]) await create('attributed_result', { photo_ref, profile_ref, status: 'pending' });
  }
  const result = await use('match-event-pictures', { album });
  expect(result.photos).toMatchObject([{ ref: shot, file: file + '.jpg', caption: 'Out in the sun' }]);
  expect(result.matches).toEqual([{ ref: shot, person: tap }]);
}, 240_000);

it('limits the local scan to consenting references and new photos and records suggestions without approving anything', async () => {
  const floor = await shopFloor(['shop-app', 'event-photos'].map(shippedPack));
  const camera = await floor.member('Camera', ['set-up-shop-phone', 'start-photo-event', 'check-in-person', 'change-event-contact', 'add-event-photo', 'review-event-photo', 'scan-event-photos', 'save-event-scan']);
  const guest = await floor.member('Page', ['join-photo-event']);
  const reviewer = await floor.member('Reviewer', ['set-up-shop-phone', 'see-event-coverage', 'review-event-photo', 'dismiss-event-match']);
  const use = async (who: typeof camera, recipe: string, args: Record<string, unknown>) => {
    const got = await who.tap(recipe, args);
    expect(got.ok, recipe + ' ' + JSON.stringify(got.errors)).toBe(true);
    return got.answer;
  };
  await use(camera, 'set-up-shop-phone', { name: 'Lee' });
  await use(reviewer, 'set-up-shop-phone', { name: 'Pat' });
  const album = 'event-one', link = 'b'.repeat(64);
  for (const tap of [album, 'event-two']) {
    await use(camera, 'start-photo-event', { tap, title: tap, link: tap === album ? link : 'c'.repeat(64), source: '/albums/' + tap });
    await use(camera, 'add-event-photo', { album: tap, tap: tap + '-shot', fingerprint: 'abc' });
  }
  for (const tap of ['guest-001', 'guest-002']) await use(guest, 'join-photo-event', { link, tap, name: 'Jo', email: 'jo@example.org', consent: true });
  await use(camera, 'change-event-contact', { album, id: 'guest-002', seen: 0, tap: 'withdraw-01', withdraw: true });
  await use(camera, 'check-in-person', { album, tap: 'no-selfie', name: 'Jo', consent: true });
  await use(camera, 'add-event-photo', { album, tap: 'photo-001', fingerprint: 'def' });
  await use(camera, 'review-event-photo', { album, id: 'photo-001', approve: false, recipients: [], tap: 'hold-0001', seen: 0 });
  expect((await use(camera, 'add-event-photo', { album, tap: 'photo-001', fingerprint: 'def' })).already).toBe(true);
  expect((await camera.tap('add-event-photo', { album, tap: 'photo-001', fingerprint: 'other' })).ok).toBe(false);
  const plan = await use(camera, 'scan-event-photos', { album });
  expect(plan).toEqual({ seen: 0, people: ['guest-001'], photos: ['event-one-shot'] });
  const scan = JSON.stringify({ matches: { 'event-one-shot': ['guest-001'] } });
  const result = { album, id: album, tap: 'scan-0001', seen: plan.seen, scan };
  await use(camera, 'save-event-scan', result);
  expect((await camera.tap('save-event-scan', { ...result, tap: 'scan-0002' })).ok).toBe(false);
  const coverage = await use(reviewer, 'see-event-coverage', { album });
  expect(coverage.scan).toBe(scan);
  expect(coverage.pictures.map((p: { state: string }) => p.state)).toEqual(['new', 'held']);
  expect((await use(reviewer, 'see-event-coverage', { album: 'event-two' })).scan).toBeFalsy();
  const one = { album, id: 'event-one-shot', tap: 'reject-0001', seen: 0, scan_seen: coverage.seen, guest: 'guest-001' };
  expect((await reviewer.tap('review-event-photo', { album, id: one.id, tap: 'old-scan', approve: true, recipients: [one.guest], seen: 0, scan_seen: 0 })).ok).toBe(false);
  expect((await reviewer.tap('dismiss-event-match', { ...one, id: 'photo-001', seen: 1 })).ok).toBe(false);
  expect((await reviewer.tap('dismiss-event-match', { ...one, guest: 'guest-002' })).ok).toBe(false);
  await use(reviewer, 'dismiss-event-match', one);
  expect((await use(reviewer, 'dismiss-event-match', one)).already).toBe(true);
  await use(camera, 'save-event-scan', { ...result, tap: 'scan-0003', seen: coverage.seen });
  const after = await use(reviewer, 'see-event-coverage', { album });
  expect(after.pictures[0]).toMatchObject({ dismissed: '|guest-001|', state: 'new', seen: 1 });
  await use(reviewer, 'review-event-photo', { album, id: one.id, tap: 'check-001', seen: 1, scan_seen: after.seen, recipients: ['no-selfie'], approve: true });
}, 240_000);

it('keeps a guest separate, retires staff photos on departure and requires a fresh check after return', async () => {
  const floor = await shopFloor(['shop-app', 'event-photos'].map(shippedPack));
  const desk = await floor.member('Staff desk', ['set-up-shop-phone', 'start-photo-event', 'list-photo-staff', 'add-photo-staff', 'edit-photo-staff',
    'leave-photo-staff', 'return-photo-staff', 'photo-staff-events', 'list-photo-profiles', 'read-photo-profile', 'retire-photo-profile', 'enrol-photo-profile', 'replace-photo-profile']);
  const run = async (recipe: string, args: Record<string, unknown> = {}) => {
    const got = await desk.tap(recipe, args);
    expect(got.ok, recipe + ' ' + JSON.stringify(got.errors) + got.raw.slice(-600)).toBe(true);
    return got.answer;
  };
  await run('set-up-shop-phone', { name: 'Jo' });
  const id = 'staff-member-001', album = 'winter-gala';
  const add = { id, code: '001', name: 'Sam', department: 'Catering', branch: 'North', email: 's@example.org', consent: true, seen: 0, tap: 'add-first' };
  expect((await desk.tap('add-photo-staff', { ...add, seen: 3 })).ok).toBe(false);
  await run('add-photo-staff', add);
  const unopened = await floor.member('New phone', ['list-photo-staff', 'photo-staff-events']);
  for (const recipe of ['list-photo-staff', 'photo-staff-events']) {
    const pending = await unopened.tap(recipe, {});
    expect(pending.answer).toMatchObject({ done: false, why: 'setup' });
    expect(pending.answer.profiles ?? pending.answer.guests).toBeUndefined();
  }
  const first = (await run('list-photo-staff')).profiles[0];
  expect(first).toMatchObject({ id, code: '001', department: 'Catering', branch: 'North' });
  expect(first.since).toBeTruthy();
  expect((await run('read-photo-profile', { id })).seen).toBe(first.seen);
  expect((await desk.tap('add-photo-staff', add)).ok).toBe(false);
  await run('start-photo-event', { tap: album, title: 'Gala', source: '/gala', link: 'invite-one' });
  const use = { album, tap: 'new-guest', id, seen: first.seen, consent: true };
  expect((await desk.tap('enrol-photo-profile', use)).ok).toBe(false);
  await run('edit-photo-staff', { ...add, seen: first.seen, branch: 'West', tap: 'edit-first' });
  const edited = (await run('list-photo-staff')).profiles[0];
  expect(edited).toMatchObject({ since: first.since, branch: 'West' });
  expect((await desk.tap('leave-photo-staff', { ...add, seen: first.seen })).ok).toBe(false);
  const photo = { id, code: add.code, name: add.name, email: add.email, photo: 'new-image', digest: 'checked', consent: true, tap: 'new-photo', seen: edited.seen };
  await run('replace-photo-profile', photo);
  const ready = (await run('list-photo-profiles', { album })).profiles[0];
  await run('enrol-photo-profile', { ...use, seen: ready.seen });
  await run('leave-photo-staff', { id, consent: true, seen: ready.seen, tap: 'depart-first' });
  const former = (await run('list-photo-staff')).profiles[0];
  expect(former.left).toBeTruthy();
  expect(former.photo || former.email || former.digest).toBeFalsy();
  expect((await run('list-photo-profiles', { album })).profiles).toEqual([]);
  expect((await run('photo-staff-events')).guests).toMatchObject([{ id: use.tap, album }]);
  expect((await desk.tap('replace-photo-profile', { ...photo, seen: former.seen })).ok).toBe(false);
  expect((await desk.tap('edit-photo-staff', { ...add, seen: former.seen })).ok).toBe(false);
  expect((await desk.tap('return-photo-staff', { ...add, consent: false, seen: former.seen })).ok).toBe(false);
  await run('return-photo-staff', { ...add, seen: former.seen, tap: 'return-first' });
  const back = (await run('list-photo-staff')).profiles[0];
  expect(back.left || back.photo).toBeFalsy();
  await run('retire-photo-profile', { id, tap: 'retire-first', seen: back.seen, consent: true });
  expect((await desk.tap('add-photo-staff', add)).ok).toBe(false);
  expect((await run('list-photo-staff')).removed).toEqual([id]);
}, 240_000);
