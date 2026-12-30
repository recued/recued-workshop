/** Owner-only views. Saving an employee never signs them in. Every change
 * to an app account gets a separate review of the person, app and role. */
import { ACCENT } from './look.js';
import { button, h, sheet } from './ui.js';

const help = (...parts) => h('p', { class: 'help' }, parts);
const row = (...parts) => h('div', { class: 'row' }, parts);
const grid = (...parts) => h('div', { class: 'wm-apps' }, parts);
const stack = (...parts) => h('div', { class: 'wm-stack' }, parts);
const split = (...parts) => h('div', { class: 'wm-split' }, parts);
const panel = (...parts) => h('div', { class: 'wm-panel wm-details wm-stack' }, parts);
const title = text => h('h2', {}, text);
const primary = (text, run) => button(text, run, { kind: 'main' });
let sequence = 0;
const field = (text, input) => {
  input.id = 'business-field-' + ++sequence;
  return h('div', { class: 'field' }, h('label', { for: input.id }, text), input);
};
const input = (value, maxlength, type = 'text') => h('input', { value: value ?? '', maxlength, type, autocomplete: 'off' });
const choice = (list, value) => h('select', {}, list.map(key => h('option', { value: key, selected: key === value }, key)));
const warning = text => h('p', { class: 'banner warning' }, text);
const identity = p => p.name + ' · ' + p.number;
const assignment = (a, p) => a.jobs.find(job => job.id === p.job).name + ' · ' + p.name;
const linked = (apps, employee) => apps.flatMap(app => app.accounts.filter(p => p.employee === employee).map(p => ({ app, p })));
const check = (label, control) => h('label', { class: 'field check' }, control, h('span', {}, label));
const contact = data => {
  const phone = input(data.phone, 50), email = input(data.email, 254, 'email');
  return { fields: [field('Phone', phone), field('Email', email)], value: () => ({ phone: phone.value, email: email.value }) };
};

function businessProfile({ view, submit, open }) {
  const saved = view.profile ?? {}, name = input(saved.name, 60), details = contact(saved);
  const address = input(saved.address, 240), hours = input(saved.hours, 200);
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zone = choice([...new Set([local, 'UTC', saved.zone, ...Intl.supportedValuesOf('timeZone')].filter(Boolean))].sort(), saved.zone || local);
  const currency = choice(Intl.supportedValuesOf('currency'), saved.currency || 'USD');
  const accent = h('input', { type: 'color', value: saved.accent || ACCENT });
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg' });
  let logo = saved.logo ?? '';
  const preview = h('div', { class: 'wm-brand' }), trouble = h('p', { role: 'alert' });
  const draw = () => {
    preview.style.borderColor = accent.value;
    preview.replaceChildren(...[logo && h('img', { src: logo, alt: 'Business logo' }), h('strong', {}, name.value.trim() || 'Your business')].filter(Boolean));
  };
  const save = primary('Save business profile', () => submit({ action: 'profile', profile: {
    ...details.value(), name: name.value, address: address.value, hours: hours.value,
    zone: zone.value, currency: currency.value, accent: accent.value, logo,
    share: shares.filter(s => s.control.checked).map(s => s.app.id),
  } }, 'Business profile saved. Review the design in each app before publishing it.'));
  name.oninput = accent.oninput = draw;
  const remove = button('Remove logo', () => {
    file.value = ''; logo = ''; trouble.textContent = ''; remove.hidden = true; draw();
  }, { kind: 'quiet' });
  remove.hidden = !logo;
  file.onchange = () => {
    const image = file.files[0];
    if (!image) return;
    if (!['image/png', 'image/jpeg'].includes(image.type) || image.size > 390 * 1024) {
      file.value = ''; trouble.textContent = 'Choose a PNG or JPG smaller than 390 KB.'; return;
    }
    const reader = new FileReader();
    save.disabled = file.disabled = remove.disabled = true;
    reader.onloadend = () => {
      save.disabled = file.disabled = remove.disabled = false;
      if (!reader.result) { trouble.textContent = 'Could not read this image.'; return; }
      trouble.textContent = ''; logo = reader.result; remove.hidden = false; draw();
    };
    reader.readAsDataURL(image);
  };
  draw();
  const shares = view.apps.map(app => ({ app, control: h('input', { type: 'checkbox',
    checked: saved.share?.includes(app.id), disabled: app.unavailable && !saved.share?.includes(app.id) }) }));
  return stack(title('Business profile'), help('Keep one set of details for this Workshop. Each app keeps its own design and business rules.'),
    grid(panel(h('h3', {}, 'Business details'), field('Business name', name), ...details.fields, field('Address', address),
      field('Opening hours', hours), field('Time zone', zone), field('Currency', currency),
      help('These details are for reference. They do not change booking hours, billing or how apps display dates.')),
    stack(panel(h('h3', {}, 'Name and logo'), preview, field('Business colour', accent), field('Logo · PNG or JPG up to 390 KB', file), trouble, row(remove)),
      panel(h('h3', {}, 'Show business details to staff'),
        help('Signed-in staff in the apps you choose can see these details under My training. Customers and wall screens cannot see the card.'),
        shares.map(({ app, control }) => check(app.name + (app.unavailable ? ' · unavailable' : ''), control))))),
    row(save), view.profile && panel(h('h3', {}, 'Use the saved design'),
      help('Save changes here first. In each app, choose Use business profile to preview the name and colour. Select the logo separately.'),
      row(view.apps.filter(a => !a.unavailable).map(a => button('Review ' + a.name + ' design', () => open(a))))));
}

function employeeForm({ go, submit }, person) {
  const saved = person ?? {}, name = input(saved.name, 60), number = input(saved.number, 40), details = contact(saved);
  return stack(title(person ? 'Edit employee' : 'Add employee'),
    panel(field('Employee name', name), field('Employee number', number), help('Use a unique number or code, even for people with the same name.'),
      ...details.fields, help('Phone and email are optional and private to Manager. Saving this entry leaves all app names and sign-ins as they are.'),
      row(primary('Save employee', () => submit({ action: 'employee', id: person?.id,
        employee: { ...details.value(), name: name.value, number: number.value } }, 'Employee saved.')),
      button('Cancel', () => go('employees', person?.id)))));
}

function directory({ view, go }) {
  const { employees, apps } = view, free = linked(apps, null);
  const search = input('', 100, 'search'), results = stack();
  const filter = choice(['Active employees', 'Former employees'], 'Active employees');
  const draw = () => {
    const query = search.value.toLowerCase().trim();
    const rows = employees.filter(p => p.left === (filter.selectedIndex === 1) &&
      [identity(p), p.email, p.phone].some(text => text.toLowerCase().includes(query))).sort((a, b) => a.name.localeCompare(b.name));
    results.replaceChildren(...(rows.length ? rows.map(p => {
      const access = linked(apps, p.id);
      return split(stack(h('strong', {}, identity(p)), help(access.map(({ app }) => app.name).join(' · ') || 'No linked accounts')),
        button('Manage access', () => go('employees', p.id), { 'aria-label': 'Manage access · ' + identity(p) }));
    }) : [help(!employees.length ? 'Add an employee to get started.' : 'No employees match this view.')]));
  };
  search.oninput = filter.onchange = draw;
  draw();
  return stack(split(title('Employees'), primary('Add employee', () => go('employees', 'new'))),
    help('Each employee can have a different role and sign-in in each app. Owner accounts and wall screens stay in app setup.'),
    panel(grid(field('Find an employee', search), field('Show', filter)), results),
    free.length > 0 && panel(h('h3', {}, 'Accounts to link · ' + free.length),
      help('Choose an employee above, then link the correct sign-in in each app. Accounts with the same name can belong to different people.'),
    free.map(({ app, p }) => split(h('strong', {}, p.name), help(app.name + ' · ' + app.jobs.find(j => j.id === p.job).name)))));
}

const work = account => account.work ? account.work.notes + ' open handovers · ' + account.work.assignments + ' saved assignments' :
  'Could not check local assignments.';
const accessInfo = (job, directory) => stack(help(job.says), directory && warning('Includes the People Library and Staff Directory.'),
  job.extras.length > 0 && help('Enabled extras · ' + job.extras.join(', ')));

function employeeAccess({ view, go, submit }, person) {
  const { apps } = view, access = linked(apps, person.id);
  const review = async (label, body, explanation, notice) => {
    const yes = await sheet(label, close => stack(h('strong', {}, identity(person)), explanation,
      row(button('Cancel', () => close(false)), primary(label, () => close(true)))));
    if (yes) await submit({ id: person.id, confirmed: true, ...body }, notice);
  };
  const account = (app, p) => {
    const job = app.jobs.find(j => j.id === p.job), which = { app: app.id, account: p.ref };
    const act = (label, action, message, notice) => button(label, () => review(label, { ...which, action },
      stack(h('p', {}, app.name + ' · ' + assignment(app, p)), accessInfo(job, p.directory), help(work(p)), warning(message)), notice));
    return stack(h('strong', {}, assignment(app, p)), accessInfo(job, p.directory),
      p.total === undefined ? help('Training and devices unavailable') :
        help(p.done + ' of ' + p.total + ' training steps · ' + p.remote + ' remote devices'),
      help(p.local ? 'Local app opened ' + new Date(p.local).toLocaleString() : 'No local opening recorded'), help(work(p)),
      row(!person.left && act('Replace code', 'replace', 'This signs out every device for this account. Training stays with the account.', 'New code issued.'),
        act('Turn off access', 'remove', 'This ends this account on all devices. Delegate unfinished work first.', 'Access turned off.'),
        act('Unlink only', 'unlink', 'This account keeps working. It will stay on when this employee leaves.', 'Unlinked. The account still has access.')));
  };
  const offer = app => {
    const free = app.accounts.filter(p => !p.employee);
    const choices = h('select', { 'aria-label': 'Existing account · ' + app.name },
      free.map(p => h('option', { value: p.ref }, assignment(app, p))));
    const link = () => {
      const p = free.find(p => p.ref === choices.value);
      return review('Link account', { action: 'link', app: app.id, account: p.ref },
        stack(h('p', {}, app.name + ' · ' + assignment(app, p)),
          help('Check that this sign-in belongs to this employee. Its permissions and devices stay the same. Recording a departure will turn it off.')), 'Account linked.');
    };
    const grant = async () => {
      const name = input(person.name, 60);
      const jobs = h('select', {}, h('option', { value: '' }, 'Choose a role'),
        app.jobs.map(job => h('option', { value: job.id }, job.name)));
      const rights = stack(), create = primary('Give access and show code', () => finish(true));
      let finish;
      const update = () => {
        const job = app.jobs.find(j => j.id === jobs.value);
        rights.replaceChildren(...(job ? [accessInfo(job, job.directory)] : []));
        create.disabled = !job || !name.value.trim();
      };
      jobs.onchange = name.oninput = update;
      update();
      const ok = await sheet('Give access · ' + app.name, close => {
        finish = close;
        return stack(h('strong', {}, identity(person)), field('Account name', name), help('Choose a name that is unique in this app.'),
          field('Role', jobs), rights, help('This creates a separate sign-in in ' + app.name + '. Share the code privately.'),
          row(button('Cancel', () => close()), create));
      });
      if (ok) await submit({ action: 'grant', confirmed: true, id: person.id, app: app.id, name: name.value, job: jobs.value }, 'Access granted.');
    };
    return stack(help('No linked account'), free.length > 0 && field('Existing sign-in', choices),
      row(free.length > 0 && button('Link account', link), button('Give access', grant, { icon: 'plus' })));
  };
  const left = person.left, unavailable = apps.some(a => a.unavailable);
  const depart = () => review('Record departure', { action: 'leave' }, stack(
    warning('Turn off every linked account listed here, including local and remote devices. Delegate unfinished work first.'),
    access.map(({ app, p }) => stack(h('strong', {}, app.name + ' · ' + assignment(app, p)), help(work(p)))),
    !access.length && help('No linked accounts.'),
    help('Unlinked accounts keep working. Check them before continuing. App staff lists, photos and work records stay in place.')), 'Departure recorded.');
  const rejoin = () => review('Record return', { action: 'return' },
    help('Make this employee active again. Give access separately in each app.'), 'Employee returned. No sign-ins were restored.');
  return stack(row(button('All employees', () => go('employees'), { icon: 'back', kind: 'quiet' })),
    split(stack(title(identity(person)), help([left ? 'Former employee' : 'Active employee', person.phone, person.email].filter(Boolean).join(' · '))),
      button('Edit employee', () => go('employees', 'edit/' + person.id))),
    h('h3', {}, 'App access'), help('Review each sign-in separately. Check any custom permissions in Recued and manage individual remote devices in app setup.'),
    grid(apps.map(a => {
      const linkedHere = a.accounts.filter(p => p.employee === person.id);
      return h('section', { class: 'wm-panel wm-details wm-stack', 'aria-label': a.name },
        split(h('h3', {}, a.name), linkedHere.length > 0 && h('span', { class: 'chip success' }, 'Linked')),
        a.unavailable ? warning('Reopen this app to check access.') : linkedHere.length ? linkedHere.map(p => account(a, p)) :
          left ? help('No linked account') : offer(a));
    })),
    panel(h('h3', {}, left ? 'Returning to work' : 'Leaving the business'),
      unavailable ? warning('Reopen unavailable apps to check all access before recording a departure or return.') :
        left && access.length ? warning('Review the linked accounts above and turn them off before recording a return.') :
          row(button(left ? 'Record return' : 'Record departure', left ? rejoin : depart)),
      help(left ? 'Returning employees need new access.' : 'Only linked accounts will be turned off. App records stay in place.')));
}

export function companyPanel(ctx) {
  const { view, name, id } = ctx;
  if (name === 'profile') return businessProfile(ctx);
  if (id === 'new') return employeeForm(ctx);
  const edit = id?.startsWith('edit/');
  const person = view.employees.find(p => p.id === (edit ? id.slice(5) : id));
  if (!person) return directory(ctx);
  return edit ? employeeForm(ctx, person) : employeeAccess(ctx, person);
}

export function pairing({ port, link, name, svg }, app) {
  const url = new URL(link);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const desk = 'http://127.0.0.1:' + port + '/' + url.hash.replace('&as=phone', '&as=desk');
  return sheet('Sign in · ' + app, close => stack(h('strong', {}, name),
    local ? help('Only this computer can open the app. Connect phones in app setup.') :
      h('img', { class: 'qr', alt: 'The code to scan', src: 'data:image/svg+xml,' + encodeURIComponent(svg) }),
    help('Only show this to ' + name + '. Choose Done after signing in. The code expires in 15 minutes.'),
    row(h('a', { class: 'button', target: '_blank', rel: 'noopener', href: desk }, 'Open it on this computer'), primary('Done', () => close()))));
}
