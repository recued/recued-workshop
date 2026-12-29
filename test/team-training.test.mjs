import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';
import { join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { layoutFor } from '../app/server/layout.mjs';
import { hashOf } from '../app/server/secrets.mjs';
import { blocked, endAll, KIT, kits, start } from './helpers/setup.mjs';

afterEach(endAll);
const live = (kit) => () => ({
  status: () => ({ recued: 'ok' }),
  layouts: () => new Map([[kit.layout, { layout: kit.pack.layout }]]),
  layoutsFor: (person) => [{ id: kit.layout, layout: layoutFor(kit.pack.layout, person.tools) }],
  recheck: () => {},
});
const signed = (contract_id, job) => ({ contract_id, as: job.as, person: { id: 'signed-' + contract_id, tools: new Set(job.recipes) } });
const step = (task, choice) => ({ action: 'my-step', id: task.id, index: task.index, choice });
const greet = { action: 'welcome' };

it('walks every named staff role through only its own permitted samples without owner access or a real action', async () => {
  for (const kit of kits) {
    const people = kit.jobs.map((j) => ({ name: 'Name ' + j.id, job: j.id, contract_id: 'account-' + j.id }));
    const at = await start({ config: { industry: kit.id, people }, shop: live(kit) });
    const training = at.setup.teamTraining;
    for (const job of kit.jobs) {
      const me = signed('account-' + job.id, job);
      const run = (body) => training.staff(me, undefined, body);
      if (job.as === 'wall') {
        assert.equal(run(greet).why, 'role');
        continue;
      }
      const steps = [...kit.training.steps.filter((s) => s.jobs.includes(job.id)), kit.training.practice[job.id]];
      let reply = run(greet);
      assert.equal(reply.name, 'Name ' + job.id);
      assert.equal(reply.role, job.name);
      assert.equal(reply.task.total, steps.length);
      for (const current of steps) {
        const { task } = reply;
        assert.equal(task.step.title, current.title);
        assert.ok(task.step.screen);
        assert.equal(task.step.answer, undefined);
        if (current.options) assert.ok(run(step(task, 1 - current.answer)).hint);
        reply = run(step(task, current.answer));
        assert.equal(reply.task.index, task.index + 1);
        assert.equal(run(step(task, current.answer)).why, 'changed');
      }
      assert.equal(run(greet).task.step, undefined);
    }
    const view = training.view();
    assert.equal(view.accounts.length, kit.jobs.filter((j) => j.as === 'phone').length);
    assert.ok(view.accounts.every((a) => a.total === a.done && a.local));
    assert.equal(at.asked, 0);
    assert.deepEqual(at.owner.calls, []);
  }
});

it('resumes from disk, binds a step to one account and keeps progress when replacing a phone, then retires it on departure', async () => {
  const at = await start({ shop: live(KIT) });
  const { page } = await at.installed();
  const job = KIT.jobs.find((j) => j.id === 'mechanic');
  await page.ask('/person', { name: 'Lee', job: job.id });
  await page.ask('/person', { name: 'Pat', job: job.id });
  const lee = signed(at.owner.named('Lee').contract_id, job), pat = signed(at.owner.named('Pat').contract_id, job);
  const training = at.setup.teamTraining;
  const first = training.staff(lee, null, greet);
  const turn = step(first.task, 1);
  assert.equal(training.staff(pat, null, { ...turn, contract_id: lee.contract_id }).why, 'changed');
  assert.equal(training.staff({ ...lee, contract_id: undefined }, null, greet).why, 'role');
  assert.equal(training.staff({ ...lee, as: 'wall' }, null, greet).why, 'role');
  const free = blocked(at, 'config.json');
  assert.throws(() => training.staff(lee, null, turn));
  free();
  assert.equal(training.staff(lee, null, turn).task.index, 1);
  assert.equal(training.staff(pat, null, greet).task.index, 0);
  const { folder, owner } = at;
  await at.stop();
  const again = await start({ folder, owner, shop: live(KIT) });
  const next = await again.open(), data = again.setup.teamTraining;
  const contract_id = lee.contract_id;
  const status = () => data.view().accounts.find((a) => a.contract === contract_id);
  assert.equal(status().done, 1);
  assert.ok(status().local);
  assert.ok((await next.ask('/code', { contract_id })).ok);
  assert.equal(status().local, undefined);
  assert.equal(status().done, 1);
  const last = data.staff(lee, null, greet).task;
  assert.equal(last.index, 1);
  lee.person.tools.delete(job.recipes[0]);
  assert.equal(data.staff(lee, null, step(last, 0)).why, 'role');
  assert.ok((await next.ask('/off', { contract_id })).ok);
  assert.equal(status(), undefined);
  assert.ok(!JSON.parse(await readFile(again.file)).staffProgress.some((r) => r.identity[0] === contract_id));
  assert.ok((await next.ask('/person', { name: 'Lee', job: job.id })).ok);
  assert.equal(data.staff(signed(owner.named('Lee').contract_id, job), null, greet).task.index, 0);
});

it('tracks a remote registration separately and rejects a missing, revoked or expired remote device', async () => {
  const job = KIT.jobs[1], account = { contract_id: 'one', name: 'Kim', job: job.id };
  const at = await start({ shop: live(KIT), config: { industry: KIT.id, people: [account] } });
  const training = at.setup.teamTraining, me = signed(undefined, job);
  const run = (body) => training.staff(me, 'device', body);
  assert.equal(run(greet).why, 'role');
  at.settings.current.remote = { devices: [{ contract_id: 'one', id: 'device', until: at.time + 1000 }] };
  const { task } = run(greet);
  assert.equal(task.index, 0);
  assert.equal(training.view().accounts[0].local, undefined);
  assert.equal(training.view().accounts[0].remote, 1);
  at.time += 1001;
  assert.equal(run(step(task, 1)).why, 'role');
  assert.equal(training.view().accounts[0].remote, 0);
  at.time -= 1001;
  at.settings.current.remote.devices = [];
  assert.equal(run(step(task, 1)).why, 'role');
  assert.equal(training.view().accounts[0].done, 0);
});

it('reports only handover counts, labels unavailable data and checks live codes only when the owner asks', async () => {
  const at = await start();
  const { page } = await at.installed();
  const { industry, secret, recued, people } = at.settings.current;
  const assigned = people[0].contract_id;
  const file = join(at.folder, 'shifts-' + hashOf(JSON.stringify([industry, secret, recued])).slice(0, 24) + '.json');
  await writeFile(file, JSON.stringify({ one: { notes: [{ assigned, note: 'private words' }, { assigned, done: 'Pat' }, { assigned: 'other' }],
    details: { record: { assigned, values: ['do not share'] } }, work: { 'alert/a': { assigned }, 'note/b': { assigned } } } }));
  const status = async (check) => (await page.ask('/team-readiness', { check })).view;
  at.owner.calls.length = 0;
  const view = await status(false);
  assert.deepEqual(view.accounts[0].work, { notes: 1, assignments: 2 });
  assert.equal(view.accounts[0].active, undefined);
  assert.deepEqual(at.owner.calls, []);
  assert.doesNotMatch(JSON.stringify(view), /private words|do not share/);
  assert.equal((await status(true)).accounts[0].active, true);
  at.owner.named('Owner').keys.clear();
  await writeFile(file, 'broken');
  const changed = await status(true);
  assert.equal(changed.accounts[0].active, false);
  assert.equal(changed.accounts[0].work, null);
});

it('keeps device and lesson history out of a restored setup and clears it when the employee link changes', async () => {
  const job = KIT.jobs[1], member = { code: '017', revision: 1, since: Date.now(), name: 'New employee', job: job.id };
  const account = { contract_id: 'one', name: 'Staff account', job: job.id };
  const at = await start({ shop: live(KIT), config: { industry: KIT.id, people: [account], team: [member] } });
  const page = await at.open(), training = at.setup.teamTraining, me = signed('one', job);
  const first = training.staff(me, null, greet).task;
  const old = training.staff(me, null, step(first, 1)).task;
  assert.equal(old.index, 1);
  const password = 'sample-passphrase';
  const { file } = await page.ask('/maintenance', { action: 'create', password });
  const { summary } = await page.ask('/maintenance', { action: 'preview', file, password });
  const copy = await page.ask('/maintenance', { action: 'restore', file, password, confirmed: summary.fingerprint });
  assert.equal(JSON.parse(await readFile(copy.location)).staffProgress, undefined);
  assert.equal(training.view().accounts[0].done, 1);
  assert.ok((await page.ask('/team', { action: 'link', code: member.code, revision: member.revision, contract_id: 'one', confirmed: true })).ok);
  assert.deepEqual(at.settings.current.staffProgress, []);
  assert.equal(training.staff(me, null, step(old, 0)).why, 'changed');
  assert.equal(training.staff(me, null, greet).task.index, 0);
});
