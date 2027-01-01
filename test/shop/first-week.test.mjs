import { it } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { shiftFile } from '../../app/server/operations.mjs';
import { kits, start } from '../helpers/setup.mjs';
import { fits, makeDevice } from '../helpers/browser.mjs';

async function manager(t, { daysAgo = 0, extra = {}, size = 'phone', rows = [] } = {}) {
  const kit = kits.find(k => k.id === 'queue-desk');
  const installedAt = new Date();
  installedAt.setDate(installedAt.getDate() - daysAgo);
  installedAt.setHours(0, 0, 0, 0);
  const at = await start({ config: { industry: kit.id, people: [], installedAt: installedAt.getTime() },
    shop: () => ({ layouts: () => new Map([[kit.layout, {}]]), status: () => ({ recued: 'ok' }),
      readBoard: async () => ({ rows }) }),
    more: server => ({ apps: { overview: async time => ({
      at: time, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...extra, apps: [{
        id: kit.id, name: 'Queue Desk', current: true, state: 'running', port: 8790,
        report: await server.setup.report(time, null, { manager: true }),
      }],
    }) } }),
  });
  const device = makeDevice({ size });
  t.after(async () => { await device.end(); await at.end(); assert.deepEqual(device.problems, []); });
  const page = await device.open(at.link());
  page.setDefaultTimeout(6000);
  const press = name => page.getByRole('button', { name, exact: true }).click();
  const events = list => writeFile(shiftFile(at.folder, at.settings.current), JSON.stringify({
    'line/': { source: 'line', notes: [], events: list.map(time => ({ at: time, what: 'Gave a number', who: 'Private' })) },
  }));
  return { page, at, press, events };
}

it('guides the first practice, respects a dismissal and adapts to confirmed activity on refresh', async t => {
  const { page, at, press, events } = await manager(t);
  await press('Workshop Manager');
  const guide = page.getByRole('region', { name: 'First week' });
  await guide.getByText(/Day 1 of 7/).waitFor();
  await fits(page, 'First week tips');
  await press('Rehearse your first task · Queue Desk');
  await page.getByRole('dialog', { name: 'Sample business' }).waitFor();
  await press('Exit sample');
  await press('Hide first-week tips');
  await events([at.time]);
  await press('Refresh');
  await press('Show first-week tips');
  await guide.getByText(/Activity seen on 1 day/).waitFor();
  assert.equal(await guide.getByText('Rehearse your first task').count(), 0);
  await press('See your first activity · Queue Desk');
  await page.getByRole('dialog', { name: 'Owner dashboard' }).getByText('Daily activity').waitFor();
  await page.keyboard.press('Escape');
  await press('Workshop Manager');
  await guide.waitFor();
  at.time += 8 * 86400000;
  await press('Refresh');
  await guide.waitFor({ state: 'detached' });
  assert.equal(at.asked, 0);
});

for (const size of ['phone', 'desk']) it('separates weekly trends from outstanding work and drops stale counts on refresh · ' + size, async t => {
  const rows = [{ number: 'Private', stage: 'waiting', since: Date.now() - 3600000 }];
  const register = { pending: 0, waiting: 0, expired: 0, overdue: 2, due: 0, outstanding: 2, revise: 0, bill: 1 };
  const { page, at, press, events } = await manager(t, { daysAgo: 16, extra: { register }, size, rows });
  const date = n => {
    const day = new Date(at.time);
    day.setDate(day.getDate() - n);
    return day.getTime();
  };
  await events([date(1), date(4), date(9), at.time]);
  await press('Workshop Manager');
  await press('Weekly review');
  const area = page.getByRole('region', { name: 'Business health', exact: true });
  await area.getByText('2 recorded actions', { exact: true }).waitFor();
  await area.getByText('1 more than the previous week').waitFor();
  const bars = area.getByRole('button', { name: /the week before/ });
  assert.equal(await bars.count(), 7);
  await bars.last().click();
  await area.getByText(/1 action vs 0 on/).waitFor();
  const filter = area.getByLabel('Filter suggestions');
  await filter.selectOption('documents');
  assert.doesNotMatch(await area.innerText(), /Waiting 20 minutes/);
  await filter.selectOption('queue-desk');
  assert.doesNotMatch(await area.innerText(), /Overdue invoices/);
  await filter.selectOption('');
  await area.getByText('Activity by type').click();
  await area.getByText('Gave a number').waitFor();
  await area.getByText(/Overdue invoices · 2/).waitFor();
  await area.getByText(/Approved and ready to invoice · 1/).waitFor();
  await area.getByText(/Waiting 20 minutes or more · 1/).waitFor();
  assert.match(await area.getByRole('link', { name: 'View service line' }).getAttribute('href'), /#\/[^/]+\/line/);
  assert.doesNotMatch(await area.innerText(), /Private/);
  await fits(page, 'Business health on ' + size);
  rows.length = 0;
  register.overdue = 0;
  await writeFile(shiftFile(at.folder, at.settings.current), '{');
  await press('Refresh');
  await area.getByText(/Activity unavailable/).waitFor();
  assert.equal(await bars.count(), 0);
  assert.doesNotMatch(await area.innerText(), /recorded actions|action vs|Overdue invoices|Waiting 20 minutes/);
  assert.equal(at.asked, 0);
});

it('postpones, reopens and resolves a weekly suggestion without changing underlying work', async t => {
  const register = { pending: 0, waiting: 0, expired: 0, overdue: 2, due: 0, outstanding: 2, revise: 0, bill: 0 };
  const { page, at, press } = await manager(t, { daysAgo: 20, extra: { register } });
  await press('Workshop Manager');
  await press('Weekly review');
  const area = page.getByRole('region', { name: 'Business health', exact: true });
  const group = area.getByRole('group', { name: /Documents · Overdue invoices/ });
  const choose = async name => {
    await group.getByText('Postpone or resolve').click();
    await group.getByRole('button', { name }).click();
  };
  await choose('Until tomorrow');
  await area.getByText('Suggestion postponed.').waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Business health');
  await press('Refresh');
  await area.getByText('Postponed and resolved · 1').click();
  await group.getByText(/Postponed until/).click();
  await press('Reopen suggestion');
  await area.getByText('Suggestion reopened.').waitFor();
  await choose('Mark resolved');
  await area.getByText('Marked resolved for this review.').waitFor();
  assert.equal(register.overdue, 2);
  register.overdue = 3;
  await press('Refresh');
  await group.getByText('Overdue invoices · 3').waitFor();
  await group.getByText('Postpone or resolve').click();
  await fits(page, 'Weekly choices on phone');
  assert.equal(at.asked, 0);
});
