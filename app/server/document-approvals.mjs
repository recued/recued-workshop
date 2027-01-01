/** Private requests and customer responses share the register transaction.
 * A pending request never owns a number. Customer links point at a single
 * immutable issued row, never a template, account or customer directory. */
import { randomBytes } from 'node:crypto';
import { OwnerError } from './owner.mjs';
import { hashOf } from './secrets.mjs';
import { checkReplacement, connect } from './document-followups.mjs';

const deny = message => { throw new OwnerError('said', message); };
const stale = () => deny('This review changed. Reopen it to check its current status.');
const note = (input, limit, required = false) => {
  const value = typeof input === 'string' ? input.trim() : '';
  if ((required && !value) || value.length > limit || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))
    deny('Check the response and try again.');
  return value;
};
const days = [1, 3, 7, 14, 30];
const answers = ['accepted', 'changes', 'declined'];
export const staffReviews = ['reviewList', 'reviewOpen', 'reviewCancel'];
export const linkActions = ['invite', 'revokeLink'];

export function enableReviews(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY, approval TEXT UNIQUE NOT NULL, actor TEXT NOT NULL, kind TEXT NOT NULL,
      design TEXT NOT NULL, price TEXT, at INTEGER NOT NULL, details TEXT NOT NULL,
      paper TEXT NOT NULL, logo TEXT REFERENCES logos(id), state TEXT NOT NULL DEFAULT 'pending',
      decided INTEGER, message TEXT, issued_id INTEGER REFERENCES issued(id)
    );
    CREATE INDEX IF NOT EXISTS request_state ON requests(state,id);
    CREATE INDEX IF NOT EXISTS request_actor ON requests(actor,id);
    CREATE TABLE IF NOT EXISTS replies (
      id INTEGER PRIMARY KEY, issued_id INTEGER NOT NULL REFERENCES issued(id), token_hash TEXT NOT NULL UNIQUE,
      target TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, sender TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'waiting', ended INTEGER, respondent TEXT, message TEXT
    );
    CREATE INDEX IF NOT EXISTS replies_document ON replies(issued_id,id);
  `);
}
export const hasReviews = db => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='requests'").get();

export function closeRestoredReviews(db, time) {
  if (!hasReviews(db)) return;
  db.prepare("UPDATE requests SET state='cancelled', decided=?, message='Closed during restore' WHERE state='pending'").run(time);
  db.prepare("UPDATE replies SET state='revoked', ended=? WHERE state='waiting'").run(time);
}

export function scopeFor(viewer) {
  if (!viewer) return;
  const { actor, allowed } = viewer;
  if (!actor || !allowed.length) deny('Check your access to issued documents.');
  const filters = allowed.map(a => '(i.design=? AND ' + (a.prices ?
    'i.price IN (' + a.prices.map(() => '?').join(',') + ')' : 'i.price IS NULL') + ')');
  return { sql: 'i.actor=? AND (' + filters.join(' OR ') + ')',
    args: [actor, ...allowed.flatMap(a => [a.id, ...(a.prices ?? [])])] };
}

function overview(row) {
  return { id: row.id, at: row.at, state: row.state, decided: row.decided, message: row.message,
    ...JSON.parse(row.details), issued: row.issued_id, number: row.number };
}
const columns = 'i.id,i.at,i.state,i.decided,i.message,i.details,i.issued_id,d.number';
const sources = ' FROM requests i LEFT JOIN issued d ON d.id=i.issued_id ';
const byId = (db, id, scope) => db.prepare('SELECT ' + columns +
  ',i.approval,i.actor,i.kind,i.design,i.price,i.paper,l.image' + sources +
  'LEFT JOIN logos l ON i.logo=l.id WHERE i.id=?' + (scope ? ' AND ' + scope.sql : '')).get(id, ...(scope?.args ?? []));

export function submitRequest(db, data, time) {
  const { approval, actor, kind, design, price, details, paper } = data;
  const existing = db.prepare('SELECT id FROM requests WHERE approval=? AND actor=?').get(approval, actor);
  if (existing) return overview(byId(db, existing.id));
  const image = paper.brand.logo, logo = image ? hashOf(image) : null;
  if (logo) db.prepare('INSERT OR IGNORE INTO logos VALUES (?,?)').run(logo, image);
  const total = paper.sections.find(s => s.type === 'items')?.result;
  const info = { ...details, title: paper.title, reference: paper.reference, date: paper.date,
    customer: paper.sections.find(b => b.type === 'customer')?.value.split('\n')[0] ?? '',
    ...(total && { amount: total.currency + ' ' + total.total }) };
  const result = db.prepare(`INSERT INTO requests
    (approval,actor,kind,design,price,at,details,paper,logo) VALUES (?,?,?,?,?,?,?,?,?)`).run(
    approval, actor, kind, design, price ?? null, time, JSON.stringify(info),
    JSON.stringify({ ...paper, brand: { ...paper.brand, logo: '' } }), logo);
  connect(db, details.source, { request: result.lastInsertRowid }, time);
  return overview(byId(db, result.lastInsertRowid));
}

export function reviewRequests(db, body, viewer, { now, approve, current }) {
  const scope = scopeFor(viewer);
  const { action, request } = body;
  if (!db || !hasReviews(db)) {
    if (action === 'reviewList') return { rows: [] };
    stale();
  }
  if (action === 'reviewList') {
    const args = scope?.args.slice() ?? [], where = [scope?.sql ?? '1'];
    if (viewer?.prospect) { where.push("json_extract(i.details,'$.prospect')=?"); args.push(viewer.prospect); }
    if (Number.isSafeInteger(body.before)) { where.push('i.id < ?'); args.push(body.before); }
    if (['pending', 'issued', 'declined', 'cancelled'].includes(body.state)) {
      where.push('i.state=?'); args.push(body.state);
    }
    const rows = db.prepare('SELECT ' + columns + sources + 'WHERE ' + where.join(' AND ') +
      ' ORDER BY i.id DESC LIMIT 21').all(...args);
    return { rows: rows.slice(0, 20).map(overview), more: rows.length > 20 };
  }
  if (!Number.isSafeInteger(request) || request < 1) stale();
  const row = byId(db, request, scope);
  if (!row) stale();
  const info = JSON.parse(row.details), paper = JSON.parse(row.paper);
  if (row.image) paper.brand.logo = row.image;
  const proof = hashOf(JSON.stringify([row.approval, row.details, row.paper, row.image]));
  if (action === 'reviewOpen') return { request: overview(row), paper, proof,
    ...(!viewer && info.source && { customerMessage: replyOf(db, info.source.entry, now())?.message }),
    outdated: row.state === 'pending' && !current(row, info) };
  if (body.confirmed !== true || body.proof !== proof) stale();
  const state = action === 'reviewCancel' && viewer ? 'cancelled' : action === 'reviewDecide' && !viewer &&
    ['issued', 'declined'].includes(body.state) ? body.state : null;
  if (!state) stale();
  if (row.state !== 'pending') {
    if (row.state === state) return { request: overview(row) };
    stale();
  }
  let issued;
  const message = note(body.message, 500, state === 'declined');
  if (state === 'issued') {
    checkReplacement(info.source, body);
    if (!current(row, info)) deny('Staff, design or pricing changed. Ask for a new preview.');
    const { approval, actor, kind, design, price } = row;
    issued = approve(db, { approval, actor, kind, design, price, paper, details: { ...info, approved: request } });
  }
  db.prepare('UPDATE requests SET state=?, decided=?, message=?, issued_id=? WHERE id=?')
    .run(state, now(), message, issued?.entry.id ?? null, request);
  return { request: overview(byId(db, request, scope)) };
}

// Link keys appear only in the creation response and the browser fragment.
// A staff history response contains status and replies, never a working link.
export function customerAddress(url) {
  try {
    const u = new URL(url);
    if ((u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))) ||
        u.username || u.password || u.search || u.hash) return '';
    return u.href.replace(/\/+$/, '');
  } catch { return ''; }
}
export const closeLinks = (db, id, time) => db.prepare(
  "UPDATE replies SET state='revoked', ended=? WHERE issued_id=? AND state='waiting'").run(time, id);
export const linkStatus = (row, time) => row.state === 'waiting' && row.expires <= time ? 'expired' : row.state;
export function replyOf(db, id, time) {
  if (!hasReviews(db)) return;
  const row = db.prepare(`SELECT id,state,sender,created,expires,ended,respondent,message FROM replies
    WHERE issued_id=? ORDER BY id DESC LIMIT 1`).get(id);
  if (row) return { ...row, state: linkStatus(row, time) };
}

export function changeLink(db, body, copy, url, time, sender) {
  const { entry, paper } = copy;
  const previous = entry.reply;
  if (paper.voided || body.confirmed !== true || body.number !== entry.number ||
      (body.previous ?? null) !== (previous?.id ?? null) || answers.includes(previous?.state)) stale();
  if (body.action === 'revokeLink') {
    if (previous?.state !== 'waiting') stale();
    closeLinks(db, entry.id, time);
    return;
  }
  if (!url) deny('Set up the customer address for this app first.');
  if (!days.includes(body.days)) deny('Choose when this link expires.');
  closeLinks(db, entry.id, time);
  const token = randomBytes(32).toString('base64url');
  db.prepare(`INSERT INTO replies (issued_id,token_hash,target,created,expires,sender)
    VALUES(?,?,?,?,?,?)`).run(entry.id, hashOf(token), hashOf(url), time, time + body.days * 86400000, sender);
  return url + '/review#' + token;
}

// Only the fields printed on the customer copy. Never send internal pricing
// categories, calculation rules, employee details or approval notes.
function printed(paper) {
  const sections = paper.sections.map(section => {
    if (section.type !== 'items') return section;
    const { mode, currency, items, subtotal, rules, taxes, net, total, outside, rounding, deposit, retention, balance } = section.result;
    return { type: 'items', label: section.label, result: {
      mode, currency, subtotal, net, total, outside, rounding, deposit, retention, balance,
      items: items.map(({ name, quantity, price, subtotal }) => ({ name, quantity, price, subtotal })),
      rules: rules.filter(r => r.applied).map(({ name, percent, change }) => ({ applied: true, name, percent, change })),
      taxes: taxes.map(({ name, rate, amount }) => ({ name, rate, amount })),
    } };
  });
  return { ...paper, sections };
}

export function respond(db, app, url, body, time) {
  if (!hasReviews(db)) return;
  const row = db.prepare(`SELECT r.id,r.issued_id,r.state,r.expires,r.ended,r.target,i.summary,i.paper,l.image
    FROM replies r JOIN issued i ON r.issued_id=i.id LEFT JOIN logos l ON l.id=i.logo
    WHERE r.token_hash=? AND NOT EXISTS (SELECT 1 FROM voids WHERE id=i.id)`).get(hashOf(body.token));
  if (!row || row.target !== hashOf(url) || row.expires <= time || row.state === 'revoked') return;
  const { number, app: source } = JSON.parse(row.summary);
  if (source !== app) return;
  const result = { ok: true, number, state: row.state, at: row.ended };
  if (row.state !== 'waiting') return body.action === 'respond' ? { ...result, alreadyAnswered: true } : result;
  const proof = hashOf(JSON.stringify([row.id, row.issued_id, row.paper, row.image]));
  if (body.action === 'open') {
    const paper = printed(JSON.parse(row.paper));
    if (row.image) paper.brand.logo = row.image;
    return { ok: true, state: 'waiting', paper, proof, expires: row.expires };
  }
  if (body.action !== 'respond' || body.confirmed !== true || body.proof !== proof ||
      body.number !== number || !answers.includes(body.state)) return;
  const name = note(body.name, 100, true), message = note(body.message, 1000, body.state === 'changes');
  db.prepare("UPDATE replies SET state=?,ended=?,respondent=?,message=? WHERE id=? AND state='waiting'")
    .run(body.state, time, name, message, row.id);
  return { ok: true, number, state: body.state, at: time };
}
