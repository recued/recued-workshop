/** One place to return to after a change. Status comes from the current
 * setup and the kit's live checks. Completing a form never marks it ready. */
import { button, h, icon, note, working } from './ui.js';
import { setupHelp, showList } from './first-steps.js';
import { lookPreview } from './appearance.js';
import { openingSetup } from './opening-setup.js';
import { templateTools } from './templates-setup.js';
import { teamReadiness } from './team-setup.js';
import { bringData } from './import-setup.js';
import { businessSettings } from './business-setup.js';
import { ownerDashboard } from './dashboard-setup.js';

const help = (...text) => h('p', { class: 'help' }, text);
const row = (...items) => h('div', { class: 'row' }, items);
const action = (label, task, kind = 'plain') => {
  const press = button(label, () => working(press, task), { kind });
  return press;
};
const design = 'Name, colour and logo';
const health = 'Business health and backups';

export const setupAssistant = ({ state, ask, asked, reason, refuse, load, reveal, visit, inspect, onStatus, imports }) => {
  const box = h('section', { class: 'plan setup-assistant', tabindex: '-1', 'aria-label': 'Setup assistant' });
  const results = h('div', { class: 'slot readiness-summary', 'aria-live': 'polite' });
  const reminder = h('div', { class: 'row', 'aria-live': 'polite' });
  let careSeen = false;
  const care = (local) => {
    careSeen = true;
    const due = local.due ?? !local.recentBackup;
    const message = local.update?.pending ? 'Check the last Recued update before continuing.' : due ? 'A verified Workshop backup is due.' : '';
    reminder.replaceChildren(button('Updates and recovery', () => reveal(health)), help(message));
    if (local.warnings) {
      healthNotes = local.warnings;
      recentBackup = local.recentBackup;
      draw();
    }
  };
  let checks, healthNotes, recentBackup, problem, checking = false, goes = state.goes, latest = state;
  const pending = state.pendingLook;
  const change = async (path, body) => {
    const got = await asked(path, body);
    if (!got.ok) { refuse(got); return; }
    if (path === '/look') note('Appearance published. Other screens will refresh shortly.', 'success');
    await load();
  };
  const appearance = pending && h('div', { class: 'assistant-design' },
    h('h3', {}, 'Your proposed appearance'), lookPreview(state.design, pending),
    help('Currently showing “', state.look.name, '”. Applying publishes the new name and style to all screens using this layout in Recued.'),
    row(action('Apply appearance', () => change('/look', { appearance: pending }), 'main'),
      button('Edit design', () => reveal(design)), action('Keep current design', () => change('/keep-look', {}), 'quiet')));
  const run = async () => {
    if (checking) return;
    checking = true; problem = null; healthNotes = undefined; recentBackup = undefined; draw();
    try {
      const status = await ask('');
      if (!box.isConnected) return;
      if (!status.ok) { problem = reason(status); refuse(status); return; }
      latest = status;
      if (status.goes !== goes) onStatus(status.goes);
      if (state.maintenance) {
        const local = await ask('/maintenance', { action: 'health' });
        if (!box.isConnected) return;
        if (local.why === 'closed') { refuse(local); return; }
        if (local.ok) care(local);
        else {
          healthNotes = ['Could not check local storage and backups. Try again on this computer.'];
          recentBackup = null;
        }
      }
      if (goes === 'ok' && box.isConnected) await inspect();
    } finally { checking = false; draw(); }
  };
  const opening = state.opening && openingSetup({ state, ask, asked, reason, refuse, reveal, visit, load, run });
  const draw = () => {
    opening?.update({ checks, checking, problem, latest, health: recentBackup });
    const attention = [];
    const add = (name, detail, label, next) => attention.push({ name, detail, label, next });
    if (goes !== 'ok') {
      if (goes === 'silent' && latest.recued.managed) {
        add('Recued is not answering', 'Start the local copy that Workshop installed.', 'Start Recued', () => change('/recued-start', { confirmed: true }));
      } else add('Check the connection', 'See the message above before continuing.', 'View connection', () => visit('status'));
    }
    if (state.unfinished.length || state.damaged) add('A previous change stopped', 'Review any permissions left in Recued.', 'Review changes', () => visit('left'));
    if (latest.by_itself?.on && !latest.by_itself.came) add('Automatic startup needs attention', 'Check the sign-in settings on this computer.', 'Review startup', () => reveal('Starts by itself'));
    if (latest.moved && !latest.staff_url.startsWith('http://127.0.0.1:')) {
      const changed = latest.moved !== state.moved;
      add('Staff address changed', 'Confirm the new network before making codes.', changed ? 'Refresh setup' : 'Review address', changed ? load : () => visit('moved'));
    }
    if (latest.remote?.cleanup) add('Finish removing remote access', 'Verify the staff address is off in Recued.', 'Review remote access', () => reveal('Remote staff access'));
    if (latest.named?.on?.trouble) add('Customer address needs attention', 'Review the last attempt to open the customer page.', 'Review customer access', () => reveal('A page for your customers'));
    for (const extra of state.extras.filter((item) => item.half)) {
      add(extra.name, 'This change stopped halfway. Review who should have access.', 'Review access', () => reveal(extra.name));
    }
    if (checks?.dirty) add('Your preferences changed', 'Confirm your answers to update the checklist.', 'Review answers', () => visit('plan'));
    for (const item of checks?.items ?? []) {
      if (!item.ready && !item.waiting && goes === 'ok') add(item.name, item.help, 'Show next step', item.show ?? (() => reveal(item.fix)));
    }
    const items = checks?.items ?? [], ready = items.filter((item) => item.ready).length;
    const next = attention[0], pending = items.some(item => item.waiting && !item.ready);
    const busy = checking || checks?.busy;
    const failed = problem || checks?.problem;
    results.dataset.state = busy ? 'busy' : failed || next ? 'need' :
      items.length && ready === items.length ? 'ok' : 'waiting';
    const heading = checking ? 'Checking your setup…' : problem || checks?.problem ? 'Check incomplete'
      : next ? next.name : checks?.busy || pending ? 'Checking your settings…' : items.length ? 'Your selected settings passed' : 'Check your saved settings';
    const detail = checking ? 'Reviewing access and saved choices.' : problem ?? checks?.problem ?? next?.detail ??
      (items.length ? 'Test your devices and any connected services before opening.' : 'Get a list of what’s ready and what needs attention for the way you work.');
    const completed = !checking && !checks?.busy && items.length > 0 && !checks?.dirty && !problem && !checks?.problem;
    const fixes = !busy && !failed && attention.length > 1 && h('details', { class: 'readiness-more' },
      h('summary', {}, 'More to review · ' + (attention.length - 1)),
      attention.slice(1).map(item => h('div', { class: 'plan-line need' }, icon('warn'),
        h('div', {}, h('strong', {}, item.name), help(item.detail)),
        row(action(item.label, item.next)))));
    if (fixes) fixes.open = !!results.querySelector('.readiness-more[open]');
    results.replaceChildren(h('h3', {}, icon({ ok: 'check', need: 'warn', busy: 'waiting', waiting: 'list' }[results.dataset.state]), heading),
      h('p', {}, detail),
      ...[completed && row(h('progress', { max: items.length, value: ready, 'aria-label': 'Checks passed' }), help(ready + ' of ' + items.length + ' settings checked and ready')),
        !checking && row(next && !problem && !checks?.problem && action(next.label, next.next, 'main'),
          action('Check readiness', run, next ? 'plain' : 'main')),
        fixes,
        healthNotes?.length && h('details', {}, h('summary', {}, 'Computer and backup reminders (' + healthNotes.length + ')'),
          ...healthNotes.map((text) => help(text)), button('Review business health', () => reveal(health))),
        healthNotes?.length === 0 && help('No current warnings for local storage, backups or background work.'),
      ].filter(Boolean));
  };
  const list = () => box.querySelector('.template-tools details.day-fold');
  const bring = state.kit.transfer && (() => bringData({ state, guided: imports(), reveal }));
  const helpMe = setupHelp({ state, list, fix: opening?.fix, practice: opening?.practice, bring,
    readiness: run, people: () => reveal('People and screens'), settings: () => visit('plan'),
    backup: state.maintenance && (() => reveal(health)) });
  box.append(h('div', { class: 'row assistant-head' }, h('h2', {}, 'Setup assistant'), helpMe));
  const team = () => teamReadiness({ state, ask, asked, reason, refuse, reveal, load });
  const dashboard = () => ownerDashboard({
    ask, asked, reason, refuse, reveal, visit, team, name: state.look?.name || state.kit.name,
  });
  if (state.dashboard) box.append(row(action('Owner dashboard', dashboard), help('Today’s activity, open work and suggested next steps.')));
  if (appearance) box.append(appearance);
  box.append(results, row(button('Your preferences', () => visit('plan'), { kind: 'quiet' }),
    !pending && button('Customize appearance', () => reveal(design), { kind: 'quiet' }),
    state.kit && action('Business settings', () => businessSettings({ asked, reason, refuse, load, reveal })),
    button('Manage access', () => reveal('People and screens'), { kind: 'quiet' }),
    bring && button('Bring your data', bring),
    state.opening && button('Team readiness', team)));
  if (state.templates) box.append(templateTools({ state, ask, reason, refuse, load }));
  if (state.maintenance) {
    box.append(reminder);
    reminder.append(button('Updates and recovery', () => reveal(health)));
    void ask('/maintenance?by_itself', { action: 'summary' }).then((info) => {
      if (!careSeen && info.ok && box.isConnected) care(info);
    });
  }
  if (opening) box.append(opening.box);
  draw();
  return { box, care, dashboard, team, firstDay: () => list() ? showList(list()) : helpMe.click(),
    help: () => helpMe.click(), report: (result) => { checks = result; draw(); }, connection: (status) => {
    if (status !== goes) { goes = status; latest = { ...latest, goes }; checks = undefined; draw(); }
  } };
};
