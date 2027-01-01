/** Each customer decision can start one numbered follow-up. Declined or
 * cancelled requests stay in the register and allow a fresh attempt. */
import { connectReceipt, hasMoney, receiptOriginal } from './document-payments.mjs';
import { OwnerError } from './owner.mjs';
import { financialDraft, takesAnswer } from '../page/document-model.js';

const deny = message => { throw new OwnerError('said', message); };
const changed = () => deny('This document has changed or already has a follow-up. Reopen the original to check it.');
export const hasFollowups = db => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='followups'").get();

export function enableFollowups(db) {
  db.exec(`
    CREATE TABLE followups (
      id INTEGER PRIMARY KEY, source INTEGER NOT NULL REFERENCES issued(id),
      request INTEGER UNIQUE REFERENCES requests(id), issued INTEGER UNIQUE REFERENCES issued(id),
      CHECK(request IS NOT NULL OR issued IS NOT NULL)
    );
    CREATE INDEX followups_source ON followups(source,id);
    CREATE UNIQUE INDEX one_successor ON followups(source) WHERE issued IS NOT NULL;
  `);
}

// A void never frees a customer decision for a second bill.
export function following(db, id, scope) {
  if (!hasFollowups(db)) return {};
  const last = db.prepare(`SELECT f.id,f.issued,f.request,r.state,i.number,v.id AS voided
    FROM followups f LEFT JOIN requests r ON r.id=f.request
    LEFT JOIN issued i ON i.id=f.issued LEFT JOIN voids v ON v.id=i.id
    WHERE f.source=? ORDER BY f.id DESC LIMIT 1`).get(id);
  if (!last) return {};
  if (!last.issued && last.state !== 'pending') return { previous: last.id };
  if (scope) {
    const table = last.issued ? 'issued' : 'requests';
    const allowed = db.prepare('SELECT 1 FROM ' + table + ' i WHERE i.id=? AND ' + scope.sql)
      .get(last.issued ?? last.request, ...scope.args);
    if (!allowed) return { next: { restricted: true } };
  }
  return { next: last.issued ? { entry: last.issued, number: last.number, voided: last.voided != null } : { request: last.request } };
}

export function sourceOf(entry, kind, previous = 0) {
  const { id, number, reply, amount } = entry;
  const step = reply?.state === 'changes' ? 'revision' :
    reply?.state === 'accepted' && kind === 'proposal' && amount && entry.customer ? 'invoice' : null;
  if (!step || entry.source?.step === 'receipt' || entry.voided != null) return;
  return { entry: id, number, step, reply: reply.id, previous, ...(amount && { amount }),
    ...(financialDraft(kind) && { replace: true }) };
}

// Recheck inside BEGIN IMMEDIATE. The request and its number are the same
// follow-up, even if the phone retries after the owner has approved it.
export function connect(db, source, { issued, request }, time) {
  if (!source) return;
  if (db.prepare('SELECT 1 FROM voids WHERE id=?').get(source.entry)) changed();
  if (source.step === 'receipt') return connectReceipt(db, source, { issued, request });
  if (source.replace && hasMoney(db, source.entry)) changed();
  const { next, previous = 0 } = following(db, source.entry);
  if (issued && request) {
    if (next?.request !== request) changed();
    db.prepare('UPDATE followups SET issued=? WHERE source=? AND request=?').run(issued, source.entry, request);
  } else {
    if (next || previous !== source.previous) changed();
    db.prepare('INSERT INTO followups (source,request,issued) VALUES (?,?,?)')
      .run(source.entry, request ?? null, issued ?? null);
  }
  if (issued && source.replace) {
    const { number } = db.prepare('SELECT number FROM issued WHERE id=?').get(issued);
    db.prepare('INSERT INTO voids VALUES (?,?,?)').run(source.entry, time, 'Replaced by ' + number);
  }
}

// Resolve the sealed source in the same visibility scope as a reprint.
// Only an exact retry can pass a busy source, and only to read its result.
export function original(db, input, scope, approval, detail) {
  if (!Number.isSafeInteger(input?.entry) || input.entry < 1) changed();
  const id = input.entry;
  const row = db.prepare('SELECT i.kind,i.design,i.price FROM issued i WHERE i.id=?' +
    (scope ? ' AND ' + scope.sql : '')).get(id, ...(scope?.args ?? []));
  if (!row) changed();
  const { entry, paper } = detail(db, id, scope);
  const { next, previous = 0 } = following(db, id);
  if (input.step === 'receipt') {
    if (row.kind !== 'invoice' || next) changed();
    const source = receiptOriginal(db, entry, input, approval);
    return { ...row, entry, paper, source: { ...source, design: row.design } };
  }
  if (hasMoney(db, id)) changed();
  let source = sourceOf(entry, row.kind, previous);
  if (next && typeof approval === 'string') {
    const prior = db.prepare(`SELECT r.details AS info FROM followups f JOIN requests r ON r.id=f.request
      WHERE f.source=? AND r.approval=? UNION ALL SELECT i.summary FROM followups f JOIN issued i ON i.id=f.issued
      WHERE f.source=? AND i.approval=?`).get(id, approval, id, approval);
    if (!prior) changed();
    source = JSON.parse(prior.info).source;
  } else if (next) changed();
  if (!source || ['number', 'step', 'reply', 'previous'].some(key => input[key] !== source[key])) changed();
  return { ...row, entry, paper, source: { ...source, design: row.design } };
}

export function checkReplacement(source, body) {
  if (source?.replace && body.replace !== source.number)
    deny('Confirm that the new copy will mark ' + source.number + ' void.');
}

export function optionsFor(original, templates, library, owner) {
  const { entry, paper, source, price } = original;
  const receipt = source.step === 'receipt', fixed = receipt || source.step === 'invoice';
  const old = library.find(d => d.id === original.design)?.versions[entry.version - 1]?.design;
  const items = paper.sections.find(s => s.type === 'items')?.result;
  const customers = paper.sections.filter(s => s.type === 'customer');
  const choices = [];
  for (const t of templates) {
    if (!t.mayIssue || (fixed ? t.kind !== source.step : t.id !== original.design || t.kind !== original.kind)) continue;
    const rate = t.profiles?.find(p => p.id === price);
    if (items ? !rate : t.profiles) continue;
    const answers = Object.create(null), warnings = [];
    const target = t.fields.filter(f => f.type === 'customer');
    if (fixed) {
      if (!items || customers.length !== 1 || target.length !== 1) continue;
      answers[target[0].id] = customers[0].value;
    } else {
      if (!old || (items && (items.currency !== rate.currency || items.mode !== rate.mode ||
        items.items.some(i => !rate.categories.some(c => c.id === i.category))))) continue;
      if (entry.version !== t.number) warnings.push('The layout changed. Check the fields and terms on the new copy.');
      if (rate && entry.priceVersion !== rate.number) warnings.push('Pricing changed. Compare the new total with the previous amount.');
      // The original may predate follow-ups. Match by the original block ID
      // and type using that version's labels, never by position or guessed text.
      for (const block of old.blocks.filter(b => takesAnswer(b.type))) {
        const value = paper.sections.find(s => s.type === block.type && s.label === block.label)?.value;
        if (!value) continue;
        const field = t.fields.find(f => f.id === block.id && f.type === block.type);
        if (field && (field.type !== 'choice' || field.options.includes(value))) answers[field.id] = value;
        else warnings.push('Check the original for “' + block.label + '”. This field could not be copied.');
      }
    }
    choices.push({ ...t, answers, warnings, ownerReview: !owner && (t.ownerReview || !!source.replace),
      ...(rate && { profiles: [fixed ? { ...rate, name: entry.pricing, number: entry.priceVersion, currency: items.currency, mode: items.mode } : rate] }) });
  }
  if (!choices.length) {
    const action = owner ? 'In Documents, publish' : 'Ask the owner to publish';
    deny(fixed ? action + (receipt ? ' a receipt' : ' an invoice') + ' with Issue enabled for this role and access to ' + entry.pricing +
      '. Use one customer field on each design.' :
      'Check the original design, issuing access and pricing. A revision needs compatible fields, currency, tax mode and item categories.');
  }
  const lines = receipt ? [] : items?.items.map(({ name, quantity, price, category }) => ({ name, quantity, price, category }));
  return { templates: choices, source, message: entry.reply?.message, ...(items && { items: lines }) };
}
