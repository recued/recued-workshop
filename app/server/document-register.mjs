/** Issued copies live beside the first app, outside frequently rewritten settings.
 * Opening an existing register must never silently create a new number series. */
import { randomUUID } from 'node:crypto';
import { lstatSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { documentStarters } from '../../shared/document-starters.mjs';
import { hashOf } from './secrets.mjs';
import { OwnerError } from './owner.mjs';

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

export function makeRegister({ folder, settings, save, now }) {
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
  function issue({ approval, actor, kind, design, price, details, paper }) {
    if (!saved() || saved().paused) deny('The owner must review numbering in Workshop Manager first.');
    return query(true, db => {
      const previous = db.prepare('SELECT id FROM issued WHERE approval=? AND actor=?').get(approval, actor);
      if (previous) return detail(db, previous.id, { sql: 'i.actor=?', args: [actor] });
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
      return detail(db, row.lastInsertRowid);
    });
  }
  const summary = row => ({ id: row.id, ...JSON.parse(row.summary), voided: row.at });
  const from = ' FROM issued i LEFT JOIN voids v ON v.id=i.id ';
  function detail(db, id, scope) {
    const row = db.prepare('SELECT i.id,i.summary,i.paper,l.image,v.at,v.reason' + from +
      'LEFT JOIN logos l ON l.id=i.logo WHERE i.id=?' + (scope ? ' AND ' + scope.sql : '')).get(id, ...(scope?.args ?? []));
    if (!row) deny('This document is unavailable. Refresh the list.');
    const paper = JSON.parse(row.paper);
    if (row.image) paper.brand.logo = row.image;
    if (row.at != null) paper.voided = true;
    return { entry: { ...summary(row), ...(!scope && row.reason && { reason: row.reason }) }, paper };
  }
  function history(body, viewer) {
    const { action, entry } = body;
    if (viewer && !viewer.allowed.length) deny('Check your access to issued documents.');
    if (action !== 'history' && (!Number.isSafeInteger(entry) || entry < 1)) deny('Choose an issued document.');
    if (!saved() && action === 'history') return { rows: [] };
    if (!saved()) deny('There are no issued documents yet.');
    // Staff history follows the same current app, job, design and pricing access as preparation.
    let scope;
    if (viewer) {
      const { actor, allowed } = viewer;
      scope = { sql: 'i.actor=? AND (' + allowed.map(a =>
        '(i.design=? AND ' + (a.prices ? 'i.price IN (' + a.prices.map(() => '?').join(',') + ')' : 'i.price IS NULL') + ')'
      ).join(' OR ') + ')', args: [actor, ...allowed.flatMap(a => [a.id, ...(a.prices ?? [])])] };
    }
    return query(action === 'void', db => {
      if (action === 'copy') return detail(db, entry, scope);
      if (action === 'void' && !viewer) {
        const reason = typeof body.reason === 'string' && body.reason.trim();
        if (!reason || reason.length > 400 || body.confirmed !== true ||
            !db.prepare('SELECT id FROM issued WHERE id=? AND number=?').get(entry, body.number))
          deny('Review the number and enter the reason for voiding this document.');
        db.prepare('INSERT OR IGNORE INTO voids VALUES (?,?,?)').run(entry, now(), reason);
        return detail(db, entry);
      }
      if (action !== 'history') deny('Check your access to this action.');
      const args = scope?.args ?? [], where = [scope?.sql ?? '1'];
      if (typeof body.search === 'string' && body.search.trim()) {
        where.push('instr(i.terms,?) > 0');
        args.push(body.search.trim().slice(0, 120).toLowerCase());
      }
      if (Number.isSafeInteger(body.before)) { where.push('i.id < ?'); args.push(body.before); }
      if (body.status === 'issued') where.push('v.id IS NULL');
      if (body.status === 'void') where.push('v.id IS NOT NULL');
      const rows = db.prepare('SELECT i.id,i.summary,v.at' + from + 'WHERE ' + where.join(' AND ') +
        ' ORDER BY i.id DESC LIMIT 21').all(...args).map(summary);
      return { rows: rows.slice(0, 20), more: rows.length > 20 };
    });
  }
  return { ensure, numbers, configure, issue, history };
}
