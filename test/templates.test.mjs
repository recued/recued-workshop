import { afterEach, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { endAll, HERE, KIT, kits, MINUTE, start } from './helpers/setup.mjs';

afterEach(endAll);
const use = (page, kit = KIT) => (action, body = {}, headers) => page.ask('/templates', { action, kit: kit.id, ...body }, headers);

it('checks every starter against its own choices and roles before connecting or writing any business settings', async () => {
  const at = await start(), page = await at.open();
  for (const kit of kits) {
    const act = use(page, kit);
    const { defaults } = await act('list');
    assert.ok(defaults.length);
    for (const template of defaults) {
      const { item, review } = await act('preview', { template });
      assert.deepEqual(item, template);
      assert.equal((await act('apply', { review })).ok, false);
      assert.equal((await act('preview', { template: { ...template, kit: 'different' } })).ok, false);
    }
  }
  assert.equal(at.settings.current, null);
  assert.equal(at.asked, 0);
  assert.deepEqual(at.owner.calls, []);
});

it('rejects unknown fields, hidden settings, malformed tasks and staff-only requests without changing the library', async () => {
  const at = await start(), page = await at.open(), act = use(page);
  const [item] = (await act('list')).defaults;
  for (const change of [
    { format: 'backup' }, { version: 2 }, { name: 'name\nsecond line' }, { network: '0.0.0.0' }, { style: { ...item.style, name: 'Other business' } },
    { plan: { ...item.plan, start: true } }, { plan: { ...item.plan, options: ['extra'] } }, { tasks: [] }, { tasks: Array(11).fill(item.tasks[0]) },
    { tasks: [{ role: 'wall', text: 'First' }] }, { tasks: [{ role: 'owner', text: 'First', link: 'https://example.org' }] },
    { tasks: [{ role: 'owner', text: 'x'.repeat(161) }] }, { style: { ...item.style, accent: 'red' } },
  ]) assert.equal((await act('preview', { template: { ...item, ...change } })).ok, false);
  assert.equal((await act('list', {}, { 'x-forwarded-for': '127.0.0.1' })).why, 'here');
  assert.deepEqual((await act('list')).saved, []);
  const library = join(at.folder, 'templates-' + KIT.id + '.json');
  await writeFile(library, 'broken');
  const { review } = await act('preview', { template: item });
  assert.equal((await act('save', { review })).ok, false);
  assert.equal(await readFile(library, 'utf8'), 'broken');
  const installed = await at.installed();
  assert.ok(installed.page);
  const remote = at.page();
  assert.ok((await remote.ask('/open', { code: 'approved' })).ok);
  assert.equal((await use(remote)('list')).why, 'here');
  assert.equal((await remote.ask('')).templates, undefined);
});

it('isolates named copies per app and requires confirmation for the exact version being replaced or deleted', async () => {
  const at = await start(), page = await at.open(), act = use(page);
  const item = (await act('list')).defaults[0];
  const { review } = await act('preview', { template: item });
  assert.equal((await act('save', { review })).ok, true);
  assert.equal((await act('save', { review })).ok, false);
  const reopen = await at.open(), current = use(reopen);
  const { saved } = await current('list');
  assert.deepEqual(saved.map((s) => s.item), [item]);
  assert.deepEqual((await use(reopen, kits.find((k) => k.id !== KIT.id))('list')).saved, []);
  const changed = { ...item, name: 'Edited' };
  const replace = { review: (await current('preview', { template: changed })).review, replace: saved[0].id };
  assert.equal((await current('save', replace)).ok, false);
  assert.ok((await current('save', { ...replace, confirmed: true })).ok);
  assert.equal((await current('save', { ...replace, confirmed: true })).ok, false);
  const [revised] = (await current('list')).saved;
  assert.deepEqual(revised.item, changed);
  assert.equal((await current('delete', { id: revised.id })).ok, false);
  assert.equal((await current('delete', { id: saved[0].id, confirmed: true })).ok, false);
  assert.ok((await current('delete', { id: revised.id, confirmed: true })).ok);
  assert.deepEqual((await current('list')).saved, []);
  assert.equal(at.asked, 0);
});

it('pins the task list to installation review and starts tasks unchecked after resuming setup', async () => {
  const at = await start(), page = await at.open(), act = use(page);
  const item = (await act('list')).defaults[1];
  const checklist = { name: item.name, tasks: item.tasks, done: [1, 2] };
  const setup = { network: null, recued: HERE, start: false, plan: item.plan, checklist };
  const request = { kit: KIT.id, setup };
  await page.ask('/progress', { draft: { ...setup, kit: KIT.id } });
  const next = await at.open(), state = await next.ask('');
  assert.deepEqual(state.recued.resume.checklist, { ...checklist, done: [] });
  assert.ok((await next.ask('/check-recued', {})).ok);
  assert.equal((await next.ask('/install', request)).ok, false);
  const { review } = await next.ask('/review-install', request);
  const changed = { ...setup, checklist: { ...checklist, name: 'New list' } };
  assert.equal((await next.ask('/install', { ...request, setup: changed, review })).ok, false);
  assert.deepEqual(at.names(), []);
  assert.ok((await next.ask('/install', { ...request, review })).ok);
  await at.done(next);
  assert.deepEqual(at.settings.current.setupChecklist.done, []);
  assert.deepEqual(at.settings.current.startPlan, item.plan);
});

it('applies only the reviewed preferences, keeps permissions untouched and refuses stale edits or undo', async () => {
  const old = { name: 'Existing business', accent: '#112233', font: 'mono', corners: 'square', spacing: 'normal' };
  const at = await start({ config: { industry: KIT.id, pendingLook: old, startPlan: { preset: 'small', options: [] },
    people: [{ name: 'Private staff', contract_id: 'private-contract', job: KIT.jobs[0].id }], board_key: 'private', extras: ['existing'] } });
  const page = await at.open(), act = use(page), info = async () => (await page.ask('')).templates;
  const template = (await act('list')).defaults[2];
  const preview = async () => act('preview', { template, revision: (await info()).revision });
  const first = await preview();
  assert.doesNotMatch(JSON.stringify(first), /Existing business|private|board_key/);
  at.time += 15 * MINUTE;
  assert.equal((await act('apply', { review: first.review })).ok, false);
  const second = await preview();
  await page.ask('/start-plan', { preset: 'full', options: [] });
  assert.equal((await act('apply', { review: second.review })).ok, false);
  const config = at.settings.current;
  const apply = async () => {
    const { review } = await preview();
    assert.ok((await act('apply', { review, template: { ...template, name: 'Wrong' } })).ok);
    assert.equal((await act('apply', { review })).ok, false);
    assert.equal(config.setupChecklist.name, template.name);
    assert.deepEqual(config.startPlan, template.plan);
    assert.deepEqual(config.pendingLook, { name: old.name, ...template.style });
    assert.deepEqual(config.extras, ['existing']);
    assert.equal(config.people[0].name, 'Private staff');
    assert.equal(config.board_key, 'private');
  };
  await apply();
  assert.ok((await act('undo', { revision: (await info()).revision })).ok);
  assert.deepEqual(config.pendingLook, old);
  assert.equal(config.startPlan.preset, 'full');
  await apply();
  const before = await info();
  const check = { index: 0, revision: before.revision, done: true };
  assert.ok((await act('task', check)).ok);
  assert.equal((await act('task', { ...check, index: 1 })).ok, false);
  assert.equal((await act('undo', { revision: before.revision })).ok, false);
  assert.equal((await act('undo', { revision: (await info()).revision })).ok, false);
  assert.deepEqual(config.setupChecklist.done, [0]);
  assert.ok((await act('remove', { revision: (await info()).revision, confirmed: true })).ok);
  assert.equal(config.setupChecklist, null);
  assert.deepEqual(config.startPlan, template.plan);
  assert.deepEqual(at.owner.calls, []);
});

it('restores the instructions with fresh checkboxes and leaves the original progress and library alone', async () => {
  const at = await start({ config: { industry: KIT.id, people: [] } });
  const page = await at.open(), act = use(page);
  const template = (await act('list')).defaults[0];
  const { revision } = (await page.ask('')).templates;
  const { review } = await act('preview', { template, revision });
  assert.ok((await act('save', { review })).ok);
  assert.ok((await act('apply', { review })).ok);
  assert.ok((await act('task', { revision: (await page.ask('')).templates.revision, index: 0, done: true })).ok);
  const password = 'sample-passphrase';
  const { file } = await page.ask('/maintenance', { action: 'create', password });
  const { summary } = await page.ask('/maintenance', { action: 'preview', file, password });
  const separate = await page.ask('/maintenance', { action: 'restore', file, password, confirmed: summary.fingerprint });
  assert.equal(separate.installed, false);
  const config = JSON.parse(await readFile(separate.location, 'utf8'));
  assert.deepEqual(config.setupChecklist, { name: template.name, tasks: template.tasks, done: [] });
  assert.equal(config.beforeTemplate, undefined);
  assert.deepEqual(at.settings.current.setupChecklist.done, [0]);
  assert.deepEqual((await act('list')).saved[0].item, template);
});
