/** Issued copies live beside the first app, outside frequently rewritten settings.
 * Opening an existing register must never silently create a new number series. */
import { randomUUID } from 'node:crypto';
import { lstatSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { documentStarters } from '../../shared/document-starters.mjs';
import { hashOf } from './secrets.mjs';
import { OwnerError } from './owner.mjs';
import { dueField } from '../page/document-model.js';
import { accountOf, balanceReader, balances, enablePayments, hasMoney, hasPayments, postPayment } from './document-payments.mjs';
import { connect, enableFollowups, following, hasFollowups, original, sourceOf } from './document-followups.mjs';
import { enableReviews, closeRestoredReviews, hasReviews, submitRequest, reviewRequests, scopeFor,
  customerAddress, linkActions, replyOf, closeLinks, changeLink, respond } from './document-approvals.mjs';

const prefixes = { proposal: 'Q', invoice: 'INV', receipt: 'R', order: 'WO', report: 'SR', custom: 'DOC' };
const maxNumber = 999999999;
const deny = message => { throw new OwnerError('said', message); };
const broken = () => deny('The issued documents file is missing or damaged. Check the original installation and its backup.');
const defaults = () => documentStarters.map(({ design: { kind } }) => ({ kind, prefix: prefixes[kind], start: 1 }));
const label = (prefix, n) => prefix + '-' + String(n).padStart(6, '0');
const validate = (entries, current) => {
  if (!Array.isArray(entries) || entries.length !== current.length) deny('Check each document series.');
  const used = new Set();
  return current.map(({ kind, prefix, next, locked }, i) => {
    const entry = entries[i];
    if (entry?.kind !== kind || typeof entry.prefix !== 'string' || !/^[A-Z][A-Z0-9-]{0,11}$/.test(entry.prefix) ||
        used.has(entry.prefix) || (locked && entry.prefix !== prefix))
      deny('Use a different prefix for each type. A prefix is fixed after the first issue.');
    if (!Number.isSafeInteger(entry.start) || entry.start < (next ?? 1) || entry.start > maxNumber)
      deny('Choose a whole number from the next available number to 999999999.');
    used.add(entry.prefix);
    return { kind, prefix: entry.prefix, start: entry.start };
  });
};
export function registerFile(config) {
  const saved = config.documentRegister;
  if (saved === undefined) return;
  if (!saved || typeof saved.id !== 'string' || !/^[0-9a-f-]{36}$/.test(saved.id) || typeof saved.paused !== 'boolean') broken();
  validate(saved.series, defaults());
  return 'issued-' + saved.id + '.sqlite';
}

function open(folder, config, create, write, task) {
  const path = join(folder, registerFile(config));
  const identity = hashOf(JSON.stringify([config.secret, config.documentRegister.id]));
  let db;
  try {
    if (create) writeFileSync(path, '', { flag: 'wx', mode: 0o600 });
    if (!lstatSync(path).isFile()) broken();
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    db = new DatabaseSync(path, { readOnly: !write });
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON');
    if (write) db.exec('PRAGMA synchronous=FULL; BEGIN IMMEDIATE');
    if (create) {
      db.exec(`
        CREATE TABLE installation (identity TEXT NOT NULL);
        CREATE TABLE logos (id TEXT PRIMARY KEY, image TEXT NOT NULL);
        CREATE TABLE issued (
          id INTEGER PRIMARY KEY, approval TEXT NOT NULL UNIQUE,
          kind TEXT NOT NULL, sequence INTEGER NOT NULL, number TEXT UNIQUE NOT NULL,
          actor TEXT NOT NULL, design TEXT NOT NULL, price TEXT,
          summary TEXT NOT NULL, terms TEXT NOT NULL, logo TEXT REFERENCES logos(id), paper TEXT NOT NULL,
          UNIQUE(kind,sequence)
        );
        CREATE INDEX by_actor ON issued(actor, id);
        CREATE TABLE voids (id INTEGER PRIMARY KEY REFERENCES issued(id), at INTEGER NOT NULL, reason TEXT NOT NULL);
      `);
      db.prepare('INSERT INTO installation VALUES (?)').run(identity);
    }
    if (db.prepare('SELECT identity FROM installation').get()?.identity !== identity) broken();
    // Older registers remain readable without a write during startup or backup.
    if (write && !hasReviews(db)) enableReviews(db);
    if (write && !hasFollowups(db)) enableFollowups(db);
    if (write && !hasPayments(db)) enablePayments(db);
    const result = task(db);
    if (write) db.exec('COMMIT');
    return result;
  } catch (error) {
    if (error instanceof OwnerError) throw error;
    if (write) deny('Could not confirm the save. Check storage and issued documents before trying again.');
    broken();
  } finally { db?.close(); }
}

export function verifyRegister(folder, config) {
  if (!registerFile(config)) return;
  open(folder, config, false, false, db => {
    if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok' || db.prepare('PRAGMA foreign_key_check').get()) broken();
    const bad = db.prepare("SELECT 1 FROM issued WHERE kind=? AND number <> ? || '-' || printf('%06d', sequence) LIMIT 1");
    for (const { kind, prefix } of config.documentRegister.series) if (bad.get(kind, prefix)) broken();
  });
}

const seriesOf = (saved, db) => (saved?.series ?? defaults()).map(({ kind, prefix, start }) => {
  const last = db?.prepare('SELECT max(sequence) AS n FROM issued WHERE kind=?').get(kind).n ?? 0;
  return { kind, prefix, next: Math.max(last + 1, start), locked: last > 0 };
});

export function retireReviews(folder, config, at) {
  if (registerFile(config)) open(folder, config, false, true, db => closeRestoredReviews(db, at));
}

export function makeRegister({ folder, settings, save, now = Date.now, today = () => new Date(now()).toISOString().slice(0, 10), address = () => '', current }) {
  const saved = () => settings.current.documentRegister;
  const query = (write, task) => open(folder, settings.current, false, write, task);
  function ensure(series = defaults()) {
    if (saved()) return;
    const documentRegister = { id: randomUUID(), series, paused: false };
    open(folder, { ...settings.current, documentRegister }, true, true, () => {});
    save({ documentRegister });
  }
  function numbers() {
    const series = saved() ? query(false, db => seriesOf(saved(), db)) : seriesOf();
    return { series, paused: saved()?.paused === true, version: hashOf(JSON.stringify([saved(), series])) };
  }
  function configure(body) {
    const current = numbers();
    if (body.confirmed !== true || current.version !== body.numberVersion)
      deny('Numbering changed. Review the latest numbers before saving.');
    const series = validate(body.series, current.series);
    if (!saved()) ensure(series);
    else save({ documentRegister: { ...saved(), series, paused: false } });
  }

  // Only this transaction allocates a number. A retry reads the original,
  // including any later void, even if the first response never arrived.
  function issue(data, viewer) {
    return query(true, db => insert(db, data, scopeFor(viewer)));
  }
  function insert(db, { approval, actor, kind, design, price, details, paper }, scope) {
    if (!saved() || saved().paused) deny('The owner must review numbering in Workshop Manager first.');
    const previous = db.prepare('SELECT id FROM issued WHERE approval=? AND actor=?').get(approval, actor);
    if (previous) return detail(db, previous.id, scope);
    const { next, prefix } = seriesOf(saved(), db).find(s => s.kind === kind);
    if (next > maxNumber) deny('This document series is full.');
    const number = label(prefix, next);
    const customer = paper.sections.find(b => b.type === 'customer')?.value.split('\n')[0] ?? '';
    const total = paper.sections.find(b => b.type === 'items')?.result;
    const { title, date, reference } = paper;
    const summary = { number, title, date, reference, customer, at: now(), ...details,
      ...(total && { amount: total.currency + ' ' + total.total }) };
    const terms = [number, title, date, reference, customer, details.name, details.app].join('\n').toLowerCase();
    const image = paper.brand.logo, logo = image ? hashOf(image) : null;
    if (logo) db.prepare('INSERT OR IGNORE INTO logos VALUES (?,?)').run(logo, image);
    const snapshot = { ...paper, brand: { ...paper.brand, logo: '' }, draft: false, documentNumber: number,
      ...(details.paid && { paid: true }) };
    const row = db.prepare(`INSERT INTO issued (approval,kind,sequence,number,actor,design,price,summary,terms,logo,paper)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(approval, kind, next, number, actor, design, price ?? null,
      JSON.stringify(summary), terms, logo, JSON.stringify(snapshot));
    connect(db, details.source, { issued: row.lastInsertRowid, request: details.approved }, summary.at);
    return detail(db, row.lastInsertRowid, scope);
  }
  function submit(data) {
    if (!saved() || saved().paused) deny('Review numbering in Workshop Manager before requesting approval.');
    return query(true, db => submitRequest(db, data, now()));
  }
  function reviews(body, viewer) {
    const run = db => reviewRequests(db, body, viewer, { now, approve: insert, current });
    return saved() ? query(['reviewDecide', 'reviewCancel'].includes(body.action), run) : run();
  }
  function pendingReviews() {
    if (!saved()) return 0;
    return query(false, db => hasReviews(db) ?
      db.prepare("SELECT count(*) AS waiting FROM requests WHERE state='pending'").get().waiting : 0);
  }
  function follow(input, viewer, approval) {
    if (!saved() || saved().paused) deny('Review numbering in Workshop Manager first.');
    return query(false, db => original(db, input, scopeFor(viewer), approval, detail));
  }
  function customer(app, body) {
    const url = customerAddress(address(app));
    if (!url || !saved() || saved().paused || typeof body.token !== 'string' ||
        !/^[a-zA-Z0-9_-]{43}$/.test(body.token) || !['open', 'respond'].includes(body.action)) return;
    // An unauthenticated POST must not migrate an old register or acquire a
    // write lock. Recheck the full decision inside the write transaction.
    if (body.action === 'respond' && !query(false, db => hasReviews(db) &&
        db.prepare('SELECT 1 FROM replies WHERE token_hash=?').get(hashOf(body.token)))) return;
    return query(body.action === 'respond', db => respond(db, app, url, body, now()));
  }
  function summary(row) {
    const entry = { id: row.id, ...JSON.parse(row.summary), voided: row.at };
    // Older invoices have the saved layout version and the resolved fields.
    if (row.kind === 'invoice' && entry.due === undefined) {
      const template = settings.current.documents?.find(doc => doc.id === row.design);
      const field = dueField(template?.versions[entry.version - 1]?.design);
      if (field) entry.due = JSON.parse(row.paper).sections.find(s => s.type === 'date' && s.label === field.label)?.value;
    }
    return entry;
  }
  const from = ' FROM issued i LEFT JOIN voids v ON v.id=i.id ';
  function detail(db, id, scope) {
    const row = db.prepare('SELECT i.id,i.kind,i.design,i.summary,i.paper,l.image,v.at,v.reason' + from +
      'LEFT JOIN logos l ON l.id=i.logo WHERE i.id=?' + (scope ? ' AND ' + scope.sql : '')).get(id, ...(scope?.args ?? []));
    if (!row) deny('This document is unavailable. Refresh the list.');
    const paper = JSON.parse(row.paper);
    if (row.image) paper.brand.logo = row.image;
    if (row.at != null) paper.voided = true;
    const entry = summary(row);
    const reply = replyOf(db, id, now());
    if (reply) entry.reply = reply;
    if (!scope && row.reason) entry.reason = row.reason;
    const template = settings.current.documents?.find(doc => doc.id === row.design);
    const shared = template?.versions[template.active - 1]?.customerReview;
    const canInvite = entry.source?.step !== 'receipt' && !paper.voided && !saved().paused && (!scope || !!shared);
    const { next, previous } = reply ? following(db, id, scope) : {};
    const paused = !!next || saved().paused || !!paper.voided;
    const account = row.kind === 'invoice' && accountOf(db, entry, today(), { scope, paused,
      record: !scope || !!template?.versions[template.active - 1]?.recordPayments });
    const follow = !paused && (!account || !hasMoney(db, id)) && sourceOf(entry, row.kind, previous);
    return { entry, paper, ...(account && { account }), ...(next && { next }), ...(follow && { follow }),
      ...(canInvite && { canInvite, hasAddress: !!customerAddress(address(entry.app)) }) };
  }
  function history(body, viewer) {
    const { action, entry } = body;
    if (viewer && !viewer.allowed.length) deny('Check your access to issued documents.');
    if (action !== 'history' && (!Number.isSafeInteger(entry) || entry < 1)) deny('Choose an issued document.');
    if (!saved() && action === 'history') return { rows: [] };
    if (!saved()) deny('There are no issued documents yet.');
    // Staff history follows the same current app, job, design and pricing access as preparation.
    const scope = scopeFor(viewer);
    const payment = action === 'recordPayment' || action === 'reversePayment';
    return query(payment || action === 'void' || linkActions.includes(action), db => {
      if (payment) {
        if (saved().paused) deny('Review numbering before updating payments.');
        postPayment(db, detail(db, entry, scope), body, viewer, now());
        return detail(db, entry, scope);
      }
      if (action === 'copy') return detail(db, entry, scope);
      if (linkActions.includes(action)) {
        const copy = detail(db, entry, scope);
        if (!copy.canInvite || saved().paused) deny('Check sharing access and numbering before managing a link.');
        const url = customerAddress(address(copy.entry.app));
        const link = changeLink(db, body, copy, url, now(), viewer?.name || 'Owner');
        return { ...detail(db, entry, scope), ...(link && { link }) };
      }
      if (action === 'void' && !viewer) {
        const reason = typeof body.reason === 'string' && body.reason.trim();
        if (!reason || reason.length > 400 || body.confirmed !== true ||
            !db.prepare('SELECT id FROM issued WHERE id=? AND number=?').get(entry, body.number))
          deny('Review the number and enter the reason for voiding this document.');
        if (hasMoney(db, entry)) deny('Reverse the confirmed payments before voiding this invoice.');
        const { next } = following(db, entry);
        if (next?.request) deny('Decline the pending follow-up before voiding this copy.');
        if (next?.entry && !next.voided) deny('Check the linked document ' + next.number + ' and void it first.');
        db.prepare('INSERT OR IGNORE INTO voids VALUES (?,?,?)').run(entry, now(), reason);
        closeLinks(db, entry, now());
        return detail(db, entry);
      }
      if (action !== 'history') deny('Check your access to this action.');
      const args = scope?.args.slice() ?? [], where = [scope?.sql ?? '1'];
      if (viewer?.prospect) { where.push("json_extract(i.summary,'$.prospect')=?"); args.push(viewer.prospect); }
      const financial = balances.includes(body.status);
      if (financial) where.push("i.kind='invoice'", 'v.id IS NULL');
      if (typeof body.search === 'string' && body.search.trim()) {
        where.push('instr(i.terms,?) > 0');
        args.push(body.search.trim().slice(0, 120).toLowerCase());
      }
      if (Number.isSafeInteger(body.before)) { where.push('i.id < ?'); args.push(body.before); }
      if (body.status === 'issued') where.push('v.id IS NULL');
      if (body.status === 'void') where.push('v.id IS NOT NULL');
      const at = now(), supported = hasReviews(db);
      if (body.status === 'revise' || body.status === 'bill') {
        if (!supported) return { rows: [] };
        where.push('v.id IS NULL', '(SELECT r.state FROM replies r WHERE r.issued_id=i.id ORDER BY r.id DESC LIMIT 1)=?');
        args.push(body.status === 'revise' ? 'changes' : 'accepted');
        if (body.status === 'bill') where.push("i.kind='proposal' AND i.price IS NOT NULL AND json_extract(i.summary,'$.customer') <> ''");
        if (hasFollowups(db)) where.push(`NOT EXISTS (SELECT 1 FROM followups f LEFT JOIN requests r ON r.id=f.request
          WHERE f.source=i.id AND (f.issued IS NOT NULL OR r.state='pending'))`);
      }
      if (['waiting', 'accepted', 'changes', 'declined', 'expired', 'revoked'].includes(body.status)) {
        if (!supported) return { rows: [] };
        where.push(`(SELECT CASE WHEN r.state='waiting' AND r.expires<=? THEN 'expired' ELSE r.state END
          FROM replies r WHERE r.issued_id=i.id ORDER BY r.id DESC LIMIT 1)=?`);
        args.push(at, body.status);
      }
      const rows = [], readBalance = balanceReader(db, today());
      // Filter before pagination, including when the first page is fully paid.
      const listed = db.prepare("SELECT i.id,i.kind,i.design,i.summary,v.at," +
        "CASE WHEN i.kind='invoice' AND json_type(i.summary,'$.due') IS NULL THEN i.paper END AS paper" +
        from + 'WHERE ' + where.join(' AND ') + ' ORDER BY i.id DESC');
      for (const raw of listed.iterate(...args)) {
        const row = summary(raw);
        if (raw.kind === 'invoice' && row.voided == null) {
          const account = readBalance(row);
          if (financial && !(body.status === 'outstanding' ? account.state !== 'settled' :
            body.status === 'overdue' ? account.overdue : account.state === body.status)) continue;
          row.account = account;
        }
        rows.push(row);
        if (rows.length === 21) break;
      }
      if (supported) for (const row of rows) {
        const reply = replyOf(db, row.id, at);
        if (reply) row.response = reply.state;
        if (reply?.state === 'changes' || reply?.state === 'accepted') {
          const { next } = following(db, row.id, scope);
          if (next) row.next = next;
        }
      }
      return { rows: rows.slice(0, 20), more: rows.length > 20 };
    });
  }
  return { ensure, numbers, configure, issue, history, submit, reviews, pendingReviews, customer, follow };
}
