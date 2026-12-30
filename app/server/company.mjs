/** The first app holds the private business profile and employee list.
 * Each link belongs to the account it describes, so replacing a person in
 * an app never transfers access by name, employee number or job. */
import { randomUUID } from 'node:crypto';
import { OwnerError } from './owner.mjs';
import { hashOf } from './secrets.mjs';

const deny = message => { throw new OwnerError('said', message); };
const changed = () => deny('Your apps or employees changed. Refresh and review your choices again.');
const digest = value => hashOf(JSON.stringify(value));
const ref = (kit, person) => digest([kit.id, person.contract_id]);
const text = (value = '', max = 100, required = false) => {
  if (typeof value !== 'string' || value.length > max || /[\x00-\x1f\x7f]/.test(value) || (required && !value.trim()))
    deny('Check the required fields and the length of each entry.');
  return value.trim();
};
const email = value => {
  const address = text(value, 254);
  if (address && !/^[^\s@]+@[^\s@]+$/.test(address)) deny('Check the email address.');
  return address;
};
const details = row => ({
  name: text(row?.name, 60, true), phone: text(row.phone, 50), email: email(row.email),
});
const employee = row => ({ ...details(row), number: text(row.number, 40, true) });
const numberOf = row => row.number.normalize('NFKC').toLowerCase();

function profileOf(row) {
  const base = details(row), zone = text(row.zone, 80, true), currency = text(row.currency, 3, true).toUpperCase();
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { deny('Choose a time zone from the list.'); }
  if (!Intl.supportedValuesOf('currency').includes(currency)) deny('Choose a currency from the list.');
  if (typeof row.accent !== 'string' || !/^#[0-9a-f]{6}$/i.test(row.accent)) deny('Choose a colour.');
  const logo = row.logo ?? '';
  if (typeof logo !== 'string' || logo.length > 540_000 ||
      (logo && !/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]+=*$/.test(logo)))
    deny('Choose a PNG or JPG logo smaller than 390 KB.');
  const share = row.share ?? [];
  if (!Array.isArray(share) || share.some(id => typeof id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(id)))
    deny('Check which apps may show your business details.');
  return { ...base, address: text(row.address, 240), hours: text(row.hours, 200), zone, currency,
    accent: row.accent, logo, share: [...new Set(share)] };
}

// Rebuild from known fields, including when restoring an older backup.
export function companyOf(value = {}) {
  const { profile, employees = [] } = value;
  const numbers = new Set(), ids = new Set();
  return { profile: profile ? profileOf(profile) : null, employees: employees.map(row => {
    const item = employee(row), id = text(row.id, 36, true), number = numberOf(item);
    if (!/^[\da-f-]{36}$/.test(id) || ids.has(id) || numbers.has(number)) deny('Check the saved employee list.');
    numbers.add(number); ids.add(id);
    return { ...item, id, left: row.left === true };
  }) };
}

export const businessRecord = {
  id: 'business', name: 'Business details', source: 'Workshop Manager',
  fields: { name: 'Name', phone: 'Phone', email: 'Email', address: 'Address', hours: 'Hours', zone: 'Time zone', currency: 'Currency' },
  access: 'Read the current business card under My training. Customers and wall screens cannot see the card.',
  private: 'Employee details, logos and design choices stay out of the card.',
  retained: 'The business profile and published designs stay in place.',
};

export function makeCompany({ settings, save, kits, list, siteOf }) {
  const read = () => companyOf(settings.current?.company);
  const profile = () => read().profile;
  const card = id => {
    const info = profile();
    if (!info?.share.includes(id)) return;
    return Object.fromEntries(Object.keys(businessRecord.fields).map(key => [key, info[key]]));
  };
  const shareCard = (id, on) => {
    const company = read();
    if (!company.profile || !kits.some(kit => kit.id === id && kit.training)) changed();
    const share = company.profile.share.filter(key => key !== id);
    if (on) share.push(id);
    company.profile.share = share;
    save({ company });
  };
  const inspect = () => {
    const company = read(), ids = new Set(company.employees.map(e => e.id));
    const apps = [];
    for (const item of list()) {
      if (['available', 'resume'].includes(item.state)) continue;
      const { id, name } = item, site = siteOf(id), config = site?.settings.current;
      if (!site?.app || config?.industry !== id || config.recued !== settings.current.recued || site.setup.busy()) {
        apps.push({ id, name, unavailable: true, accounts: [] });
        continue;
      }
      const kit = kits.find(k => k.id === id);
      const jobs = kit.jobs.filter(job => job.as === 'phone').map(job => ({
        id: job.id, name: job.name, says: job.says, directory: !!kit.guide?.directory && job === kit.jobs[0],
        extras: kit.extras.filter(e => config.extras?.includes(e.recipe) && e.jobs.includes(job.id)).map(e => e.name),
      }));
      const progress = new Map(kit.training ? site.setup.teamTraining.view().accounts.map(a => [a.contract, a]) : []);
      const accounts = [];
      let unresolved = false;
      for (const person of config.people ?? []) {
        if (!person.contract_id || person.name === 'Owner' || !jobs.some(job => job.id === person.job)) {
          // A changed kit may have retired a role. Never report a successful
          // departure if a saved link could not be matched to a phone account.
          if (person.workshopId) unresolved = true;
          continue;
        }
        const report = progress.get(person.contract_id);
        accounts.push({ ref: ref(kit, person), name: person.name, job: person.job, directory: !!person.directory,
          employee: ids.has(person.workshopId) ? person.workshopId : null,
          ...(report && { local: report.local, remote: report.remote, done: report.done, total: report.total, work: report.work }) });
      }
      apps.push({ id, name, jobs, accounts, unavailable: unresolved });
    }
    // Opening the first app or completing training while the owner grants
    // access to a second app must not invalidate the account selection.
    const access = apps.map(a => [a.id, a.unavailable, a.jobs, a.accounts.map(p => [p.ref, p.name, p.job, p.employee, p.directory])]);
    return { ...company, apps, version: digest([company, access]) };
  };

  async function change(body, owner, display) {
    const view = inspect();
    const { action, id, app, account, confirmed } = body;
    if (action === 'read') return view;
    if (body.version !== view.version) changed();
    const { employees, profile } = view;
    const store = changes => save({ company: { employees, profile, ...changes } });
    const result = extra => ({ ...inspect(), ...extra });
    if (action === 'profile') {
      const next = profileOf(body.profile);
      if (next.share.some(key => !view.apps.some(a => a.id === key && (!a.unavailable || profile?.share.includes(key)))))
        deny('Choose an installed app for the staff business card.');
      store({ profile: next });
      return result();
    }
    const person = employees.find(e => e.id === id);
    if (action === 'employee') {
      if (id !== undefined && !person) changed();
      const fields = employee(body.employee);
      if (employees.some(e => e !== person && numberOf(e) === numberOf(fields))) deny('That employee number is already in use. Check former employees too.');
      const edited = { ...fields, id: person?.id ?? randomUUID(), left: person?.left ?? false };
      store({ employees: person ? employees.map(e => e === person ? edited : e) : [...employees, edited] });
      return result({ selected: edited.id });
    }
    if (!person || confirmed !== true) changed();
    const mark = left => store({ employees: employees.map(e => e === person ? { ...e, left } : e) });
    const linked = a => a.accounts.filter(p => p.employee === person.id);
    const targets = view.apps.filter(a => linked(a).length);
    if (action === 'return') {
      if (!person.left || targets.length || view.apps.some(a => a.unavailable)) changed();
      mark(false);
      return result();
    }
    if (action === 'leave') {
      if (view.apps.some(a => a.unavailable)) deny('Reopen unavailable apps before recording a departure. You can still turn off individual accounts.');
      // One Recued revocation per account. Persist each success so a retry
      // after an outage only asks for the accounts that still need attention.
      const line = targets.length && await owner();
      const failed = [];
      for (const a of targets) for (const p of linked(a)) {
        try { await siteOf(a.id).setup.employees.remove(line, p.ref); }
        catch { failed.push(a.name); }
      }
      if (!failed.length) mark(true);
      return result({ failed: [...new Set(failed)] });
    }
    const target = view.apps.find(a => a.id === app && !a.unavailable);
    if (!target) changed();
    const staff = siteOf(app).setup.employees;
    const existing = target.accounts.find(p => p.ref === account);
    if (action === 'remove' && existing?.employee === id) {
      await staff.remove(await owner(), account);
    } else if (action === 'unlink' && existing?.employee === id) {
      staff.link(account, null);
    } else if (!person.left && action === 'replace' && existing?.employee === id) {
      return result({ device: await staff.replace(await owner(), account, display) });
    } else if (!person.left && !linked(target).length && action === 'link' && existing?.employee === null) {
      staff.link(account, id);
    } else if (!person.left && !linked(target).length && action === 'grant' && target.jobs.some(j => j.id === body.job)) {
      const name = text(body.name, 60, true);
      if (name.toLowerCase() === 'owner') throw new OwnerError('taken');
      return result({ device: await staff.grant(await owner(), id, name, body.job, display) });
    } else changed();
    return result();
  }

  // The requesting setup already holds its own lock. Reserve other sites
  // without waiting on a second owner who could in turn be waiting on us.
  const run = (current, body, owner, display) => {
    if (body.action === 'read') return inspect();
    const others = kits.filter(k => k.id !== current).map(k => siteOf(k.id)).filter(s => s?.app && !s.setup.busy());
    const lock = i => i === others.length ? change(body, owner, display) : others[i].setup.hold(() => lock(i + 1));
    return lock(0);
  };
  return { run, profile, card, shareCard };
}

export const accountFor = (kit, config, reference) => {
  const row = config.people.find(p => ref(kit, p) === reference && p.name !== 'Owner' && p.contract_id &&
    kit.jobs.some(j => j.id === p.job && j.as === 'phone'));
  if (!row) changed();
  return row;
};
