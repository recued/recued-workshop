/** Organiser-only directory. A staff entry, an event check-in and a Workshop
 *  account are separate. Never identify an account or a check-in by name. */
import { h } from '../ui.js';
import { action, agree, check, field, help, row } from './library-ui.js';
import { newTap } from '../fields.js';
import { directoryResults, normalCode, pairPeople, readPeople, staffChanges, staffFlags, validEmployee } from './roster.js';
import { reportLink, skippedNotice, summaryOf } from '../file-review.js';

const labels = { active: 'Active', new: 'New', former: 'Former', missing: 'Missing photo', refresh: 'Refresh due', guest: 'Other profiles' };
const kinds = { hire: 'New employee', edit: 'Updated details', link: 'Existing profile', return: 'Returning', leave: 'Possible departure', conflict: 'Needs attention', same: 'Unchanged' };
const date = (value) => new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const badge = (text, tone = '') => h('span', { class: 'chip ' + tone }, text);
const banner = (text, warning) => text && h('p', { class: 'banner ' + (warning ? 'warning' : 'success'), role: 'status' }, text);
const title = (text) => h('h3', {}, text);
const idOf = ({ id, seen }) => ({ id, seen, consent: true });
const dataOf = (p) => ({ ...idOf(p), code: p.code, name: p.name, email: p.email || '', department: p.department || '', branch: p.branch || '' });
const permission = 'I have permission to keep the selected staff details in this directory.';
const account = (p) => p.linked
  ? 'A Workshop account is linked. The owner must review it in Setup → People and screens → Review staff access and turn it off separately.'
  : 'No account is linked by employee number. Ask the owner to check for separate accounts in Setup → People and screens.';

export const staffDirectory = ({ ctx, deliveryTab, request, show, here, back, person, individual, preview, process, read, register }) => {
  const { screen } = ctx;
  let filter = 'active', query = '', department = '', branch = '', enabled = false;
  const reset = (target = 'active') => { filter = target; query = ''; department = ''; branch = ''; };
  const list = async (codes = []) => {
    const result = await request('directory', { codes });
    if (!Array.isArray(result.profiles) || !Array.isArray(result.retired)) throw new Error('Refresh the directory to check current details.');
    register(result.profiles);
    enabled = result.check && screen.replacesProfile;
    return result;
  };
  const choose = (name, value, choices, change) => {
    const select = h('select', { 'aria-label': name, onchange: () => change(select.value) },
      h('option', { value: '' }, 'All ' + name.toLowerCase()),
      choices.map((v) => h('option', { value: v, selected: v === value }, v)));
    return select;
  };
  const home = async (notice, warning = false, verify) => {
    show(help('Opening directory…'));
    try { await list(); }
    catch (err) { show(banner(err.message, true), action('Try again', () => home())); return; }
    if (!here()) return;
    const people = read().map((p) => ({ ...p, tags: staffFlags(p) })).sort((a, b) => a.name.localeCompare(b.name));
    const inGroup = (key) => people.filter((p) => p.tags.includes(key));
    const controls = h('div', { class: 'directory-filters', role: 'group', 'aria-label': 'Staff filters' });
    const entries = h('div', { class: 'library-list directory-list' }), count = h('p', { class: 'help', role: 'status' });
    const search = h('input', { type: 'search', placeholder: 'Find by name, number or email', 'aria-label': 'Find staff', value: query,
      oninput: () => { query = search.value; paint(); } });
    const options = (key) => [...new Set(people.map((p) => p[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const departments = options('department'), branches = options('branch');
    if (!departments.includes(department)) department = '';
    if (!branches.includes(branch)) branch = '';
    const paint = () => {
      for (const button of controls.children) button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
      const shown = inGroup(filter).filter((p) => (!department || p.department === department) && (!branch || p.branch === branch) &&
        normalCode([p.code, p.name, p.email, p.department, p.branch].join(' ')).includes(normalCode(query)));
      const hint = { new: 'Added or reactivated in the last 30 days.', refresh: 'Review headshots checked a year ago or earlier.',
        guest: 'These profiles are outside staff. Check the employee number and identity before adding one.',
        former: 'Headshots and email have been cleared. Review event links and account access separately.' };
      count.textContent = `${shown.length} shown · ${hint[filter] || 'Only people checked in with permission are matched at an event.'}`;
      entries.replaceChildren(...shown.map((p) => h('div', { class: 'library-entry' }, person(p),
        h('div', { class: 'directory-tags' },
          p.left ? badge('Former') : !p.since ? badge('Profile') : [
            p.tags.includes('new') && badge('New', 'accent'),
            !p.photo ? badge('Missing photo', 'warning') : p.tags.includes('refresh') ? badge('Refresh due', 'warning') : badge('Photo ready', 'success')],
          p.linked && badge('App access', p.left ? 'danger' : 'info')),
        action('Manage', () => manage(p), 'quiet', { 'aria-label': `Manage ${p.name} · ${p.code}` }))));
      if (!shown.length) entries.append(help(people.length ? 'No staff match this view.' : 'Add your first employee or choose a staff spreadsheet.'));
    };
    for (const [key, label] of Object.entries(labels)) {
      controls.append(h('button', { type: 'button', data: { filter: key }, onclick: () => { filter = key; paint(); } },
        h('span', {}, label), h('strong', {}, inGroup(key).length)));
    }
    paint();
    const due = inGroup('refresh').length;
    show(banner(notice, warning), verify?.(read()), h('div', { class: 'row directory-actions' }, screen.addsStaff && action('Add employee', () => edit(), 'main', { icon: 'plus' }),
      screen.addsStaff && screen.editsStaff && action('Sync spreadsheet', spreadsheet, 'plain', { icon: 'paper' }),
      enabled && inGroup('missing').length > 0 && action('Add missing photos', attach, 'plain', { icon: 'folder' })),
      controls,
      due > 0 && help(`${due} ${due === 1 ? 'headshot is' : 'headshots are'} at least a year old. Choose Refresh due to review them.`),
      h('div', { class: 'directory-search' }, search,
        choose('Departments', department, departments, (v) => { department = v; paint(); }),
        choose('Branches', branch, branches, (v) => { branch = v; paint(); })),
      count, entries, !enabled && help('You can manage staff now. Enable local face matching in setup to add headshots.'));
  };

  const edit = (prior) => {
    const verb = !prior ? 'Add employee' : prior.left ? 'Reactivate employee' : prior.since ? 'Save details' : 'Add to staff';
    const values = { code: 'Employee number', name: 'Name', email: 'Email (optional)', department: 'Department', branch: 'Branch' };
    const inputs = Object.entries(values).map(([key, label]) => {
      const input = h('input', { value: prior?.[key] || '', type: key === 'email' ? 'email' : 'text', maxlength: key === 'email' ? 254 : 100,
        required: ['name', 'code'].includes(key), disabled: !!prior && key === 'code', autocomplete: 'off' });
      return { key, input, element: field(label, input) };
    });
    const ok = check();
    for (const { input } of inputs) input.addEventListener('input', () => { ok.checked = false; });
    show(back(), title(verb), help(prior?.left ? 'A return needs new permission and a new headshot. Previous check-ins, links and Workshop access are unchanged.'
      : 'Use a unique employee number. Changes apply to future check-ins. Photos and Workshop access are separate.'),
      h('div', { class: 'directory-fields' }, inputs.map((item) => item.element)),
      agree(permission, ok), action(verb, async () => {
        if (!inputs.every(({ input }) => input.reportValidity()) || !ok.reportValidity()) return;
        const p = Object.fromEntries(inputs.map(({ key, input }) => [key, input.value.trim()]));
        if (!validEmployee(p)) throw new Error('Check your employee number, name and email.');
        if (!prior && read().some((q) => normalCode(q.code) === normalCode(p.code))) throw new Error('This number is taken. Check Active, Former and Other profiles.');
        const result = await request(!prior ? 'hire' : prior.left ? 'return' : 'edit', dataOf({ ...prior, ...p }));
        reset();
        await list();
        const saved = read().find((q) => q.id === result.id);
        if (saved) manage(saved, 'Staff details saved.');
        else await home('Staff details saved.');
      }, 'main'));
  };

  const attach = () => {
    const folder = h('input', { type: 'file', webkitdirectory: true, multiple: true, required: true });
    show(back(), title('Add missing photos'), help('Choose headshots named by employee number, such as 001.jpg or 001 - Sam Rivera.jpg. Only active staff without a photo are included.'),
      field('Headshot folder', folder), action('Preview headshots', () => {
        if (!folder.reportValidity()) return;
        const current = read().filter((p) => p.since && !p.left && !p.photo);
        const rows = pairPeople(current, folder.files, []).map((pair, i) => ({ ...current[i], ...pair }));
        preview(rows, false);
      }, 'main'));
  };
  const manage = (p, notice) => {
    const flags = staffFlags(p);
    show(back(), banner(notice), person(p), !p.since ? help('Check the employee number and headshot before adding this profile to staff.')
      : p.left ? help('Former employee since ' + date(p.left) + '. The reusable photo and email have been removed.')
        : help('On staff since ' + date(p.since) + '. ' + (p.photo ? 'Headshot checked ' + date(p.checked) + '.' : 'No headshot yet.')),
      flags.includes('refresh') && banner('This headshot is at least a year old. Ask for a recent one.', true),
      row(p.left ? screen.returnsStaff && action('Reactivate employee', () => edit(p), 'main')
        : screen.editsStaff && action(p.since ? 'Edit details' : 'Add to staff', () => edit(p)),
        !p.left && p.since && enabled && action(p.photo ? 'Replace photo' : 'Add headshot', () => individual(p), 'main')),
      p.since && title('Events and Workshop access'),
      p.since && help(p.linked ? 'The owner linked an account to this employee number.' : 'Adding a profile does not give someone access to Workshop.'),
      p.since && screen.staffEvents && (p.left || screen.leavesStaff) && action(p.left ? 'Review departure' : 'Start departure', () => departure(p)),
      p.left && screen.retiresProfile && action('Remove permanently', async () => {
        if (!confirm(`Remove ${p.name} from the directory permanently? Their number cannot be reused. This leaves existing event copies and accounts unchanged.`)) return;
        await request('remove', idOf(p)); await home('Removed permanently. The employee number is retired.');
      }, 'quiet'));
  };

  const departure = async (p, resume = back) => {
    const linked = await request('events', { id: p.id });
    if (linked.seen !== p.seen || !Array.isArray(linked.events)) throw new Error('Staff details changed. Reopen the directory.');
    const access = account(linked), confirm = check();
    const events = linked.events.map((event) => ({ ...event, box: h('input', { type: 'checkbox', disabled: !deliveryTab.contacts, onchange: () => { confirm.checked = false; } }) }));
    const submit = action(p.left ? 'Withdraw selected' : 'Confirm departure', async () => {
      const selected = events.filter((event) => event.box.checked);
      if (p.left && !selected.length) throw new Error('Choose the events to withdraw from first.');
      if (!confirm.reportValidity()) return;
      // Stop new check-ins first. On partial completion, Former → Review
      // departure shows only the links that are still open.
      if (!p.left) await request('leave', idOf(p));
      const { n, issue } = selected.length ? await process(selected, 'Withdrawing from events', async ({ album, id, seen }) => {
        const did = await ctx.tap({ recipe: deliveryTab.contacts, what: 'Withdraw employee from event',
          args: { album, id, seen, tap: newTap(), withdraw: true, email: '' } });
        if (!did.done) throw new Error('Check this event and review the departure again.');
      }) : { n: 0, issue: '' };
      if (!here()) return;
      reset('former');
      const result = `${p.name} is marked former. ` + (selected.length ? `${n} of ${selected.length} selected check-ins withdrawn. ${issue}` : 'No events withdrawn.');
      show(banner(result, !!issue), (issue || selected.length < events.length) && help('Open Former → Review departure to check any remaining events.'),
        title('Check app access'), help(access), action('View former staff', () => home(), 'main'), resume !== back && resume());
    }, 'main');
    show(resume(), title(p.left ? 'Review departure' : 'Review departure before confirming'), person(p),
      title('1. Staff profile'), help(p.left ? 'Already marked former. No reusable headshot or email remains.'
        : 'Remove the reusable headshot and email. Keep the number, name, department and branch for a possible return. Future check-ins will stop.'),
      title('2. Recognition and sharing'), help('Select linked events to stop matching and close private links. Shared group photos may also become unavailable to others. Unselected check-ins stay active.'),
      events.length ? h('div', { class: 'directory-events' },
        events.map(({ box, title }) => agree(title, box)), events.length > 1 && deliveryTab.contacts && action('Select all events', () => { for (const event of events) event.box.checked = true; confirm.checked = false; }, 'quiet'))
        : help('No active check-ins from this profile.'),
      !deliveryTab.contacts && events.length > 0 && banner('Ask an organiser with permission to withdraw people from events.', true),
      help('Check Delivery separately for people added manually or by selfie. Downloaded files cannot be recalled.'),
      title('3. Workshop access'), help(access),
      (!p.left || (events.length > 0 && deliveryTab.contacts)) && agree(p.left ? 'Withdraw this person from the selected events.' : 'Mark this person as former and withdraw from the selected events.', confirm),
      (!p.left || (events.length > 0 && deliveryTab.contacts)) && submit);
  };

  const spreadsheet = () => {
    const input = h('input', { type: 'file', accept: '.xlsx,.csv,.tsv', required: true });
    const full = h('input', { type: 'checkbox' });
    const template = 'Employee number,Name,Email,Department,Branch\r\n001,Sam Rivera,sam@example.org,Events,North\r\n';
    show(back(), title('Sync a staff spreadsheet'),
      help('Choose an Excel workbook, CSV or TSV. The first sheet needs Employee number and Name. Email, Department and Branch are optional. Keep numbers with leading zeros as text.'),
      h('a', { href: 'data:text/csv;charset=utf-8,' + encodeURIComponent(template), download: 'Staff.csv' }, 'Download CSV example'),
      field('Staff spreadsheet', input), help('Existing details are kept where a cell is blank. Photos and account access are separate.'),
      agree('This is the complete active staff list. Show possible departures too.', full),
      help('Leave unchecked for a partial list. Each departure must be reviewed separately.'),
      action('Preview changes', async () => {
        if (!input.reportValidity()) return;
        const complete = full.checked, file = await readPeople(input.files[0], true);
        await compare(file, complete);
      }, 'main'));
  };

  const compare = async (file, complete, notice, warning, attempted) => {
    const { rows, skipped } = file;
    const { retired } = await list(rows.filter(validEmployee).map((p) => p.code));
    const changes = staffChanges(rows, read(), retired, complete);
    const picked = new Set(), ok = check(), count = h('strong', { role: 'status' });
    const blocked = changes.some((c) => c.error);
    const outcomes = directoryResults(changes, rows.length, attempted);
    const goBack = () => action('Back to changes', () => compare(file, complete), 'quiet', { icon: 'back' });
    const save = action('Apply selected changes', async () => {
      if (!picked.size || !ok.reportValidity()) return;
      const selected = [...picked];
      const sent = new Map();
      const { n, issue } = await process(selected, 'Updating staff', (p) => {
        sent.set(changes.indexOf(p), p);
        return request(p.kind === 'link' ? 'edit' : p.kind, dataOf(p));
      });
      if (!here()) return;
      const outcome = `${n} of ${selected.length} staff changes saved. ${issue}`;
      try { await compare(file, complete, outcome, !!issue, sent); }
      catch (err) { show(back(), banner(outcome + ' Could not verify the result. ' + err.message, true), goBack()); }
    }, 'main');
    const sync = () => { count.textContent = `${picked.size} selected`; save.disabled = !picked.size; ok.checked = false; };
    const section = (key) => {
      const items = changes.filter((c) => c.kind === key);
      if (!items.length) return null;
      const summary = `${kinds[key]} · ${items.length}`;
      if (key === 'same') return help(summary);
      const ordinary = key === 'hire' || (key === 'edit' && items.every((item) => !item.fields.includes('name')));
      const checks = [];
      const entries = items.map((p) => {
        const box = h('input', { type: 'checkbox', 'aria-label': `Select ${p.name} · ${p.code}`,
          onchange: () => { if (box.checked) picked.add(p); else picked.delete(p); sync(); } });
        checks.push({ p, box });
        const difference = p.fields?.map((f) => `${f} · ${p.prior[f] || '—'} → ${p[f] || '—'}`).join(' / ');
        const info = person({ ...p, photo: p.prior?.photo }, p.error || difference || '');
        if (key === 'leave') return h('div', { class: 'library-entry' }, info,
          screen.staffEvents && screen.leavesStaff && action('Review departure', () => departure(p, goBack)));
        if (p.error || (key === 'return' && !screen.returnsStaff)) return h('div', { class: 'library-entry' }, info);
        return h('div', { class: 'library-entry' }, h('label', {}, box, info));
      });
      return h('section', { class: 'directory-changes' },
        row(title(summary), ordinary && action('Select group', () => {
          for (const { p, box } of checks) { picked.add(p); box.checked = true; } sync();
        }, 'quiet', { 'aria-label': 'Select ' + kinds[key].toLowerCase() + ' group' })),
        key === 'return' && help('Confirm each return individually. No photos, check-ins or accounts will be restored.'),
        key === 'link' && help('Confirm that the saved headshot and employee number belong to the same person before adding a profile to staff.'),
        key === 'leave' && help('These numbers are missing from the complete list. Applying changes below cannot mark anyone as former.'),
        h('div', { class: 'library-list' }, entries));
    };
    sync();
    const selectable = changes.some((p) => ['hire', 'edit', 'link'].includes(p.kind) || (p.kind === 'return' && screen.returnsStaff));
    show(back(), banner(notice, warning), title('Review spreadsheet changes'),
      skippedNotice(skipped), row(h('strong', {}, summaryOf(outcomes)), reportLink(outcomes)),
      outcomes.includes('uncertain') && banner('Saved details differ from the selection. Check each employee before continuing.', true),
      help(`${rows.length} rows · Matched by employee number. Confirm the identity before changing a name. No changes are preselected.`),
      complete && blocked && banner('Resolve the flagged rows before checking for departures.', true),
      Object.keys(kinds).map(section), selectable && agree(permission, ok), selectable && row(save, count),
      action('Choose another file', spreadsheet, 'quiet'));
  };
  return home;
};
