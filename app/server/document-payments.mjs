/** Confirmations of money already received. An invoice stays immutable.
 * Work in its original currency, independently of today's pricing profile. */
import { OwnerError } from './owner.mjs';
import { hashOf } from './secrets.mjs';
import { decimal, fixed } from '../page/pricing.js';
import { paymentMethods } from '../page/document-model.js';

const deny = message => { throw new OwnerError('said', message); };
const changed = () => deny('The invoice or payment changed. Reopen the invoice and check its balance.');
const clean = (text, max) => typeof text === 'string' && text.length <= max &&
  !/[\p{Cc}\p{Bidi_Control}]/u.test(text) && text.trim();
const date = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
export const hasPayments = db => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='payments'").get();
export const balances = ['outstanding', 'partial', 'overdue', 'due', 'settled'];

export function enablePayments(db) {
  db.exec(`
    CREATE TABLE payments (
      id INTEGER PRIMARY KEY, invoice INTEGER NOT NULL REFERENCES issued(id),
      tap TEXT NOT NULL UNIQUE, proof TEXT NOT NULL, amount TEXT NOT NULL,
      received TEXT NOT NULL, method TEXT NOT NULL, reference TEXT NOT NULL,
      name TEXT NOT NULL, at INTEGER NOT NULL
    );
    CREATE INDEX payments_invoice ON payments(invoice,id);
    CREATE TABLE reversed (
      payment INTEGER PRIMARY KEY REFERENCES payments(id), reason TEXT NOT NULL, at INTEGER NOT NULL
    );
    CREATE TABLE receipts (
      id INTEGER PRIMARY KEY, payment INTEGER NOT NULL REFERENCES payments(id),
      request INTEGER UNIQUE REFERENCES requests(id), issued INTEGER UNIQUE REFERENCES issued(id),
      CHECK(request IS NOT NULL OR issued IS NOT NULL)
    );
    CREATE INDEX receipts_payment ON receipts(payment,id);
  `);
}

export function hasMoney(db, invoice) {
  return hasPayments(db) && !!db.prepare(`SELECT 1 FROM payments p LEFT JOIN reversed r ON r.payment=p.id
    WHERE p.invoice=? AND r.payment IS NULL LIMIT 1`).get(invoice);
}

// A receipt occupies one payment, never the entire invoice. A declined
// request or a voided receipt releases that slot only for a fresh preview.
function latest(db, payment, scope) {
  const row = db.prepare(`SELECT l.id,l.issued,l.request,i.number,r.state,v.id AS voided FROM receipts l
    LEFT JOIN issued i ON i.id=l.issued LEFT JOIN requests r ON r.id=l.request LEFT JOIN voids v ON v.id=l.issued
    WHERE l.payment=? ORDER BY l.id DESC LIMIT 1`).get(payment);
  if (!row) return { previous: 0 };
  const previous = row.id;
  if (!row.issued && row.state !== 'pending') return { previous };
  const busy = row.voided == null;
  if (scope) {
    const table = row.issued ? 'issued' : 'requests';
    if (!db.prepare('SELECT 1 FROM ' + table + ' i WHERE i.id=? AND ' + scope.sql)
      .get(row.issued ?? row.request, ...scope.args)) return { previous, busy, receipt: { restricted: true } };
  }
  const receipt = row.issued ? { entry: row.issued, number: row.number, voided: !busy } : { request: row.request };
  return { previous, busy, receipt };
}

function sourceFor(entry, id, previous) {
  return { step: 'receipt', entry: entry.id, number: entry.number, payment: id, previous };
}

export function receiptOriginal(db, entry, input, approval) {
  if (!hasPayments(db) || !Number.isSafeInteger(input.payment) || entry.voided != null || input.number !== entry.number) changed();
  const payment = db.prepare(`SELECT p.id,p.amount,p.received,p.method FROM payments p LEFT JOIN reversed r ON r.payment=p.id
    WHERE p.invoice=? AND p.id=? AND r.payment IS NULL`).get(entry.id, input.payment);
  if (!payment) changed();
  const { busy, previous } = latest(db, payment.id);
  if (busy || previous !== input.previous) {
    const prior = typeof approval === 'string' && db.prepare(`SELECT l.id FROM receipts l
      LEFT JOIN requests r ON l.request=r.id LEFT JOIN issued i ON l.issued=i.id
      WHERE l.payment=? AND (i.approval=? OR r.approval=?)`).get(payment.id, approval, approval);
    if (!prior) changed();
  }
  return { ...sourceFor(entry, payment.id, input.previous), received: payment.received, method: payment.method,
    total: payment.amount, amount: entry.amount.split(' ')[0] + ' ' + payment.amount };
}

export function connectReceipt(db, source, { request, issued }) {
  const payment = db.prepare(`SELECT p.amount FROM payments p LEFT JOIN reversed r ON r.payment=p.id
    WHERE p.invoice=? AND p.id=? AND r.payment IS NULL`).get(source.entry, source.payment);
  if (payment?.amount !== source.total) changed();
  const { previous, busy, receipt } = latest(db, source.payment);
  if (issued && request) {
    if (receipt?.request !== request) changed();
    db.prepare('UPDATE receipts SET issued=? WHERE request=? AND payment=?').run(issued, request, source.payment);
  } else {
    if (busy || previous !== source.previous) changed();
    db.prepare('INSERT INTO receipts(payment,request,issued) VALUES (?,?,?)').run(source.payment, request ?? null, issued ?? null);
  }
}

// The issued total is fixed decimal text, including any trailing zeros.
// Keep its precision even if a currency's display rules change later.
const precision = total => total.split('.')[1]?.length ?? 0;
const from = ' FROM payments p LEFT JOIN reversed r ON r.payment=p.id WHERE p.invoice=?';
function balance(entry, today, rows) {
  const [currency, total] = entry.amount.split(' '), digits = precision(total);
  const initial = decimal(total, digits);
  let sum = 0n;
  for (const row of rows) if (row.reversed == null) sum += decimal(row.amount, digits);
  if (sum > initial) deny('Check the payments for this invoice.');
  const state = sum === initial ? 'settled' : sum ? 'partial' : 'unpaid';
  const overdue = state !== 'settled' && !!entry.due && entry.due < today;
  return { currency, total, paid: fixed(sum, digits), balance: fixed(initial - sum, digits), state, overdue, due: entry.due };
}

export function balanceReader(db, today) {
  const amounts = hasPayments(db) && db.prepare('SELECT p.amount' + from + ' AND r.payment IS NULL');
  return entry => balance(entry, today, amounts ? amounts.all(entry.id) : []);
}

export function accountOf(db, entry, today, { scope, record, paused }) {
  const rows = hasPayments(db) ? db.prepare('SELECT p.id,p.amount,p.received,p.at,p.name,p.method,p.reference,r.reason,r.at AS reversed' +
    from + ' ORDER BY p.id DESC').all(entry.id) : [];
  const summary = balance(entry, today, rows);
  const version = hashOf(JSON.stringify([entry.id, entry.number, entry.at, rows.map(r => [r.id, r.reversed])]));
  const payments = rows.map(({ reason, ...row }) => {
    if (row.reversed != null) return { ...row, ...(!scope && { reason }) };
    const { receipt, busy, previous } = latest(db, row.id, scope);
    return { ...row, receipt, ...(!paused && !busy && { prepare: sourceFor(entry, row.id, previous), reverse: !scope }) };
  });
  return { ...summary, today, version, payments, canRecord: record && !paused && summary.state !== 'settled' };
}

export function postPayment(db, { entry, account }, body, viewer, time) {
  if (!account || body.confirmed !== true || entry.number !== body.number || entry.voided != null) changed();
  if (body.action === 'reversePayment') {
    const selected = account.payments.find(p => p.id === body.payment);
    const reason = clean(body.reason, 400);
    if (viewer || !selected?.reverse || body.paymentVersion !== account.version || !reason) changed();
    db.prepare('INSERT INTO reversed(payment,reason,at) VALUES (?,?,?)').run(selected.id, reason, time);
    return;
  }
  const { tap, received, method } = body;
  const reference = clean(body.reference ?? '', 120);
  if (!date(received) || received > account.today || reference === false || !paymentMethods.includes(method) ||
      typeof tap !== 'string' || !/^[a-f0-9-]{36}$/.test(tap)) deny('Check the payment date, method and reference.');
  const digits = precision(account.total);
  let units;
  try { units = decimal(body.amount, digits, 'the payment'); } catch (e) { deny(e.message); }
  const amount = fixed(units, digits);
  const proof = hashOf(JSON.stringify([entry.id, viewer?.actor, body.paymentVersion, amount, received, method, reference]));
  const past = db.prepare('SELECT proof FROM payments WHERE tap=?').get(tap);
  if (past) {
    if (past.proof !== proof) changed();
    return;
  }
  if (!account.canRecord || account.version !== body.paymentVersion) changed();
  if (units <= 0n || units > decimal(account.balance, digits))
    deny('Enter a payment above zero and no more than the outstanding balance.');
  db.prepare(`INSERT INTO payments(invoice,tap,proof,amount,received,method,reference,name,at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(entry.id, tap, proof, amount, received, method, reference, viewer?.name || 'Owner', time);
}
