/** Two independently paired staff browsers. A fictional shared sample on
 * the issuing side, genuine Customer Desk recipes on a disposable Recued. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { makeDevice, fits } from '../helpers/browser.mjs';
import { startFloor } from '../helpers/shop.mjs';
import { kits } from '../helpers/setup.mjs';
import { makeSetup } from '../../app/server/setup.mjs';
import { makeStandIns } from '../../app/server/stand-ins.mjs';
import { makeWorkshop } from '../../app/server/workshop.mjs';
import { startApp } from '../../app/server/main.mjs';
import { makeDoor } from '../../app/server/door.mjs';
import { DEFAULTS, writeConfig } from '../../app/server/config.mjs';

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
          reasons: ['Headcount unknown'], evidence: [{ field: 'identity', value: 'Birch Lane', observed: at, url: 'https://birchlane.example/' }] }] } };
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
  writeConfig({ ...config, industry: crm.id, board_key: floor.people.Board.key,
    people: [person('Taylor', 'manager', manager.contract_id)] }, join(root, 'apps', crm.id, 'config.json'));
  const office = makeDevice({ size: 'desk' }), mobile = makeDevice();
  const workshop = makeWorkshop({ kits: [marketing, crm], file, settings: { current }, ports: { staff: 0, customer: 0 },
    log: m => assert.fail(m), create(options) {
      const { settings, file } = options, id = settings.current.industry, folder = dirname(file);
      const standIns = makeStandIns();
      const setup = makeSetup({ ...options, standIns, pictures: join(folder, 'pictures'), shop: () => site.app?.shop });
      const site = { settings, file, setup, standIns,
        async start() { site.app = await startApp(settings.current, { folder, setup, standIns, ...(id === marketing.id && { door }) }); },
        async stop() { await setup.stop(); await site.app?.stop(); } };
      sites.set(id, site);
      return site;
    } });
  t.after(async () => {
    await mobile.end(); await office.end(); await workshop.stop(); await floor.stop();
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
  book.access = 'read';
  await click(sender, 'Refresh');
  await sender.locator('.au-explore').getByText('Read only').waitFor();
  assert.equal(await sender.getByRole('button', { name: /Hand off|Review keep|Review dismiss/ }).count(), 0);
  book.access = 'decide';
  await click(sender, 'Refresh');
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
  await receive(await offer());
  await click(receiver, 'Create a company');
  await click(receiver, 'Confirm handoff');
  await receiver.getByText(/Discovery recorded/).waitFor();
  await receiver.locator('.au-prospect').click();
  await fits(receiver, 'Prospect milestones', 'dialog .au-content *');
  await click(receiver, 'Record conversation');
  await receiver.getByLabel('What happened?').fill('Requirements call');
  await click(receiver, 'Save evidence');
  await click(receiver, 'Correct conversation');
  await receiver.getByLabel('What happened?').fill('Requirements meeting');
  await receiver.getByLabel('Reason for correction').fill('In person');
  await click(receiver, 'Save evidence');
  await receiver.getByText('History updated.').waitFor();
  await click(receiver, 'All prospects');
  await receiver.getByText(/Discovery 1 · Conversation 1 · Trial 0 · Conversion 0/).waitFor();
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
  const { events } = JSON.parse(answer.items[0].details).prospect;
  assert.deepEqual(events.map(e => e.stage), ['discovery', 'conversation', 'conversation']);
  assert.equal(events[2].reason, 'In person');
  assert.deepEqual([...mobile.problems, ...office.problems], []);
});
