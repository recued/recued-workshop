import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { it } from 'node:test';
import { endAll, kits, start } from '../helpers/setup.mjs';
import { fits, makeDevice } from '../helpers/browser.mjs';

const click = (on, name) => on.getByRole('button', { name, exact: true }).click();
const visible = (on, text) => on.getByText(text).first().waitFor();
const open = async (at, device) => {
  const page = await device.open(at.link());
  page.setDefaultTimeout(6500);
  return page;
};

it('edits a starter, downloads a portable copy, rejects a mismatched file and installs only after the normal review', async () => {
  const device = makeDevice({ size: 'desk' });
  try {
    const at = await start(), page = await open(at, device);
    await click(page, 'Setup templates');
    const dialog = page.getByRole('dialog');
    await click(dialog, 'Review Independent garage');
    await click(dialog, 'Edit template');
    await dialog.getByLabel('Template name').fill('Two bays');
    await dialog.getByLabel('Full-service workshop').check();
    await click(dialog, 'Add task');
    await dialog.getByLabel('Task 4', { exact: true }).fill('Check bay signs');
    await dialog.getByLabel('Role for task 4').selectOption('mechanic');
    await click(dialog, 'Move task 4 up');
    await click(dialog, 'Preview template');
    await visible(dialog, 'Check bay signs');
    const file = page.waitForEvent('download');
    await click(dialog, 'Download template');
    const download = await file;
    assert.equal(download.suggestedFilename(), 'auto-repair-two-bays.workshop-template.json');
    const buffer = await readFile(await download.path());
    const copy = JSON.parse(buffer);
    assert.equal(copy.tasks[2].role, 'mechanic');
    assert.equal(copy.plan.preset, 'full');
    assert.deepEqual(Object.keys(copy).sort(), ['format', 'kit', 'name', 'plan', 'style', 'tasks', 'version']);
    await click(dialog, 'Save on this computer');
    await visible(dialog, 'Saved on this computer');
    await click(dialog, 'Close');
    await page.locator('.pick-kit', { hasText: 'Customer Desk' }).click();
    await click(page, 'Setup templates');
    const upload = () => dialog.locator('input[type=file]').setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/json', buffer });
    await upload();
    await visible(dialog, /belongs to another app/);
    await click(dialog, 'Close');
    await page.locator('.pick-kit', { hasText: 'Auto Repair' }).click();
    await click(page, 'Setup templates');
    await upload();
    await visible(dialog, 'Check bay signs');
    assert.equal(at.asked, 0);
    await click(dialog, 'Use template');
    await click(page, 'Use existing Recued');
    await visible(page, 'Check bay signs');
    assert.ok(await page.getByLabel('Full-service workshop').isChecked());
    assert.ok(await page.getByLabel('This computer only', { exact: true }).isChecked());
    await click(page, 'Review installation');
    await visible(page, 'Installation checks passed');
    assert.deepEqual(at.names(), []);
    await click(page, 'Install Auto Repair');
    await visible(page, 'Two bays · 0 of 4 tasks done');
    assert.deepEqual(at.settings.current.setupChecklist.tasks, copy.tasks);
    assert.equal(at.settings.current.people.length, 1);
    assert.equal(at.settings.current.staff_listen.host, '127.0.0.1');
    assert.deepEqual(device.problems, []);
  } finally { await device.end(); await endAll(); }
});

it('applies and undoes an event plan, then tracks manual tasks independently of staff permissions on a phone-sized page', async () => {
  const phone = makeDevice({ engine: 'webkit' });
  try {
    const kit = kits.find((k) => k.id === 'event-photos');
    const photo_setup = { capture: 'phone', signup: 'staff', delivery: 'later' };
    const at = await start({ config: { industry: kit.id, people: [], photo_setup } });
    const page = await open(at, phone), dialog = page.getByRole('dialog');
    const apply = async () => {
      await click(page, 'Setup templates');
      await click(dialog, 'Review Existing headshots and camera batches');
      await visible(dialog, /Use existing profile photos/);
      await fits(page, 'template preview');
      await click(dialog, 'Apply template');
      await visible(page, /0 of 4 tasks done/);
    };
    await apply();
    assert.equal(at.settings.current.photo_setup.signup, 'library');
    assert.equal(at.settings.current.pendingLook.name, kit.pack.layout.name);
    page.once('dialog', (d) => d.accept());
    await click(page, 'Undo template');
    await page.getByText(/0 of 4 tasks done/).waitFor({ state: 'detached' });
    assert.deepEqual(at.settings.current.photo_setup, photo_setup);
    assert.equal(at.settings.current.pendingLook, null);
    await apply();
    await page.getByLabel(/Confirm permission to use existing headshots/).check();
    await visible(page, /1 of 4 tasks done/);
    await page.reload();
    await visible(page, /1 of 4 tasks done/);
    assert.deepEqual(at.settings.current.setupChecklist.done, [0]);
    assert.equal(await page.getByRole('button', { name: 'Undo template' }).count(), 0);
    assert.equal(at.asked, 0);
    assert.deepEqual(at.owner.calls, []);
    assert.deepEqual(phone.problems, []);
  } finally { await phone.end(); await endAll(); }
});

it('copies saved preferences without business details, then edits a local copy without changing the proposed design', async () => {
  const device = makeDevice({ size: 'desk' });
  try {
    const startPlan = { preset: 'services', options: ['wall'] };
    const style = { accent: '#123456', corners: 'round', spacing: 'roomy', font: 'serif' };
    const pendingLook = { name: 'Private clinic name', ...style };
    const at = await start({ config: { industry: 'queue-desk', people: [], startPlan, pendingLook, board_key: 'sensitive-key' } });
    const page = await open(at, device), dialog = page.getByRole('dialog');
    await click(page, 'Setup templates');
    await click(dialog, 'Create from saved setup');
    await dialog.getByLabel('Template name').fill('Front desk');
    await click(dialog, 'Preview template');
    const file = page.waitForEvent('download');
    await click(dialog, 'Download template');
    const contents = await readFile(await (await file).path(), 'utf8');
    assert.doesNotMatch(contents, /Private clinic|sensitive-key|pendingLook|staff_url/);
    const copy = JSON.parse(contents);
    assert.deepEqual(copy.style, style);
    assert.deepEqual(copy.plan, startPlan);
    await click(dialog, 'Save on this computer');
    await click(dialog, 'Review Front desk');
    await click(dialog, 'Edit template');
    await dialog.getByLabel('Template name').fill('Second branch');
    await dialog.getByLabel('Include colours and style').uncheck();
    await click(dialog, 'Preview template');
    page.once('dialog', (d) => d.accept());
    await click(dialog, 'Replace saved template');
    await click(dialog, 'Review Second branch');
    await visible(dialog, 'Your design stays as it is.');
    assert.equal(at.settings.current.setupChecklist, undefined);
    await click(dialog, 'Apply template');
    await visible(page, /Second branch · 0 of 4 tasks done/);
    assert.deepEqual(at.settings.current.pendingLook, pendingLook);
    assert.deepEqual(at.settings.current.startPlan, startPlan);
    assert.deepEqual(at.owner.calls, []);
    assert.deepEqual(device.problems, []);
  } finally { await device.end(); await endAll(); }
});
