/** Manager-only. Keep unlike work lists separate. All decisions still
 * happen in the original app or in the current document register. */
import { button, h } from './ui.js';
import { weeklyReview } from './weekly-review.js';
import { staff } from './dashboard-setup.js';
import { appAction, staffLink } from './apps-setup.js';

const help = text => h('p', { class: 'help' }, text);
const stack = (...rows) => h('div', { class: 'wm-stack' }, rows);
const section = (title, ...rows) => stack(h('h3', {}, title), ...rows);
const panel = rows => h('div', { class: 'wm-panel' }, rows);
const line = (label, title, hint, action) => h('div', { class: 'wm-task' },
  h('strong', {}, label), h('div', {}, h('strong', {}, title), hint && (typeof hint === 'string' ? help(hint) : hint)), action);
const metrics = (values, extra = '') => h('dl', { class: 'wm-totals wm-money ' + extra }, Object.entries(values)
  .map(([title, value]) => h('div', {}, h('dt', {}, title), h('dd', {}, value))));
const text = n => n.toLocaleString();
const issue = { connect: 'Connect to Recued to check this list.', unavailable: 'Count unavailable. Check access and refresh.',
  offline: 'App disconnected. Check setup.' };
const join = (...items) => items.filter(Boolean).join(' · ');

function workload(label, name, load, action) {
  if (!load) return line(label, name, 'Assignments unavailable. Check the app and refresh.', action);
  const { open, unassigned, unknown, roles } = load;
  return line(label, name + ' · ' + text(open) + ' open', stack(
    join(text(unassigned) + ' unassigned', unknown && text(unknown) + ' without a current account'),
    roles.map(r => h('span', {}, r.name + ' · ' + text(r.open) + ' assigned across ' + text(r.active) +
      (r.active === 1 ? ' account' : ' accounts') + ' · Most on one account ' + text(r.peak)))), action);
}

function rulesSummary(rules) {
  if (!rules || rules.unavailable) return { trouble: true, title: 'Automation status unavailable', hint: 'Check local work files.' };
  const { paused, enabled, total, failed, problems, pending, review, problem, stale, watch } = rules;
  const hint = join(failed && text(failed) + ' failed', review && text(review) + ' for review',
    pending && text(pending) + ' pending', problems && text(problems) + ' rules with issues',
    problem && 'Last check failed', stale && 'Check overdue', watch?.pending && 'Scan unfinished',
    watch?.problem && 'Check import access');
  return { trouble: !!hint, title: (paused ? 'Paused · ' : '') + text(enabled) + ' of ' + text(total) + ' rules enabled',
    hint: hint || 'No issues recorded' };
}

function sales(view, visit, history, check, signal) {
  const { register, marketing } = view;
  const rows = [];
  if (register) {
    rows.push(section('Invoices and payments · ' + register.day,
      help('Today uses the business date on each invoice or payment. Balances cover all open invoices. Overdue amounts are part of the balance.'),
      register.sales.length ? register.sales.map(s => section(s.currency, metrics({
        'Invoiced today': s.invoiced, 'Received today': s.received, Outstanding: s.balance, Overdue: s.late,
      }))) : help('No invoices or payments dated today and no outstanding balance.'),
      h('div', {}, button('Open issued documents', () => history('')))));
  } else rows.push(help('Document register unavailable. Check the original app and refresh.'));
  for (const item of view.apps) for (const list of item.report?.lists ?? []) if (list.sales)
    rows.push(section(item.name + ' · ' + list.label, list.issue ? help(issue[list.issue]) :
      metrics(Object.fromEntries(list.metrics.map(m => [m.name, text(m.count)])), 'wm-stages'),
    help('Current stages across active records. Payment is tracked separately.'),
    h('div', {}, staff(item.report, list, item.port))));

  if (marketing) {
    const results = h('div', { class: 'wm-stack', 'aria-live': 'polite' });
    const ready = marketing.ready && marketing.enabled;
    const prompt = () => results.replaceChildren(help(ready ? 'Check recorded milestones across attributed prospects with the Recued owner connection.' :
      marketing.ready ? 'Reporting is off. Review sharing choices in Marketing results.' : 'Check that both apps are running and prospect handoffs are enabled.'));
    prompt();
    let generation = 0;
    const clear = () => { generation++; prompt(); };
    signal.addEventListener('abort', clear, { once: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); }, { signal });
    const read = () => {
      clear();
      const id = generation;
      check(marketing.version, ({ at, outcomes }) => {
        if (generation !== id || document.hidden || signal.aborted || !results.isConnected) return;
        const { totals, unknown, excluded } = outcomes;
        results.replaceChildren(help('Attributed prospects · All time · Checked ' + new Date(at).toLocaleString()),
          metrics({ Prospects: totals.accepted, Conversations: totals.conversation, Trials: totals.trial, Conversions: totals.conversion }),
          help(text(unknown.accepted) + ' without attribution · ' + text(excluded) +
            ' excluded. Milestones can overlap. Conversions are recorded separately from payments.'));
      });
    };
    rows.push(section('Marketing outcomes', results, h('div', { class: 'row' },
      ready && button('Check outcomes', read), button('Open Marketing results', () => visit('results'), { kind: 'quiet' }))));
  }
  return stack(...rows);
}

const topics = [
  ['Today’s priorities', 'list'], ['Approvals', 'check'], ['Customer commitments', 'calendar'],
  ['Staff workload', 'contact'], ['Sales & marketing', 'trend'], ['Automations & handoffs', 'light'], ['Weekly review', 'workshop'],
];

export function overviewPanel(view, { open, visit, review, history, check, decide, selected, select, signal }) {
  const { register, handoffs, marketing } = view;
  const tasks = [], approvals = [], commitments = [], work = [], rules = [], transfers = [], backups = [];
  const add = (priority, row) => tasks.push({ priority, row });
  const docs = (section, key, name, label, priority) => {
    const count = register[key];
    const action = () => key === 'pending' ? review() : history(key);
    const item = () => line('Documents', name + ' · ' + text(count), '', count > 0 && button(label, action));
    section.push(item());
    if (count && priority) add(priority, item());
  };
  if (register) {
    if (register.paused) add(1, line('Documents', 'Issuing paused', 'Review numbering before issuing a new copy.',
      button('Review numbering', () => visit('documents'))));
    docs(approvals, 'pending', 'Awaiting owner approval', 'Review requests', 1);
    docs(approvals, 'waiting', 'Awaiting customer', 'View outstanding links');
    docs(approvals, 'expired', 'Expired links', 'Review expired links', 5);
    docs(commitments, 'overdue', 'Overdue invoices', 'View overdue', 1);
    docs(commitments, 'due', 'Invoices due today', 'View due today', 2);
    docs(commitments, 'outstanding', 'All unpaid balances', 'View outstanding');
    docs(commitments, 'revise', 'Customer changes requested', 'Review changes', 1);
    docs(commitments, 'bill', 'Approved and ready to invoice', 'View approved', 2);
  } else {
    const missing = () => line('Documents', 'Register unavailable', 'Check storage in the original app and refresh.');
    add(0, missing());
    approvals.push(missing());
    commitments.push(missing());
  }
  for (const item of view.apps) {
    const { name, report, state } = item;
    if (state === 'available') continue;
    const go = (label, page, context) => button(label, () => open(item, page),
      { 'aria-label': join(label, name, context) });
    if (!report) {
      if (state !== 'busy') add(0, line(name, item.port ? 'Report unavailable' : 'Check setup',
        item.message || 'Open this app to check its status.', go(appAction(state))));
      continue;
    }
    if (report.connection !== 'ok') add(0, line(name, 'Check the connection', 'Live work is unavailable.', go('Check setup')));
    if (report.tracking && !report.shifts)
      add(0, line(name, 'Shift history unavailable', 'Check local storage before restarting Workshop.', go('Review health', 'health')));
    const notes = report.shifts?.handovers;
    if (report.tracking) {
      const handover = () => line(name, notes ? 'Open handovers · ' + text(notes.open) : 'Handovers unavailable',
        notes && join(text(notes.escalated) + ' escalated', text(notes.unassigned) + ' unassigned', text(notes.snoozed) + ' snoozed'),
        go('Review handovers', 'dashboard'));
      transfers.push(handover());
      if (notes?.open) add(notes.escalated ? 1 : 4, handover());
      work.push(workload(name, 'Handovers', report.shifts?.workload, go('Open dashboard', 'dashboard', 'Handovers')));
    }
    for (const list of report.lists) {
      const screen = () => list.issue ? go('View dashboard', 'dashboard', list.label) : staff(report, list, item.port);
      if (list.issue === 'unavailable') add(1, line(name, 'Could not check ' + list.label, issue[list.issue], go('Review access', 'people', list.label)));
      if ('workload' in list) {
        work.push(workload(name, list.label, list.workload, screen()));
        const load = list.workload;
        if (load && load.unknown + load.unassigned) add(3, line(name, list.label + ' · Check assignments',
          join(text(load.unassigned) + ' unassigned', load.unknown && text(load.unknown) + ' without a current account'), screen()));
      }
      if (!list.sales) commitments.push(line(name, list.label, list.issue ? issue[list.issue] :
        join(...list.metrics.map(m => m.name + ' ' + text(m.count))), screen()));
      for (const m of list.metrics ?? []) if (m.suggestion)
        add(m.priority, line(name, m.name + ' · ' + text(m.count), m.suggestion, screen()));
    }
    const summary = rulesSummary(report.automation);
    const rule = () => line(name, summary.title, summary.hint, button('Review automations', () => visit('automations')));
    if (summary.trouble || report.automation?.total || report.automation?.watch || report.automation?.paused) rules.push(rule());
    if (summary.trouble) add(1, rule());
    if (report.automation?.review && !report.automation.unavailable)
      approvals.push(line(name, 'Automation review · ' + text(report.automation.review), 'Use the app to decide each action.',
        staffLink(item)));
    if (report.care?.backup) backups.push(item);
  }
  if (backups.length) {
    const changed = backups.some(item => item.report.care.backup === 'changed');
    add(changed ? 1 : 6, line('Workshop', changed ? 'Check the last backup' : 'Backup due',
      backups.map(item => item.name).join(', '), button('Open backups', () => visit('backups'))));
  }
  if (handoffs) {
    const item = view.apps.find(a => a.id === handoffs.app);
    const inbox = () => line(item.name, 'Prospect handoffs · ' + text(handoffs.open),
      join(text(handoffs.reserved) + ' claimed', text(handoffs.expiring) + ' expire within two hours',
        handoffs.approvals && text(handoffs.approvals) + ' approval checks in the original account'), item.port && staffLink(item));
    transfers.unshift(inbox());
    if (handoffs.approvals) approvals.push(line(item.name, 'Prospect approval checks · ' + text(handoffs.approvals),
      'Check the decision in the original account before continuing.', staffLink(item)));
    if (handoffs.open || handoffs.approvals) add(handoffs.expiring || handoffs.approvals ? 1 : 3, inbox());
  } else if (marketing) transfers.push(line('Prospects', 'Inbox unavailable',
    marketing.ready ? 'Check the local work file.' : 'Check both apps and the receiving permission.'));
  tasks.sort((a, b) => a.priority - b.priority);
  const incomplete = view.apps.filter(a => !['available', 'resume'].includes(a.state) && !a.report);
  const notice = incomplete.length && 'No report from ' + incomplete.map(a => a.name).join(', ') + '.';
  const pages = [
    () => tasks.length ? stack(panel(tasks.slice(0, 5).map(t => t.row)),
      tasks.length > 5 && h('details', { class: 'wm-more' }, h('summary', {}, 'Show ' + (tasks.length - 5) + ' more'),
        panel(tasks.slice(5).map(t => t.row)))) : help('No priorities in the available reports.'),
    () => stack(help('Review document requests here. Other decisions stay with the original app.'), panel(approvals)),
    () => stack(help('Due and overdue invoices are included in unpaid balances. App links use your staff sign-in.'), panel(commitments)),
    () => stack(help('Open assignments by role. Handovers are shown separately. Some apps only report handovers.'),
      work.length ? panel(work) : help('No assignment lists available.')),
    topicSignal => sales(view, visit, history, check, topicSignal),
    () => stack(section('Automations', help('Local rule and import checks. Open Automations to check access in Recued.'),
      rules.length ? panel(rules) : help('No local rules reported.')),
    section('Unresolved handoffs', handoffs && help('Inbox counts include unexpired requests. The receiving app checks access again before showing details.'),
      transfers.length ? panel(transfers) : help('No handoff lists available.'))),
    () => weeklyReview(view, { open, review, history, visit, decide }),
  ];
  const body = h('div', { class: 'wm-stack' });
  let current;
  signal.addEventListener('abort', () => current.abort(), { once: true });
  const show = index => {
    current?.abort();
    current = new AbortController();
    select(index);
    buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === index)));
    body.replaceChildren(pages[index](current.signal));
  };
  const buttons = topics.map(([label, glyph], index) => button(label, () => {
    show(index);
    if (matchMedia('(max-width: 43rem)').matches) body.scrollIntoView({ block: 'start' });
  }, { kind: 'quiet', icon: glyph }));
  show(selected);
  return h('section', { class: 'wm-stack wm-review', 'aria-label': 'Daily review' },
    h('div', { class: 'wm-topics', role: 'group', 'aria-label': 'Review by topic' }, buttons),
    !!notice && help(notice), body);
}
