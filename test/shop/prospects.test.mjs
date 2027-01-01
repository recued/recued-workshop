/** Two independently paired staff browsers. A fictional shared sample on
 * the issuing side, genuine Customer Desk recipes on a disposable Recued. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { documentStarters } from '../../shared/document-starters.mjs';
import { makeDevice, fits } from '../helpers/browser.mjs';
import { startFloor } from '../helpers/shop.mjs';
import { kits } from '../helpers/setup.mjs';
import { makeSetup } from '../../app/server/setup.mjs';
import { makeStandIns } from '../../app/server/stand-ins.mjs';
import { makeWorkshop } from '../../app/server/workshop.mjs';
import { startApp } from '../../app/server/main.mjs';
import { makeDoor } from '../../app/server/door.mjs';
import { DEFAULTS, writeConfig } from '../../app/server/config.mjs';
import { leavePass } from '../../app/server/pass.mjs';

const marketing = kits.find(k => k.id === 'marketing-desk'), crm = kits.find(k => k.id === 'customer-desk');
const company = marketing.shortlist.companies;
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const sample = () => {
  const at = Date.now(), book = { active: true, id: randomUUID(), revision: 91, decision: 'keep', access: 'decide' };
  const tool = (name, keys = []) => [name.split('/')[1], { name, fields: Object.fromEntries(keys.map(k => [k, {}])), required: [] }];
  const screens = marketing.keys.screens.map(name => tool('recued-workshop/' + name));
  const staff = [tool('recued-workshop/set-up-shop-phone', ['name']), tool(marketing.shortlist.read, ['campaign']),
    tool(company.read, ['campaign']), tool(company.decide, ['campaign', 'revision', 'id', 'decision'])];
  return { book, door: {
    room: () => true, tools: async key => ({ ok: true, tools: new Map(key === 'screens' ? screens : staff) }),
    async run(key, { name }, args) {
      if (name.endsWith('/shop-layouts')) return { ok: true, answer: { layouts: [] } };
      if (name.endsWith('-layout')) return { ok: true, answer: marketing.pack.layout };
      if (name.endsWith('/set-up-shop-phone')) return { ok: true, answer: { id: 'm', name: 'Kim' } };
      if (name === marketing.shortlist.read) return { ok: true, answer: { campaigns: [] } };
      assert.equal(name, company.read);
      if (!book.active) return { ok: false, why: 'off' };
      if (args.campaign === 'list') return { ok: true, answer: { campaigns: [{ id: 'default', name: 'Sample agencies', access: book.access }] } };
      return { ok: true, answer: { campaign: 'default', access: book.access, name: 'Sample agencies', at, revision: book.revision,
        companies: [{ id: book.id, decision: book.decision, name: 'Birch Lane', domain: 'birchlane.example', fit: 'unknown',
          industry: 'CRM services', location: 'Uncited place', reasons: ['Headcount unknown'], evidence: [
            { field: 'identity', value: 'Birch Lane', observed: at, url: 'https://birchlane.example/' },
            { field: 'industry', value: 'CRM services', observed: at, url: 'https://birchlane.example/about' }] }] } };
    },
  } };
};

it('authorizes each app separately and records one prospect across samples with correctable history through real Customer Desk recipes', async t => {
  const floor = await startFloor({ packs: ['shop-app', 'customer-desk'], always: false,
    people: { Board: crm.keys.screens, Manager: crm.jobs[0].recipes } });
  const root = mkdtempSync(join(tmpdir(), 'desk-handoff-')), file = join(root, 'config.json');
  const { book, door } = sample(), sites = new Map();
  const local = { host: '127.0.0.1', port: 0 };
  const config = { ...DEFAULTS, recued: floor.recued, staff_listen: local, customer_listen: local };
  const person = (name, job, contract_id) => ({ name, job, contract_id });
  const current = writeConfig({ ...config, industry: marketing.id, board_key: 'screens',
    people: [person('Kim', 'reviewer', 'issuer')], extras: ['companies-reviewer'] }, file);
  const manager = floor.people.Manager;
  writeConfig({ ...config, industry: crm.id, customer_url: 'https://sales.example', board_key: floor.people.Board.key,
    people: [person('Taylor', 'manager', manager.contract_id)] }, join(root, 'apps', crm.id, 'config.json'));
  const office = makeDevice({ size: 'desk' }), mobile = makeDevice(), owner = makeDevice({ size: 'desk' });
  const workshop = makeWorkshop({ kits: [marketing, crm], file, settings: { current }, ports: { staff: 0, customer: 0 },
    log: m => assert.fail(m), create(options) {
      const { settings, file } = options, id = settings.current.industry, folder = dirname(file);
      const standIns = makeStandIns();
      const setup = makeSetup({ ...options, standIns, pictures: join(folder, 'pictures'), shop: () => site.app?.shop,
        local: 'fixture', askCode: async () => ({ code: 'fixture', url: floor.recued }),
        pair: async () => ({ id: 'fixture', call: floor.owner, open: () => true, leave: async () => true }) });
      const site = { settings, file, setup, standIns, apps: options.apps,
        get ports() { return site.app?.ports ?? options.ports; },
        async start() { site.app = await startApp(settings.current, { folder, setup, standIns, ...(id === marketing.id && { door }) }); },
        async stop() { await setup.stop(); await site.app?.stop(); } };
      sites.set(id, site);
      return site;
    } });
  t.after(async () => {
    await mobile.end(); await office.end(); await owner.end(); await workshop.stop(); await floor.stop();
    rmSync(root, { recursive: true, force: true });
  });
  await floor.allowAhead('Board');
  await floor.allowAhead('Manager');
  await workshop.start();
  const open = async (device, id, key) => {
    const { app, standIns, settings } = sites.get(id);
    const member = settings.current.people[0];
    const code = standIns.give(key, member.contract_id);
    const page = await device.open('http://127.0.0.1:' + app.ports.staff + '/#in=' + code + '&as=phone&name=' + member.name);
    page.setDefaultTimeout(9000);
    return page;
  };
  const sender = await open(mobile, marketing.id, 'fixture-reviewer-key');
  await click(sender, 'Audience explorer');
  await sender.locator('.au-result').getByText('Kept', { exact: true }).waitFor();
  assert.equal(await sender.getByRole('button', { name: /Hand off/ }).count(), 0);
  const enable = on => sites.get(crm.id).setup.changeExtra(null, crm.extras.find(e => e.recipe === crm.prospects.permission), on);
  await enable(true);
  const home = await owner.open(leavePass(root, sites.get(marketing.id).app.ports.staff, true).link);
  home.setDefaultTimeout(10000);
  await click(home, 'Marketing results');
  await click(home, 'See example');
  await home.getByText('Partner agencies', { exact: true }).waitFor();
  await home.getByLabel('Group by').selectOption('size');
  await home.locator('.mr-group').getByText('10–50', { exact: true }).waitFor();
  await fits(home, 'Example results', 'main *');
  await click(home, 'Back to settings');
  home.once('dialog', dialog => dialog.accept());
  await click(home, 'Turn on reporting');
  await home.getByText('Reporting on', { exact: true }).waitFor();
  book.access = 'read';
  await click(sender, 'Refresh');
  await sender.locator('.au-explore').getByText('Read only').waitFor();
  assert.equal(await sender.getByRole('button', { name: /Hand off|Review keep|Review dismiss/ }).count(), 0);
  book.access = 'decide';
  await click(sender, 'Refresh');
  const apps = sites.get(marketing.id).apps;
  const roles = ['customer-desk/manager'];
  await apps.pricing({ action: 'publish', roles, confirmed: true, version: (await apps.pricing({ action: 'read' })).version,
    profile: { name: 'Services', currency: 'EUR', mode: 'added', categories: [{ id: 'item', name: 'Training' }],
      taxes: [{ name: 'VAT', id: 'vat', rate: '20' }], rules: [] } });
  for (const { design } of documentStarters.filter(s => ['proposal', 'invoice', 'receipt'].includes(s.design.kind))) {
    await apps.documents({ action: 'publish', design, roles, issuers: roles, confirmed: true, customerReview: true,
      recordPayments: true, version: (await apps.documents({ action: 'read' })).version });
  }
  const receiver = await open(office, crm.id, manager.key);
  const offer = async () => {
    await click(sender, 'Hand off · Birch Lane');
    await click(sender, 'Create private code');
    const code = await sender.locator('.au-confirm code').textContent();
    await click(sender, 'Done');
    await sender.getByRole('button', { name: 'Hand off · Birch Lane' }).waitFor();
    return code;
  };
  await click(receiver, 'More');
  await click(receiver, 'Prospects');
  const receive = async code => {
    await receiver.getByLabel('Private handoff code').fill(code);
    await click(receiver, 'Review handoff');
  };
  const cancelled = await offer();
  await enable(false);
  await enable(true);
  await receive(cancelled);
  await receiver.getByText(/This code is unavailable/).waitFor();
  await click(receiver, 'Refresh prospects');
  const expired = await offer();
  book.active = false;
  await receive(expired);
  await receiver.getByText(/This code is unavailable/).waitFor();
  await click(receiver, 'Refresh prospects');
  book.active = true;
  await click(sender, 'Refresh');
  await click(sender, 'Hand off · Birch Lane');
  await click(sender, 'Send to manager inbox');
  await sender.getByText(/Sent to the manager inbox/).waitFor();
  assert.equal(await sender.getByRole('button', { name: /Open in Customer Desk/ }).count(), 0);
  const snapshot = await apps.overview(Date.now(), null);
  assert.deepEqual(snapshot.handoffs, { app: crm.id, open: 1, reserved: 0, expiring: 0, approvals: 0 });
  assert.doesNotMatch(JSON.stringify(snapshot), /Birch Lane|Taylor|Sample agencies|birchlane\.example/);
  await click(receiver, 'Refresh inbox');
  await receiver.locator('.au-request').getByText(/Birch Lane/).waitFor();
  await click(receiver, 'Review company');
  await click(receiver, 'Cancel');
  await click(receiver, 'Resume review');
  await click(receiver, 'Create a company');
  await click(receiver, 'Confirm handoff');
  await receiver.getByText(/Discovery recorded/).waitFor();
  await fits(receiver, 'Prospect pipeline', 'dialog .au-content *');
  await click(receiver.getByRole('dialog'), 'Needs attention · 1');
  await receiver.locator('.au-prospect').click();
  await fits(receiver, 'Prospect milestones', 'dialog .au-content *');
  await click(receiver, 'Plan follow-up');
  await receiver.getByLabel('Next action', { exact: true }).fill('Review trial requirements');
  await receiver.getByLabel('Follow-up owner').selectOption({ label: 'Taylor' });
  await receiver.getByLabel('Due date and time').fill('2025-01-14T14:30');
  await click(receiver, 'Save follow-up');
  await receiver.getByRole('button', { name: 'Edit follow-up' }).waitFor();
  await click(receiver, 'Record conversation');
  await receiver.getByLabel('What happened?').fill('Requirements call');
  await click(receiver, 'Save evidence');
  await click(receiver, 'Correct conversation');
  await receiver.getByLabel('What happened?').fill('Requirements meeting');
  await receiver.getByLabel('Reason for correction').fill('In person');
  await click(receiver, 'Save evidence');
  await receiver.getByText('History updated.').waitFor();
  await sale(receiver, apps, sites.get(crm.id).setup);
  await click(receiver, 'All prospects');
  await receiver.getByText(/Discovery 1 · Conversation 1 · Trial 0 · Conversion 0/).waitFor();
  await receiver.locator('.au-lane[aria-label="Conversation"] .au-prospect').getByText('Overdue follow-up').waitFor();
  book.revision = 3;
  book.id = randomUUID();
  await click(sender, 'Refresh');
  await receive(await offer());
  await receiver.getByText(/Already linked/).waitFor();
  assert.doesNotMatch(await sender.locator('body').innerText(), /Taylor|Requirements meeting/);
  const live = makeDoor({ url: floor.recued });
  const tool = (await live.tools(manager.key)).tools.get(crm.prospects.read);
  const { answer } = await live.run(manager.key, tool, {});
  assert.equal(answer.clients.length, 1);
  assert.equal(answer.items.length, 1);
  assert.equal(answer.items[0].client, answer.clients[0].id);
  assert.equal(answer.items[0].assignee, manager.contract_id);
  assert.match(answer.items[0].bell, /^2025-01-1[45]T/);
  assert.equal(JSON.parse(answer.items[0].details).action, 'Review trial requirements');
  const { events, attribution } = JSON.parse(answer.items[0].details).prospect;
  assert.equal(typeof attribution, 'string');
  assert.doesNotMatch(answer.items[0].details, /Sample agencies|CRM services|Uncited place/);
  assert.deepEqual(events.map(e => e.stage), ['discovery', 'conversation', 'conversation']);
  assert.equal(events[2].reason, 'In person');
  // The owner links these two particular accounts. The switch opens a
  // preview under the existing manager sign-in, with a scrubbed URL.
  const id = randomUUID();
  current.company = { employees: [{ id, number: '1', name: 'Taylor' }] };
  current.people[0].workshopId = id;
  sites.get(crm.id).settings.current.people[0].workshopId = id;
  const paired = await open(office, marketing.id, 'fixture-reviewer-key');
  await click(paired, 'Audience explorer');
  await click(paired, 'Open in Customer Desk · Birch Lane');
  await paired.getByText(/Already linked/).waitFor();
  assert.equal(new URL(paired.url()).port, String(sites.get(crm.id).app.ports.staff));
  assert.doesNotMatch(paired.url(), /prospect=/);
  await paired.getByText('Requirements meeting', { exact: true }).first().waitFor();
  // Neither the office member nor the marketing reviewer can open owner totals.
  for (const page of [sender, paired]) assert.equal(await page.evaluate(async () => (await (await fetch('/api/setup/marketing-results',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"action":"report"}' })).json()).ok), false);
  const readResults = home.waitForResponse(response => response.url().endsWith('/api/setup/marketing-results'));
  await click(home, 'View results');
  const response = await (await readResults).json();
  assert.equal(response.ok, true, response.say ?? response.why);
  assert.doesNotMatch(JSON.stringify(response), /Birch Lane|birchlane\.example|Requirements meeting|Taylor|Uncited place/);
  assert.equal(response.report.totals.accepted, 1);
  const group = home.locator('.mr-group');
  await group.getByText('Sample agencies', { exact: true }).waitFor();
  assert.deepEqual(await group.locator('dd').allTextContents(), ['1', '1', '0', '0']);
  await click(home, 'Add spend');
  await home.getByRole('dialog', { name: 'Campaign spend' }).waitFor();
  await home.getByRole('combobox', { name: 'Currency', exact: true }).selectOption('CAD');
  await home.getByLabel('Total spend').fill('90.00');
  await click(home, 'Save total');
  await group.getByText(/Per conversation.*CAD.*90/).waitFor();
  await fits(home, 'Owner campaign results', 'main *');
  await home.getByLabel('Group by').selectOption('industry');
  await group.getByText('CRM services', { exact: true }).waitFor();
  await home.getByLabel('Group by').selectOption('location');
  await group.getByText('Unknown', { exact: true }).waitFor();
  assert.doesNotMatch(await home.locator('main').innerText(), /Uncited place|Birch Lane|birchlane.example|Requirements meeting|Taylor/);
  const site = sites.get(crm.id);
  const register = await apps.documents({ action: 'read' });
  const published = await apps.documents({ action: 'publish', version: register.version, confirmed: true,
    design: documentStarters.find(s => s.design.kind === 'order').design, roles, issuers: roles, ownerReview: true });
  const prepare = body => site.setup.documentFor('manager', body, site.settings.current.people[0]);
  const input = { id: published.templates.at(-1).id, number: 1, date: register.today,
    answers: { customer: 'Private recipient', work: 'Private instruction' } };
  const { review } = prepare({ ...input, action: 'preview' });
  const request = prepare({ ...input, review, action: 'submit', confirmed: true });
  assert.equal(request.request?.state, 'pending', request.say);
  await dailyReview(home, site.app.ports.staff, paired);
  await click(home, 'Marketing results');
  home.once('dialog', dialog => dialog.accept());
  await click(home, 'Turn off reporting');
  await home.getByText('Reporting off', { exact: true }).waitFor();
  await click(home, 'Overview');
  await home.getByText('Reporting is off.', { exact: false }).waitFor();
  assert.equal(await home.getByRole('button', { name: 'Check outcomes' }).count(), 0);
  await correctPayment(home);
  assert.deepEqual([...mobile.problems, ...office.problems, ...owner.problems], []);
});

async function sale(page, apps, setup) {
  const active = page.locator('dialog[open]').last();
  const issue = async receipt => {
    await click(active, 'Preview document');
    await click(active, 'Review and issue');
    if (receipt) await active.getByLabel('I confirm this payment was received.').check();
    await click(active, 'Issue document');
    await active.getByRole('button', { name: 'Done' }).waitFor();
  };
  await click(page, 'Prepare quotation');
  assert.equal(await active.getByLabel('Prepared for', { exact: true }).inputValue(), 'Birch Lane');
  await active.getByLabel('Description').fill('Training');
  await active.getByLabel('Unit price').fill('100');
  await issue();
  await click(active, 'Done');

  const [quote] = (await apps.documents({ action: 'history' })).rows;
  const invitation = await apps.documents({ action: 'invite', entry: quote.id, number: quote.number, confirmed: true, days: 7 });
  const token = invitation.link.split('#')[1], review = setup.documentReview({ action: 'open', token });
  assert.doesNotMatch(JSON.stringify(review), /Requirements meeting|prospect|Sample agencies|Taylor/);
  assert.equal(setup.documentReview({ action: 'respond', token, proof: review.proof, number: quote.number,
    confirmed: true, name: 'Sam', state: 'accepted' }).state, 'accepted');
  await click(page, 'Linked documents');
  await active.locator('.doc-history-item').getByText('Customer approved').waitFor();
  await click(active, 'Open Q-000001');
  await click(active, 'Prepare invoice');
  const date = active.getByLabel('Document date', { exact: true });
  const today = Date.parse(await date.inputValue());
  const daysAgo = days => new Date(today - days * 86400000).toISOString().slice(0, 10);
  await date.fill(daysAgo(10));
  await active.getByLabel('Due date', { exact: true }).fill(daysAgo(3));
  await issue();
  await click(active, 'Record payment');
  await active.getByLabel('Amount received').fill('25.40');
  await active.getByLabel('Payment method').selectOption({ label: 'Cash' });
  await active.getByLabel('Internal reference').fill('Private ref');
  await active.getByLabel('I confirm this money was received.').check();
  await fits(page, 'Record payment', 'dialog[open]:last-of-type .doc-stack *');
  await click(active, 'Confirm payment');
  await active.getByText('EUR 94.60').waitFor();
  await fits(page, 'Part-paid invoice', 'dialog[open]:last-of-type .doc-source *');
  await click(active, 'Prepare receipt');
  await issue(true);
  const paper = await active.locator('.doc-paper').innerText();
  assert.match(paper, /25\.40/);
  assert.doesNotMatch(paper, /Paid in full|Private ref|120\.00|94\.60/i);
  await click(active, 'Done');
  await active.getByRole('button', { name: 'View R-000001' }).waitFor();
  await click(active, 'Done');
  await click(active, 'Back to list');
  await active.getByLabel('Document status').selectOption('overdue');
  await active.getByText(/EUR 94.60 outstanding.*Overdue/).waitFor();
  assert.equal(await active.getByRole('button', { name: /^Open / }).count(), 1);
  await active.getByLabel('Document status').selectOption('');
  await active.getByRole('button', { name: 'Open R-000001' }).waitFor();
  await click(active, 'Close list');
}

async function correctPayment(home) {
  await click(home, 'Documents');
  const invoice = home.locator('.wm-apps section').filter({ has: home.getByRole('heading', { name: 'Invoice', exact: true }) });
  await click(invoice, 'Edit design');
  assert.equal(await home.getByLabel('Due date field').inputValue(), 'due');
  assert.ok(await home.getByLabel('Let issuers record payments').isChecked());
  await click(home, 'Cancel');
  await click(home, 'Issued documents');
  const active = home.locator('dialog[open]').last();
  await click(active, 'Open INV-000001');
  await click(active, 'View R-000001');
  await click(active, 'Void document');
  await active.getByLabel('Reason for voiding').fill('Wrong invoice');
  await click(active, 'Confirm void');
  await active.getByText(/Voided .*Wrong invoice/).waitFor();
  await click(active, 'View INV-000001');
  await click(active, 'Reverse payment');
  await active.getByLabel('Reason for reversal').fill('Wrong invoice');
  await active.getByLabel('I checked this correction.').check();
  await click(active, 'Confirm reversal');
  await active.getByText('Reversed', { exact: true }).waitFor();
  await active.getByText('EUR 0.00', { exact: true }).waitFor();
  await click(active, 'Back to list');
  await active.getByText(/EUR 120.00 outstanding/).waitFor();
  await click(active, 'Close list');
}

async function dailyReview(home, staffPort, paired) {
  const overview = home.waitForResponse(r => r.url().endsWith('/api/setup/manager'));
  await click(home, 'Overview');
  const view = await (await overview).json();
  assert.equal(view.register.overdue, 1);
  assert.equal(view.register.pending, 1);
  assert.equal(view.handoffs.open, 0);
  assert.equal(view.apps.find(a => a.id === marketing.id).report.tracking, false);
  const lists = view.apps.find(a => a.id === crm.id).report.lists;
  assert.equal(lists[0].workload?.open, 0, JSON.stringify(lists));
  assert.ok(lists.every(l => l.metrics), JSON.stringify(lists));
  assert.doesNotMatch(JSON.stringify(view), /Birch Lane|Taylor|Sample agencies|Private ref|Private recipient|Private instruction|Requirements meeting|conversation/);
  const area = home.getByRole('region', { name: 'Daily review' });
  const follow = area.getByRole('link', { name: 'Open overdue follow-ups', exact: true });
  const href = await follow.getAttribute('href');
  assert.equal(href, 'http://127.0.0.1:' + staffPort + '/#/' + crm.layout + '/office?overview=Overdue');
  // Only the already paired staff browser gets the list. Opening the
  // shortcut selects the same filter as the office's Overdue tile.
  const staff = await paired.context().newPage();
  try {
    staff.setDefaultTimeout(9000);
    await staff.goto(href);
    await click(staff, 'Filters');
    assert.ok(await staff.getByLabel('Overdue follow-ups only').isChecked());
  } finally { await staff.close(); }
  await click(area, 'View overdue');
  const issued = home.getByRole('dialog', { name: 'Issued documents' });
  assert.equal(await issued.getByLabel('Document status').inputValue(), 'overdue');
  await issued.getByText(/EUR 94.60 outstanding.*Overdue/).waitFor();
  await click(issued, 'Close list');
  await click(area, 'Approvals');
  await click(area, 'Review requests');
  const requests = home.getByRole('dialog', { name: 'Approval requests' });
  assert.equal(await requests.getByLabel('Request status').inputValue(), 'pending');
  await click(requests, 'Open request 1');
  const copy = home.getByRole('dialog', { name: 'Document request' });
  await copy.getByText('Private instruction', { exact: true }).first().waitFor();
  await click(copy, 'Back to requests');
  await click(requests, 'Close requests');
  const original = home.viewportSize();
  await home.setViewportSize({ width: 360, height: 760 });
  for (const name of ['Approvals', 'Customer commitments', 'Staff workload', 'Automations & handoffs', 'Sales & marketing']) {
    await click(area, name);
    await fits(home, name, 'main *');
  }
  await area.getByText('EUR', { exact: true }).waitFor();
  assert.deepEqual(await area.locator('dl').first().locator('dd').allTextContents(), ['0.00', '25.40', '94.60', '94.60']);
  const read = home.waitForResponse(r => r.url().endsWith('/api/setup/marketing-results'));
  await click(area, 'Check outcomes');
  const response = await (await read).json();
  assert.deepEqual(response.outcomes.totals, { accepted: 1, conversation: 1, trial: 0, conversion: 0 });
  assert.doesNotMatch(JSON.stringify(response), /Sample agencies|CRM services|Birch Lane|groups|cost/);
  await area.getByText('Conversations', { exact: true }).waitFor();
  await fits(home, 'Owner outcomes', 'main *');
  await home.setViewportSize(original);
  await fits(home, 'Desktop outcomes', 'main *');
  await click(area, 'Staff workload');
  await click(area, 'Sales & marketing');
  assert.equal(await area.getByText('Conversations', { exact: true }).count(), 0);
}
