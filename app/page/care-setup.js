/** Local owner controls. Only the staff app can edit rules or approve
 * work. The two backup systems have separate coverage and checks. */
import { button, copyText, h, sheet } from './ui.js';
import { appAction, staffLink } from './apps-setup.js';
import { backupAdvice } from './updates-setup.js';

const help = (...text) => h('p', { class: 'help' }, text);
const row = (...items) => h('div', { class: 'row' }, items);
const split = (...items) => h('div', { class: 'wm-split' }, items);
const stack = (...items) => h('div', { class: 'wm-stack' }, items);
const panel = (name, ...items) => h('section', { class: 'wm-panel wm-details wm-stack', 'aria-label': name }, items);
const warning = text => h('p', { class: 'banner warning' }, text);
const badge = (text, tone = '') => h('span', { class: 'chip ' + tone }, text);
const field = (name, input) => h('label', { class: 'field' }, h('span', { class: 'label' }, name), input);
const date = at => new Date(at).toLocaleString();
const named = (name, app) => ({ 'aria-label': name + ' · ' + app.name });
const title = app => h('h3', {}, app.name);

function unavailable(app, open) {
  return panel(app.name, split(title(app), badge('Unavailable', 'warning')),
    help('Workshop could not check this app. Any existing access may still be active.'),
    app.state !== 'busy' && row(button(appAction(app.state) + ' ' + app.name, () => open(app))));
}

const grants = {
  match: 'Recued permissions match the listed actions.',
  inactive: 'Recued no longer accepts this access. Turn it off here before setting it up again.',
  missing: 'Some permissions are missing. Review the access in Recued.',
  extra: 'Recued allows other actions on this account. Review its permissions there.',
  unknown: 'Could not check these permissions in Recued.',
};
const schedule = { on: 'On', paused: 'Paused in Recued', off: 'Off', custom: 'Review in Recued', unknown: 'Could not check' };

async function access(ctx, app, item, pause = false) {
  const importing = item.role === 'imports';
  const name = pause ? item.paused ? 'Resume checks' : 'Pause checks' :
    importing ? item.on ? 'Disable background imports' : 'Allow background imports' :
      item.on ? 'Turn off automation access' : 'Allow automations';
  const description = importing ?
    'Workshop can import from the attached folder while phones are closed. An organiser chooses the event and starts the watch. Local matching needs separate consent. Review and delivery stay manual.' :
    app.report.alerts ? 'Workshop can read live lists and post internal staff alerts while phones are closed.' :
      'Workshop can read the register, create work and add internal notes while phones are closed.';
  const consequence = pause ? item.paused ?
    'Enabled rules will check again. Work that became due during the pause may run immediately.' :
    'Finish the current check, then hold all rule checks and approvals until you resume. Keep the existing rules, access and history.' :
    item.on ? importing ? 'Stop this watch and withdraw import access. Imported files stay in place.' :
      'Withdraw this permission and stop checks. If you allow access again, staff must review and enable rules individually.' :
      'Workshop gets its own access in Recued for these actions without asking each time. Staff must still start the work.';
  const ok = await sheet(name + ' · ' + app.name, close => stack(
    h('p', {}, description), help(item.recipes.join(' · ')), h('p', {}, consequence),
    !importing && help('This affects rules in this app only. Folder watches and scheduled notifications in Recued are separate.'),
    help('Work already sent to Recued can still finish.'),
    row(button('Cancel', () => close(false)), button(name, () => close(true), { kind: 'main' }))));
  if (!ok) return;
  const action = pause ? { action: 'pause', paused: !item.paused } : { action: 'access', on: !item.on };
  const result = pause ? item.paused ? 'Checks resumed' : 'Checks paused' :
    (importing ? 'Background import access' : 'Automation access') + (item.on ? ' turned off' : ' allowed');
  await ctx.change({ app: app.id, role: item.role, version: item.version, ...action }, result + ' in ' + app.name + '.');
}

function activity(state, item) {
  if (state.unavailable) return warning('Some local work could not be read. Check storage before relying on these counts.');
  const { total, enabled, review, failed, pending, problems, checked, stale, problem } = state;
  const issues = [review && review + ' awaiting staff review', failed && failed + ' failed actions',
    pending && pending + ' awaiting approval or retry', problems && problems + ' rules to review'].filter(Boolean);
  return stack(
    help(total ? enabled + ' of ' + total + ' rules enabled' + (item.paused ? ' · On hold' : '') : 'No rules saved yet'),
    !!enabled && checked && help('Oldest check across active lists · ' + date(checked)),
    !!issues.length && warning(issues.join(' · ')),
    !item.paused && (problem || stale) && warning(problem ? 'A check failed. Review the app and its access.' :
      'Some rules have no recent successful check. Refresh after the next check.'));
}

function automationCard(ctx, app) {
  const { report } = app;
  if (!report) return unavailable(app, ctx.open);
  const { access: controls, state, cleanup, schedules, alerts } = report;
  const area = item => {
    const importing = item.role === 'imports', watch = state.watch;
    const label = importing ? 'Review import access' : 'Review automation access';
    const pause = item.paused ? 'Resume checks' : 'Pause checks';
    return stack(split(h('strong', {}, importing ? 'Background imports' : alerts ? 'Staff alerts' : 'Follow-up rules'),
      item.grants === 'inactive' ? badge('Access inactive', 'warning') :
        item.paused ? badge('Checks paused', 'warning') : item.on ? badge('Access on', 'success') : badge('Access off')),
    importing ? stack(help(state.unavailable ? 'Watch status unknown' : watch?.running ? 'Watching · ' + watch.added + ' added' : 'No active watch'),
      watch?.running && watch.checked && help('Last folder check · ' + date(watch.checked)),
      watch?.running && watch.scan && help('Local matching is on.'),
      watch?.pending && help('A scan is unfinished.'), watch?.problem && warning('Review the folder and last scan in the app.')) :
      activity(state, item),
    item.grants && (item.grants === 'match' ? help(grants.match) : warning(grants[item.grants])),
    row(button(label, () => access(ctx, app, item), named(label, app)),
      !importing && item.on && button(pause, () => access(ctx, app, item, true), named(pause, app))));
  };
  return panel(app.name, split(title(app), staffLink(app)),
    app.state === 'check' && warning('Check the Recued connection. These settings are saved locally.'),
    cleanup && split(warning('Some access still needs checking in Recued.'), button('Open setup', () => ctx.open(app))),
    controls.map(area),
    schedules.map(s => split(stack(h('strong', {}, s.name), help(s.state ? [schedule[s.state], s.at].filter(Boolean).join(' · ') :
      'Scheduled separately in Recued')), s.state !== 'custom' && button('Review schedule', () => ctx.open(app, 'daily-' + s.index), named('Review schedule', app)))),
    help('Edit and enable rules in the staff app under ' + (alerts ? 'Shift desk' : 'More') + ' → Automations.'));
}

export function automationsPanel(ctx) {
  return stack(split(h('h2', {}, 'Automations'), button('Check access and schedules', () => ctx.check())),
    help('Workshop checks enabled rules about once a minute while this computer and Recued are running. Pause checks during maintenance to keep your settings.'),
    help(ctx.checked ? 'Checked Recued permissions and schedules. This does not run a rule or test delivery.' :
      'Showing saved access and local activity. Check Recued for permission changes and scheduled notifications.'),
    h('div', { class: 'wm-apps' }, ctx.view.apps.map(app => automationCard(ctx, app))));
}

async function selectCopies(ctx) {
  const eligible = ctx.view.apps.filter(a => a.report);
  const retry = new Set(ctx.copies?.filter(c => !c.file).map(c => c.id));
  const choice = await sheet('Back up Workshop apps', close => {
    const boxes = eligible.map(app => {
      const input = h('input', { type: 'checkbox',
        checked: retry.size ? retry.has(app.id) : app.report.current === false || !app.report.recent });
      return { app, input };
    });
    const secret = () => h('input', { type: 'password', autocomplete: 'new-password', maxlength: 512 });
    const first = secret(), repeat = secret(), error = h('p', { class: 'help', role: 'alert' });
    const create = () => {
      const apps = boxes.filter(b => b.input.checked).map(b => b.app);
      if (!apps.length) { error.textContent = 'Choose at least one app.'; return; }
      if (first.value.length < 12 || first.value !== repeat.value) {
        error.textContent = 'Use at least 12 characters and enter the same passphrase twice.'; return;
      }
      const password = first.value;
      first.value = repeat.value = '';
      close({ apps, password });
    };
    return stack(h('p', {}, 'Finish uploads and pause changes and imports. Leave Workshop open until each copy is verified.'),
      boxes.map(({ app, input }) => h('label', { class: 'row' }, input, app.name)),
      help(profileLocation(ctx.view.apps)),
      eligible.length !== ctx.view.apps.length && warning('Unavailable apps are excluded. Reopen them and back them up separately.'),
      help('One passphrase protects each separate copy. Keep it somewhere safe. Workshop cannot recover it.'),
      field('Backup passphrase', first), field('Repeat passphrase', repeat), error,
      help('Back up the business records separately in Recued. Never enter your recovery words here.'),
      row(button('Cancel', () => close()), button('Make encrypted backups', create, { kind: 'main' })));
  });
  if (choice) await ctx.copy(choice);
}

async function reminder(ctx, app) {
  const intervals = [1, 7, 30];
  const input = h('select', {}, intervals.map(n => h('option', { value: n, selected: n === app.report.days },
    n === 1 ? 'Daily' : n === 7 ? 'Weekly' : 'Every 30 days')));
  const days = await sheet('Backup reminder · ' + app.name, close => stack(
    field('Remind me in setup', input),
    help('This changes the reminder for this app. You still start each backup yourself.'),
    row(button('Cancel', () => close()), button('Save reminder', () => close(Number(input.value)), { kind: 'main' }))));
  if (days) await ctx.change({ action: 'reminder', app: app.id, version: app.report.version, days },
    'Backup reminder saved for ' + app.name + '.');
}

function backupCard(ctx, app) {
  const b = app.report;
  if (!b) return unavailable(app, ctx.open);
  return panel(app.name, split(title(app), b.changed ? badge('Copy changed', 'warning') :
    b.recent ? badge('Verified', 'success') : badge('Backup due', 'warning')),
    b.verified ? stack(help('Made ' + date(b.at)), help('Verified ' + date(b.verified))) :
      help(b.changed ? 'The last verified copy changed or is missing.' : 'No verified copy here yet.'),
    help([b.days === 1 ? 'Daily' : 'Every ' + b.days + ' days', b.due && 'Reminder ' + date(b.due)].filter(Boolean).join(' · ')),
    b.current === true && help('Backed up within 24 hours and matches the current files.'),
    b.current === false && warning('Make a fresh copy before updating Recued.'),
    b.pending && warning('Check the result of the last Recued update.'),
    row(button('Change reminder', () => reminder(ctx, app), named('Change reminder', app)),
      button('Health and backups', () => ctx.open(app, 'health'), named('Health and backups', app))));
}

function receipts(copies) {
  if (!copies?.length) return null;
  const verified = copies.filter(c => c.file).length;
  return panel('Backup results', h('h3', {}, verified + ' of ' + copies.length + ' backups verified'),
    copies.map(c => c.file ? stack(h('strong', {}, c.name + ' · Verified'), help(c.location),
      row(button('Copy folder location', async event => {
        const button = event.currentTarget;
        button.lastChild.textContent = await copyText(c.location) ? 'Location copied' : 'Select the location above';
      }, named('Copy folder location', c)))) : warning(c.name + ' · No new copy confirmed. ' + c.error)),
    !!verified && help('Copy each entire .workshop folder to another drive. Keep the passphrase separately.'),
    verified !== copies.length && help('Check the affected apps and retry just those copies.'));
}

function profileLocation(apps) {
  const first = apps.find(app => app.first);
  return first ? 'The ' + first.name + ' backup includes the business profile, employee list, pricing rules, designs, issued documents and approvals.' :
    'The first app holds the business profile, employee list, pricing rules, designs, issued documents and approvals.';
}

export function backupsPanel(ctx) {
  const { apps, records } = ctx.view;
  const recent = apps.filter(a => a.report?.recent).length;
  const available = apps.some(a => a.report);
  return stack(split(h('h2', {}, 'Backups'), available && button('Back up selected apps', () => selectCopies(ctx), { kind: 'main' })),
    receipts(ctx.copies),
    panel('Workshop backups', split(h('strong', {}, recent + ' of ' + apps.length + ' apps have a recent verified backup'),
      available && button('Check files before update', () => ctx.check())),
      help('Each app keeps a separate encrypted copy of its settings, local work and pictures. ', profileLocation(apps)),
      help('Before updating Recued, each app needs a matching copy made within 24 hours. Check again after any changes.')),
    h('div', { class: 'wm-apps' }, apps.map(app => backupCard(ctx, app))),
    panel('Recued records', split(h('h3', {}, 'Recued records'), button('Check Recued backups', ctx.records)),
      help('Use Recued to back up your business records and test recovery. This check only reads the scheduled backup status.'),
      records && backupAdvice(records)));
}
