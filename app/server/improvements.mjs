/** Review choices belong to this Workshop installation. The current snapshot
 * supplies every title, count and destination. Never persist the report. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writePrivately } from './config.mjs';
import { hashOf } from './secrets.mjs';
import { civil } from './weekly.mjs';

const digest = value => hashOf(JSON.stringify(value));
const date = day => new Date(day * 86400000).toISOString().slice(0, 10);
const number = value => value.toLocaleString();
const counts = [
  ['overdue', 'Overdue invoices', 'Check for a payment before following up.', 1, 'View overdue invoices'],
  ['revise', 'Changes requested', 'Review the reply before preparing a revision.', 1, 'Review changes'],
  ['pending', 'Owner approvals', 'Read each request and decide whether to issue it.', 2, 'Review approvals'],
  ['bill', 'Approved and ready to invoice', 'Check that the work is ready to bill.', 2, 'View approved work'],
  ['expired', 'Expired review links', 'Check whether the customer still needs a copy.', 3, 'Review expired links'],
];

function findings(view) {
  const items = [], missing = [];
  const add = (key, evidence, item) => {
    const id = digest([item.app ?? '', key]);
    items.push({ ...item, id, evidence: digest([id, evidence]) });
  };
  if (!view.register) missing.push('Document register');
  else for (const [key, label, detail, rank, action] of counts) {
    const count = view.register[key];
    if (count) add(key, count, { rank, title: label + ' · ' + number(count), detail, action, document: key });
  }
  const inbox = view.handoffs;
  if (inbox?.open && view.apps.some(a => a.id === inbox.app && a.port)) {
    add('inbox', [inbox.open, inbox.expiring], { rank: inbox.expiring ? 1 : 3, app: inbox.app,
      title: 'Pending prospects · ' + number(inbox.open), staff: true, detail: inbox.expiring ?
        number(inbox.expiring) + ' expire within two hours. Review those first.' : 'Check who should review each handoff.' });
  } else if (view.marketing && !inbox) missing.push('Prospect inbox');
  for (const { id: app, name, report } of view.apps) {
    if (!report) continue;
    const hand = report.shifts?.handovers;
    if (report.tracking && !hand) missing.push(name + ' handovers');
    if (hand?.open) add('handovers', [hand.open, hand.escalated, hand.unassigned], { rank: hand.escalated ? 1 : 3, app,
      title: 'Open handovers · ' + number(hand.open), detail: number(hand.escalated) + ' escalated · ' + number(hand.unassigned) +
        ' unassigned. Agree who will take the next step.', action: 'Check handovers', page: 'dashboard' });
    for (const [index, list] of report.lists.entries()) {
      if (list.issue) { missing.push(name + ' · ' + list.label); continue; }
      for (const metric of list.metrics) if (metric.count && metric.suggestion)
        add([list.screen, list.tab, list.label, metric.name], [metric.count, metric.priority, metric.suggestion],
          { rank: metric.priority ?? 4, app, title: metric.name + ' · ' + number(metric.count), detail: metric.suggestion, list: index });
    }
    if (report.care?.backup) add('backup', report.care.backup, { rank: 5, app, title: 'Backup needs attention',
      detail: 'Check your last verified copy before making changes.', action: 'Check backups', page: 'backups' });
    const training = report.training;
    if (training?.unfinished) add('training', [training.total, training.unfinished], { rank: 6, app, page: 'team',
      title: 'Unfinished training · ' + number(training.unfinished), action: 'Review team readiness',
      detail: 'Choose one outstanding role and practise its next task with the person who uses it.' });
    const week = report.shifts?.weekly;
    if (week?.change && week.recent.coverage === 'recorded' && week.previous.coverage === 'recorded') {
      const up = week.change > 0;
      add('activity', [week.recent.total, week.previous.total], { rank: 7, app, page: 'dashboard',
        title: up ? 'Check coverage for busy days' : 'Check for missing work', action: 'Review activity',
        detail: number(Math.abs(week.change)) + (up ? ' more actions recorded. Look at the busiest day and agree who covers the next shift.' :
          ' fewer actions recorded. Check for offline devices and unsaved work before changing plans.') });
    }
  }
  return { items: items.sort((a, b) => a.rank - b.rank), missing };
}

const token = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
function saved(file) {
  let choices;
  try { choices = JSON.parse(readFileSync(file, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  if (!Array.isArray(choices) || choices.length > 500 || !choices.every(c => c && token(c.id) && token(c.evidence) &&
    Number.isSafeInteger(c.until) && Number.isSafeInteger(c.at) && typeof c.resolved === 'boolean' &&
    typeof c.version === 'string' && /^[a-f0-9-]{36}$/.test(c.version))) throw new Error('Invalid decisions');
  return choices;
}

export function improvements(folder, secret, view, choice) {
  const result = findings(view), { items } = result;
  const file = join(folder, 'weekly-' + digest(secret).slice(0, 24) + '.json');
  const today = civil(view.at);
  try {
    const before = saved(file);
    // A missing source cannot confirm that the same work is still pending.
    // Surface it again when it returns. Never infer that it was completed.
    const keep = before.filter(c => c.at > view.at || (c.until > today && items.some(i => i.id === c.id && i.evidence === c.evidence)));
    if (choice) {
      const item = items.find(i => i.id === choice.id), old = keep.find(c => c.id === choice.id);
      if (!item || item.evidence !== choice.evidence || choice.version !== (old?.version ?? '') || old?.at > view.at ||
          !(old ? choice.action === 'reopen' : ['tomorrow', 'week', 'resolve'].includes(choice.action))) {
        result.notice = 'The suggestion changed. Review the refreshed counts before deciding again.';
      } else if (old) {
        keep.splice(keep.indexOf(old), 1);
        result.notice = 'Suggestion reopened.';
      } else {
        const resolved = choice.action === 'resolve';
        keep.push({ id: item.id, evidence: item.evidence, version: randomUUID(), at: view.at,
          resolved, until: today + (choice.action === 'tomorrow' ? 1 : 7) });
        result.notice = resolved ? 'Marked resolved for this review.' : 'Suggestion postponed.';
      }
    }
    if (JSON.stringify(before) !== JSON.stringify(keep)) writePrivately(file, JSON.stringify(keep) + '\n');
    for (const item of items) {
      const entry = keep.find(c => c.id === item.id && c.evidence === item.evidence);
      if (entry) Object.assign(item, { version: entry.version, resolved: entry.resolved, until: date(entry.until) });
    }
  } catch {
    result.unavailable = true;
    result.notice = 'Could not read or save review choices. Check local storage. All current suggestions are shown.';
  }
  return result;
}
