/** An exercise belongs to one open setup. No recipe runner, saved records,
 * messages or credentials enter it. Participants get only the current turn. */
import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { OwnerError } from './owner.mjs';

const token = () => randomBytes(24).toString('base64url');
const stale = () => { throw new OwnerError('said', 'This step changed. Reopen the opening checklist to see the latest step.'); };
const expired = { ok: false, why: 'expired' };
const minutes = 15 * 60_000;
const correct = (step, choice) => !step.options || step.answer === choice;
export const withoutAnswer = ({ answer, jobs, screen, ...step }) => step;

export const makeFirstDay = ({ settings, now, current, shop, kitNow, remote, goes }) => {
  const address = (kind) => {
    if (kind === 'local') return settings.current.staff_url;
    if (kind === 'customer') return settings.current.customer_url;
    if (kind === 'remote') {
      const access = remote.state();
      if (access.running) return access.url;
    }
  };
  const pageFor = (kind) => {
    const base = address(kind);
    return base && base.replace(/\/+$/, '') + (kind === 'customer' ? '/check.html' : '/training.html');
  };
  // Also invalidate results if an address changes, a person leaves or a
  // remote device is revoked. Reopening setup starts a fresh set of checks.
  const active = (entry) => entry && entry.until > now() && entry.page === pageFor(entry.kind)
    && (!entry.contract || settings.current.people.some((p) => p.contract_id === entry.contract && p.job === entry.job))
    && (!entry.remoteId || remote.state().devices?.some((d) => d.id === entry.remoteId));
  const session = (one) => {
    if (!one || !settings.current || !kitNow()?.training) return;
    const day = one.opening ??= { results: [] };
    day.results = day.results.filter(active);
    if (day.invite && !active(day.invite)) day.invite = null;
    return day;
  };
  const next = (run) => run && kitNow().training.steps[run.index];
  const task = (run) => {
    const { training, layout } = kitNow(), step = next(run);
    const screens = shop()?.layouts().get(layout)?.layout.screens ?? [];
    const name = screens.find((s) => s.id === step?.screen)?.name;
    return { id: run.id, title: training.title, index: run.index, total: training.steps.length,
      completed: training.steps.slice(0, run.index).map((s) => s.result),
      ...(step && { step: { ...withoutAnswer(step), screen: name, share: !!name && step.jobs.length > 0 } }) };
  };
  const view = (one) => {
    const day = session(one);
    if (!day) return;
    const { run, invite } = day;
    return {
      title: kitNow().training.title,
      verified: new Set(day.results.map((r) => r.contract).filter(Boolean)).size,
      results: day.results.map(({ kind, role, name, at, screens, mobile, label, other }) => ({ kind, role, name, at, screens, mobile, label, other })),
      ...(run && { task: task(run) }),
      ...(invite && { invite: { kind: invite.kind, until: invite.until, handoff: invite.handoff, issue: invite.issue,
        ...(invite.seat ? { joined: invite.role } : { link: invite.link, svg: invite.svg }) } }),
    };
  };
  const owner = async (one, body) => {
    const day = session(one);
    if (!day) throw new OwnerError('not_yet');
    const { action, kind } = body;
    const run = day.run, step = next(run);
    if (action === 'start') {
      day.run = { id: token(), index: 0 };
      day.invite = null;
    } else if (action === 'stop') {
      if (!run || body.id !== run.id) stale();
      day.run = day.invite = null;
    } else if (action === 'cancel') day.invite = null;
    else if (action === 'advance') {
      if (!step || body.id !== run.id || body.index !== run.index || day.invite?.handoff) stale();
      if (!correct(step, body.choice)) return { hint: step.hint };
      run.index++;
    } else if (action === 'invite') {
      const page = pageFor(kind), handoff = body.handoff === true;
      if (!page || !['local', 'remote', 'customer'].includes(kind)) throw new OwnerError('said', 'Set up this address before testing it.');
      if (handoff && (kind === 'customer' || !step?.jobs.length || body.id !== run.id || body.index !== run.index)) stale();
      const proof = token(), link = page + '#' + proof;
      const svg = await QRCode.toString(link, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
      if (one !== current() || pageFor(kind) !== page || (handoff && next(run) !== step)) stale();
      day.invite = { kind, handoff, page, proof, link, svg, until: now() + minutes };
    } else stale();
    return { day: view(one) };
  };
  const remember = (day, entry) => {
    const at = now();
    const other = day.results.filter((r) => !(r.kind === entry.kind && r.device === entry.device));
    day.results = [...other.slice(-49), { ...entry, at, until: at + minutes }];
  };
  const customer = ({ proof, page, other }) => {
    const day = session(current()), offer = day?.invite;
    if (!offer || offer.kind !== 'customer' || offer.proof !== proof || offer.page !== page) return expired;
    day.invite = null;
    remember(day, { kind: 'customer', page, other: other === true });
    return { ok: true };
  };

  // Pairing identifies the job. For older local sessions without that
  // association, require a unique match on the full set of role permissions.
  const identify = (me, remoteId) => {
    const kit = kitNow(), config = settings.current;
    const contract = remoteId ? config.remote?.devices?.find((d) => d.id === remoteId)?.contract_id : me.contract_id;
    const member = contract && config.people.find((p) => p.contract_id === contract);
    if ((contract || remoteId) && !member) return;
    const has = (recipe) => me.person.tools.has(recipe);
    const all = new Set(kit.jobs.flatMap((job) => job.recipes));
    const possible = kit.jobs.filter((job) => (job.as === 'wall') === (me.as === 'wall') && job.recipes.every(has)
      && (member ? job.id === member.job : [...all].every((r) => !has(r) || job.recipes.includes(r))));
    if (possible.length !== 1) return;
    const job = possible[0];
    const screens = shop().layoutsFor(me.person).find((item) => item.id === kit.layout)?.layout.screens;
    if (!screens?.length) return;
    return { job, screens, member };
  };
  const staff = (me, remoteId, body, localId) => {
    const day = session(current()), offer = day?.invite;
    const kind = remoteId ? 'remote' : 'local';
    if (!offer || offer.kind !== kind || body.page !== offer.page) return expired;
    const join = body.action === 'join';
    const device = remoteId ?? localId;
    if (!device || (join ? !offer.proof || offer.proof !== body.proof
      : body.action !== 'advance' || !offer.seat || body.seat !== offer.seat || offer.who !== me.person.id || offer.device !== device)) return expired;
    const blocked = (why) => {
      offer.issue = why;
      return { ok: false, why };
    };
    if (goes() !== 'ok') return blocked('connection');
    const found = identify(me, remoteId);
    if (!found) {
      day.results = day.results.filter((r) => r.who !== me.person.id);
      return blocked('role');
    }
    const { job, screens, member } = found;
    const canTake = (step) => step?.jobs.includes(job.id) && screens.some((s) => s.id === step.screen);
    const run = day.run, step = next(run);
    if (offer.handoff && !canTake(step)) return blocked('role');
    offer.issue = null;
    if (join) {
      const label = typeof body.label === 'string' ? body.label.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 40) : '';
      const receipt = { kind, page: offer.page, label, device, job: job.id, role: job.name, name: member?.name, contract: member?.contract_id,
        who: me.person.id, remoteId, mobile: kind === 'remote' && body.mobile === true, screens: screens.length };
      remember(day, receipt);
      const opened = { ok: true, role: job.name, screens: screens.slice(0, 4).map((s) => s.name) };
      if (!offer.handoff) { day.invite = null; return opened; }
      Object.assign(offer, receipt, { proof: null, link: null, svg: null, seat: token() });
      return { ...opened, seat: offer.seat, task: task(run) };
    }
    if (body.id !== run.id || body.index !== run.index) return expired;
    if (!correct(step, body.choice)) return { ok: true, hint: step.hint };
    run.index++;
    if (next(run)?.role === step.role && canTake(next(run))) return { ok: true, task: task(run) };
    day.invite = null;
    return { ok: true, result: step.result };
  };
  const forget = (contract) => {
    const day = current()?.opening;
    if (!day) return;
    day.results = day.results.filter((entry) => entry.kind === 'customer' || (entry.contract && entry.contract !== contract));
    if (day.invite?.contract === contract || (day.invite?.seat && !day.invite.contract)) day.invite = null;
  };
  const checkedStaff = one => session(one)?.results.some(r => (r.kind === 'local' || r.kind === 'remote') &&
    kitNow().jobs.some(job => job.id === r.job && job.as === 'phone'));
  return { owner, view, staff, customer, forget, identify, checkedStaff };
};
