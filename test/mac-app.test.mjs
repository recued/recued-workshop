/** The Mac app. What a click on it does was tried by hand: a program with an icon in the Dock is nothing for a test that runs beside somebody's work. */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, it } from 'node:test';
import { commandsFor } from '../app/server/config.mjs';
import { makeMacApp } from '../shared/mac/app.mjs';

const place = mkdtempSync(join(tmpdir(), 'workshop-app-')); after(() => rmSync(place, { recursive: true, force: true }));
const builds = process.platform === 'darwin' && spawnSync('xcrun', ['--find', 'clang']).status === 0;

it('the commands are called what the person sees: the app on a Mac, a file on Windows, and a command from source', () => {
  const at = (platform, file) => { const folder = mkdtempSync(join(place, 'at-')), beside = join(folder, 'Resources'); mkdirSync(beside); if (file) { mkdirSync(join(folder, 'MacOS')); writeFileSync(join(beside, file), ''); } return commandsFor(platform, beside); };
  assert.deepEqual(at('darwin', '../MacOS/Recued Workshop'), { start: 'Recued Workshop', setup: 'Recued Workshop', stop: 'Stop Workshop', desktop: 'mac' });
  assert.deepEqual(at('win32', 'Open Workshop.cmd'), { start: 'Open Workshop', setup: 'Open Workshop', stop: 'Stop Workshop', desktop: 'windows' });
  assert.equal(at('darwin').setup, 'npm run setup'); assert.equal(at('linux').stop, 'npm stop'); assert.match(at('win32').start, /workshop\.cmd start/); assert.equal(at('win32').desktop, undefined);
});

for (const [cpu, says] of [['arm64', 'arm64'], ['x64', 'x86_64']]) it(`⛔ it is an app that a Mac takes (${cpu})`, { skip: !builds }, async () => {
  const app = join(place, `${cpu} & co.app`), contents = join(app, 'Contents'); await makeMacApp({ contents, version: '1.2.3', cpu });
  const about = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', join(contents, 'Info.plist')], { encoding: 'utf8' }));
  assert.deepEqual([about.CFBundleIdentifier, about.CFBundleShortVersionString, about.LSMinimumSystemVersion], ['com.recued.workshop', '1.2.3', '13.5']);
  assert.match(execFileSync('file', ['-b', join(contents, 'MacOS', about.CFBundleExecutable)], { encoding: 'utf8' }), new RegExp(`executable ${says}`));
  assert.match(execFileSync('file', ['-b', join(contents, 'Resources', `${about.CFBundleIconFile}.icns`)], { encoding: 'utf8' }), /icon/i);
  execFileSync('codesign', ['--verify', '--strict', app]);
});
