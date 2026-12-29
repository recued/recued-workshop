/** `npm run test:packs`: the packs on a real Recued, and the checks Recued makes of every pack it brings. A minute or so.
 *
 *    npm run test:packs                                all of it
 *    npm run test:packs -- auto-repair                 only one industry's own tests
 *    npm run test:packs -- auto-repair/quotation       only that one
 *
 *  It copies Recued's source as it was last committed, puts the packs in, and runs there, with Recued's own test runner. Our tests
 *  use the packs as a shop does. Recued's checks read every pack and recipe it has, so ours are held to the same: each step
 *  names an operation that exists, with arguments it takes; a description can be read; a date is the owner's.
 *
 *  Not run, because they count what Recued itself brings, or start each recipe as the owner and never as somebody with a key:
 *  `value-hint-authored-set`, `mailbox-settings-corpus`, the ones that use `EXPECTED_PACK_MANIFESTS`, `records-pack-entry-points`
 *  and `records-pack-write-approval`. Our tests do for staff what the last two do for owners. Nor `recued-version-floor-corpus`: in this copy,
 *  which goes by a newer version, it asks of Recued's own packs what they only say on the day of a release. */
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { HOMES, ROOT } from '../../shared/build.mjs';
import { RECUED, layPacks, nameNewer, needRecued } from '../helpers/recued.mjs';

const BACKEND = 'backend/server/src/__tests__';
const CHECKS = {
  scripts: ['pack-app-surface', 'pack-approval-floor', 'pack-credential-reads', 'pack-derived-counts', 'pack-description-claims', 'pack-spends-per-call'],
  test: ['recipe-corpus', 'community-encoding', 'op-step-existence-fence', 'pack-pin-lockstep', 'recipe-op-args-schema-conformance', 'recipes-keep-the-owners-day', 'records-reference-targets',
    'four-segment-comparator-ratchet', 'records-migration-corpus', 'table-field-paths'],
  'packages/recipes/src/__tests__': ['every-stop-says-why', 'no-quoted-condition-literals'],
  [BACKEND]: ['pack-reparse-corpus', 'pack-install-checks-every-pack-first', 'd-320-shipped-recipes-name-no-connection', 'pii-trace-corpus', 'd-223-corpus-connection-hints', 'chat-recall-contract-corpus',
    'a-pack-brings-the-packs-its-recipes-call', 'd-410-slice-2-tripwire-corpus'],
  'backend/server/src/install-offers/__tests__': ['install-offers-corpus'],
  'packages/ingredient-authoring/src/__tests__': ['recipe-description-readability'],
  'packages/contracts/src/__tests__': ['operation-phrase-pack-names'],
  'apps/webclient/src/__tests__': ['d-282-unprompted-run-corpus', 'pack-app-model', 'd-220-slice-b-pack-templates', 'packs-e-vendor-prefilled-enroll-corpus'],
  'apps/marketplace/src/__tests__': ['template', 'lean-browse-corpus'],
};
/** Every check of this kind in these folders, whatever else is added to them. */
const ALL_CORPUS = ['packages/recipes/src/__tests__', 'packages/ingredient-authoring/src/__tests__'];

needRecued();
/** Our own: each industry's lie with it, and what holds for all of them here. Each folder gets one of its own name in the copy. */
const FOLDERS = [['workshop', import.meta.dirname], ...HOMES.filter((home) => home !== 'shared').map((home) => [basename(home), join(ROOT, home, 'test')])].filter(([, from]) => existsSync(from));
const only = process.argv.slice(2), files = FOLDERS.flatMap(([name, from]) => readdirSync(from).filter((file) => file.endsWith('.ts')).map((file) => ({ from: join(from, file), to: `${name}/${file}` })));
const ours = files.map(({ to }) => to).filter((name) => name.endsWith('.test.ts') && (only.length === 0 || only.some((one) => name.startsWith(one))));
if (ours.length === 0) throw new Error(`No test here is called ${only.join(' or ')}.`);
const tree = realpathSync(mkdtempSync(join(tmpdir(), 'shop-packs-')));
/** Runs Recued's test runner in the copy. What it says is shown as it comes, or all of it at the end. */
const run = (names, later) => new Promise((done) => {
  const timing = process.env.WORKSHOP_SCALE === '1' && !later ? ['--reporter=verbose', '--silent=false'] : [];
  const child = spawn(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...timing, ...names], { cwd: tree, stdio: ['ignore', later ? 'pipe' : 'inherit', later ? 'pipe' : 'inherit'], env: { ...process.env, WORKSHOP_ROOT: ROOT, VITE_CONFIG_NATIVE_IGNORE_WARNING: 'true' } }); let said = '';
  if (later) for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => { said += text; });
  child.once('close', (code) => done({ ok: code === 0, said }));
});
let ok = false;
try {
  const source = join(tree, 'source.tar');
  execFileSync('git', ['-C', RECUED, 'archive', '--output', source, 'HEAD']); execFileSync('tar', ['-xf', source, '-C', tree]); rmSync(source);
  // What Recued needs from others comes from its folder. Its own packages are the copy's.
  mkdirSync(join(tree, 'node_modules'));
  for (const name of readdirSync(join(RECUED, 'node_modules')).filter((one) => one === '.bin' || !one.startsWith('.'))) if (name !== '@recued') symlinkSync(join(RECUED, 'node_modules', name), join(tree, 'node_modules', name));
  cpSync(join(RECUED, 'node_modules/@recued'), join(tree, 'node_modules/@recued'), { recursive: true, verbatimSymlinks: true });
  for (const name of ['apps/auth-worker', 'backend/api', 'interop/mcp', 'recued-docs']) if (existsSync(join(RECUED, name, 'node_modules'))) symlinkSync(join(RECUED, name, 'node_modules'), join(tree, name, 'node_modules'));
  nameNewer(tree); layPacks(tree);
  for (const { from, to } of files) {
    const file = join(tree, BACKEND, to); mkdirSync(dirname(file), { recursive: true });
    if (existsSync(file)) throw new Error(`Recued has a test of its own at ${BACKEND}/${to}.`);
    cpSync(from, file);
  }
  const checks = only.length > 0 ? [] : [...Object.entries(CHECKS).flatMap(([folder, names]) => names.map((name) => join(folder, `${name}.test.ts`))),
    ...ALL_CORPUS.flatMap((folder) => readdirSync(join(tree, folder)).filter((name) => /corpus.*\.test\.ts$/.test(name)).map((name) => join(folder, name)))];
  const gone = checks.filter((name) => !existsSync(join(tree, name)));
  if (gone.length > 0) throw new Error(`Recued no longer has these checks. Find what took their place, and change the list in ${relative(process.cwd(), import.meta.filename)}:\n${gone.join('\n')}`);
  const [used, checked] = await Promise.all([run(ours.map((name) => join(BACKEND, name))), checks.length > 0 ? run(checks, true) : { ok: true, said: '' }]);
  process.stdout.write(checked.said); ok = used.ok && checked.ok;
  console.log(`The packs, used as a shop does: ${used.ok ? 'fine' : 'FAILED'}.${checks.length > 0 ? ` Recued’s own checks: ${checked.ok ? 'fine' : 'FAILED'}.` : ''}`);
} finally { rmSync(tree, { recursive: true, force: true }); }
process.exitCode = ok ? 0 : 1;
