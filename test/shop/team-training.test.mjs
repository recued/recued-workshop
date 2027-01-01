import assert from 'node:assert/strict';
import { it } from 'node:test';
import { startApp } from '../../app/server/main.mjs';
import { BOARD, makeRecued } from '../helpers/app.mjs';
import { endAll, keyOf, KIT, start } from '../helpers/setup.mjs';
import { fits, makeDevice } from '../helpers/browser.mjs';

const press = (on, name) => on.getByRole('button', { name, exact: true }).click();
const see = (on, name) => on.getByText(name).first().waitFor();
const dialog = (on) => on.getByRole('dialog').last();

it('teaches a paired employee while setup is closed, resumes after interruption and reports progress separately from live access', async () => {
  const recued = makeRecued(), phone = makeDevice({ engine: 'webkit' }), desk = makeDevice({ size: 'desk' });
  let app;
  try {
    const at = await start({ shop: () => app?.shop ?? null });
    const { page } = await at.installed();
    assert.ok((await page.ask('/person', { name: 'Kim', job: 'mechanic' })).ok);
    const member = at.settings.current.people.find((p) => p.name === 'Kim');
    const key = keyOf(at.owner.named('Kim'));
    recued.keys.set(key, KIT.jobs.find((j) => j.id === member.job).recipes);
    recued.answers['set-up-shop-phone'] = ({ name }) => ({ id: member.contract_id, name });
    const config = at.settings.current;
    Object.assign(config, { board_key: BOARD, staff_listen: { host: '127.0.0.1', port: 0 }, customer_listen: { host: '127.0.0.1', port: 0 } });
    app = await startApp(config, { folder: at.folder, door: recued.door, setup: at.setup, standIns: at.standIns });
    const base = config.staff_url = 'http://127.0.0.1:' + app.ports.staff;
    const worker = await phone.open(base + '/#in=' + at.standIns.give(key, member.contract_id) + '&as=phone&name=Kim');
    worker.setDefaultTimeout(6500);
    await see(worker, 'Welcome, Kim · Mechanic');
    assert.ok((await page.ask('/close', {})).ok);
    await fits(worker, 'personal welcome', '.training-welcome *, .top *');
    await press(worker, 'Later');
    await press(worker, 'Help me');
    await see(dialog(worker), 'Try next · Record the inspection');
    await press(dialog(worker), 'Show my welcome again');
    await see(worker, 'Welcome, Kim · Mechanic');
    const rows = structuredClone(recued.rows);
    await press(worker, 'My training');
    await see(dialog(worker), 'Record the inspection');
    await dialog(worker).getByLabel('No work needed').check();
    await press(dialog(worker), 'Save inspection');
    await see(dialog(worker), /Record the worn pads/);
    await dialog(worker).getByLabel('Replace front brake pads').check();
    await press(dialog(worker), 'Save inspection');
    await see(dialog(worker), 'Hand over the finding');
    // Help is also available while the personal welcome is still loading.
    const waiting = Promise.withResolvers();
    await worker.route('**/api/training', async route => { await waiting.promise; await route.continue(); }, { times: 1 });
    await worker.reload();
    try {
      await press(worker, 'Help me');
      await see(dialog(worker), 'What can I do here?');
      await press(dialog(worker), 'Close');
    } finally { waiting.resolve(); }
    await see(worker, /Continue practice · 1 of 2 steps done/);
    await worker.locator('.training-welcome').getByText(/Continue practice/).click();
    await fits(worker, 'return to unfinished practice', 'dialog[open] *');
    const owner = await desk.open(at.link());
    owner.setDefaultTimeout(6500);
    await press(owner, 'Team readiness');
    const kim = owner.getByRole('region', { name: 'Kim' });
    await see(kim, '1 of 2 steps done');
    await see(kim, 'Local app opened');
    await press(dialog(owner), 'Check access');
    await see(kim, 'Code active');
    await press(kim, 'Check role');
    await see(kim, 'The account has the permissions for this role.');
    await fits(owner, 'owner dashboard');
    await dialog(worker).getByLabel('Pass the finding and parts to the front desk').check();
    await press(dialog(worker), 'Check my answer');
    await see(dialog(worker), 'Training complete');
    await press(dialog(worker), 'Back to work');
    await press(dialog(owner), 'Refresh progress');
    await see(kim, /2 of 2 steps done · Complete/);
    assert.deepEqual(recued.rows, rows);
    assert.ok(recued.calls.every((c) => c.key !== key || ['see-cars', 'set-up-shop-phone'].includes(c.recipe)));
    await press(kim, 'Replace phone');
    await see(dialog(owner), /sync pending changes/);
    await press(dialog(owner), 'Cancel');
    assert.equal(keyOf(at.owner.named('Kim')), key);
    await press(kim, 'Replace phone');
    await press(dialog(owner), 'Replace code');
    await owner.locator('.code').waitFor();
    assert.notEqual(keyOf(at.owner.named('Kim')), key);
    await press(owner, 'Team readiness');
    await see(kim, 'No device confirmed');
    await see(kim, /2 of 2 steps done · Complete/);
    assert.deepEqual(phone.problems, []);
    assert.deepEqual(desk.problems, []);
  } finally { await phone.end(); await desk.end(); await app?.stop(); await endAll(); }
});

it('takes a new employee from no linked account through access review and a confirmed departure on a phone', async () => {
  const phone = makeDevice({ engine: 'webkit' });
  try {
    const member = { name: 'Jo', code: '001', job: 'mechanic', revision: 1, since: Date.now() };
    const at = await start({ config: { industry: KIT.id, people: [], team: [member] } });
    const owner = await phone.open(at.link());
    owner.setDefaultTimeout(6000);
    await press(owner, 'Team readiness');
    await see(owner, 'No linked account.');
    await owner.getByLabel('Filter team').selectOption({ label: 'Needs access' });
    await owner.getByLabel('Find a name or role').fill('001');
    await fits(owner, 'team without access');
    await press(owner, 'Give access');
    assert.equal(at.settings.current.people.length, 0);
    await press(dialog(owner), 'Make their code');
    await owner.locator('.code').waitFor();
    assert.equal(at.settings.current.people[0].member, member.code);
    await press(owner, 'Team readiness');
    await see(dialog(owner), 'Review departure');
    const pending = Promise.withResolvers();
    await owner.route('**/api/setup/team-readiness', async (route) => {
      await pending.promise;
      await route.continue();
    }, { times: 1 });
    try {
      await press(dialog(owner), 'Review departure');
      await see(dialog(owner), 'Checking saved handovers…');
      assert.ok(await dialog(owner).getByRole('button', { name: 'Mark as left' }).isDisabled());
    } finally { pending.resolve(); }
    await see(dialog(owner), /unfinished inspections/);
    await fits(owner, 'departure checklist');
    await press(dialog(owner), 'Cancel');
    assert.equal(at.settings.current.people.length, 1);
    await press(dialog(owner), 'Review departure');
    await press(dialog(owner), 'Mark as left');
    await owner.getByRole('dialog').first().waitFor({ state: 'detached' });
    assert.equal(at.settings.current.people.length, 0);
    assert.ok(at.settings.current.team[0].left);
    assert.equal(at.owner.alive().some((p) => p.name === 'Jo'), false);
    assert.deepEqual(phone.problems, []);
  } finally { await phone.end(); await endAll(); }
});
