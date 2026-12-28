import assert from 'node:assert/strict';
import { it } from 'node:test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { makeFaceScans } from '../../app/server/face-scan.mjs';
import { readKits } from '../../app/server/kits.mjs';
import { makeDevice, signIn, fits } from '../helpers/browser.mjs';
import { makePerson, tap } from '../helpers/person.mjs';
import { startShop, REPAIR_SHOP } from '../helpers/shop.mjs';
import { ruleDefaults, targets } from '../../app/page/operations-model.js';

const kits = await readKits();
const kitFor = (id) => kits.find((k) => k.id === id);
const start = async (kit, extra = {}) => {
  const people = { Lead: kit.jobs[0].recipes, Staff: kit.jobs[1].recipes, Board: kit.keys.screens,
    Page: kit.keys.customers, Auto: kit.operations.access, ...extra.people };
  if (!people.Page.length) delete people.Page;
  const shop = await startShop({ packs: ['shop-app', ...kit.brings.filter((p) => p.publisher === 'recued-core').map((p) => p.slug), kit.pack.slug],
    ...extra, people }, { industry: kit.id });
  try {
    const { floor } = shop;
    for (const name of Object.keys(people)) await floor.allowAhead(name);
    shop.config.people = ['Lead', 'Staff'].map((name, i) => ({ name, job: kit.jobs[i].id, contract_id: floor.people[name].contract_id }));
    shop.config.automation_key = floor.people.Auto.key;
    shop.config.contracts = { automation: floor.people.Auto.contract_id };
    return shop;
  } catch (e) { await shop.stop(); throw e; }
};
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const dialog = (page) => page.locator('dialog[open]').last();
const label = (page, name) => dialog(page).getByLabel(name, { exact: true });

it('keeps shift work private from the wall, flags long lines without calling numbers and shows the next shift what changed', { timeout: 160000 }, async () => {
  const kit = kitFor('queue-desk');
  const shop = await start(kit, { runs: kit.first.map((r) => [r.recipe, r.values]), people: { Wall: kit.jobs.at(-1).recipes } });
  const device = makeDevice();
  try {
    const desk = await makePerson(shop, 'Lead', kit.layout), staff = await makePerson(shop, 'Staff', kit.layout);
    const post = (person, action, more) => person.post('/api/operations', { layout: kit.layout, source: 'line', action, ...more });
    assert.equal((await post(await makePerson(shop, 'Wall', kit.layout), 'list')).why, 'off');
    assert.equal((await post(staff, 'field', { name: 'Private', type: 'text', version: 0 })).ok, false);
    const first = await desk.run('give-queue-number', { queue: 'general', tap: tap(), people: 1, visitor_name: 'Sam' });
    const initial = await post(desk, 'list');
    assert.equal(initial.rows[0].id, first.id);
    const row = initial.rows[0], target = { item: row.id, revision: row.revision, since: row.since };
    const link = await post(desk, 'pass', target);
    assert.ok(link.pass?.image.startsWith('data:image/png'), JSON.stringify(link).slice(0, 140));
    const publicPage = await fetch(link.pass.url);
    assert.equal(publicPage.status, 200);
    const content = await publicPage.text();
    assert.match(content, /A-1/);
    assert.doesNotMatch(content, /Sam|Department/);
    await post(desk, 'revokePass', target);
    assert.equal((await fetch(link.pass.url)).status, 404);
    const rule = { ...ruleDefaults('UTC'), ...initial.templates[1], count: 1 };
    const flagged = await post(desk, 'enable', { rule, version: initial.version });
    assert.equal(flagged.alerts.length, 1);
    const state = await post(staff, 'list');
    assert.equal(state.rows[0].stage, 'waiting');
    const page = await signIn(device, shop.staff, shop.floor.people.Lead.key, { name: 'Lead' });
    await page.goto(shop.staff + '/#/' + kit.layout + '/line');
    await page.locator('[data-shift]').filter({ hasText: '1' }).waitFor();
    await click(page, 'Shift desk');
    await dialog(page).getByText(/Consider another counter/).waitFor();
    await click(dialog(page), 'Handover');
    await label(page, 'Note for next shift').fill('Cover the desk at noon');
    await dialog(page).getByText('Draft saved on this device', { exact: true }).waitFor();
    await page.reload();
    await click(page, 'Shift desk');
    await click(dialog(page), 'Recovery · 1');
    await click(dialog(page), 'Resume handover');
    assert.equal(await label(page, 'Note for next shift').inputValue(), 'Cover the desk at noon');
    await click(dialog(page), 'Leave handover');
    await dialog(page).getByRole('button', { name: 'Mark done' }).waitFor();
    await click(dialog(page), 'All records');
    await dialog(page).getByRole('button', { name: /A-1/ }).click();
    await label(page, 'Department').fill('Collections');
    await click(dialog(page), 'Save details');
    await dialog(page).getByRole('button', { name: /A-1/ }).click();
    await click(dialog(page), 'Create status QR');
    await dialog(page).getByRole('img', { name: 'Live status QR' }).waitFor();
    await click(dialog(page), 'Close');
    await dialog(page).getByRole('button', { name: /A-1/ }).click();
    await click(dialog(page), 'Prepare message');
    await label(page, 'Channel').selectOption('Manual');
    await label(page, 'Recipient').fill('Visitor at desk');
    await click(dialog(page), 'Review message');
    assert.equal((await post(desk, 'list')).messages.length, 0);
    await click(dialog(page), 'Approve draft');
    await click(dialog(page), 'Done');
    await click(dialog(page), 'Messages');
    await click(dialog(page), 'Mark sent');
    await click(dialog(page), 'Confirm delivery');
    await dialog(page).getByText(/Waiting update · Confirmed delivered/).waitFor();
    await click(dialog(page), 'Automations');
    await click(dialog(page), 'Long wait');
    await click(dialog(page), 'Try practice');
    await dialog(page).getByText(/Check on Sample record/).first().waitFor();
    await fits(page, 'rules on a staff phone', 'dialog[open] *');
    const inbox = await post(staff, 'list');
    const note = inbox.tasks.find((t) => t.kind === 'note');
    const take = { op: 'take', key: note.key, token: note.token };
    const mine = await post(staff, 'task', take);
    assert.equal(mine.tasks.find((t) => t.key === note.key).assigned, mine.me);
    assert.equal((await post(desk, 'task', take)).ok, false);
    await click(dialog(page), 'Close');
    await click(dialog(page), 'Close');
    await click(dialog(page), 'End of day');
    await dialog(page).getByText(/Cover the desk at noon/).first().waitFor();
    const other = await post(staff, 'list');
    assert.equal(other.notes[0].note, 'Cover the desk at noon');
    assert.equal(other.rows[0].values.base0, 'Collections');
    assert.ok(other.unread > 0);
    await staff.run('call-next-number', { queue: 'general', counter: 'counter-1', tap: tap() });
    const report = await post(desk, 'run', { version: other.version });
    assert.equal(report.alerts.length, 0);
    assert.equal(report.reports[0].waits, 1);
    assert.deepEqual(device.problems, []);
  } catch (error) {
    if (device.page) console.error(device.problems, (await device.page.innerText('body')).slice(-850));
    throw error;
  } finally { await device.end(); await shop.stop(); }
});

it('binds persistent imports to an event, safely resumes the same files and never approves them', { timeout: 150000 }, async () => {
  const kit = kitFor('event-photos'), c = kit.operations.camera;
  const local = !!makeFaceScans().check;
  const scan = local ? [c.scan, c.save] : [];
  const shop = await start(kit, { people: { Lead: [...kit.jobs[0].recipes, ...scan], Import: [c.read, c.identify, c.add, ...scan] } });
  try {
    const actor = await makePerson(shop, 'Lead', kit.layout), album = 'first-night';
    await actor.run('start-photo-event', { title: 'First night', tap: album });
    const dir = join(shop.folder, 'Exports');
    await mkdir(dir);
    shop.config.camera_folder = dir;
    shop.config.import_key = shop.floor.people.Import.key;
    shop.config.contracts.imports = shop.floor.people.Import.contract_id;
    const path = '/api/album?layout=' + kit.layout + '&album=' + album + '&action=background';
    const jpeg = await readFile(new URL('../../app/page/practice-portrait.jpg', import.meta.url));
    if (local) {
      shop.config.extras = [c.scan];
      const library = (action, args) => actor.post(path.replace('background', 'library-' + action), args);
      const details = { name: 'Guest', code: '001', email: '', photo: jpeg.toString('base64'), consent: true };
      const { digest } = await library('check', details);
      assert.ok(digest);
      assert.ok((await library('add', { ...details, digest })).ok);
      const [p] = (await library('list', {})).profiles;
      assert.ok((await library('enrol', { id: p.id, seen: p.seen, consent: true })).ok);
    }
    const status = () => actor.post(path, { action: 'status' });
    const info = await status();
    const startWatch = { action: 'start', home: info.attached.home, confirmed: true };
    assert.equal((await actor.post(path, { ...startWatch, scan: true })).ok, false);
    const on = await actor.post(path, { ...startWatch, scan: local, consent: local });
    assert.equal(on.running, true, on.say);
    await writeFile(join(dir, 'First.jpg'), jpeg);
    await writeFile(join(dir, 'Copy.jpg'), jpeg);
    const read = async () => (await actor.post('/api/run', { recipe: c.read, layout: kit.layout, args: { album }, reads: true })).answer;
    for (let i = 0; i < 25 && !(await status()).added; i++) await new Promise((done) => setTimeout(done, 1000));
    assert.equal((await status()).added, 1, JSON.stringify(await status()));
    if (local) {
      for (let i = 0; i < 35 && !(await status()).scanned && (await status()).running; i++) await new Promise((done) => setTimeout(done, 1000));
      assert.ok((await status()).scanned, JSON.stringify(await status()));
    }
    const photos = (await read()).pictures;
    assert.equal(photos.length, 1);
    assert.equal(photos[0].state, 'new');
    const board = await actor.post('/api/operations', { layout: kit.layout, source: 'people', action: 'list', album });
    assert.ok(board.rows.some((r) => r.stage === 'new'));
    if (local) {
      assert.ok(board.rows.some((r) => r.stage === 'pending'));
      const guest = board.rows.find((r) => r.guest);
      const shots = await actor.post('/api/operations', { layout: kit.layout, source: 'people', action: 'plan', album,
        item: guest.id, ref: guest.ref, revision: guest.revision, plan: { required: 'Portrait with colleagues', checked: false } });
      assert.ok(shots.tasks.find((t) => t.item === guest.id).reason.includes('Portrait with colleagues'));
    }
    assert.equal(board.events.filter((e) => e.what === 'Photo imported').length, 1);
    assert.equal((await actor.post(path, { action: 'stop', instance: on.instance })).running, false);
  } finally { await shop.stop(); }
});

it('keeps private contact work away from mechanics and preserves garage fields across a rename', { timeout: 120000 }, async () => {
  const kit = kitFor('auto-repair'), shop = await start(kit, { runs: REPAIR_SHOP.runs });
  try {
    const desk = await makePerson(shop, 'Lead'), tech = await makePerson(shop, 'Staff');
    const post = (person, action, more) => person.post('/api/operations', { layout: kit.layout, source: 'cars', action, ...more });
    assert.equal((await post(tech, 'list', { source: 'contact' })).why, 'off');
    await desk.run('receive-car', { tap: tap(), car: 'Hatchback', plate: 'ABC', customer_name: 'Rob', wrong: 'Engine' });
    const s = await post(tech, 'list'), r = s.rows[0];
    const fields = { version: s.version, item: r.id, ref: r.ref, revision: r.revision, values: { ...r.values, base0: 'VIN1' }, assigned: shop.floor.people.Staff.contract_id };
    assert.ok((await post(tech, 'details', fields)).ok);
    assert.equal((await post(tech, 'details', fields)).ok, false);
    const saved = await post(desk, 'field', { id: 'base0', name: 'Identification', version: s.version, type: 'text' });
    assert.equal(saved.rows[0].values.base0, 'VIN1');
    assert.equal(saved.fields[0].name, 'Identification');
    const ref = (r) => ({ item: r.id, revision: r.revision, ref: r.ref });
    const part = { name: 'Filter', state: 'ordered', quantity: 1, supplier: 'Local', due: '2027-01-04' };
    const ordered = await post(tech, 'plan', { ...ref(saved.rows[0]), plan: { minutes: 45, parts: [part] } });
    const work = ordered.rows[0];
    assert.ok(work.plan.parts[0].ordered);
    const delayed = { ...ruleDefaults('UTC'), ...saved.templates.find((t) => t.name === 'Delayed parts') };
    assert.equal(targets(delayed, ordered.rows, Date.now()).length, 1);
    assert.ok(ordered.tasks.some((t) => t.reason.includes('outstanding')));
    const arrived = await post(tech, 'plan', { ...ref(work), plan: { minutes: 45, parts: [{ ...work.plan.parts[0], state: 'received' }] } });
    assert.equal(arrived.rows[0].plan.parts[0].ordered, work.plan.parts[0].ordered);
    assert.ok(arrived.rows[0].plan.parts[0].received);
    assert.equal(targets(delayed, arrived.rows, Date.now()).length, 0);
    assert.ok(!arrived.tasks.some((t) => t.reason.includes('outstanding')));
    const custom = await post(desk, 'template', { name: 'Ready', text: 'Your order has arrived' });
    const send = { ...ref(arrived.rows[0]), template: custom.communication.at(-1).id, revisionOfTemplate: 1,
      channel: 'Email', text: 'Hello Rob, your order has arrived', recipient: 'rob@example.com' };
    assert.equal((await post(desk, 'approve', send)).ok, false);
    assert.equal((await post(tech, 'approve', { ...send, confirmed: true })).ok, false);
    const approved = await post(desk, 'approve', { ...send, confirmed: true });
    assert.doesNotMatch(JSON.stringify(approved.messages), /Hello Rob|rob@example/);
    const msg = { ...ref(arrived.rows[0]), id: approved.messages[0].id, status: 'Approved', result: 'Sent' };
    assert.equal((await post(desk, 'receipt', msg)).messages[0].status, 'Sent');
    assert.equal((await post(desk, 'receipt', msg)).ok, false);
    assert.equal((await post(desk, 'list', { source: 'contact' })).ok, true);
  } finally { await shop.stop(); }
});
