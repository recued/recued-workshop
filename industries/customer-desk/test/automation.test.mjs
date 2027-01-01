import assert from 'node:assert/strict';
import { it } from 'node:test';
import { dashboard } from '../../../app/server/dashboard.mjs';
import { readKits } from '../../../app/server/kits.mjs';
import { defaults } from '../../../app/page/automation.js';
import { fits, makeDevice, signIn } from '../../../test/helpers/browser.mjs';
import { startShop } from '../../../test/helpers/shop.mjs';

const kit = (await readKits()).find((k) => k.id === 'customer-desk');
const click = (where, name) => where.getByRole('button', { name, exact: true }).click();
const label = (where, name) => where.getByLabel(name, { exact: true });
const dialog = (page) => page.locator('dialog[open]').last();
const post = (page, path, body) => page.evaluate(async ([path, body]) => {
  const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: response.status, ...await response.json() };
}, [path, body]);
const rules = (page, action = 'list', more) => post(page, '/api/register/automations', { action, layout: kit.layout, ...more });
const noonZone = () => {
  const offset = new Date().getUTCHours() - 12;
  return offset ? 'Etc/GMT' + (offset > 0 ? '+' : '') + offset : 'UTC';
};
const register = async (page) => (await post(page, '/api/run', { layout: kit.layout, recipe: kit.automations.recipes.read, args: {}, reads: true })).answer;

it('a manager practices, enables and reviews internal work across phone restarts, with no access for office staff', { timeout: 180_000 }, async () => {
  const { identify, read, create, note } = kit.automations.recipes;
  const people = { Owner: kit.jobs[0].recipes, Office: kit.jobs[1].recipes, Auto: [identify, read, create, note], Board: kit.keys.screens, Page: kit.keys.customers };
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people }, { industry: kit.id });
  const phone = makeDevice(), office = makeDevice({ size: 'desk' });
  try {
    const { floor } = shop;
    for (const name of Object.keys(people)) await floor.allowAhead(name);
    shop.config.people = ['Owner', 'Office'].map((name, i) => ({ name, job: kit.jobs[i].id, contract_id: floor.people[name].contract_id }));
    const worker = await signIn(office, shop.staff, floor.people.Office.key, { name: 'Office' });
    assert.equal((await rules(worker)).status, 403);
    let page = await signIn(phone, shop.staff, floor.people.Owner.key, { name: 'Owner' });
    await click(page, 'Add contact');
    await label(page, 'Display name').fill('Sam Lee');
    await click(page, 'Save contact');
    await click(page, 'More');
    await click(dialog(page), 'Shift desk');
    await click(dialog(page), 'Handover');
    await label(dialog(page), 'Note for next shift').fill('Check new contacts');
    await click(dialog(page), 'Leave handover');
    await dialog(page).getByRole('button', { name: 'Mark done' }).waitFor();
    const handover = await post(worker, '/api/operations', { layout: kit.layout, source: 'office', action: 'list' });
    assert.equal(handover.notes[0].note, 'Check new contacts');
    assert.equal(handover.manager, false);
    await page.keyboard.press('Escape');
    await click(page, 'More');
    await click(dialog(page), 'Automations');
    await click(dialog(page), 'Welcome a new contact');
    const edit = dialog(page);
    await label(edit, 'Wait').fill('0');
    await edit.getByText(/Working hours and holidays/).click();
    // Noon in the chosen zone, including when the test runs near midnight.
    await label(edit, 'Time zone').fill(noonZone());
    await label(edit, 'Sat').check();
    await label(edit, 'Sun').check();
    await label(edit, 'Ask a manager before acting').check();
    await label(edit, 'Include existing matches and overdue dates').check();
    await fits(page, 'automation editor');
    await click(edit, 'Try practice');
    await dialog(page).getByText(/Welcome Robin Lee/).waitFor();
    await click(dialog(page), 'Close');
    await click(edit, 'Preview matches');
    await dialog(page).getByText(/Welcome Sam Lee/).waitFor();
    await click(dialog(page), 'Close');
    assert.equal((await register(page)).items.length, 0);
    await click(edit, 'Save paused');
    await dialog(page).getByText('Paused', { exact: true }).waitFor();
    assert.equal((await rules(page)).enabled, false);
    shop.config.automation_key = floor.people.Auto.key;
    shop.config.contracts = { automation: floor.people.Auto.contract_id };
    await click(dialog(page), 'Refresh rules');
    await click(dialog(page), 'Enable');
    await click(dialog(page), 'Save and enable');
    await click(dialog(page), 'Enable rule');
    await dialog(page).getByText('Enabled', { exact: true }).waitFor();
    await phone.close();
    await new Promise((done) => setTimeout(done, 2200));
    page = await signIn(phone, shop.staff, floor.people.Owner.key, { name: 'Owner' });
    const check = await rules(page);
    assert.equal(check.rules[0].pending[0]?.status, 'review', JSON.stringify(check.rules));
    assert.equal((await register(page)).items.length, 0);
    await click(page, 'More');
    await click(dialog(page), 'Automations');
    await click(dialog(page), 'Approve');
    await dialog(page).getByText(/Create office follow-up · done/).waitFor();
    await rules(page, 'run');
    const { items } = await register(worker);
    assert.equal(items.length, 1);
    assert.equal(items[0].subject, 'Welcome Sam Lee and ask how we can help');
    assert.equal(items[0].changed_by_id, floor.people.Auto.contract_id);
    await fits(page, 'rule history');
    await page.keyboard.press('Escape');
    await click(page, 'More');
    await click(dialog(page), 'Migration assistant');
    await click(dialog(page), 'Contact log files');
    const file = (label, csv) => dialog(page).getByLabel(label + ' file').setInputFiles({
      name: label + '.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await file('Contacts', 'Source,UserID,SyncID,FirstName,CategoryID\nold,007,c1,Robin,grp');
    await file('Categories', 'Source,UserID,SyncID,Name\nold,007,grp,Home');
    await file('Activities', 'Source,UserID,SyncID,ClientID,Description,Date,s10\nold,007,a1,c1,Welcome,2026-12-12 01:15:00,Unit 1');
    await dialog(page).getByLabel('Times without an offset are UTC').check();
    await file('Settings', 'Source,UserID,s10,sn10\nold,007,0,Unit number');
    await dialog(page).getByLabel(/Use this device only/).check();
    await click(dialog(page), 'Compare account');
    // Close the assistant after the contact reaches Recued, before the acknowledgement returns.
    const pause = async (route) => {
      if (route.request().postDataJSON()?.args?.external_id !== 'c1') return route.continue();
      const response = await route.fetch();
      await page.keyboard.press('Escape');
      await route.fulfill({ response });
    };
    await page.route('**/api/run', pause);
    page.once('dialog', (prompt) => prompt.accept());
    await click(dialog(page), 'Start migration');
    await page.locator('dialog[open]').waitFor({ state: 'detached' });
    await page.unroute('**/api/run', pause);
    await page.reload();
    await click(page, 'Review migration');
    await click(dialog(page), 'Resume migration');
    await dialog(page).getByText(/Contacts · 1 source · 1 saved this run · 1 matching/).waitFor();
    await click(dialog(page), 'Start migration');
    await dialog(page).getByText('Migration verified.', { exact: true }).waitFor();
    const saved = await register(worker);
    const imported = saved.clients.find((c) => c.external_id === 'c1'), log = saved.items.find((r) => r.external_id === 'a1');
    assert.equal(saved.clients.filter((c) => c.external_id === 'c1').length, 1);
    assert.equal(JSON.parse(saved.preferences.details).fields.find((f) => f.id === 's10').enabled, false);
    assert.equal(imported.category, 'Home');
    assert.equal(JSON.parse(saved.preferences.details).categories[0].name, 'Home');
    assert.equal(log.client, imported.id);
    assert.equal(log.when_at, '2026-12-12T01:15:00.000Z');
    assert.equal(JSON.parse(log.details).values.s10, 'Unit 1');
    assert.deepEqual([phone.problems, office.problems], [[], []]);
  } catch (error) {
    if (phone.page && !phone.page.isClosed()) console.error(phone.problems, (await phone.page.textContent('body')).slice(-1100));
    throw error;
  } finally { await phone.end(); await office.end(); await shop.stop(); }
});

it('dispatches a won sale after review and posts a note to a worker on another waiting job', { timeout: 120_000 }, async () => {
  const { identify, read, create, note } = kit.automations.recipes;
  const people = { Manager: kit.jobs[0].recipes, Field: kit.jobs[2].recipes, Auto: [identify, read, create, note], Board: kit.keys.screens };
  const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people }, { industry: kit.id });
  const desk = makeDevice({ size: 'desk' }), phone = makeDevice({ engine: 'webkit' });
  try {
    const { floor } = shop;
    for (const name of Object.keys(people)) await floor.allowAhead(name);
    const assignee = floor.people.Field.contract_id;
    shop.config.people = ['Manager', 'Field'].map((name, i) => ({ name, job: i ? 'field' : 'manager', contract_id: floor.people[name].contract_id }));
    shop.config.automation_key = floor.people.Auto.key;
    shop.config.contracts = { automation: floor.people.Auto.contract_id };
    const page = await signIn(desk, shop.staff, floor.people.Manager.key, { name: 'Manager' });
    const field = await signIn(phone, shop.staff, floor.people.Field.key, { name: 'Field' });
    assert.equal((await rules(field)).status, 403);
    const run = async (page, recipe, args, reads = false) => {
      const reply = await post(page, '/api/run', { recipe, args, layout: kit.layout, reads });
      assert.equal(reply.ok, true, reply.say || reply.why);
      return reply.answer;
    };
    const enable = async (name, overrides) => {
      const template = kit.automations.templates.find((t) => t.name === name);
      const rule = { ...defaults(noonZone()), ...template, days: [0, 1, 2, 3, 4, 5, 6], wait: 0, ...overrides };
      const response = await rules(page, 'enable', { rule });
      assert.equal(response.ok, true, response.say);
    };
    await enable('Hand a won sale to service', { owner: assignee });
    await enable('Chase missing parts', { escalate: 0 });
    await run(page, 'add-desk-contact', { id: 'c', tap: 'c1', name: 'Sam', details: '{}' });
    const common = { client: 'c', details: '{}' };
    await run(page, create, { ...common, kind: 'sale', state: 'Won', id: 's', tap: 's1', subject: 'Install' });
    await run(page, create, { ...common, kind: 'job', state: 'Waiting for parts', id: 'j', tap: 'j1', subject: 'Fan', assignee });
    const { rules: [sales] } = await rules(page, 'run');
    assert.equal(sales.pending[0].status, 'review');
    const jobs = async () => (await run(field, 'read-assigned-jobs', {}, true)).items;
    assert.equal((await jobs()).length, 1);
    const { stamp, tap } = sales.pending[0];
    const approval = await rules(page, 'approve', { id: sales.id, version: sales.version, stamp, tap });
    assert.equal(approval.ok, true, approval.say);
    await rules(page, 'run');
    const work = await jobs();
    assert.equal(work.length, 2);
    const created = work.find((r) => r.state === 'Pending');
    assert.equal(created.subject, 'Plan first visit for Sam');
    assert.equal(JSON.parse(created.details).from, 's');
    const overview = await dashboard({ kit, config: shop.config, folder: shop.folder, at: Date.now(), manager: true,
      owner: { call: floor.owner }, connection: 'ok', health: () => ({ warnings: [] }), team: () => ({ accounts: [] }) });
    assert.deepEqual(overview.lists[0].workload, { open: 2, unassigned: 0, unknown: 0,
      roles: [{ name: kit.jobs[2].name, open: 2, active: 1, peak: 2 }] });
    assert.equal(overview.lists.find(list => list.sales).metrics.find(m => m.name === 'Won').count, 1);
    assert.ok(!JSON.stringify(overview).includes(assignee));
    const opened = await run(field, 'open-assigned-job', { id: 'j' }, true);
    assert.deepEqual(opened.notes.map((n) => n.message), ['Check parts availability for Fan']);
    assert.deepEqual([desk.problems, phone.problems], [[], []]);
  } finally { await phone.end(); await desk.end(); await shop.stop(); }
});
