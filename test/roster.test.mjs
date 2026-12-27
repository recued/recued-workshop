import assert from 'node:assert/strict';
import { it } from 'node:test';
import { flagCopies, pairPeople, parseCsv, tablePeople } from '../app/page/blocks/roster.js';

const pictures = (...paths) => paths.map((path) => ({ name: path.split('/').at(-1), webkitRelativePath: path }));
it('keeps text IDs, quoted fields and Recued CSV columns and distinguishes explicit filenames from IDs', () => {
  const rows = tablePeople(parseCsv('\ufeffkey;name;email;full name;photo\r\n001;"Rivera, ""Sam""";sam@example.org;;\r\n1;;;"Same Name";custom.png\n'));
  const [one, two] = pairPeople(rows, pictures('001 - Old Name.jpg', '1.jpg', 'CUSTOM.PNG', '.thumbs/001.jpg'), []);
  assert.equal(one.name, 'Rivera, "Sam"');
  assert.equal(one.file.name, '001 - Old Name.jpg');
  assert.equal(one.code, '001');
  assert.equal(two.file.name, 'CUSTOM.PNG');
  assert.equal(two.name, 'Same Name');
  assert.equal(two.code, '1');
  assert.throws(() => tablePeople(parseCsv('ID,Name,Key\n1,Sam,2')), /one ID/i);
  assert.throws(() => parseCsv('ID,Name\n1,"unfinished'), /unfinished/);
});
it('keeps ambiguous or missing headshots out of the batch and skips existing members without using display names', () => {
  const rows = ['abc', 'ABC', '02', '03', '04', '05'].map((code) => ({ code, name: 'Alex' }));
  const paired = pairPeople(rows, pictures('abc.png', '03.jpg', 'old/03.webp', 'Alex.jpg', '04.jpg', '05 - Alex.jpg'), [{ code: '04' }]);
  assert.deepEqual(paired.map((p) => p.error), ['Duplicate ID', 'Duplicate ID', 'Missing photo', 'Several photos for this ID', 'Already in library', '']);
  const [head] = pairPeople(null, pictures('Headshots/007 - Pat Lee.jpeg', 'Headshots/other.txt'), []);
  assert.deepEqual([head.code, head.name], ['007', 'Pat Lee']);
  const [entry] = pairPeople([{ code: 'roster-1', name: 'Alex', stem: 'original' }], pictures('original.jpg'), []);
  assert.equal(entry.file.name, 'original.jpg');
});
it('refuses both claims on one file or its checked contents, including copies already saved under another ID', () => {
  const rows = ['A', 'B'].map((code) => ({ code, name: 'Robin', filename: 'ref.jpg' }));
  assert.ok(pairPeople(rows, pictures('ref.jpg'), []).every((p) => p.error === 'Photo used twice'));
  const candidates = [{ digest: 'same' }, { digest: 'same' }, { digest: 'existing' }, { digest: 'unchanged', id: 'editing' }];
  flagCopies(candidates, [{ digest: 'existing', id: 'someone-else' }, { digest: 'unchanged', id: 'editing' }]);
  assert.deepEqual(candidates.map((p) => p.error), ['Duplicate photo', 'Duplicate photo', 'Photo already in library', undefined]);
});
