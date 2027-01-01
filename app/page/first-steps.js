/** Local owner guidance. Opening help only uses the snapshot already on
 * screen. Only choices the owner makes can open another page or check. */
import { h, button, sheet } from './ui.js';
import { sampleBusiness } from './sample-setup.js';

const hint = text => h('p', { class: 'help' }, text);
const terms = () => h('details', { class: 'day-fold' }, h('summary', {}, 'What do these words mean?'),
  h('div', { class: 'day-help' }, [
    ['Recued', 'Runs the work and checks who may see or change records. Workshop connects to it.'],
    ['Pack', 'The tools and screens for one kind of work.'],
    ['Recipe', 'A task Recued can run with permission, like saving a record.'],
    ['Role', 'The work one person can do in one app. An employee profile alone gives no access.'],
    ['Pairing code', 'A temporary sign-in for a particular device. Share it only with its intended user.'],
    ['Readiness', 'Checks current settings. You still need to try your devices and confirm your own tasks.'],
    ['Backup', 'A recovery copy. Keep backups of Recued records and the Workshop settings for each app.'],
  ].map(([name, meaning]) => h('p', {}, h('strong', {}, name + ' · '), meaning))));

function helpSheet(title, choices) {
  return sheet('Help me', close => h('div', { class: 'form' },
    h('h3', {}, title), ...choices.filter(Boolean).map(([label, detail, run]) =>
      h('div', {}, button(label, () => close(run)), hint(detail))), terms())).then(run => run?.());
}

// Store only a dismissal flag for this tab. Never store business details.
export function tipSwitch(key, draw) {
  const storage = 'workshop.tips.' + key;
  let hidden = false;
  try { hidden = sessionStorage.getItem(storage) === 'off'; } catch { /* use this page only */ }
  const box = h('div', { class: 'slot' });
  const toggle = () => {
    hidden = !hidden;
    try {
      if (hidden) sessionStorage.setItem(storage, 'off');
      else sessionStorage.removeItem(storage);
    } catch { /* same */ }
    refresh();
  };
  const refresh = () => box.replaceChildren(hidden ? button('Show first-day tips', toggle, { kind: 'quiet' }) :
    draw(button('Hide first-day tips', toggle, { kind: 'quiet' })));
  refresh();
  return box;
}

export function firstSteps(view, { open, visit, review }) {
  const reports = view.apps.filter(a => a.report);
  const lists = reports.filter(a => a.report.opening?.done < a.report.opening?.total);
  const backup = reports.find(a => a.report.care?.backup);
  const team = reports.find(a => a.report.training?.unfinished);
  const first = lists[0] ?? reports.find(a => a.current) ?? reports[0];
  const guide = lists.length && tipSwitch('manager', hide => h('section', { class: 'wm-panel wm-stack', 'aria-label': 'First day' },
    h('div', { class: 'wm-split' }, h('h2', {}, 'Your first day'), hide),
    lists.map(app => {
      const { done, total } = app.report.opening;
      return h('div', { class: 'wm-split' },
        h('div', {}, h('strong', {}, app.name), hint(done + ' of ' + total + ' tasks done'),
          h('progress', { value: done, max: total, 'aria-label': app.name + ' opening tasks' })),
        button('Continue setup · ' + app.name, () => open(app, 'first-day')));
    }), hint('You mark these tasks yourself. Check readiness separately in each app.')));
  const help = button('Help me', () => helpSheet('What would you like to do?', [
    lists.length && ['Continue my checklist', first.name + ' has unfinished steps.', () => open(first, 'first-day')],
    backup && ['Check my backup', backup.name + ' needs a backup review.', () => open(backup, 'health')],
    team && ['Help someone get started', 'See which accounts still have training in ' + team.name + '.', () => open(team, 'team')],
    view.register?.pending && ['Look at pending approvals', 'Read the requests before deciding.', review],
    ['Practise with examples', 'Use temporary records and switch roles.', () => sampleBusiness(first?.id)],
    first && ['Find an app setting', 'Open help for ' + first.name + '. Each app has its own setup.', () => open(first, 'help')],
    ['Set up an employee', 'Start with a profile. Assign access for each app separately.', () => visit('employees')],
    ['Explore repeat work', 'Review the rules available in each app. Nothing is enabled here.', () => visit('automations')],
    !backup && ['Plan for recovery', 'Check local copies and Recued backups separately.', () => visit('backups')],
  ]));
  return { guide, help };
}

export function setupHelp({ state, list, practice, fix, readiness, people, settings, backup, bring }) {
  return button('Help me', () => helpSheet(state.kit.name + ' · Getting started', [
    list() && ['Show my next task', 'Open the checklist and pick up where you left off.', () => showList(list())],
    ['Check my setup', 'Run readiness checks and see the next setting that needs attention.', readiness],
    fix && ['Fix a problem', 'Get help with connections, devices or a setup that stopped.', fix],
    ['Try this app safely', 'Explore a fictional business with sample records.', () => sampleBusiness(state.kit.id)],
    practice && ['Find guided training', 'Practise one task at a time with your team.', practice],
    bring && ['Find the import options', 'Check what you can bring in before choosing a file.', bring],
    ['Find staff sign-ins', 'Give each person a role and connect their device.', people],
    ['Find my preferences', 'Review how you work and the features you want.', settings],
    backup && ['Find backups', 'Check local recovery options for this app.', backup],
  ]), { kind: 'quiet' });
}

export function showList(list) {
  if (!list?.isConnected) return;
  list.open = true;
  const next = list.querySelector('input:not(:checked)') ?? list.querySelector('summary');
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: 'center' });
}
