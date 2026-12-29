/** Owner view. Device history, live access and sample progress are independent. */
import { button, h, sheet, working } from './ui.js';

const row = (...children) => h('div', { class: 'row' }, children);
const help = (...text) => h('p', { class: 'help' }, text);
const role = (state, job) => state.kit.jobs.find((j) => j.id === job);
const moment = (time) => new Date(time).toLocaleString();
const progress = (item) => item.done + ' of ' + item.total + ' steps done';
const device = (item) => [
  item.local && 'Local app opened ' + moment(item.local),
  item.remote && item.remote + (item.remote === 1 ? ' remote device' : ' remote devices'),
].filter(Boolean).join(' · ') || 'No device confirmed';
const label = (work) => work ? work.notes + ' open handovers · ' + work.assignments + ' saved assignments' :
  'Local assignments could not be checked.';
const concern = (entry) => ({
  former: 'Former employee. Review this account before giving anyone a new code.',
  removed: 'Employee profile removed. Check who still uses this account.',
  returned: 'This account predates the employee’s return. Review the old access before issuing a new code.',
})[entry?.employment];

export const reviewChange = ({ state, ask, person, replace = false, leaving = false }) => {
  const action = replace ? 'Replace code' : leaving ? 'Mark as left' : 'Turn off';
  // Open immediately so a second tap cannot reach the account list underneath.
  return sheet(replace ? 'Replace the personal code?' : action + ' “' + person.name + '”?', (close) => {
    const details = h('div', { class: 'form', role: 'status' }, help('Checking saved handovers…'));
    const confirm = button(action, () => close(true), { kind: 'main', disabled: true });
    const job = role(state, person.job);
    void ask('/team-readiness', {}).then((got) => {
      if (!details.isConnected) return;
      const info = got.view?.accounts.find((a) => a.contract === person.contract_id);
      if (got.why === 'closed' || (got.ok && job?.as === 'phone' && (!info || info.job !== person.job || info.member !== person.member))) {
        details.replaceChildren(help('This account or setup session changed. Reopen setup to review it again.'));
        return;
      }
      const member = info?.member && got.view.team.find((m) => m.code === info.member);
      details.replaceChildren(...[
        member && help('Linked employee · ', member.name, ' · ', member.code),
        info && help(device(info)),
        job?.as !== 'wall' && h('section', { class: 'plan' }, h('h3', {}, 'Before switching devices or handing over work'),
          h('strong', {}, label(info?.work)),
          help('These counts cover local lists only. Check Shift desk → Team work and delegate unfinished items. Saved assignments may include finished work.'),
          help(got.view?.handover),
          help('If the phone is available, sync pending changes first. Signing out can lose unsent work. If it was lost, revoke access now.')),
      ].filter(Boolean));
      confirm.disabled = false;
    });
    return h('div', { class: 'form' },
      h('strong', {}, person.name + ' · ' + job?.name),
      concern(person) && h('strong', { class: 'late' }, concern(person)),
      h('p', {}, replace ? 'This signs the person out on every local and remote device. Their training progress stays with this account.' :
        'This turns off the account and its remote devices. Past work stays in Recued. ' +
        (leaving ? 'The employee will move to Former.' : 'Review any other accounts separately.')),
      details,
      replace && help('Scan the new code on each device to keep. Make a new remote code for phones that need it, then test the device in Opening checklist.'),
      row(button('Cancel', () => close(false)), confirm));
  });
};

export const teamReadiness = ({ state, ask, asked, reason, refuse, reveal, load }) => sheet('Team readiness', (close) => {
  const box = h('div', { class: 'form team-readiness' });
  const results = h('div', { class: 'team-results' });
  const totals = h('div', { class: 'team-totals' });
  const status = h('p', { class: 'help', role: 'status' });
  const search = h('input', { type: 'search', placeholder: 'Find a name or role', 'aria-label': 'Find a name or role', oninput: () => draw() });
  const filters = ['Everyone', 'Needs access', 'No device confirmed', 'Training unfinished'];
  if (state.guide?.directory) filters.push('Review employment');
  const filter = h('select', { 'aria-label': 'Filter team', onchange: () => draw() }, filters.map((text) => h('option', {}, text)));
  const jump = (where) => { close(); reveal(where); };
  const message = (result) => {
    if (result.why === 'closed') { close(); refuse(result); }
    else status.textContent = result.why === 'left' ? 'Check cancelled.' : reason(result);
  };
  const act = (title, fn, kind = 'plain') => button(title, (e) => working(e.currentTarget, fn), { kind });
  let rows = [], busy = false;
  const update = async (path, body, code) => {
    const result = await asked(path, body);
    if (!result.ok) { message(result); return; }
    close();
    await load();
    if (code) document.querySelector('.code')?.scrollIntoView({ block: 'start' });
  };
  const change = async (person, member, replace) => {
    const leaving = !replace && !!member;
    if (!await reviewChange({ state, ask, person, replace, leaving })) return;
    const contract_id = person.contract_id;
    if (leaving) await update('/team', { contract_id, action: 'leave', confirmed: true, code: member.code, revision: member.revision });
    else await update(replace ? '/code' : '/off', { contract_id }, replace);
  };
  const grant = async (member) => {
    const { code, revision, name, job } = member;
    const selected = role(state, job);
    if (!await sheet('Give access to ' + name + '?', (done) => h('div', { class: 'form' },
      h('strong', {}, code + ' · ' + selected.name), h('p', {}, selected.says),
      help('Extras already enabled for this role also apply. Check for an existing account before making another.'),
      row(button('Cancel', () => done(false)), button('Make their code', () => done(true), { kind: 'main' }))))) return;
    await update('/person', { name, job, member: { code, revision } }, true);
  };
  const card = ({ person, member, item, name, job }) => {
    const details = h('div', { class: 'team-details' });
    if (!person) {
      details.append(help('No linked account. Link an existing account in Staff or review the role before giving access.'),
        row(act('Give access', () => grant(member)), button('Open Staff', () => jump('Staff'))));
    } else {
      const live = h('p', { class: 'help', role: 'status' });
      const access = h('p', {}, item.active === undefined ? 'Account added · Access unchecked' : item.active ? 'Code active' : 'Access off');
      const check = async () => {
        live.textContent = 'Checking the role in Recued…';
        const result = await asked('/diagnose', { issue: 'access', contract: person.contract_id });
        if (!result.ok) {
          item.active = undefined;
          access.textContent = 'Access unchecked';
          live.textContent = 'Could not verify these permissions.';
          message(result);
          return;
        }
        const { active, missing } = result.result;
        item.active = active;
        access.textContent = active ? 'Code active' : 'Access off';
        live.textContent = !active ? 'Access is off in Recued.' : missing.length ?
          'Review these permissions in Recued · ' + missing.join(' · ') : 'The account has the permissions for this role.';
      };
      details.append(access,
        ...(concern(item) ? [h('strong', { class: 'late' }, concern(item))] :
          state.guide?.directory ? [help(item.employment === 'active' ? 'Current employee' :
            item.linked ? 'Employee linked · Status unchecked' : 'No employee linked in Staff Directory')] : []),
        help(device(item)),
        h('progress', { max: item.total, value: item.done, 'aria-label': 'Training for ' + name }),
        help(progress(item), item.done === item.total ? ' · Complete' : '', item.at && ' · ' + moment(item.at)),
        (item.work?.notes || item.work?.assignments || !item.work) ? help(label(item.work)) : '',
        live, row(act('Check role', check), act('Replace phone', () => change(person, member, true)),
          act('Review departure', () => change(person, member, false), 'quiet')));
    }
    return h('section', { class: 'team-member', 'aria-label': name },
      h('div', {}, h('strong', {}, name), help(job.name, member && ' · ' + member.code),
        member && person && person.name !== member.name && help('Account · ', person.name)), details);
  };
  const draw = () => {
    const find = search.value.trim().toLowerCase();
    const shown = rows.filter(({ name, job, person, member, item }) => {
      if (![name, job.name, member?.code, person?.name].some((value) => value?.toLowerCase().includes(find))) return false;
      return [true, !item || item.active === false, item && !item.local && !item.remote, item && item.done < item.total,
        concern(item) || (state.guide?.directory && !item?.linked)][filter.selectedIndex];
    });
    results.replaceChildren(...(shown.length ? shown.map(card) : [help('No matching staff.')]));
  };
  const refresh = async (check = false) => {
    if (busy) return;
    busy = true;
    for (const { item } of rows) if (item) {
      item.active = undefined;
      item.employment = undefined;
    }
    draw();
    status.textContent = check ? 'Checking accounts in Recued…' : 'Reading staff progress…';
    const got = await asked('/team-readiness', { check });
    busy = false;
    if (!box.isConnected) return;
    if (!got.ok) { message(got); return; }
    const { accounts, checked, team } = got.view;
    rows = [];
    for (const item of accounts) {
      const person = { ...item, contract_id: item.contract };
      const member = person.member && team.find((m) => m.code === person.member);
      rows.push({ name: member?.name ?? person.name, person, member, job: role(state, person.job), item });
    }
    for (const member of team) if (!rows.some((r) => r.member === member)) {
      rows.push({ name: member.name, member, job: role(state, member.job) });
    }
    const metric = (value, title) => h('div', {}, h('strong', {}, String(value)), help(title));
    totals.replaceChildren(metric(accounts.length, 'Staff accounts'), metric(rows.length - accounts.length, 'Without a linked account'),
      metric(accounts.filter((a) => a.remote || a.local).length, 'Device confirmed'),
      metric(accounts.filter((a) => a.total && a.done === a.total).length, 'Training complete'));
    status.textContent = checked ? 'Codes checked in Recued · ' + moment(checked) :
      'Device history and training are saved separately from current permissions. Check access to see which codes are active.';
    draw();
  };
  box.append(totals, row(act('Check access', () => refresh(true), 'main'), act('Refresh progress', () => refresh()),
    button('Manage accounts', () => jump('People and screens'))), status,
    help('Ask teammates to open My training in their staff app. Test current connections in Opening checklist.'),
    h('div', { class: 'team-filters' }, search, filter), results);
  void refresh();
  return box;
}, { wide: true });
