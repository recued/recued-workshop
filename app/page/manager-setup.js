/** Local owner home. A manager refresh only reads snapshots. Switching
 * setup and opening a staff screen are separate, explicit choices. */
import { button, h } from './ui.js';
import { appAction, staffLink } from './apps-setup.js';
import { companyPanel, pairing } from './company-setup.js';
import { sharingPanel } from './sharing-setup.js';
import { automationsPanel, backupsPanel } from './care-setup.js';
import { documentsPanel } from './documents-setup.js';
import { approvalRequests } from './document-requests.js';
import { pricingPanel } from './pricing-setup.js';
import { resultsPanel } from './results-setup.js';

const help = (...parts) => h('p', { class: 'help' }, parts);
const row = (...parts) => h('div', { class: 'row' }, parts);
const split = (...parts) => h('div', { class: 'wm-split' }, parts);
const stack = (...parts) => h('div', { class: 'wm-stack' }, parts);
const status = { running: 'Running', check: 'Check Recued', resume: 'Setup started', busy: 'Setup in progress',
  retry: 'Needs attention', failed: 'Could not start' };
const quantity = (n, noun) => n.toLocaleString() + ' ' + noun + (n === 1 ? '' : 's');

// Actions and handovers belong to one app. The same customer or employee
// can appear in several apps, and work lists can overlap. Never add those.
export function managerTotals(apps) {
  const installed = apps.filter(a => !['available', 'resume', 'busy'].includes(a.state));
  const shifts = installed.flatMap(a => a.report?.shifts ? [a.report.shifts] : []);
  const incomplete = shifts.length < installed.length;
  const sum = read => shifts.length ? shifts.reduce((total, s) => total + read(s), 0) : null;
  const day = key => ({ value: sum(s => s.counts[key]), minimum: incomplete || shifts.some(s => s.limited[key]) });
  return {
    installed: installed.length, running: installed.filter(a => a.port).length, counted: shifts.length,
    today: day('today'), yesterday: day('yesterday'),
    open: { value: sum(s => s.handovers.open), minimum: incomplete },
    escalated: sum(s => s.handovers.escalated),
  };
}

const count = ({ value, minimum }) => value === null ? '—' : value.toLocaleString() + (minimum ? '+' : '');
function totals(items) {
  const t = managerTotals(items);
  const metric = (name, number, caption) => h('div', {}, h('dt', {}, name), h('dd', {}, number), help(caption));
  return stack(h('dl', { class: 'wm-totals' },
    metric('Apps running', t.running + ' / ' + t.installed, 'On this computer'),
    metric('Today', count(t.today), 'Staff actions'),
    metric('Yesterday', count(t.yesterday), 'Staff actions'),
    metric('Open handovers', count(t.open), t.escalated ? t.escalated + ' escalated' : 'Across apps')),
  t.counted < t.installed && help('Activity and handovers available for ' + t.counted + ' of ' + t.installed + ' apps.'),
  t.counted > 0 && (t.today.minimum || t.yesterday.minimum) && help('A + marks a minimum when history is incomplete.'));
}

function nextSteps(items, open) {
  const tasks = [];
  const add = (priority, item, title, hint, label, view) => tasks.push({ priority, item, title, hint, label, view });
  for (const item of items) {
    const { report, state } = item;
    if (!report) {
      if (state !== 'busy') add(0, item, item.port ? 'Report unavailable' : status[state],
        item.message || (state === 'resume' ? 'Finish setting up this app.' : 'Check the app settings and try again.'), appAction(state));
      continue;
    }
    if (report.connection !== 'ok') add(0, item, 'Check the connection', 'Live work is unavailable.', 'Check setup');
    if (!report.shifts) add(0, item, 'Shift history unavailable', 'Check local storage before restarting Workshop.', 'Review health', 'health');
    const notes = report.shifts?.handovers;
    if (notes?.open) add(notes.escalated ? 1 : 4, item, quantity(notes.open, 'open handover'),
      [notes.escalated && notes.escalated + ' escalated', notes.unassigned && notes.unassigned + ' unassigned'].filter(Boolean).join(' · '),
      'Review handovers', 'dashboard');
    for (const list of report.lists) {
      if (list.issue === 'unavailable') add(1, item, 'Could not check ' + list.label, 'Check app access and refresh.', 'Review access', 'people');
      for (const metric of list.metrics ?? []) if (metric.suggestion)
        add(metric.priority, item, metric.name + ' · ' + metric.count.toLocaleString(), metric.suggestion, 'View dashboard', 'dashboard');
    }
  }
  if (!tasks.length) return null;
  return h('section', { class: 'wm-stack' }, h('h2', {}, 'Needs attention'),
    h('div', { class: 'wm-panel' }, tasks.sort((a, b) => a.priority - b.priority).map(({ item, title, hint, label, view }) =>
      h('div', { class: 'wm-task' }, h('strong', {}, item.name), h('div', {}, h('strong', {}, title), hint && help(hint)),
        button(label, () => open(item, view), { 'aria-label': label + ' · ' + item.name + ' · ' + title })))));
}

function currentWork(lists) {
  if (!lists.length) return null;
  // Give each list a headline without adding overlapping counts. For a
  // single list use its first two measures, such as Waiting and Called.
  const preview = lists.length === 1 ? lists[0].metrics.slice(0, 2) : lists.flatMap(l => l.metrics.slice(0, 1));
  return h('details', { class: 'wm-work' },
    h('summary', {}, h('span', {}, 'Current work'),
      h('span', { class: 'wm-preview' }, preview.map(m => h('span', {}, m.name, h('strong', {}, m.count.toLocaleString()))))),
    lists.map(list => h('div', { class: 'wm-metrics' }, h('strong', {}, list.label),
      list.metrics.map(m => split(h('span', {}, m.name), h('strong', {}, m.count.toLocaleString()))))));
}

function reminders({ care, training }, go) {
  const notes = [...(care?.warnings ?? ['Could not check backups and background work.'])];
  if (care?.pending) notes.push('Check the last Recued update.');
  const summary = notes.length === 1 && care?.backup ?
    (care.backup === 'changed' ? 'Check backup' : 'Backup due') : quantity(notes.length, 'health alert');
  if (!notes.length && training?.unfinished === 0) return null;
  return h('div', { class: 'wm-checks' },
    notes.length > 0 && h('details', {}, h('summary', {}, summary), notes.map(text => help(text))),
    training?.unfinished ? go('Training left for ' + quantity(training.unfinished, 'account'), 'team') :
      !training && help('Training unavailable.'));
}

function appCard(item, open) {
  const { name, report, state } = item;
  const shifts = report?.shifts;
  const go = (text, view) => button(text, () => open(item, view), { kind: 'quiet', 'aria-label': text + ' · ' + name });
  const lists = report?.lists.filter(l => l.metrics) ?? [];
  const countLine = shifts && [
    (shifts.limited.today ? shifts.counts.today.toLocaleString() + '+ actions' : quantity(shifts.counts.today, 'action')) + ' today',
    quantity(shifts.handovers.open, 'open handover'),
  ].join(' · ');
  return h('section', { class: 'wm-panel wm-app', 'aria-label': name },
    split(h('h3', {}, name), h('span', { class: 'chip ' + (state === 'running' ? 'success' : 'warning') }, status[state])),
    item.business && h('p', {}, item.business),
    item.message && help(item.message),
    item.port && help(countLine || 'Activity unavailable'),
    currentWork(lists),
    report && reminders(report, go),
    h('div', { class: 'wm-foot' },
      row(state !== 'busy' && button(appAction(state) + ' ' + name, () => open(item), { kind: 'main' }),
        item.port && staffLink(item)),
      item.port && row(report && go('Dashboard', 'dashboard'), go('People', 'people'), go('Health and backups', 'health'))));
}

function snapshot({ apps, at, zone, pendingReviews }, open, connect, review) {
  const yours = apps.filter(a => a.state !== 'available');
  const available = apps.filter(a => a.state === 'available');
  const more = h('section', { class: 'wm-stack', tabindex: '-1' }, h('h2', {}, 'Add another app'),
    h('div', { class: 'wm-apps' }, available.map(item => h('div', { class: 'wm-panel wm-app' },
      h('h3', {}, item.name), help(item.description),
      row(button('Add ' + item.name, () => open(item), { icon: 'plus' }))))));
  const pending = yours.filter(item => item.report?.lists.some(list => list.issue === 'connect'));
  const when = new Intl.DateTimeFormat(undefined, { timeZone: zone, timeZoneName: 'short', weekday: 'short', month: 'short',
    day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(at);
  const startup = yours.find(a => a.first);
  return [
    split(h('div', {}, h('h2', {}, 'Overview'), help('Checked ' + when)),
      available.length > 0 && button('Add another app', () => { more.focus(); more.scrollIntoView({ block: 'start' }); }, { icon: 'plus' })),
    totals(yours),
    (pendingReviews > 0 || pendingReviews === null) && h('div', { class: 'wm-connect wm-split' },
      h('strong', {}, pendingReviews === null ? 'Could not check document requests.' :
        pendingReviews + (pendingReviews === 1 ? ' document needs your approval' : ' documents need your approval')),
      button('Review requests', review)),
    pending.length > 0 && h('div', { class: 'wm-connect wm-split' },
      h('div', {}, h('strong', {}, 'More live counts available'), help('Connect as the Recued owner to check ' +
        pending.map(a => a.name).join(', ') + '.')), button('Connect to Recued', connect)),
    nextSteps(yours, open),
    h('section', { class: 'wm-stack' }, h('h2', {}, 'Your apps'),
      h('div', { class: 'wm-apps' }, yours.map(item => appCard(item, open)))),
    help('Staff links use this browser’s own sign-ins. Switching setup closes the previous setup session and its unused pairing code.'),
    available.length > 0 && more,
    startup && help('Workshop starts the apps together. Manage startup in ' + startup.name + '. Back up each app separately.'),
  ].filter(Boolean);
}

export function workshopManager({ ask, asked, reason, refuse, close, setup }) {
  const content = h('div', { class: 'wm-content' }), message = h('p', { class: 'help', role: 'status' });
  let tab = 'overview', selected;
  let marketing = false, leaveResults;
  const refresh = button('Refresh', () => visit(tab, selected)), leave = button('Close Manager', close, { kind: 'quiet' });
  const menu = h('nav', { class: 'row wm-tabs', 'aria-label': 'Workshop Manager' });
  const home = h('main', { class: 'workshop-home' }, h('div', { class: 'wm-shell' },
    h('header', { class: 'wm-split' }, row(h('img', { src: '/icon.svg', alt: '', width: 40, height: 40 }),
      h('h1', {}, 'Workshop Manager')), row(refresh, leave)), menu, message, content));
  const show = (name, id, ...items) => {
    leaveResults?.abort();
    tab = name;
    selected = id;
    menu.replaceChildren(...[['overview', 'Overview'], ['profile', 'Business profile'], ['employees', 'Employees'],
      ['sharing', 'Sharing'], ...(marketing ? [['results', 'Marketing results']] : []),
      ['pricing', 'Pricing rules'], ['documents', 'Documents'], ['automations', 'Automations'], ['backups', 'Backups']].map(([key, label]) =>
      button(label, () => visit(key), { kind: tab === key ? 'main' : 'quiet', 'aria-current': tab === key ? 'page' : undefined })));
    content.replaceChildren(...items);
    home.scrollTop = 0;
  };
  let busy = false;
  const run = async (label, task, done) => {
    if (busy || !home.isConnected) return;
    busy = menu.inert = content.inert = refresh.disabled = leave.disabled = true;
    message.textContent = label;
    try {
      const got = await task();
      if (!home.isConnected) return;
      if (!got.ok) {
        if (got.why === 'closed') { refuse(got); return; }
        message.textContent = got.why === 'left' ? 'Connection cancelled. Refresh to check again.' : reason(got);
        message.scrollIntoView({ block: 'nearest' });
        return;
      }
      message.textContent = '';
      if (got.link) { location.replace(got.link); return; }
      await done(got);
    } finally {
      busy = menu.inert = content.inert = refresh.disabled = leave.disabled = false;
    }
  };
  const open = (item, view) => {
    if (item.current) return setup(view);
    return run('Opening ' + item.name + '…', async () => {
      const got = await ask('/apps', { action: 'open', id: item.id });
      if (got.ok && view) {
        const url = new URL(got.link);
        url.searchParams.set('view', view);
        got.link = url.href;
      }
      return got;
    });
  };
  const company = (view, name, id) => {
    const go = (next, person) => { message.textContent = ''; company(view, next, person); };
    const submit = (body, notice) => run('Saving changes…', () => asked('/company', { version: view.version, ...body }), async got => {
      const { device, failed, ...updated } = got;
      company(updated, name, updated.selected ?? id);
      message.textContent = failed?.length ? 'Could not confirm removal in ' + failed.join(', ') +
        '. Check the connection and try again. This employee is still listed as active.' : notice;
      if (device) {
        await pairing(device, view.apps.find(a => a.id === body.app).name);
        const hidden = await ask('/hide', {});
        if (!hidden.ok) message.textContent = 'Could not confirm the code ended. Keep it private for 15 minutes.';
      }
    });
    show(name, id, companyPanel({ view, name, id, go, submit, open: app => open({ ...app, current: app.id === view.current }, 'appearance') }));
  };
  const sharing = view => {
    const submit = (choice, notice) => run('Updating sharing…', async () => {
      const result = await asked('/sharing', { ...choice, action: 'set', confirmed: true });
      // A failed write may have reached only some accounts. Do not keep
      // displaying the old choice as if it applied to everyone.
      if (!result.ok && !['closed', 'left'].includes(result.why)) {
        const current = await ask('/sharing', { action: 'read' });
        if (current.ok) sharing(current);
        else if (current.why === 'closed') return current;
        else content.replaceChildren(help('Could not check sharing. Refresh before making another change.'));
      }
      return result;
    }, got => { sharing(got); message.textContent = notice; });
    show('sharing', undefined, sharingPanel({ view, submit, open, visit, asked, reason, refuse }));
  };
  const care = (name, check = false) => {
    const automation = name === 'automations';
    const read = () => ask('/care', { action: name });
    const display = (view, copies, notice, checked = false) => {
      const change = (choice, success) => run('Saving changes…', async () => {
        const result = await asked('/care', { ...choice, confirmed: true });
        if (result.why === 'closed') return result;
        const fresh = await read();
        if (!fresh.ok) return fresh;
        display(fresh);
        return result;
      }, () => { message.textContent = success; });
      // One request per app. A disconnected browser can reopen Backups to
      // see the verified receipts, without storing a password or retrying a write.
      const copy = choice => run('Preparing backups…', async () => {
        const results = [];
        try {
          for (const app of choice.apps) {
            message.textContent = 'Making and verifying backup ' + (results.length + 1) + ' of ' + choice.apps.length + ' · ' + app.name;
            const result = await ask('/care', { action: 'backup', app: app.id, version: app.report.version,
              password: choice.password, confirmed: true });
            if (result.why === 'closed') return result;
            results.push({ id: app.id, name: app.name, ...(result.ok ? { file: result.file, location: result.location } : { error: reason(result) }) });
          }
        } finally { choice.password = ''; }
        const fresh = await read();
        return { ok: true, results, fresh };
      }, ({ fresh, results }) => {
        if (fresh.why === 'closed') return refuse(fresh);
        display(fresh.ok ? fresh : { apps: view.apps.map(({ report, ...app }) => app) }, results,
          fresh.ok ? '' : 'Refresh to check the latest backup status.');
      });
      const records = () => run('Checking Recued backups…', () => asked('/care', { action: 'records' }), got => {
        display({ ...view, records: got.records }, copies);
        content.querySelector('[aria-label="Recued records"]').scrollIntoView({ block: 'nearest' });
      });
      const panel = automation ? automationsPanel : backupsPanel;
      show(name, undefined, panel({ view, open, change, check: () => care(name, true), checked, copy, copies, records }));
      if (notice) message.textContent = notice;
    };
    return run(check ? 'Checking…' : 'Reading local settings…', () => (check && automation ? asked : ask)('/care', { action: name, check }),
      got => display(got, undefined, '', check));
  };
  const documents = view => {
    const send = choice => ask('/documents', { ...choice, version: view.version });
    const submit = (choice, notice) => run('Saving changes…', () => send(choice), got => {
      documents(got);
      message.textContent = notice;
    });
    show('documents', undefined, documentsPanel(view, submit, send));
  };
  const pricing = view => {
    const submit = (choice, notice) => run('Saving pricing…', () => ask('/pricing', { ...choice, version: view.version }), got => {
      pricing(got);
      message.textContent = notice;
    });
    show('pricing', undefined, pricingPanel(view, submit));
  };
  const results = (choice = { action: 'status' }, state = {}) => {
    const local = ['status', 'example'].includes(choice.action);
    const reload = () => show('results', undefined, help('Refresh to check Marketing results again.'));
    // Drop the previous report before any new read, even if pairing or
    // refreshing fails. Never keep a local copy in a tab or browser store.
    reload();
    return run(local ? 'Opening Marketing results…' : 'Checking with Recued…',
      () => (local ? ask : asked)('/marketing-results', choice), view => {
        if (view.report && !local && document.hidden) return;
        const next = action => results({ ...action, version: view.version }, action.action === 'cost' ? state : {});
        const again = view.example ? { action: 'example' } : view.report ? { action: 'report', version: view.version } : undefined;
        show('results', again, resultsPanel(view, next, state));
        if (view.report && !local) {
          const controller = leaveResults = new AbortController();
          document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
              document.querySelector('dialog .mr-cost')?.closest('dialog').close();
              reload();
            }
          }, { signal: controller.signal });
        }
        if (choice.action === 'cost') message.textContent = choice.clear ? 'Campaign spend cleared.' : 'Campaign spend saved.';
      });
  };
  const visit = (name, id) => {
    if (name === 'overview') return load();
    if (name === 'results') return results(id);
    if (name === 'documents') return run('Reading designs…', () => ask('/documents', { action: 'read' }), documents);
    if (name === 'pricing') return run('Reading pricing rules…', () => ask('/pricing', { action: 'read' }), pricing);
    if (name === 'automations' || name === 'backups') return care(name);
    if (name === 'sharing') return run('Reading sharing settings…', () => ask('/sharing', { action: 'read' }), sharing);
    return run('Checking your business…', () => ask('/company', { action: 'read' }), got => company(got, name, id));
  };
  const load = (connect = false) => run('Checking your apps…', () => (connect ? asked : ask)('/manager', { connect }),
    got => {
      marketing = got.apps.some(app => ['marketing-desk', 'customer-desk'].includes(app.id) && app.port);
      show('overview', undefined, ...snapshot(got, open, () => load(true), async () => {
        await approvalRequests(choice => ask('/documents', choice), true);
        if (tab === 'overview') load();
      }));
    });
  queueMicrotask(() => load());
  return home;
}
