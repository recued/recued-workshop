import { it } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { shiftFile } from '../../app/server/operations.mjs';
import { kits, start } from '../helpers/setup.mjs';
import { fits, makeDevice } from '../helpers/browser.mjs';

export async function manager(t, { daysAgo = 0, extra = {}, size = 'phone' } = {}) {
  const kit = kits.find(k => k.id === 'queue-desk');
  const installedAt = new Date();
  installedAt.setDate(installedAt.getDate() - daysAgo);
  installedAt.setHours(0, 0, 0, 0);
  const at = await start({ config: { industry: kit.id, people: [], installedAt: installedAt.getTime() },
    shop: () => ({ layouts: () => new Map([[kit.layout, {}]]), status: () => ({ recued: 'ok' }),
      readBoard: async () => ({ rows: [] }) }),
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
