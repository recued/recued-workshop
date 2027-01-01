import assert from 'node:assert/strict';
import { it } from 'node:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { improvements } from '../app/server/improvements.mjs';

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'workshop-decisions-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const view = { at: new Date(2027, 2, 13, 20).getTime(), apps: [], register: { overdue: 4 }, customer: 'Private' };
  const read = (item, action) => improvements(dir, 'local-secret', view, item && { id: item.id, evidence: item.evidence,
    version: item.version ?? '', action });
  return { dir, view, read };
}

it('keeps choices locally until the next calendar day or a change of evidence, with stale and repeated requests rejected', t => {
  const { dir, view, read } = setup(t);
  const [initial] = read().items;
  const [later] = read(initial, 'tomorrow').items;
  assert.equal(later.until, '2027-03-14');
  assert.match(read(initial, 'resolve').notice, /changed/);
  assert.equal(read().items[0].resolved, false);
  assert.equal(improvements(dir, 'second-install', view).items[0].until, undefined);
  view.at = new Date(2027, 2, 14, 0, 1).getTime();
  assert.equal(read().items[0].until, undefined);
  const [done] = read(initial, 'resolve').items;
  assert.equal(done.resolved, true);
  assert.equal(done.until, '2027-03-21');
  view.register.overdue++;
  assert.match(read(done, 'reopen').notice, /changed/);
  assert.equal(read(initial, 'week').items[0].until, undefined);
  const [fresh] = read().items;
  const [next] = read(fresh, 'week').items;
  assert.equal(read(next, 'reopen').items[0].resolved, undefined);
  read(fresh, 'week');
  const file = join(dir, readdirSync(dir)[0]);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /Private|local-secret|overdue|invoices/i);
  view.register = null;
  assert.deepEqual(read().items, []);
  view.register = { overdue: 5 };
  assert.equal(read().items[0].until, undefined);
  writeFileSync(file, 'bad data');
  assert.equal(read().unavailable, true);
  assert.equal(read().items.length, 1);
});

it('keeps apps separate and offers activity advice only for comparable weeks', t => {
  const { read, view } = setup(t);
  view.register = {};
  const weekly = { change: 4, recent: { total: 10, coverage: 'new' }, previous: { total: 6, coverage: 'recorded' } };
  view.apps = ['one', 'two'].map(id => ({ id, report: { training: { total: 4, unfinished: 1 }, shifts: { weekly }, lists: [] } }));
  const [one, two] = read().items;
  assert.notEqual(one.id, two.id);
  assert.equal(read(one, 'resolve').items[1].resolved, undefined);
  assert.equal(read().items.length, 2);
  weekly.recent.coverage = 'recorded';
  assert.equal(read().items.filter(i => i.page === 'dashboard').length, 2);
});
