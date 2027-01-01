/** Aggregate inside the open register. No originals, references, customer
 * details or approval messages leave through the Manager overview. */
import { decimal, fixed } from '../page/pricing.js';
import { hasReviews } from './document-approvals.mjs';
import { hasFollowups } from './document-followups.mjs';
import { hasPayments } from './document-payments.mjs';

// Shared with the numbered list so pending replacements and earlier replies
// cannot create a second action in the overview.
export function responseFilter(db, status, at, where, args) {
  const follow = status === 'revise' || status === 'bill';
  if (!follow && !['waiting', 'accepted', 'changes', 'declined', 'expired', 'revoked'].includes(status)) return;
  if (!hasReviews(db)) { where.push('0'); return; }
  if (follow) {
    where.push('v.id IS NULL', '(SELECT r.state FROM replies r WHERE r.issued_id=i.id ORDER BY r.id DESC LIMIT 1)=?');
    args.push(status === 'revise' ? 'changes' : 'accepted');
    if (status === 'bill') where.push("i.kind='proposal' AND i.price IS NOT NULL AND json_extract(i.summary,'$.customer') <> ''");
    if (hasFollowups(db)) where.push(`NOT EXISTS (SELECT 1 FROM followups f LEFT JOIN requests r ON r.id=f.request
      WHERE f.source=i.id AND (f.issued IS NOT NULL OR r.state='pending'))`);
  } else {
    where.push(`(SELECT CASE WHEN r.state='waiting' AND r.expires<=? THEN 'expired' ELSE r.state END
      FROM replies r WHERE r.issued_id=i.id ORDER BY r.id DESC LIMIT 1)=?`);
    args.push(at, status);
  }
}

export function matchesBalance(account, status, day) {
  if (status === 'outstanding') return account.state !== 'settled';
  if (status === 'overdue') return account.overdue;
  if (status === 'due') return account.state !== 'settled' && account.due === day;
  return account.state === status;
}

export function documentOverview(db, at, day, invoices, paused) {
  const result = { day, paused, pending: 0, waiting: 0, expired: 0, revise: 0, bill: 0, outstanding: 0, overdue: 0, due: 0, sales: [] };
  if (!db) return result;
  if (hasReviews(db)) {
    result.pending = db.prepare("SELECT count(*) AS n FROM requests WHERE state='pending'").get().n;
    for (const status of ['waiting', 'expired', 'revise', 'bill']) {
      const where = [], args = [];
      responseFilter(db, status, at, where, args);
      result[status] = db.prepare('SELECT count(*) AS n FROM issued i LEFT JOIN voids v ON v.id=i.id WHERE ' +
        where.join(' AND ')).get(...args).n;
    }
  }
  // The saved amounts are fixed decimals. Group independently by currency
  // and keep all arithmetic in integer units, even beyond Number precision.
  const groups = new Map();
  function add(currency, field, amount) {
    const digits = amount.split('.')[1]?.length ?? 0;
    if (!groups.has(currency)) groups.set(currency, { digits, invoiced: 0n, received: 0n, balance: 0n, late: 0n });
    const group = groups.get(currency);
    if (digits !== group.digits) throw new Error('Inconsistent invoice precision');
    group[field] += decimal(amount, digits);
  }
  for (const { date, account } of invoices) {
    for (const key of ['outstanding', 'due', 'overdue']) if (matchesBalance(account, key, day)) result[key]++;
    const { currency, total, balance, overdue, state } = account;
    if (date === day) add(currency, 'invoiced', total);
    if (state !== 'settled') add(currency, 'balance', balance);
    if (overdue) add(currency, 'late', balance);
  }
  if (hasPayments(db)) {
    const received = db.prepare(`SELECT p.amount,json_extract(i.summary,'$.amount') AS invoice FROM payments p
      JOIN issued i ON i.id=p.invoice LEFT JOIN reversed r ON r.payment=p.id LEFT JOIN voids v ON v.id=i.id
      WHERE r.payment IS NULL AND v.id IS NULL AND p.received=?`);
    for (const row of received.iterate(day)) add(row.invoice.split(' ')[0], 'received', row.amount);
  }
  for (const currency of [...groups.keys()].sort()) {
    const { digits, ...values } = groups.get(currency);
    result.sales.push({ currency, ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k, fixed(v, digits)])) });
  }
  return result;
}
