/** The Mac launcher in a folder as a browser leaves it, and in one that the owner of the Mac has allowed. */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { macLauncher } from '../shared/launcher.mjs';

it('tells the owner how to allow a downloaded folder, and opens an allowed one', { skip: process.platform !== 'darwin' && 'only a Mac marks downloads this way' }, (t) => {
  const place = mkdtempSync(join(tmpdir(), 'launcher-')); t.after(() => rmSync(place, { recursive: true, force: true }));
  const folder = join(place, 'Recued Workshop'), runtime = join(folder, 'Workshop files/runtime'), launcher = join(folder, 'Open Workshop.command');
  mkdirSync(runtime, { recursive: true });
  writeFileSync(join(runtime, 'node'), '#!/bin/sh\necho "started $*"\n', { mode: 0o755 });
  writeFileSync(launcher, macLauncher('--manager'), { mode: 0o755 });
  const open = () => { const { status, stdout } = spawnSync('/bin/sh', [launcher], { encoding: 'utf8' }); return [status, stdout]; };

  execFileSync('xattr', ['-wr', 'com.apple.quarantine', '0081;00000000;Safari;', folder]);
  const [stopped, says] = open();
  assert.equal(stopped, 1); assert.doesNotMatch(says, /started/);
  assert.match(says, /xattr -dr com\.apple\.quarantine {2}and a space/);

  execFileSync('xattr', ['-dr', 'com.apple.quarantine', folder]);
  assert.deepEqual(open(), [0, 'started app/server/main.mjs --manager\n']);
});
