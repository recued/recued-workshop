/** Assemble a portable Workshop folder from this checkout and the lockfile: a folder for Windows, an app for a Mac.
 * Run with npm. The app needs a Mac to build it. No personal settings or Python environments. */
import { buildDemo } from './demo.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, copyFile, cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import pkg from '../package.json' with { type: 'json' };

const version = '24.24.0';
// nodejs.org/dist/v24.24.0/SHASUMS256.txt
const digests = {
  'darwin-arm64': 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
  'darwin-x64': '584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272',
  'win32-arm64': 'e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f',
  'win32-x64': '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc',
};
const [target, destination] = process.argv.slice(2);
if (!Object.hasOwn(digests, target) || !destination || !process.env.npm_execpath) {
  throw new Error(`Use npm run desktop -- <${Object.keys(digests).join('|')}> <new folder>`);
}
const [os, cpu] = target.split('-'), windows = os === 'win32';
if (!windows && process.platform !== 'darwin') throw new Error('Build the Mac app on a Mac.');
const root = resolve(import.meta.dirname, '..'), folder = resolve(destination), contents = join(folder, 'Recued Workshop.app/Contents');
const output = windows ? join(folder, 'Workshop files') : join(contents, 'Resources/Workshop files');
// On a Mac, programs have a place of their own in an app.
const programs = windows ? join(output, 'runtime') : join(contents, 'MacOS');
const name = `node-v${version}-${windows ? 'win' : os}-${cpu}`;
const archive = name + (windows ? '.zip' : '.tar.gz');
const cache = process.env.WORKSHOP_BUILD_CACHE;
const download = async () => {
  const response = await fetch(`https://nodejs.org/dist/v${version}/${archive}`, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok) throw new Error(`${archive} returned ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
};
const bytes = cache ? await readFile(join(cache, archive)) : await download();
if (createHash('sha256').update(bytes).digest('hex') !== digests[target]) throw new Error(`Unexpected contents of ${archive}`);
await mkdir(folder);
await mkdir(output, { recursive: true });
const scratch = await mkdtemp(join(tmpdir(), 'workshop-desktop-'));
try {
  const file = join(scratch, archive), exe = windows ? 'node.exe' : 'bin/node';
  await writeFile(file, bytes);
  const members = [name + '/' + exe, name + '/LICENSE'];
  if (windows) execFileSync('unzip', ['-q', file, ...members, '-d', scratch]);
  else execFileSync('tar', ['-xzf', file, '-C', scratch, ...members]);
  await mkdir(join(output, 'runtime'));
  await mkdir(programs, { recursive: true });
  await copyFile(join(scratch, members[0]), join(programs, basename(exe)));
  await copyFile(join(scratch, members[1]), join(output, 'runtime/LICENSE'));
} finally { await rm(scratch, { recursive: true, force: true }); }

for (const part of ['app', 'industries', 'shared', 'package.json', 'package-lock.json', 'LICENSE', 'THIRD-PARTY.md', 'README.md']) {
  await cp(join(root, part), join(output, part), {
    recursive: true, filter: (file) => !['test', '__pycache__', '.DS_Store', 'node_modules'].includes(basename(file)),
  });
}
execFileSync(process.execPath, [process.env.npm_execpath, 'ci', '--omit=dev', '--include=optional', '--no-bin-links',
  '--ignore-scripts', '--no-audit', '--no-fund', '--os=' + os, '--cpu=' + cpu], { cwd: output, stdio: 'inherit' });
const nativeFiles = (what) => readdir(join(output, 'node_modules/@img', what + '-' + target, 'lib'));
const sharp = await nativeFiles('sharp');
const vips = windows ? sharp : await nativeFiles('sharp-libvips');
if (!sharp.some((file) => file.endsWith('.node')) || !vips.some((file) => file.includes('vips') && file.endsWith(windows ? '.dll' : '.dylib'))) {
  throw new Error(`Missing image support for ${target}`);
}
if (windows) {
  await copyFile(join(root, 'workshop.cmd'), join(output, 'workshop.cmd'));
  for (const [label, option] of [['Open Workshop', '--manager'], ['Stop Workshop', '--stop']]) {
    await writeFile(join(folder, label + '.cmd'), [
      '@echo off', 'setlocal DisableDelayedExpansion',
      `"%~dp0Workshop files\\runtime\\node.exe" "%~dp0Workshop files\\app\\server\\main.mjs" ${option}`, 'if errorlevel 1 pause', '',
    ].join('\r\n'));
  }
} else {
  await chmod(join(programs, 'node'), 0o755);
  // Only here, because it needs what only a Mac has.
  await (await import('./mac/app.mjs')).makeMacApp({ contents, version: pkg.version, cpu });
  await symlink('/Applications', join(folder, 'Applications'));
}
await writeFile(join(folder, 'Try Workshop.html'), buildDemo());
const opens = windows ? 'double-click Open Workshop.cmd' : 'open Recued Workshop', Opens = opens[0].toUpperCase() + opens.slice(1);
await writeFile(join(folder, 'Start here.txt'), [
  'Recued Workshop', '',
  'Just exploring? Double-click Try Workshop.html. No account or connection needed.',
  'Use made-up details. Reset sample data as often as you like. Closing the tab discards your work.',
  'Choose Try my business to pick a team size and a task. Select Customize to try a service and a form.',
  'Try my existing data checks file headings on this device. Use Service menu to practise pricing and billing.',
  'To keep only the app, display name and colour, select Start my business and Save demo style.',
  'Save my setup also keeps starting choices, a blank form and your menu. Review them with Open demo style.',
  'To practise together, ' + opens + ' and choose Explore a sample business, then Try together on trusted Wi-Fi.',
  'Only share non-sensitive sample settings. The practice connection is unencrypted.', '',
  ...(windows ? [
    '1. In File Explorer, right-click the ZIP, choose Extract All and select a folder you can keep.',
    '   Open the extracted Recued Workshop folder. Keep all the files together.',
    '   If Windows blocks it, right-click the ZIP and choose Properties. Select Unblock, then OK. Extract it again.',
    '2. Double-click Open Workshop.cmd. File Explorer may show the name as Open Workshop.',
    '   A command window opens, then setup opens in your web browser. No typing is needed.',
    '   Keep the command window open while using Workshop unless setup says you can close it.',
    '   If setup doesn’t open, copy the full link from the command window, paste it into your',
    '   browser’s address bar on this PC and press Enter. Keep the link private. It works once within 10 minutes.',
    '   If it expires, double-click Open Workshop.cmd again for a new link.',
  ] : [
    '1. Drag Recued Workshop onto the Applications folder beside it.',
    '2. Open Recued Workshop from your Applications folder. Your Mac asks once whether to open a download. Choose Open.',
    '   Setup opens in your web browser. No typing is needed.',
    '   Recued Workshop has no window of its own, only an icon in the Dock.',
    '   Keep it open while using Workshop unless setup says you can close it.',
    '   If setup doesn’t open, click the icon in the Dock.',
  ]),
  '3. In your browser, select Start my own business, Bring my existing data or Open demo style.',
  '4. Choose Just me, My team or Customize everything, then Continue to Recued.',
  '   Choose Install and start Recued if offered, then Check Recued.',
  '   Already have Recued? Start it, check the address and choose Use existing Recued.',
  '   Choose Refresh status if you just started Recued.',
  '   For your first device, select Open Recued and enter the address and code shown by Workshop.',
  '   Save and confirm your 24 recovery words only in Recued. Return to Workshop after pairing.',
  '5. Choose how you work. Start on this computer only or allow phones on a trusted staff network.',
  '   Preview your name and colours. Choose Save and finish later to pause for up to 30 days.',
  '6. Select Review installation and follow any suggested fixes. Review the permissions and select Install.',
  '7. In Setup assistant, apply your design if you want it. Select Check readiness and follow your checklist.',
  '   Choose Go live to check staff devices and complete your first real task in the app.',
  '   Open Owner dashboard on this computer to review daily activity, outstanding work and suggested next steps.',
  '   In Workshop Manager, continue your first-day tasks or choose Help me for guidance.',
  '   Check My first week as you get started. Use Weekly review to review, postpone or resolve suggestions.',
  '   Start in Workshop Manager for approvals, overdue work, unpaid invoices and handovers across your apps.',
  '   Save a Business profile and choose which teams can see your contact details and opening hours.',
  '   In Employees, link existing sign-ins or give each person a role in the apps they need.',
  '   Use Add another app to set up another app on this same Recued.',
  '   All apps start and stop together. Pair staff and back up each app separately.',
  '   In Workshop Manager, open Sharing and review which staff can use the customer directory.',
  '   Choose separately which work summaries managers can see on a contact in Customer Desk.',
  '   Shared customers and Linked work in app setup control the same choices.',
  '   In Pricing rules, try a tax or discount, check the total and choose who can use Prices.',
  '   In Documents, design a form, check the sample and share it with selected staff.',
  '   For numbered copies, review Numbering, then choose who can issue. Find copies in Issued documents.',
  '   To check drafts first, require owner approval and open Approval requests.',
  '   For customer sign-off, open an issued copy and create a private review link.',
  '   After a reply, filter Issued documents by Needs revision or Ready to invoice.',
  '   Open an invoice to record money already received. Prepare a receipt beside each payment.',
  '   In Customer Desk, choose Prepare quotation on a prospect and return to Linked documents.',
  '   In Automations, review what runs while phones are closed and pause checks for maintenance.',
  '   In Backups, choose Back up selected apps. Copy each verified folder to another drive.',
  '   Back up your business records separately in Recued.',
  '   Choose Business settings to rename screens, adjust staff forms and choose how work starts. Save a draft before publishing.',
  '   Have an export? Choose Bring your data. Try a small file, review matches and check the saved results.',
  '8. Choose Start guided training to try a sample task. Open Opening checklist to test your devices and links.',
  '   Open Team readiness to check staff access. Each teammate can practise in My training on their device.',
  '   If you get stuck, choose Something isn’t working and select the problem you see.',
  '9. Open Updates and recovery to check for updates and make a verified Workshop backup.',
  '   Back up business records separately in Recued. Enter your recovery words only in Recued.',
  '   ' + Opens + ' again for Workshop Manager or to finish setup.', '',
  'Auto Repair and Queue Desk can import spreadsheets. Open Staff to review access.',
  'In Marketing Desk, choose Try a morning review to practise offline.',
  'In Audience explorer, hand off a kept company and choose Add practice examples to try the prospect board.',
  'In Workshop Manager, choose Marketing results, then See example. Turn on reporting before handing off companies to compare.',
  'Live questions need Marketing & Audience Growth v5 or later. Company samples need v6. In Recued, share each review with your named staff account.',
  'For Event Photos, answer the three questions.',
  'Install local matching before the event to use headshots, selfies or face groups.',
  'For employees, open People and choose Staff Directory. You can do this before the first event.',
  'Already have headshots? As organiser, start an event and open People Library.', '',
  'To change settings, ' + opens + ' again.',
  'To take staff and guest pages offline, ' + (windows ? 'double-click Stop Workshop.cmd' : 'choose Stop Workshop in the menu of Recued Workshop') + '. Recued stays running.', '',
  'Workshop uses the MIT License. See LICENSE in Workshop files.' + (windows ? '' : ' They are in the app: right-click it, choose Show Package Contents and open Contents, then Resources.'),
  'Third-party components keep their own licenses. See THIRD-PARTY.md in the same folder.', '',
].join(windows ? '\r\n' : '\n'));
console.log(`Ready to pack: ${folder}`);
