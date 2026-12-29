import assert from 'node:assert/strict';
import { it } from 'node:test';
import { parseCsv, tablePeople, staffChanges, staffFlags } from '../app/page/blocks/roster.js';
import { makeSecrets } from '../app/server/secrets.mjs';
import { kits, start } from './helpers/setup.mjs';

const rows = (csv) => tablePeople(parseCsv('Employee number,Name,Department,Branch\n' + csv));
const since = '2025-01-01T00:00:00Z', staff = { id: 'first-staff', seen: 7, since, name: 'Jo', code: '01', department: 'Events', email: 'jo@example.org' };
it('previews a full roster by number, protecting guests, returns, omitted columns and ambiguous files', () => {
  const library = [staff, { ...staff, code: '2' }, { ...staff, code: '03', left: since }, { code: 'G', name: 'Guest' }, { code: 'X', name: 'Pat' }];
  const next = rows('01,Jo,,North\n1,Jo,,\n03,Robin,,\nx,Pat,,');
  const preview = staffChanges(next, library, [], true);
  assert.deepEqual(preview.map((p) => p.kind), ['edit', 'hire', 'return', 'link', 'leave']);
  assert.equal(preview.at(-1).code, '2');
  assert.deepEqual(preview[0].fields, ['branch']);
  assert.deepEqual([preview[0].seen, preview[0].email, preview[0].department], [7, staff.email, 'Events']);
  assert.equal(staffChanges(next, library).length, 4);
  assert.deepEqual(staffChanges(rows('02,Jo\n０2,Jo\nRET,Pat\n,Lee'), library, ['ret'], true).map((p) => p.kind),
    ['conflict', 'conflict', 'conflict', 'conflict']);
  assert.throws(() => staffChanges([], library, [], true), /No employees/);
});
it('measures new hires independently of the headshot check, excluding guests and former staff from reminders', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  assert.deepEqual(staffFlags({ ...staff, checked: since, photo: 'image' }, now), ['active', 'refresh']);
  assert.deepEqual(staffFlags({ ...staff, since: '2025-12-30' }, now), ['active', 'new', 'missing']);
  assert.deepEqual(staffFlags({ ...staff, left: since }, now), ['former']);
  assert.deepEqual(staffFlags({ ...staff, since: null }, now), ['guest']);
});

it('lets only setup link an account after reviewing the employee and detects former staff and returns without granting access', async (t) => {
  const kit = kits.find((item) => item.id === 'event-photos');
  const at = await start({ config: { industry: kit.id, people: [], staff_url: 'http://localhost:8790' } });
  t.after(() => at.end());
  const page = await at.open();
  assert.equal((await page.ask('/person', { name: 'Jo', job: 'photographer' })).ok, true);
  const { contract_id, may } = at.owner.named('Jo'), grants = [...may];
  const id = makeSecrets(at.settings.current.secret).thingFor(kit.layout, 'profile/01');
  const record = { ...staff, id, staff_since: since, active: true, _record: { revision: 7 } };
  at.owner.records[kit.pack.slug + '/profile/' + id] = record;
  const link = { contract_id, code: '01' };
  assert.equal((await at.page().ask('/staff-link', link)).ok, false);
  assert.equal((await page.ask('/staff-link', { ...link, code: '1' })).ok, false);
  assert.equal((await page.ask('/staff-link', link)).employee.seen, 7);
  assert.equal((await page.ask('/staff-link', { ...link, seen: 6 })).ok, false);
  assert.deepEqual((await page.ask('/staff-access', {})).accounts, []);
  assert.equal((await page.ask('/staff-link', { ...link, seen: 7 })).ok, true);
  const status = async () => (await page.ask('/staff-access', {})).accounts[0].status;
  const readiness = async () => (await page.ask('/team-readiness', { check: true })).view.accounts[0];
  assert.equal(await status(), 'active');
  record.left_on = since;
  assert.equal(await status(), 'former');
  const current = await readiness();
  assert.equal(current.active, true);
  assert.equal(current.employment, 'former');
  assert.equal((await page.ask('/staff-link', link)).ok, false);
  delete record.left_on;
  record.staff_since = '2026-02-20T00:00:00Z';
  assert.equal(await status(), 'returned');
  assert.equal((await readiness()).employment, 'returned');
  assert.equal((await page.ask('/staff-permission', { contract_id, confirmed: true })).ok, false);
  assert.deepEqual([...may], grants);
  assert.equal((await page.ask('/off', { contract_id })).ok, true);
  assert.deepEqual((await page.ask('/staff-access', {})).accounts, []);
  assert.equal(at.owner.named('Jo'), undefined);
});

it('upgrades an older organiser only on owner confirmation against the current pack without enabling scanning or email', async (t) => {
  const kit = kits.find((item) => item.id === 'event-photos');
  const at = await start({ config: { industry: kit.id, people: [], staff_url: 'http://localhost:8790' } });
  t.after(() => at.end());
  const page = await at.open();
  await page.ask('/person', { name: 'Lou', job: 'organiser' });
  const { contract_id, may } = at.owner.named('Lou');
  const directory = kit.guide.directory.recipes.map((id) => 'recipe.' + kit.publisher + '/' + id);
  for (const grant of directory) may.delete(grant);
  const original = [...may];
  delete at.settings.current.people[0].directory;
  at.owner.packs[kit.pack.slug] = { publisher: kit.publisher, version: kit.pack.version - 1 };
  assert.equal((await page.ask('/staff-permission', { contract_id, confirmed: true })).ok, false);
  at.owner.packs[kit.pack.slug].version++;
  assert.equal((await page.ask('/staff-permission', { contract_id })).ok, false);
  assert.deepEqual([...may], original);
  assert.equal((await page.ask('/staff-permission', { contract_id, confirmed: true })).ok, true);
  assert.deepEqual([...may].sort(), [...original, ...directory].sort());
  assert.equal((await page.ask('')).people[0].directory, true);
});
