/** Exercise the installer without downloads, a startup entry or a running shop.
 *  A tiny archive stands in for GitHub. Its program records how it was started. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { it } from 'node:test';

const windows = process.platform === 'win32', shell = windows ? 'powershell.exe' : 'pwsh', root = dirname(import.meta.dirname);
const available = windows || spawnSync(shell, ['-NoProfile', '-NonInteractive', '-Command', 'exit 0']).status === 0;
const trial = (t) => {
  const home = mkdtempSync(join(tmpdir(), 'workshop test & ')), bin = join(home, 'bin'), archive = join(home, 'archive'), source = join(archive, 'recued-workshop-main'), local = join(home, 'local'), app = join(local, 'Recued Workshop');
  t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const path of [bin, join(bin, 'node_modules/npm/bin'), local, join(source, 'app/server'), join(source, 'shared'), join(source, 'industries')]) mkdirSync(path, { recursive: true });
  for (const file of ['workshop.cmd', 'package.json', 'package-lock.json', 'LICENSE', 'README.md', 'THIRD-PARTY.md']) copyFileSync(join(root, file), join(source, file));
  writeFileSync(join(source, 'app/server/kits.mjs'), 'export const readKits = () => [{}];');
  writeFileSync(join(source, 'app/server/main.mjs'), `import {appendFileSync} from 'node:fs';
    if (process.argv[1]) appendFileSync(new URL('../../actions', import.meta.url), (process.argv[2] ?? 'start') + '\\n');`);
  // A working Node.js and a failing npm must be distinguishable from a missing Node.js.
  if (windows) copyFileSync(process.execPath, join(bin, 'node.exe')); else symlinkSync(process.execPath, join(bin, 'node.exe'));
  writeFileSync(join(bin, 'node_modules/npm/bin/npm-cli.js'), `import('node:fs').then(({existsSync}) => {
    if (process.env.FAIL_CI || !existsSync('package-lock.json') || !['ci', '--omit=dev', '--ignore-scripts'].every(arg => process.argv.includes(arg))) process.exit(2);
  });
  // Something that still has the new folder open for a moment.
  if (process.env.HOLDS) import('node:child_process').then(({spawn}) => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 1500)'], { detached: true, stdio: 'ignore' }).unref());`);
  const run = (env = {}, action = 'Get-Content -Raw -LiteralPath ./install.ps1 | Invoke-Expression') => {
    const child = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-Command', `
      $ErrorActionPreference = 'Stop'
      $env:OS = 'Windows_NT'
      $env:LOCALAPPDATA = $env:SHOP_LOCAL
      $env:PATH = $env:SHOP_BIN
      function Invoke-WebRequest([string] $Uri, $OutFile, [switch] $UseBasicParsing, $TimeoutSec) {
        if ($Uri -eq 'https://codeload.github.com/recued/recued-workshop/zip/refs/heads/main') {
          [IO.Compression.ZipFile]::CreateFromDirectory($env:SHOP_ARCHIVE, $OutFile)
        } elseif ($Uri -like 'https://nodejs.org/dist/*-win-arm64.zip') {
          [IO.File]::WriteAllText($OutFile, 'not the promised download')
        } else { throw "Unexpected download $Uri" }
      }
      ${action}`], { cwd: root, env: { ...process.env, SHOP_BIN: bin, SHOP_ARCHIVE: archive, SHOP_LOCAL: local, ...env }, encoding: 'utf8', timeout: 30_000 });
    if (child.error) throw child.error;
    return { code: child.status, said: child.stdout + child.stderr };
  };
  return { app, local, run, actions: () => readFileSync(join(app, 'actions'), 'utf8').trim().split('\n') };
};

it('PowerShell opens setup with Node 24 and leaves the last install intact if npm fails', { skip: !available }, (t) => {
  const at = trial(t), first = at.run();
  assert.equal(first.code, 0, first.said); assert.deepEqual(at.actions(), ['--manager']);
  const again = at.run({ FAIL_CI: 'yes' });
  assert.notEqual(again.code, 0); assert.match(again.said, /npm could not install/); assert.deepEqual(at.actions(), ['--manager']);
  assert.deepEqual(readdirSync(at.local), ['Recued Workshop']);
  if (windows) {
    const launcher = at.run({}, `Set-Location -LiteralPath (Join-Path $env:LOCALAPPDATA 'Recued Workshop')
      & .\\workshop.cmd stop
      if ($LASTEXITCODE) { throw 'stop' }
      Move-Item -LiteralPath $env:SHOP_BIN -Destination 'runtime'
      foreach ($name in 'start','setup','manager') { & .\\workshop.cmd $name; if ($LASTEXITCODE) { throw $name } }`);
    assert.equal(launcher.code, 0, launcher.said); assert.deepEqual(at.actions(), ['--manager', '--stop', 'start', '--setup', '--manager']);
  }
});
it('⛔ PowerShell waits until Windows lets go of what has just run in the new copy', { skip: !windows }, (t) => {
  const at = trial(t), held = at.run({ HOLDS: 'yes' });
  assert.equal(held.code, 0, held.said); assert.deepEqual(at.actions(), ['--manager']); assert.deepEqual(readdirSync(at.local), ['Recued Workshop']);
});
it('PowerShell rejects a changed Node.js archive before unpacking or installing it', { skip: !available }, (t) => {
  const at = trial(t), bad = at.run({ SHOP_BIN: at.local, PROCESSOR_ARCHITEW6432: 'ARM64' });
  assert.notEqual(bad.code, 0); assert.match(bad.said, /SHA-256/); assert.equal(existsSync(at.app), false); assert.deepEqual(readdirSync(at.local), []);
});
it('PowerShell leaves an unrelated folder in place even if it has a similar marker', { skip: !available }, (t) => {
  const at = trial(t); mkdirSync(at.app);
  const file = join(at.app, '.workshop-install'); writeFileSync(file, 'mine');
  const other = at.run();
  assert.notEqual(other.code, 0); assert.equal(readFileSync(file, 'utf8'), 'mine'); assert.deepEqual(readdirSync(at.local), ['Recued Workshop']);
});
