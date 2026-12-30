import assert from 'node:assert/strict';
import { it } from 'node:test';
import { startApp } from '../../../app/server/main.mjs';
import { makeDevice, fits, reviewInstall } from '../../../test/helpers/browser.mjs';
import { start, kits } from '../../../test/helpers/setup.mjs';
import { makeOwner } from '../../../test/helpers/owner.mjs';
import { leavePass } from '../../../app/server/pass.mjs';

const kit = kits.find(k => k.id === 'marketing-desk');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const watch = (page, text) => page.getByText(text, { exact: true }).first().waitFor({ timeout: 5500 });

it('compares whole sample groups and tries both roles before pairing, without a network request', async t => {
  const at = await start({ local: null, address: async () => null }), device = makeDevice({ engine: 'webkit' });
  t.after(async () => { await device.end(); await at.end(); });
  const page = await device.open(leavePass(at.folder, at.port).link);
  page.setDefaultTimeout(6500);
  await page.locator('.pick-kit').filter({ hasText: kit.name }).click();
  const calls = [];
  page.on('request', request => calls.push(request.url()));
  await click(page, 'Try a morning review');
  await watch(page, 'Keep all 2 finds');
  await fits(page, 'Practice review');
  await page.getByLabel('Search groups').fill('auditor');
  await watch(page, 'Group 1 of 1');
  assert.equal(await page.locator('article').count(), 2);
  assert.equal(await page.locator('article a').count(), 0);
  await page.getByRole('radio').last().check();
  await click(page, 'Pass on this find');
  await page.getByLabel('Reason', { exact: true }).selectOption('expertise');
  await click(page, 'Confirm pass');
  await watch(page, 'Passed on one find · Outside our expertise.');
  assert.equal(await page.locator('article').count(), 1);
  assert.match(await page.locator('article h3').textContent(), /shift changes/);
  await click(page, 'Keep find');
  await click(page, 'Confirm keep');
  await watch(page, 'Find kept.');
  await page.getByLabel('Shared campaign', { exact: true }).selectOption('2');
  await watch(page, 'Read only');
  assert.equal(await page.getByRole('button', { name: /Keep|Pass on/ }).count(), 0);
  await click(page, 'Finish practice');
  assert.deepEqual(calls, []);
  assert.deepEqual(device.problems, []);
});

function fixture() {
  const groups = [['north', 'west'], ['third']];
  const finds = [
    { id: 'north', source: 'forum', group: groups[0], title: 'Night shifts <b>at a hotel</b>', excerpt: 'Cover the desk', published: 1798588700000, url: 'https://example.org/shift' },
    { id: 'west', source: 'hn', group: groups[0], title: 'A rota for reception', excerpt: 'Swapping shifts online', url: 'javascript:alert(1)' },
    { id: 'third', source: 'dev', group: groups[1], title: 'Train new staff', excerpt: 'A training checklist', url: 'https://example.org/training' },
  ];
  const campaigns = [{ id: 'default', name: 'Independent hotels', access: 'decide' }, { id: 'second', name: 'Weekends', access: 'read' }];
  const book = { finds, campaigns, revision: 84050000672011, writes: [], checks: 0 };
  const tool = (name, fields = []) => [name.split('/').at(-1), { name, fields: Object.fromEntries(fields.map(f => [f, {}])), required: [] }];
  const board = ['shop-layouts', 'marketing-desk-layout'].map(name => tool('recued-workshop/' + name));
  const person = [tool('recued-workshop/set-up-shop-phone', ['name']), tool(kit.shortlist.read, ['campaign']),
    tool(kit.shortlist.decide, ['campaign', 'revision', 'id', 'decision'])];
  const door = {
    room: () => true,
    tools: async key => ({ ok: true, tools: new Map(key === 'screens' ? board : person) }),
    async run(key, { name }, args) {
      if (name.endsWith('/shop-layouts')) return { ok: true, answer: { layouts: [] } };
      if (name.endsWith('-layout')) return { ok: true, answer: kit.pack.layout };
      if (name.endsWith('/set-up-shop-phone')) return { ok: true, answer: { id: 'p', name: 'Alex' } };
      if (name === kit.shortlist.read) {
        if (args.campaign === 'list') return { ok: true, answer: { campaigns: book.campaigns } };
        const selected = book.campaigns.find(c => c.id === args.campaign);
        if (!selected) return { ok: false, why: 'off' };
        const answer = { ...selected, campaign: selected.id, revision: book.revision, finds: selected.id === 'default' ? book.finds : [] };
        if (selected.id === 'default' && book.wait) await book.wait;
        return { ok: true, answer };
      }
      assert.equal(name, kit.shortlist.decide);
      book.writes.push(args);
      if (book.writes.length === 1) {
        book.revision = 211;
        book.finds = finds.map(f => ({ ...f, group: [f.id] }));
        return { ok: false, why: 'moved' };
      }
      return { asked: true, ref: 'private-ref' };
    },
    async follow(key, ref) {
      assert.equal(ref, 'private-ref');
      if (!book.checks++) return { asked: true };
      book.finds = finds.slice(2);
      return { ok: true, answer: { accepted: true, revision: ++book.revision } };
    },
  };
  return { book, door };
}

const ownerWithCampaigns = () => {
  const market = { 'shop-app': { version: 1 }, 'marketing-desk': { version: 1, brings: ['shop-app', 'marketing-audience-growth'] } };
  return makeOwner({ market, packs: { 'marketing-audience-growth': { version: 5, publisher: 'recued-core', access: 'read' } } });
};

it('shows campaign permissions before install and checks a reviewer grant again after setup', async t => {
  const owner = ownerWithCampaigns();
  const at = await start({ owner }), device = makeDevice({ size: 'desk' });
  t.after(async () => { await device.end(); await at.end(); });
  const page = await device.open(at.link());
  page.setDefaultTimeout(7000);
  await page.locator('.pick-kit').filter({ hasText: kit.name }).click();
  await reviewInstall(page, { phones: false });
  await page.locator('.does li').filter({ hasText: 'Reviewer' }).locator('summary').click();
  assert.match(await page.locator('.does').innerText(), /core.work-entity.campaign.decide/);
  assert.equal(owner.alive().length, 0);
  await page.locator('.go .main').click();
  await page.getByText(/Marketing Desk is (ready|installed)/).first().waitFor();
  const account = owner.named('Marketing Desk · Owner');
  account.may.delete('core.work-entity.campaign.decide');
  await click(page, 'Check my setup');
  await page.getByText(/Check the reviewer’s account/).first().waitFor();
  assert.deepEqual(device.problems, []);
});

it('pairs a named phone, changes campaign during a read, handles a stale decision, checks approval and clears a revoked review', async t => {
  const owner = ownerWithCampaigns();
  const { book, door } = fixture();
  let app;
  const at = await start({ owner, shop: () => app?.shop ?? null });
  const device = makeDevice({ size: 'desk' });
  t.after(async () => { await device.end(); await app?.stop(); await at.end(); });
  const setup = await at.open();
  assert.deepEqual(await setup.ask('/install', { kit: kit.id }), { ok: true });
  await at.done(setup);
  assert.equal((await setup.ask('/person', { job: 'reader', name: 'Casey' })).ok, true);
  const reader = owner.named('Marketing Desk · Casey');
  assert.deepEqual(reader.may, new Set(['recipe.recued-workshop/set-up-shop-phone',
    'recipe.recued-core/read-audience-review', 'core.work-entity.campaign.review']));
  const config = at.settings.current;
  const local = { host: '127.0.0.1', port: 0 };
  Object.assign(config, { board_key: 'screens', staff_listen: local, customer_listen: local });
  app = await startApp(config, { folder: at.folder, door, setup: at.setup, standIns: at.standIns });
  const phone = makeDevice();
  t.after(() => phone.end());
  const readCode = at.standIns.give([...reader.keys.values()][0], reader.contract_id);
  const readPage = await phone.open('http://127.0.0.1:' + app.ports.staff + '/#in=' + readCode + '&as=phone&name=Casey');
  await watch(readPage, 'Choose a shared campaign to begin.');
  await readPage.getByLabel('Shared campaign').selectOption('default');
  await watch(readPage, 'Read only');
  assert.equal(await readPage.locator('article').count(), 2);
  assert.equal(await readPage.getByRole('button', { name: /Keep|Pass on/ }).count(), 0);
  assert.deepEqual(phone.problems, []);
  const key = [...owner.named('Marketing Desk · Owner').keys.values()][0];
  const code = at.standIns.give(key, config.people[0].contract_id);
  const page = await device.open('http://127.0.0.1:' + app.ports.staff + '/#in=' + code + '&as=phone&name=Alex');
  page.setDefaultTimeout(6500);
  const campaign = page.getByLabel('Shared campaign');
  await watch(page, 'Choose a shared campaign to begin.');
  await campaign.selectOption('default');
  await watch(page, 'Keep all 2 finds');
  await fits(page, 'Compare questions', '.sr *');
  const original = book.finds;
  await page.getByLabel('Source', { exact: true }).selectOption('forum');
  assert.equal(await page.locator('article').count(), 2);
  assert.equal(await page.locator('article b').count(), 0);
  const link = page.locator('article a');
  assert.equal(await link.count(), 1);
  assert.equal(await link.getAttribute('href'), 'https://example.org/shift');
  assert.match(await link.getAttribute('rel'), /noreferrer/);
  await page.getByRole('radio').last().check();
  await click(page, 'Pass on this find');
  assert.equal(await page.getByRole('button', { name: 'Confirm pass' }).isDisabled(), true);
  await page.getByLabel('Reason', { exact: true }).selectOption('answered');
  await click(page, 'Confirm pass');
  await page.getByText(/The review changed/).waitFor();
  assert.equal(await page.locator('article h3').textContent(), 'A rota for reception');
  assert.equal(await page.getByLabel('Source', { exact: true }).inputValue(), '');
  book.finds = original;
  assert.deepEqual(book.writes, [{ campaign: 'default', revision: 84050000672011, id: 'west', decision: 'answered' }]);
  await campaign.selectOption('second');
  await watch(page, 'Read only');
  assert.equal(await page.locator('article').count(), 0);
  let release;
  book.wait = new Promise(done => { release = done; });
  await campaign.selectOption('default');
  await watch(page, 'Loading public questions…');
  await campaign.selectOption('second');
  await watch(page, 'Read only');
  release();
  book.wait = null;
  await watch(page, 'You’re caught up');
  await campaign.selectOption('default');
  await page.getByRole('radio').last().check();
  await click(page, 'Keep all 2 finds');
  await click(page, 'Confirm keep');
  await click(page, 'Check approval');
  await watch(page, 'Waiting for approval in Recued. No decision has been confirmed.');
  assert.equal(await page.locator('article').count(), 0);
  await click(page, 'Check approval');
  await watch(page, 'Group kept · 2 finds.');
  await watch(page, 'Keep find');
  assert.equal(await page.locator('article h3').textContent(), 'Train new staff');
  assert.equal(book.writes.length, 2);
  assert.deepEqual(book.writes[1], { campaign: 'default', revision: 211, id: 'west', decision: 'keep' });
  book.campaigns = [];
  await click(page, 'Refresh');
  await watch(page, 'No active campaigns are shared with you.');
  assert.doesNotMatch(await page.locator('.sr').innerText(), /Independent hotels|Train new staff/);
  assert.deepEqual(device.problems, []);
});
