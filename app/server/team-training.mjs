/** Personal exercises run independently of the owner's opening rehearsal.
 * An account comes from a signed-in browser, never a name or a role guess. */
import { withoutAnswer } from './first-day.mjs';
import { handoverCounts } from './operations.mjs';
import { hashOf } from './secrets.mjs';

const identity = (p) => [p.contract_id, p.job, p.member, p.employee, p.employeeSince];
export const keepTraining = (people, progress) => {
  const kept = new Set(people.map((p) => JSON.stringify(identity(p))));
  return progress.filter((entry) => kept.has(JSON.stringify(entry.identity)));
};

const plan = (kit, job) => {
  const steps = kit.training.steps.filter((s) => s.jobs.includes(job.id));
  const last = kit.training.practice?.[job.id];
  if (last) steps.push({ ...last, role: job.name, action: 'Check my answer' });
  return steps;
};

export function makeTeamTraining({ kitNow, settings, save, now, firstDay, goes, folder }) {
  const progress = () => settings.current.staffProgress ?? [];
  const record = (member, job) => {
    const kit = kitNow(), steps = plan(kit, job);
    const id = hashOf(JSON.stringify([kit.id, identity(member), steps]));
    const row = progress().find((p) => p.id === id) ?? { identity: identity(member), id, index: 0 };
    return { steps, row };
  };
  const write = (row) => save({ staffProgress: [...progress().filter((p) => p.identity[0] !== row.identity[0]), row] });
  const forgetDevice = (contract) => {
    const row = progress().find((p) => p.identity[0] === contract);
    if (row?.local) write({ ...row, local: undefined });
  };
  const eligible = (me, remoteId) => {
    if (!kitNow()?.training || me.as === 'wall') return false;
    const config = settings.current;
    if (remoteId && config.remote?.off) return false;
    const id = remoteId ? config.remote?.devices?.find((d) => d.id === remoteId && d.until > now())?.contract_id : me.contract_id;
    const member = id && config.people?.find((p) => p.contract_id === id);
    return !!member && kitNow().jobs.some((j) => j.id === member.job && j.as === 'phone');
  };
  const staff = (me, remoteId, body) => {
    if (goes() !== 'ok') return { ok: false, why: 'connection' };
    const found = eligible(me, remoteId) && firstDay.identify(me, remoteId);
    if (!found?.member) return { ok: false, why: 'role' };
    const { member, job, screens } = found;
    const { steps, row } = record(member, job);
    const screen = (step) => screens.find((s) => s.id === step.screen)?.name;
    if (!steps.length || !steps.every(screen)) return { ok: false, why: 'role' };
    let next = row;
    if (body.action === 'my-step') {
      const step = steps[row.index];
      if (body.id !== row.id || body.index !== row.index || !step) return { ok: false, why: 'changed' };
      if (step.options && body.choice !== step.answer) return { ok: true, hint: step.hint };
      next = { ...row, index: row.index + 1, at: now() };
    } else if (body.action !== 'welcome') return { ok: false, why: 'changed' };
    // One first-use receipt per local pairing cycle. Remote devices already
    // have their own expiring registrations. Never retain a device key.
    if (!remoteId && !row.local) next = { ...next, local: now() };
    if (next !== row) write(next);
    const { id, index } = next, step = steps[index];
    return { ok: true, name: member.name, role: job.name, description: job.says,
      task: { id, index, title: kitNow().training.title, total: steps.length,
        completed: steps.slice(0, index).map((s) => s.result),
        ...(step && { step: { ...withoutAnswer(step), screen: screen(step) } }) } };
  };
  const view = () => {
    const config = settings.current, kit = kitNow(), counts = handoverCounts(folder, config);
    const devices = config.remote?.off ? [] : config.remote?.devices ?? [];
    const accounts = (config.people ?? []).flatMap((member) => {
      const job = kit.jobs.find((j) => j.id === member.job && j.as === 'phone');
      if (!job) return [];
      const { steps, row } = record(member, job);
      const contract = member.contract_id;
      return [{ contract, name: member.name, job: member.job, member: member.member, linked: !!member.employee,
        total: steps.length, done: row.index, at: row.at, local: row.local,
        remote: devices.filter((d) => d.contract_id === contract && d.until > now()).length,
        work: counts === null ? null : counts.get(contract) ?? { notes: 0, assignments: 0 } }];
    });
    return { accounts, team: (config.team ?? []).filter((m) => !m.left), handover: kit.training.handover };
  };
  return { eligible, staff, view, forgetDevice };
}
