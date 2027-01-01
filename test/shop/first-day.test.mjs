/** A real paired browser takes one turn. The only calls to the shop during
 * the exercise must come from its normal background screen updates. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { startApp } from '../../app/server/main.mjs';
import { BOARD, makeRecued } from '../helpers/app.mjs';
import { endAll, keyOf, kits, KIT, start } from '../helpers/setup.mjs';
import { reception } from '../helpers/reception.mjs';
import { fits, makeDevice } from '../helpers/browser.mjs';

const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const link = async (page) => page.getByRole('link', { name: 'Open test link' }).getAttribute('href');

it('hands an inspection to a paired browser and checks the customer door without creating live work', async () => {
  const recued = makeRecued(), computer = makeDevice({ size: 'desk' }), phone = makeDevice({ engine: 'webkit' });
  let app, front;
  try {
    const at = await start({ shop: () => app?.shop ?? null });
    const { page } = await at.installed();
    assert.ok((await page.ask('/person', { name: 'Kim', job: 'mechanic' })).ok);
    const member = at.settings.current.people.find((p) => p.name === 'Kim');
    const key = keyOf(at.owner.named('Kim'));
    recued.keys.set(key, KIT.jobs.find((j) => j.id === member.job).recipes);
    const config = at.settings.current;
    Object.assign(config, { board_key: BOARD, staff_listen: { host: '127.0.0.1', port: 0 }, customer_listen: { host: '127.0.0.1', port: 0 } });
    app = await startApp(config, { folder: at.folder, door: recued.door, setup: at.setup, standIns: at.standIns });
    front = await reception(app.ports.customer);
    const base = 'http://127.0.0.1:' + app.ports.staff;
    config.staff_url = base;
    config.customer_url = front.url;
    const owner = await computer.open(at.link());
    const trainee = await phone.open(base + '/training.html');
    owner.setDefaultTimeout(8000); trainee.setDefaultTimeout(8000);
    const signed = await phone.context.request.post(base + '/api/in', { data: { key: at.standIns.give(key, member.contract_id), as: 'phone' } });
    assert.ok((await signed.json()).ok);
    const before = structuredClone(recued.rows);
    await press(owner, 'Start guided training');
    await press(owner, 'Receive the car');
    await owner.reload();
    await owner.getByText('Record the inspection').waitFor();
    await owner.getByText(/Go live · Your first/).click();
    await owner.getByText('Test a paired staff device', { exact: true }).waitFor();
    assert.equal(await owner.getByRole('button', { name: 'Begin first task' }).count(), 0);
    await press(owner, 'Hand off to staff');
    const check = await link(owner);
    await trainee.goto(check);
    await trainee.getByLabel('Device label (optional)').fill('Service tablet');
    await press(trainee, 'Confirm this device');
    await trainee.getByText('Training · Mechanic').waitFor();
    assert.equal(new URL(trainee.url()).hash, '');
    await trainee.getByLabel('No work needed').check();
    await press(trainee, 'Save inspection');
    await trainee.getByText(/Record the worn pads/).waitFor();
    await trainee.getByLabel('Replace front brake pads').check();
    await fits(trainee, 'training on a phone');
    await press(trainee, 'Save inspection');
    await trainee.getByText('Training step complete').waitFor();
    await owner.getByText('Prepare the quote').waitFor();
    await owner.getByLabel('$280').check();
    await press(owner, 'Preview driver’s quote');
    await press(owner, 'Approve $280');
    await owner.getByText('Training complete').waitFor();
    await owner.getByText('Opening checklist', { exact: true }).click();
    await owner.locator('.opening-list').getByText(/Service tablet · Kim · Mechanic/).waitFor();
    await owner.getByText('Paired staff device tested').waitFor();
    await fits(owner, 'Go live', '.launch-guide *');
    await owner.getByLabel(/I checked readiness/).check();
    await press(owner, 'Begin first task');
    await owner.getByRole('link', { name: 'Open staff app' }).waitFor();
    await owner.reload();
    await owner.getByText(/Go live · Check/).click();
    await owner.getByLabel(/I checked the result/).check();
    await press(owner, 'Confirm first result');
    await owner.getByText(/Confirmed by you/).waitFor();
    await owner.getByText('Opening checklist', { exact: true }).click();
    await press(owner, 'Test customer link');
    const customer = await link(owner);
    await trainee.goto(customer);
    await trainee.getByLabel(/different device/).check();
    await press(trainee, 'Confirm customer link');
    await trainee.getByText(/Customer link confirmed/).waitFor();
    assert.doesNotMatch(await trainee.innerText('body'), /Kim|Mechanic|DEMO 42/);
    await owner.getByRole('button', { name: 'Retest customer link' }).waitFor();
    await owner.getByText(/Second device confirmed by tester/).waitFor();
    await trainee.goto(customer);
    await press(trainee, 'Confirm customer link');
    await trainee.getByText(/already been used/).waitFor();
    await press(owner, 'Check an account');
    const issue = owner.getByLabel('What is going wrong?');
    assert.equal(await issue.inputValue(), 'access');
    at.owner.named('Kim').may.delete('recipe.recued-workshop/save-check');
    await owner.getByLabel('Staff account', { exact: true }).selectOption(member.contract_id);
    await press(owner, 'Find the problem');
    await owner.getByText(/role is missing permission/).waitFor();
    await issue.selectOption('updates');
    recued.state = 'silent';
    await press(owner, 'Find the problem');
    await owner.getByText(/Recued did not answer\. Check that it is running/).waitFor();
    recued.state = 'ok';
    assert.deepEqual(recued.rows, before);
    assert.equal(recued.calls.some((c) => c.key === key), false);
    assert.deepEqual([...computer.problems, ...phone.problems], []);
  } finally { await computer.end(); await phone.end(); await front?.stop(); await app?.stop(); await endAll(); }
});

it('runs the office, event and service line exercises from installed layouts without asking Recued to run anything', async () => {
  const phone = makeDevice();
  try {
    const cases = [
      ['customer-desk', ['A service job', 'Log the call', 'Alex · Service worker', 'Assign visit', 'Start job',
        'Replaced seal and checked for leaks', 'Complete job'], 'Office updated'],
      ['event-photos', ['Import two sample photos', 'Portrait only', 'Approve selection', 'Simulate sharing with Sam', 'Finish gallery check'], 'approved portrait was shown'],
      ['queue-desk', ['Give A-1', 'A-1', 'Call to Counter 1', 'Finish service', 'Finish A-1'], 'Counter 1 available'],
    ];
    for (const [industry, steps, end] of cases) {
      const kit = kits.find((k) => k.id === industry);
      const layout = structuredClone(kit.pack.layout);
      layout.screens.find((s) => s.id === kit.training.steps[0].screen).name = 'Our custom screen';
      const shop = { status: () => ({ recued: 'ok' }), layouts: () => new Map([[kit.layout, { layout }]]) };
      const at = await start({ config: { industry, people: [] }, shop: () => shop });
      const page = await phone.open(at.link());
      page.setDefaultTimeout(6000);
      const training = page.getByRole('region', { name: 'Guided training' });
      await press(page, 'Start guided training');
      await training.getByText('· Our custom screen').waitFor();
      await fits(page, industry + ' training');
      for (const label of steps) {
        const choice = training.getByRole('radio', { name: label, exact: true });
        if (await choice.count()) await choice.check();
        else {
          await press(training, label);
          await training.getByRole('button', { name: label, exact: true }).waitFor({ state: 'hidden' });
        }
      }
      await training.getByText('Training complete').waitFor();
      assert.ok((await training.innerText()).includes(end));
      assert.equal(at.asked, 0);
      assert.deepEqual(at.owner.calls, []);
    }
    assert.deepEqual(phone.problems, []);
  } finally { await phone.end(); await endAll(); }
});
