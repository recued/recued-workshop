import assert from 'node:assert/strict';
import { it } from 'node:test';
import { companyScope } from '../../../app/server/companies.mjs';
import { decideSelection } from '../../../app/page/blocks/audience-model.js';
import { rehearsal } from '../../../app/page/blocks/audience.js';
import { practiceCompanies } from '../practice.mjs';
import { makeDevice, fits } from '../../../test/helpers/browser.mjs';
import { start } from '../../../test/helpers/setup.mjs';
import { makeOwner } from '../../../test/helpers/owner.mjs';

it('isolates v6 extras, preserves v5 access and leaves campaign approvals to Recued', async t => {
  const pack = { version: 5, publisher: 'recued-core', access: 'read' };
  const owner = makeOwner({ market: { 'shop-app': { version: 1 }, 'marketing-desk': { version: 1, brings: ['shop-app', 'marketing-audience-growth'] } },
    packs: { 'marketing-audience-growth': pack } });
  const at = await start({ owner });
  t.after(at.end);
  const setup = await at.open();
  await setup.ask('/install', { kit: 'marketing-desk' });
  await at.done(setup);
  const account = owner.named('Marketing Desk · Owner'), original = new Set(account.may);
  const enable = on => setup.ask('/extra', { recipe: 'companies-reviewer', on });
  assert.equal((await enable(true)).ok, false);
  assert.deepEqual(account.may, original);
  owner.packs['marketing-audience-growth'].version = 6;
  assert.equal((await enable(true)).ok, true);
  assert.equal(account.always.has('decide-audience-company'), false);
  assert.deepEqual(account.may, new Set([...original, 'recipe.recued-core/read-audience-companies', 'recipe.recued-core/decide-audience-company']));
  await setup.ask('/person', { job: 'reader', name: 'Rae' });
  assert.ok(!owner.named('Marketing Desk · Rae').may.has('recipe.recued-core/read-audience-companies'));
  assert.equal((await enable(false)).ok, true);
  assert.deepEqual(account.may, original);
});

it('allows only public company facts with safe citations and no owner metadata', () => {
  const at = Date.now(), id = 'b026ea07-7c4e-434c-abf4-1dc024505002';
  const company = { id, name: 'Birch Lane', domain: 'birchlane.example', employees: 22, fit: 'unknown', reasons: [],
    email: 'secret', checkedFeed: { items: 12 }, industry: 'uncited', evidence: [
      { field: 'employees', url: 'https://birchlane.example/', observed: at, value: 'About 22', notes: 'secret' },
      { field: 'signal', url: 'javascript:alert(1)', observed: at, value: 'New project' }] };
  const sample = companyScope.project({ at, companies: [company], filters: 'secret' });
  assert.equal(sample.companies[0].employees, 22);
  assert.doesNotMatch(JSON.stringify(sample), /secret|javascript|checkedFeed|uncited/);
  assert.equal(companyScope.project({ at, companies: [company, company] }), undefined);
});

it('serializes opaque revisions, stops on changed evidence, revocation, pending or uncertainty and never retries', async () => {
  for (const failure of ['changed', 'approval', 'lost', 'revoked', 'none']) {
    const run = rehearsal(practiceCompanies);
    const sample = await run({ action: 'review' });
    const writes = [];
    const send = async input => {
      if (input.action === 'decide') {
        writes.push(input.id);
        if (writes.length === 2 && failure === 'approval') return { asked: true };
        if (writes.length === 2 && failure === 'lost') return { ok: false, why: 'silent' };
      }
      const result = await run(input);
      if (writes.length && input.action === 'review') {
        if (failure === 'changed') result.companies[2].evidence[0].value = 'Changed';
        if (failure === 'revoked') return { ok: false, why: 'off' };
      }
      return result;
    };
    const result = await decideSelection(sample, ['1', '2', '3'], 'keep', send, () => true, () => {});
    assert.deepEqual(writes, ['1', '2', '3'].slice(0, failure === 'none' ? 3 : ['changed', 'revoked'].includes(failure) ? 1 : 2));
    assert.equal(result.accepted, failure === 'none' ? 3 : 1);
    assert.equal(!!result.asked, failure === 'approval');
    assert.equal(!!result.review, failure === 'none');
  }
});

it('compares the cited sample, previews even hidden selections and rehearses decisions offline', async t => {
  const at = await start({ local: null }), device = makeDevice({ engine: 'webkit' });
  t.after(async () => { await device.end(); await at.end(); });
  const page = await device.open(at.link());
  page.setDefaultTimeout(6000);
  const click = name => page.getByRole('button', { name, exact: true }).click();
  await page.locator('.pick-kit').filter({ hasText: 'Marketing Desk' }).click();
  const calls = [];
  page.on('request', r => calls.push(r.url()));
  await click('Try marketing results');
  const example = page.getByRole('dialog', { name: 'Marketing results · Example' });
  await example.getByLabel('Compare rates for').selectOption('trial');
  await example.getByText('42.9%', { exact: true }).waitFor();
  await example.getByLabel('Group by').selectOption('location');
  assert.equal(await example.locator('.mr-group').count(), 2);
  assert.equal(await example.getByRole('button', { name: /spend|reporting/i }).count(), 0);
  await fits(page, 'Marketing results before installation', 'dialog *');
  await click('Finish practice');
  await click('Try a morning review');
  await click('Audience explorer');
  await page.getByLabel('Group by').selectOption('employees');
  await page.getByRole('button', { name: /10–50/ }).click();
  assert.equal(await page.locator('.au-result').count(), 3);
  await page.getByLabel('Select Birch Lane').check();
  await page.getByLabel('Search sample').fill('Hill');
  await click('Show all');
  await page.getByLabel('Select Studio Hill').check();
  await page.getByLabel('Search sample').fill('Hill');
  await page.getByText('2 selected · 1 outside filters').waitFor();
  assert.equal(await page.locator('.au-company').count(), 2);
  assert.equal(await page.locator('.au-company a').count(), 0);
  await fits(page, 'Compare sample evidence', '.au *');
  await click('Review keep');
  assert.equal(await page.locator('.au-confirm li').count(), 2);
  await click('Confirm keep · 2');
  await page.getByText('2 of 2 confirmed.').waitFor();
  assert.equal(await page.locator('.au-result').getByText('Kept', { exact: true }).count(), 2);
  await click('Hand off · Birch Lane');
  await click('Use existing company');
  await click('Confirm handoff');
  await page.locator('.au-prospect').click();
  await click('Record conversation');
  await page.getByLabel('What happened?').fill('Demo requested in the meeting.');
  await click('Save evidence');
  await page.getByText('History updated.').waitFor();
  await click('Record trial');
  await page.getByLabel('What happened?').fill('Trial started in the demo account.');
  await click('Save evidence');
  await click('Withdraw trial');
  await page.getByLabel('Reason for correction').fill('This was a different company.');
  await click('Confirm withdrawal');
  await click('All prospects');
  assert.match(await page.locator('.au-prospect').innerText(), /Conversation/);
  await click('Add practice examples');
  await page.locator('.au-lane[aria-label="Trial"] .au-prospect').getByText('Trial ends soon').waitFor();
  await fits(page, 'Prospects by milestone', '.au-pipeline *');
  const desk = page.getByRole('dialog', { name: 'Practice · Customer Desk' });
  await desk.getByRole('button', { name: /Needs attention/ }).click();
  assert.equal(await desk.locator('.au-lane[aria-label="Conversion"] .au-prospect').count(), 0);
  await desk.getByLabel('Find a prospect').fill('Pine');
  await desk.locator('.au-prospect').click();
  await click('Edit follow-up');
  await desk.getByLabel('Follow-up owner').selectOption('manager');
  await desk.getByLabel('Next action', { exact: true }).fill('Check evaluation');
  await click('Save follow-up');
  await desk.getByText('Check evaluation').waitFor();
  await click('All prospects');
  await desk.locator('.au-prospect').getByText('Manager', { exact: true }).waitFor();
  await page.getByRole('dialog', { name: 'Practice · Customer Desk' }).getByRole('button', { name: 'Close' }).click();
  await click('Public questions');
  await page.getByText('Keep all 2 finds').waitFor();
  await click('Finish practice');
  assert.deepEqual(calls, []);
  assert.deepEqual(device.problems, []);
});
